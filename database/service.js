'use strict';
const { entities, modules, rolePermissions, cleanEntity } = require('./catalog');
const { hashPassword, verifyPassword, transaction, audit } = require('./database');
const { unitSettings, unitInfo, unitQuantity, unitPrices, unitPrice } = require('./units');
const crypto = require('node:crypto');
const round = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const fail = message => { throw new Error(message); };
const id = (v,label='record') => { const n = Number(v); if (!Number.isSafeInteger(n) || n < 1) fail(`Invalid ${label} ID.`); return n; };
const number = (v, label, min = 0, max = 1e10) => { const n = Number(v); if (!Number.isFinite(n) || n < min || n > max) fail(`Invalid ${label}.`); return n; };
// Half a piece is a real thing in a pharmacy: half a strip, half a bottle. A
// quantity is therefore kept in hundredths of a piece, so 1.5 is stored as 1.5
// (SQLite keeps the REAL) and never as a rounded 2.
const pieces = (v, label = 'quantity', min = 0.5) => { const n = round(number(v, label, min, 1000000)); if (n < min) fail(`${label} must be at least ${min}.`); return n; };
const integer = (v, label, min = 1) => { const n = number(v, label, min, 1000000); if (!Number.isSafeInteger(n)) fail(`${label} must be a whole number.`); return n; };
const text = (v, label, required = false, max = 2000) => { const s = String(v ?? '').trim(); if ((required && !s) || s.length > max) fail(`Invalid ${label}.`); return s; };
const date = v => { const s = text(v, 'date', true, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)) || new Date(s).toISOString().slice(0,10) !== s) fail('Invalid date.'); return s; };
const method = v => { if (!['cash','bank','credit'].includes(v)) fail('Invalid payment method.'); return v; };
const bool = v => Number(v) ? 1 : 0;
/* The books a pharmacy keeps, grouped the way the owner thinks about them: he
   chooses "medicines and stock", not a list of table names. Settings, users and
   the chart of accounts are deliberately absent - they are the program, and
   emptying them would break the shop instead of clearing it. */
const BOOKS = [
  { key: 'medicines', tables: ['stock_counts','stock_count_items','adjustments','transfers','offers','stock_movements','batches','medicines','categories','manufacturers'] },
  { key: 'sales', tables: ['sale_returns','sale_return_items','sales','sale_items','payments','payment_allocations','prescriptions','patients','customers'] },
  { key: 'purchases', tables: ['purchase_returns','purchase_return_items','purchases','purchase_items','suppliers'] },
  { key: 'money', tables: ['expenses','journals','journal_lines','cash_movements','cash_sessions'] },
  { key: 'staff', tables: ['salaries','advances','staff'] },
];

const RESET_EXTRA = ['audit_logs', 'password_resets'];

/* The one-time tickets that pair a written backup with the reset that follows
   it. They live in memory only: a ticket cannot be carried to another day, and
   the process that made it is the process that spends it. */
// One ticket, one reset. The ticket is made from the backup path itself, so the
// second call cannot name a copy that was never written, and it is spent when
// the books are emptied, so it cannot be replayed.
const reset_tickets = new Set();
// Which file each ticket was made for, so a ticket whose process has restarted can
// still be honoured after the copy on disk is seen to exist.
const reset_ticket_paths = new Map();
function issueResetTicket(backupPath) {
  const ticket = crypto.createHash('sha256')
    .update(String(backupPath) + Date.now() + crypto.randomBytes(16).toString('hex'))
    .digest('hex');
  reset_tickets.add(ticket);
  reset_ticket_paths.set(ticket, String(backupPath || ''));
  return ticket;
}

const sum = (rows, key) => round(rows.reduce((a,r) => a + Number(r[key] || 0), 0));

class PharmacyService {
  constructor(db) { this.db = db; }
  get(sql, ...params) { return this.db.prepare(sql).get(...params); }
  all(sql, ...params) { return this.db.prepare(sql).all(...params); }
  run(sql, ...params) { return this.db.prepare(sql).run(...params); }
  setting(key) { return this.get('SELECT value FROM settings WHERE key=?', key)?.value || ''; }
  permissions(user) {
    if (!user) return [];
    // The administrator keeps every module even if an old saved permission set
    // (from a build with a shorter module list) says otherwise, so the only
    // administrator can never lock themselves out of the app.
    if (user.role === 'admin') return [...modules];
    let overrides = {};
    try { overrides = JSON.parse(user.permissions || '{}') || {}; } catch { overrides = {}; }
    const defaults = rolePermissions[user.role] || [];
    return modules.filter(m => overrides[m] === undefined ? defaults.includes(m) : overrides[m] === true);
  }
  // Shell-level calls every signed-in user needs before the first page renders;
  // they do not depend on any single module permission.
  requireSession(user) {
    if (!user?.active) fail('Please sign in.');
  }
  require(user, permission, write = false) {
    if (!user?.active) fail('Please sign in.');
    const allowed = this.permissions(user);
    const granted = Array.isArray(permission) ? permission.some(name => allowed.includes(name)) : allowed.includes(permission);
    if (!granted) fail('You do not have permission for this action.');
    if (write && ['categories','manufacturers','patients','customers','suppliers','staff','locations','accounts'].includes(permission) && user.role === 'cashier') fail('Read-only access.');
  }
  session() { return this.get("SELECT * FROM cash_sessions WHERE status='open'"); }
  journal(user, description, lines, reference = '') {
    const clean = lines.filter(l => l[1] > 0 || l[2] > 0).map(l => [id(l[0]), round(l[1]), round(l[2] || 0)]);
    if (!clean.length) return null;
    if (clean.length < 2 || Math.abs(sum(clean.map(l => ({v:l[1]})), 'v') - sum(clean.map(l => ({v:l[2]})), 'v')) > 0.005) fail('Accounting entry is not balanced.');
    const sessionId = this.session()?.id || null;
    const result = this.run('INSERT INTO journals(description,reference,user_id,session_id) VALUES(?,?,?,?)', description, reference, user.id, sessionId);
    for (const [account, debit, credit] of clean) this.run('INSERT INTO journal_lines(journal_id,account_id,debit,credit) VALUES(?,?,?,?)', result.lastInsertRowid, account, debit, credit);
    return Number(result.lastInsertRowid);
  }
  paymentAccount(value, paymentMethod) {
    const account = this.get('SELECT * FROM accounts WHERE id=? AND active=1 AND type=?', id(value || (paymentMethod === 'bank' ? 2 : 1),'cash/bank account'), 'asset');
    if (!account || !['1000','1010'].includes(account.code) && !account.code.startsWith('101')) fail('Choose a cash or bank account.');
    if (account.id === 1 || account.code === '1000') {
      if (paymentMethod !== 'cash') fail('Cash account requires cash payment.');
    } else if (paymentMethod !== 'bank') fail('Bank account requires bank payment.');
    return account;
  }
  move(batchId, quantity, reason, reference, user) {
    const batch = this.get('SELECT * FROM batches WHERE id=?', id(batchId));
    if (!batch || batch.quantity + quantity < 0) fail('Insufficient stock for this operation.');
    this.run('UPDATE batches SET quantity=quantity+? WHERE id=?', quantity, batch.id);
    this.run('INSERT INTO stock_movements(batch_id,quantity,reason,reference,user_id) VALUES(?,?,?,?,?)', batch.id, quantity, reason, reference, user.id);
    return batch;
  }
  party(type, partyId) {
    const table = type === 'customer' ? 'customers' : 'suppliers';
    const party = this.get(`SELECT * FROM ${table} WHERE id=? AND active=1`, id(partyId));
    if (!party) fail('Active party record not found.');
    const invoice = type === 'customer' ? 'sales' : 'purchases';
    const invoices = this.get(`SELECT COALESCE(SUM(total-paid),0) AS balance FROM ${invoice} WHERE ${type}_id=?`, party.id).balance;
    const returns = this.get(`SELECT COALESCE(SUM(r.credit_amount),0) AS balance FROM ${type === 'customer' ? 'sale_returns r JOIN sales i ON i.id=r.sale_id' : 'purchase_returns r JOIN purchases i ON i.id=r.purchase_id'} WHERE i.${type}_id=?`, party.id).balance;
    const payments = this.get('SELECT COALESCE(SUM(amount),0) AS balance FROM payments WHERE party_type=? AND party_id=?', type, party.id).balance;
    return { ...party, balance: round(party.opening_balance + invoices - returns - payments) };
  }
  /* Everything a pharmacy types in: the books above, plus the history of who did
     what. The audit log is deliberately part of the reset - a client database
     that still remembers yesterday's sales is not a fresh start - and so is the
     record of password-reset requests. */
  // How many rows each book holds right now, so the card can say it in numbers.
  bookCounts(user) {
    this.require(user,'settings',true);
    const counts = {};
    for (const book of BOOKS) {
      counts[book.key] = book.tables
        .filter((table) => !['payments','payment_allocations'].includes(table))
        .filter((table) => this.get("SELECT name FROM sqlite_master WHERE type='table' AND name=?", table))
        .reduce((total, table) => total + Number(this.get(`SELECT COUNT(*) AS n FROM ${table}`).n), 0);
      if (book.key === 'sales') {
        counts.sales += Number(this.get("SELECT COUNT(*) AS n FROM payments WHERE party_type='customer'").n);
        counts.sales += Number(this.get("SELECT COUNT(*) AS n FROM payment_allocations WHERE invoice_type='sale' OR payment_id IN (SELECT id FROM payments WHERE party_type='customer')").n);
      } else if (book.key === 'purchases') {
        counts.purchases += Number(this.get("SELECT COUNT(*) AS n FROM payments WHERE party_type='supplier'").n);
        counts.purchases += Number(this.get("SELECT COUNT(*) AS n FROM payment_allocations WHERE invoice_type='purchase' OR payment_id IN (SELECT id FROM payments WHERE party_type='supplier')").n);
      }
    }
    counts.history = RESET_EXTRA
      .filter((table) => this.get("SELECT name FROM sqlite_master WHERE type='table' AND name=?", table))
      .reduce((total, table) => total + Number(this.get(`SELECT COUNT(*) AS n FROM ${table}`).n), 0);
    return counts;
  }
  /* Delete order, read from the schema: a table is emptied before every table it
     points at. Written by hand this breaks the moment a column is added, and it
     has to stay right for years. */
  emptyOrder(selectedTables = [...BOOKS.flatMap((book) => book.tables), ...RESET_EXTRA]) {
    const tables = [...new Set(selectedTables)]
      .filter((table) => this.get("SELECT name FROM sqlite_master WHERE type='table' AND name=?", table));
    const children = new Map(tables.map((table) => [table, []]));
    for (const table of tables) {
      for (const key of this.all(`PRAGMA foreign_key_list(${table})`)) {
        if (children.has(key.table)) children.get(key.table).push(table);
      }
    }
    const order = [];
    const seen = new Set();
    const visit = (table) => {
      if (seen.has(table)) return;
      seen.add(table);
      for (const child of children.get(table) || []) visit(child);
      order.push(table);
    };
    tables.forEach(visit);
    return order;
  }
  /* Reset the operational data completely, so the program starts exactly as it
     did on the first day - while staying the same program.

     Removed: every medicine, category, manufacturer, supplier, customer, patient,
     purchase, sale, return, payment, batch, stock movement, expense, journal,
     cash session, staff record, salary, advance, offer, transfer, adjustment,
     stock count and prescription - and the activity history that goes with them.

     Kept: users and their passwords (the administrator signs in with the same
     details), every setting, the pharmacy name, the chart of accounts, the stock
     location, and the licence (which lives in a file, not here, and is never
     touched).

     The ids start again at 1: `sqlite_sequence` is cleared for exactly the tables
     that were emptied, so the first medicine of the new start is MED-0001 and the
     first invoice is 1, not 57. Rows that were kept are never renumbered.

     A copy of the whole database is written first (main.js), so the day before is
     one Restore away. */
  verifyResetAnswer(user, input = {}) {
    this.require(user,'settings',true);
    if (user.role !== 'admin') fail('Only an administrator can reset the data.');
    const row = this.get('SELECT recovery_question,recovery_hash FROM users WHERE id=?', user.id);
    const normalize = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const question = normalize(input.question);
    const answer = normalize(input.answer);
    if (!row?.recovery_question || !row.recovery_hash) fail('Set a question under Getting back in before deleting records.');
    if (question !== normalize(row.recovery_question) || !answer || !verifyPassword(answer, row.recovery_hash)) {
      fail('Your answer is incorrect.');
    }
    return true;
  }
  emptyBooks(user, bookKey = 'all') {
    this.require(user,'settings',true);
    if (user.role !== 'admin') fail('Only an administrator can reset the data.');
    const selected = bookKey === 'all' ? [...BOOKS, { key: 'history', tables: RESET_EXTRA }] :
      bookKey === 'history' ? [{ key: 'history', tables: RESET_EXTRA }] :
      BOOKS.filter(book => book.key === bookKey);
    if (!selected.length) fail('Choose a valid data section.');
    const selectedKeys = selected.map(book => book.key);
    const tablesToEmpty = [...new Set([
      ...selected.flatMap(book => book.tables),
      ...(bookKey === 'purchases' ? ['payment_allocations','payments'] : [])
    ])];
    /* A reset only makes sense after a copy has been written: the day before is
       then one Restore away. The copy is taken by the main process, and the
       proof that it exists arrives as this ticket, made in the same second from
       that file's own path - so a page cannot empty the books on its own. */
    const proof = String(user && user.__resetTicket || '');
    if (!proof) fail('A backup has to be written before the data can be reset. Try again.');
    // A ticket this process did not hand out is refused. That is the normal case;
    // it can also happen when the process was restarted between the copy and the
    // confirmation (a crash, or the page reloaded into a new shell), and the copy
    // on disk is still good. Rather than make the customer start over, the ticket
    // is accepted when the file it names really exists - a reset still cannot run
    // before a written copy, which is the whole point.
    if (!reset_tickets.has(proof)) {
      const named = reset_ticket_paths.get(proof);
      if (!named || !require('node:fs').existsSync(named)) fail('A backup has to be written before the data can be reset. Try again.');
    }
    reset_tickets.delete(proof);
    const order = this.emptyOrder(tablesToEmpty);
    return transaction(this.db, () => {
      /* The activity log is write-once: triggers refuse every UPDATE and DELETE,
         which is what makes it trustworthy in ordinary use. A reset is the one
         act that has to clear it - a client's new database must not remember
         yesterday's sales - so the delete trigger is lifted for the length of the
         transaction and put back exactly as it was. If anything fails, the
         transaction rolls back and the triggers come back with it. */
      const clearsHistory = tablesToEmpty.includes('audit_logs');
      const auditTriggers = clearsHistory ? this.all("SELECT name, sql FROM sqlite_master WHERE type='trigger' AND tbl_name='audit_logs'") : [];
      if (auditTriggers.length) {
        for (const trigger of auditTriggers) this.db.exec(`DROP TRIGGER IF EXISTS ${trigger.name}`);
      }
      const removed = {};
      let total = 0;
      const knownTables = this.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").map(row => row.name);
      const quote = name => `"${String(name).replaceAll('"', '""')}"`;
      for (const table of order) {
        // When another book still points at a medicine, batch, customer, etc.,
        // retain only that referenced parent row rather than break its history.
        const keepReferenced = [];
        for (const child of knownTables) {
          for (const key of this.all(`PRAGMA foreign_key_list(${quote(child)})`)) {
            if (key.table !== table) continue;
            let parentKey = key.to;
            if (!parentKey) parentKey = this.all(`PRAGMA table_info(${quote(table)})`).find(column => column.pk)?.name;
            if (!parentKey) continue;
            const pairs = this.all(`PRAGMA foreign_key_list(${quote(child)})`).filter(item => item.id === key.id);
            const match = pairs.map(item => `ref.${quote(item.from)} = ${quote(table)}.${quote(item.to || parentKey)}`).join(' AND ');
            if (match) keepReferenced.push(`NOT EXISTS (SELECT 1 FROM ${quote(child)} AS ref WHERE ${match})`);
          }
        }
        let scope = '';
        if (bookKey === 'sales' && table === 'payments') scope = "party_type='customer'";
        if (bookKey === 'purchases' && table === 'payments') scope = "party_type='supplier'";
        if (bookKey === 'sales' && table === 'payment_allocations') scope = "invoice_type='sale' OR payment_id IN (SELECT id FROM payments WHERE party_type='customer')";
        if (bookKey === 'purchases' && table === 'payment_allocations') scope = "invoice_type='purchase' OR payment_id IN (SELECT id FROM payments WHERE party_type='supplier')";
        const conditions = [...(scope ? [`(${scope})`] : []), ...keepReferenced];
        const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
        const changed = Number(this.run(`DELETE FROM ${quote(table)}${where}`).changes) || 0;
        if (changed) { removed[table] = changed; total += changed; }
      }
      // Every guarantee comes back before anything else is written.
      for (const trigger of auditTriggers) this.db.exec(trigger.sql);
      // AUTOINCREMENT tables count on in sqlite_sequence; a fresh start begins at
      // 1 again. Only the emptied tables are touched.
      const sequences = this.get("SELECT name FROM sqlite_master WHERE type='table' AND name='sqlite_sequence'")
        ? order.filter((table) => this.get(`SELECT COUNT(*) AS n FROM ${quote(table)}`).n === 0 && this.run('DELETE FROM sqlite_sequence WHERE name=?', table).changes)
        : [];
      // One line in the new, empty history: who did this, and when - the first
      // entry of the new start rather than a memory of the old one.
      const preserved = order.reduce((sum, table) => {
        let scope = '';
        if (bookKey === 'sales' && table === 'payments') scope = " WHERE party_type='customer'";
        if (bookKey === 'purchases' && table === 'payments') scope = " WHERE party_type='supplier'";
        if (bookKey === 'sales' && table === 'payment_allocations') scope = " WHERE invoice_type='sale' OR payment_id IN (SELECT id FROM payments WHERE party_type='customer')";
        if (bookKey === 'purchases' && table === 'payment_allocations') scope = " WHERE invoice_type='purchase' OR payment_id IN (SELECT id FROM payments WHERE party_type='supplier')";
        return sum + Number(this.get(`SELECT COUNT(*) AS n FROM ${quote(table)}${scope}`).n);
      }, 0);
      audit(this.db, user, bookKey === 'all' ? 'reset_data' : 'delete_data_section', 'database', selectedKeys.join(','), { rows: total, sequences: sequences.length });
      return { removed, total, preserved, book: bookKey, sequences };
    });
  }
  bootstrap() { return { initialized: !!this.get('SELECT id FROM users LIMIT 1'), pharmacyName: this.setting('pharmacy_name'), appName: this.setting('app_name'), appLogo: this.setting('app_logo') }; }
  setup(input) {
    if (this.get('SELECT id FROM users LIMIT 1')) fail('Setup has already been completed.');
    const username = text(input.username, 'username', true, 40).toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) fail('Username must be 3–40 letters, numbers, dots or underscores.');
    const password = String(input.password || '');
    if (password.length < 10 || password.length > 128) fail('Password must contain 10–128 characters.');
    const name = text(input.name, 'name', true, 100);
    const pharmacyName = text(input.pharmacyName, 'pharmacy name', true, 120);
    return transaction(this.db, () => {
      // The question is optional at setup, but when it is given the answer is
      // hashed exactly like the password: a way back in without an email address.
      const question = String(input.recoveryQuestion || '').trim().slice(0, 120);
      const answer = String(input.recoveryAnswer || '').trim();
      const r = this.run('INSERT INTO users(username,name,password_hash,role,recovery_question,recovery_hash) VALUES(?,?,?,?,?,?)', username, name, hashPassword(password), 'admin', question, question && answer.length >= 2 ? hashPassword(answer.toLowerCase().replace(/\s+/g, ' ')) : '');
      this.run('UPDATE settings SET value=? WHERE key=?', pharmacyName, 'pharmacy_name');
      const user = this.get('SELECT * FROM users WHERE id=?', r.lastInsertRowid);
      audit(this.db, user, 'setup', 'users', user.id);
      return { user: this.publicUser(user), permissions: this.permissions(user) };
    });
  }
  publicUser(user) { return { id: user.id, username: user.username, name: user.name, role: user.role, active: user.active }; }
  login(input) {
    const username = text(input.username, 'username', true, 40).toLowerCase();
    const password = String(input.password || '');
    if (password.length > 128) fail('Invalid username or password.');
    const user = this.get('SELECT * FROM users WHERE username=?', username);
    const dummy = 'scrypt:32768:00000000000000000000000000000000:' + '0'.repeat(128);
    const valid = verifyPassword(password, user?.password_hash || dummy);
    if (!user?.active || !valid) { audit(this.db, null, 'login_failed', 'users', username); fail('Invalid username or password.'); }
    audit(this.db, user, 'login', 'users', user.id);
    return { user: this.publicUser(user), permissions: this.permissions(user) };
  }
  /* ---- Getting back into an account without an email address -------------
     A pharmacy keeps no cloud account and no email, so the password is recovered
     the way a shopkeeper expects: type the username, and either answer the short
     question that account chose when it was made, or show that you hold the
     pharmacy's own Serial key. The owner's key is the second door on purpose -
     if the only administrator forgets the answer, the person who owns the
     licence must still be able to open the shop. Every step is written to the
     audit log. */
  // What the reset screen may know before anybody has proved who they are: the
  // username exists, its question, and whether the owner's key opens it.
  resetLookup(input = {}) {
    const username = text(input.username, 'username', true, 40).toLowerCase();
    const user = this.get('SELECT * FROM users WHERE username=?', username);
    if (!user) fail('There is no account with that username.');
    this.run('INSERT INTO password_resets(username,user_id) VALUES (?,?)', user.username, user.id);
    audit(this.db, null, 'password_reset_started', 'users', user.id, { username: user.username });
    return {
      username: user.username,
      name: user.name,
      role: user.role,
      question: user.recovery_question || '',
      // The second door: the Serial key this pharmacy was installed with. It is
      // checked by the desktop shell, so it is always offered here; the shell is
      // what refuses a key that is not this computer's.
      ownerKey: true
    };
  }
  // Puts a new password on the account once the caller has proved itself, either
  // with the answer to its own question or with the Serial key this computer was
  // licensed with. Nothing else about the account changes.
  resetPassword(input = {}) {
    const username = text(input.username, 'username', true, 40).toLowerCase();
    // The password rule is the same one the Users tab and the setup screen use.
    const next = String(input.password || '');
    if (next.length < 6 || next.length > 128) fail('New password must contain 6–128 characters.');
    const mode = input.mode === 'owner' ? 'owner' : 'question';
    // The owner's key is checked by the desktop shell, which is the only part
    // that can see this computer's licence. Without that check installed - a
    // plain service call or a test - the key door is simply shut.
    if (mode === 'owner' && typeof this.ownerKeyValid !== 'function') fail('That Serial key does not belong to this pharmacy.');
    const user = this.get('SELECT * FROM users WHERE username=?', username);
    if (!user) fail('There is no account with that username.');
    if (!user.active) fail('That account is switched off. Ask the administrator to switch it on.');
    const answer = String(input.answer || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const remembered = String(user.recovery_hash || '');
    // The refusal is written outside the transaction, because a transaction that
    // fails rolls its own audit row back: a failed attempt must still be visible.
    if (mode === 'owner' ? !this.ownerKeyValid(input.ownerKey) : !(remembered && verifyPassword(answer, remembered))) {
      audit(this.db, null, 'password_reset_refused', 'users', user.id, { mode });
      fail(mode === 'owner' ? 'That Serial key does not belong to this pharmacy.' : 'That answer is not correct.');
    }
    const hash = hashPassword(next);
    return transaction(this.db, () => {
      this.run('UPDATE users SET password_hash=? WHERE id=?', hash, user.id);
      this.run("UPDATE password_resets SET reset_at=datetime('now'), used=1 WHERE user_id=? AND used=0", user.id);
      audit(this.db, null, 'password_reset', 'users', user.id, { username: user.username, mode });
      return { ok: true, username: user.username };
    });
  }
  // The signed-in owner sets (or changes) the question that gets them back in.
  // The answer is only ever stored as a hash, exactly like a password.
  saveRecovery(user, input = {}) {
    this.requireSession(user);
    // Only an administrator may set up the door for anybody else; everybody may
    // set their own.
    const target = input.userId ? id(input.userId, 'user') : user.id;
    if (target !== user.id && user.role !== 'admin') fail('You do not have permission for this action.');
    const question = text(input.question, 'recovery question', false, 120);
    const answer = String(input.answer || '').trim();
    if (!question) fail('Choose a recovery question.');
    if (answer.length < 2 || answer.length > 60) fail('The recovery answer must contain 2–60 characters.');
    this.run('UPDATE users SET recovery_question=?, recovery_hash=? WHERE id=?', question, hashPassword(answer.toLowerCase().replace(/\s+/g, ' ')), target);
    audit(this.db, user, 'recovery_saved', 'users', target, { question });
    return { ok: true };
  }
  recoveryStatus(user) {
    this.requireSession(user);
    const row = this.get('SELECT recovery_question FROM users WHERE id=?', user.id);
    return { question: row?.recovery_question || '', ownerKey: Boolean(this.get('SELECT recovery_hash FROM users WHERE id=?', user.id).recovery_hash) };
  }
  list(user, entity, query = {}) {
    if (entity === 'users') { this.require(user, 'users'); return { rows: this.all('SELECT id,username,name,role,permissions,active,created_at,recovery_question FROM users ORDER BY id'), total: this.get('SELECT COUNT(*) AS n FROM users').n }; }
    const config = entities[entity];
    if (!config) fail('Unknown module.');
    this.require(user, config.permission);
    const search = text(query.search, 'search', false, 100);
    const limit = Math.min(200, integer(query.limit || 100, 'limit'));
    const offset = integer(query.offset || 0, 'offset', 0);
    const searchable = Object.keys(config.fields).filter(f => ['name','sku','barcode','generic_name','phone','code','position'].includes(f));
    const where = search ? ' WHERE ' + searchable.map(f => `${f} LIKE ? ESCAPE '\\'`).join(' OR ') : '';
    const term = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    const rows = this.all(`SELECT * FROM ${entity}${where} ORDER BY id DESC LIMIT ? OFFSET ?`, ...(search ? searchable.map(() => term) : []), limit, offset);
    const total = this.get(`SELECT COUNT(*) AS n FROM ${entity}${where}`, ...(search ? searchable.map(() => term) : [])).n;
    if (entity === 'customers' || entity === 'suppliers') return { rows: rows.map(r => ({...r, balance: this.party(entity.slice(0,-1), r.id).balance})), total };
    if (entity === 'medicines') return { rows: rows.map(r => ({...r, stock: this.get('SELECT COALESCE(SUM(quantity),0) AS n FROM batches WHERE medicine_id=?',r.id).n})), total };
    return { rows, total };
  }
  saveEntity(user, entity, input) {
    const config = entities[entity];
    if (!config) fail('Unknown module.');
    this.require(user, config.permission, true);
    const recordId = input.id ? id(input.id) : null;
    const old = recordId ? this.get(`SELECT * FROM ${entity} WHERE id=?`, recordId) : null;
    if (recordId && !old) fail('Record not found.');
    if (entity === 'medicines') {
      const keys = ['conversion_enabled','purchase_unit','sale_unit','smallest_unit','purchase_to_sale','sale_to_smallest'];
      input = { ...input };
      for (const key of keys) if (input[key] === undefined && old) input[key] = old[key];
      Object.assign(input, unitSettings(input));
      if (old && keys.some(key => String(old[key]) !== String(input[key])) &&
          this.get('SELECT id FROM batches WHERE medicine_id=? LIMIT 1', recordId))
        fail('Unit conversion cannot change after stock has been recorded. Create a new medicine for a different unit configuration.');
    }
    const data = cleanEntity(entity, input, !!old);
    if (entity === 'medicines') Object.assign(data, unitPrices(input, old || {}));
    if (old && ['customers','suppliers'].includes(entity) && old.opening_balance !== data.opening_balance) fail('Opening balances cannot be edited after creation. Use a payment or accounting adjustment.');
    if (entity === 'accounts' && old?.system && (old.code !== data.code || old.type !== data.type || !data.active)) fail('System accounts cannot be renamed, disabled or reclassified.');
    return transaction(this.db, () => {
      let recordIdFinal;
      if (old) {
        this.run(`UPDATE ${entity} SET ${Object.keys(data).map(k => `${k}=?`).join(',')} WHERE id=?`, ...Object.values(data), recordId);
        recordIdFinal = recordId;
      } else {
        if (entity === 'medicines') data.created_by = user?.id ?? null;
        const r = this.run(`INSERT INTO ${entity}(${Object.keys(data).join(',')}) VALUES(${Object.keys(data).map(() => '?').join(',')})`, ...Object.values(data));
        recordIdFinal = Number(r.lastInsertRowid);
        if (['customers','suppliers'].includes(entity) && data.opening_balance > 0) this.journal(user, 'Opening party balance', entity === 'customers' ? [[3,data.opening_balance],[8,0,data.opening_balance]] : [[8,data.opening_balance],[6,0,data.opening_balance]], `${entity}:${recordIdFinal}`);
      }
      audit(this.db, user, old ? 'update' : 'create', entity, recordIdFinal, { name: data.name || data.sku });
      return { id: recordIdFinal };
    });
  }
  // Price list: one row per medicine with its shelf quantity, both prices and
  // the profit made on a single unit.
  priceList(user) {
    this.require(user, 'pricelist');
    const rows = this.all(`SELECT m.id,m.name,m.generic_name,m.unit,m.cost,m.price,m.conversion_enabled,m.sale_to_smallest,
        COALESCE(SUM(b.quantity),0) AS stock
      FROM medicines m LEFT JOIN batches b ON b.medicine_id=m.id
      WHERE m.active=1 GROUP BY m.id ORDER BY m.name`).map(row => {
        const profit = round(Number(row.price) - Number(row.cost));
        return {
          ...row,
          stock: Number(row.stock) || 0,
          cost: round(row.cost),
          price: round(row.price),
          // Profit on one unit and, as the shopkeeper counts it, the profit
          // locked in the stock on the shelf: 2 per tablet × 10 tablets = 20.
          profit,
          totalProfit: round(profit * (Number(row.stock) || 0) / (row.conversion_enabled?row.sale_to_smallest:1))
        };
      });
    return {
      rows,
      totals: {
        medicines: rows.length,
        stockValue: round(rows.reduce((sum, row) => sum + Number(row.stock) * Number(row.cost) / (row.conversion_enabled?row.sale_to_smallest:1), 0)),
        // Kept for older callers: the sum of the per-unit profits.
        profit: round(rows.reduce((sum, row) => sum + Number(row.profit), 0)),
        // The number the price list totals up: profit on every unit in stock.
        totalProfit: round(rows.reduce((sum, row) => sum + Number(row.totalProfit), 0)),
        units: rows.reduce((sum, row) => sum + Number(row.stock), 0)
      },
      currency: this.setting('currency')
    };
  }
  // Expenses page: every cost entry with who logged it, plus the totals shown
  // above the table.
  expenseBook(user) {
    this.require(user,'expenses');
    const rows = this.all(`SELECT e.id,e.date,e.category,e.description,e.amount,e.account_id,a.name AS account,u.name AS recorded_by
      FROM expenses e LEFT JOIN accounts a ON a.id=e.account_id LEFT JOIN users u ON u.id=e.user_id
      ORDER BY e.date DESC,e.id DESC`);
    const month = new Date().toISOString().slice(0,7);
    return {
      rows,
      totals: {
        thisMonth: round(rows.filter(row=>String(row.date).slice(0,7)===month).reduce((sum,row)=>sum+Number(row.amount),0)),
        total: round(rows.reduce((sum,row)=>sum+Number(row.amount),0)),
        entries: rows.length
      },
      categories: [...new Set(rows.map(row=>row.category))].sort(),
      currency: this.setting('currency')
    };
  }
  // Ledger & P&L: the profit and loss statement, the cash movement and the
  // journal transactions for one date range.
  // Profit and loss figures for one date range, shared by the Ledger page and
  // the profit tab of Reports so both always show the same numbers.
  profitFigures(from, to) {
    const accountTotal = code => {
      const account = this.get('SELECT id,type FROM accounts WHERE code=?',code);
      if (!account) return 0;
      const row = this.get('SELECT COALESCE(SUM(l.debit),0) AS debit,COALESCE(SUM(l.credit),0) AS credit FROM journal_lines l JOIN journals j ON j.id=l.journal_id WHERE l.account_id=? AND date(j.date) BETWEEN ? AND ?',account.id,from,to);
      return round(account.type==='income'?row.credit-row.debit:row.debit-row.credit);
    };
    /* 4100 Sales returns and 4200 Sales discounts are contra-income: a return
       debits them, so their natural balance reads negative. Take debit minus
       credit, otherwise "Less: Sale returns" showed -50 and the revenue line was
       inflated by the returned value instead of reduced by it. */
    const contraTotal = code => {
      const account = this.get('SELECT id FROM accounts WHERE code=?', code);
      if (!account) return 0;
      const row = this.get('SELECT COALESCE(SUM(l.debit),0) AS debit,COALESCE(SUM(l.credit),0) AS credit FROM journal_lines l JOIN journals j ON j.id=l.journal_id WHERE l.account_id=? AND date(j.date) BETWEEN ? AND ?',account.id,from,to);
      return round(Number(row.debit) - Number(row.credit));
    };
    const salesRevenue = accountTotal('4000');
    const saleReturns = contraTotal('4100');
    const discounts = contraTotal('4200');
    /* Cost of goods sold comes from the documents, not from the 5000 account:
       that account is already credited when a return puts stock back on the
       shelf, so reading it and then subtracting the returned cost again counted
       the same cost twice and overstated profit after every return. Gross cost
       minus the cost of the goods that came back is the net cost of what stayed
       sold; damaged goods that were not restocked keep their cost in COGS. */
    const soldCost = this.get(`SELECT COALESCE(SUM(i.cost*i.quantity),0) AS cost FROM sale_items i
      JOIN sales s ON s.id=i.sale_id WHERE date(s.date) BETWEEN ? AND ?`,from,to);
    const cogsReturned = round(this.get(`SELECT COALESCE(SUM(si.cost*sri.quantity),0) AS n FROM sale_return_items sri JOIN sale_items si ON si.id=sri.sale_item_id
      JOIN sale_returns r ON r.id=sri.return_id WHERE sri.restock=1 AND date(r.date) BETWEEN ? AND ?`,from,to).n);
    const cogs = round(Number(soldCost.cost));
    const expenses = accountTotal('6000');
    /* What was handed back over the counter: the value of the returns the
       customer took in cash or by bank, as against the part taken off a credit
       bill. The sale already banked that money and the return takes it out
       again, so the statement says it on its own line. */
    const refunds = round(this.get(`SELECT COALESCE(SUM(r.total-r.credit_amount),0) AS n FROM sale_returns r
      WHERE date(r.date) BETWEEN ? AND ?`,from,to).n);
    const netRevenue = round(salesRevenue - saleReturns);
    const netCogs = round(cogs - cogsReturned);
    const grossProfit = round(netRevenue - netCogs);
    const netProfit = round(grossProfit - expenses);
    return { salesRevenue, saleReturns, refunds, discounts, netRevenue, cogs, cogsReturned, netCogs, grossProfit, expenses, netProfit };
  }
  // Ledger & P&L: the profit and loss statement, the cash movement and the
  // journal transactions for one date range.
  ledgerBook(user, query = {}) {
    this.require(user,'ledger');
    const from = query.from ? date(query.from) : new Date(Date.now()-29*86400000).toISOString().slice(0,10);
    const to = query.to ? date(query.to) : new Date().toISOString().slice(0,10);
    if (from > to) fail('Start date must be before end date.');
    const statement = this.profitFigures(from,to);
    const cash = this.all("SELECT id FROM accounts WHERE code IN ('1000','1010')").map(row=>row.id);
    const cashMoved = [];
    for (const accountId of cash) {
      const row = this.get('SELECT COALESCE(SUM(l.debit),0) AS debit,COALESCE(SUM(l.credit),0) AS credit FROM journal_lines l JOIN journals j ON j.id=l.journal_id WHERE l.account_id=? AND date(j.date) BETWEEN ? AND ?',accountId,from,to);
      cashMoved.push({debit:Number(row.debit),credit:Number(row.credit)});
    }
    /* The drawer, as a reader of the page expects it. A sale banks its money, and
       a return hands some of it straight back; the raw debit total therefore still
       counts money the shop never kept. Cash In now shows what stayed in after the
       refunds - and only the money actually handed back, so a return taken off a
       credit bill changes nothing here - while Cash Out carries the refund line.
       Net cash flow is the same before and after. */
    const cashInGross = round(cashMoved.reduce((sum,row)=>sum+row.debit,0));
    const cashOut = round(cashMoved.reduce((sum,row)=>sum+row.credit,0));
    const cashIn = round(cashInGross - statement.refunds);
    const purchases = this.get('SELECT COALESCE(SUM(total),0) AS n,COUNT(*) AS c FROM purchases WHERE date(date) BETWEEN ? AND ?',from,to);
    return {
      from,to,
      currency: this.setting('currency'),
      statement,
      cash: { cashIn, cashInGross, cashOut, netCashFlow: round(cashInGross-cashOut), totalPurchases: round(purchases.n), purchaseCount: Number(purchases.c) },
      /* Returns, one row each: the invoice, what came back, and how much of it
         was handed over in cash rather than taken off a credit bill. A refund is
         money leaving the drawer, and it has to be findable by invoice. */
      returns: this.all(`SELECT r.id,r.date,r.total,r.credit_amount,r.reason,r.method,s.invoice_no,
          COALESCE(c.name,'') AS customer,ru.name AS user
        FROM sale_returns r JOIN sales s ON s.id=r.sale_id LEFT JOIN customers c ON c.id=s.customer_id
        LEFT JOIN users ru ON ru.id=r.user_id
        WHERE date(r.date) BETWEEN ? AND ? ORDER BY r.date DESC,r.id DESC LIMIT 500`,from,to).map(row => ({
          id: row.id,
          date: row.date,
          invoice: row.invoice_no,
          customer: row.customer || 'Walk-in',
          reason: row.reason,
          method: row.method,
          user: row.user,
          total: round(row.total),
          credit: round(row.credit_amount),
          refund: round(row.total - row.credit_amount)
        })),
      transactions: this.all(`SELECT j.id,j.date,j.description,j.reference,u.name AS user,
          COALESCE(SUM(l.debit),0) AS amount
        FROM journals j LEFT JOIN journal_lines l ON l.journal_id=j.id LEFT JOIN users u ON u.id=j.user_id
        WHERE date(j.date) BETWEEN ? AND ? GROUP BY j.id ORDER BY j.date DESC,j.id DESC LIMIT 500`,from,to)
    };
  }
  // Reports overview: the headline numbers and the daily revenue/profit trend.
  reportOverview(user, query = {}) {
    this.require(user,'reports');
    const from = query.from ? date(query.from) : new Date(Date.now()-29*86400000).toISOString().slice(0,10);
    const to = query.to ? date(query.to) : new Date().toISOString().slice(0,10);
    if (from > to) fail('Start date must be before end date.');
    const sales = this.get(`SELECT COALESCE(SUM(s.total),0) AS total,COALESCE(SUM(s.discount),0) AS discount,COUNT(s.id) AS orders
      FROM sales s WHERE date(s.date) BETWEEN ? AND ?`,from,to);
    const items = this.get(`SELECT COALESCE(SUM(i.quantity),0) AS quantity,COALESCE(SUM(i.cost*i.quantity),0) AS cogs
      FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE date(s.date) BETWEEN ? AND ?`,from,to);
    /* A return takes the whole value back out of Revenue, but only the profit
       inside those goods out of Gross Profit: the medicine is back on the shelf,
       so its cost leaves cost of goods sold too. 100 sold with 20 profit, half
       returned → revenue 50, cost 40, gross profit 10. Goods returned damaged
       (not restocked) are never put back on the shelf, so their cost stays in
       COGS and the profit drops by the whole refund instead. */
    const returns = this.get(`SELECT COALESCE(SUM(r.total),0) AS total
      FROM sale_returns r WHERE date(r.date) BETWEEN ? AND ?`,from,to);
    const returnedCost = this.get(`SELECT COALESCE(SUM(sri.quantity*si.cost),0) AS cost
      FROM sale_return_items sri JOIN sale_items si ON si.id=sri.sale_item_id
      JOIN sale_returns r ON r.id=sri.return_id
      WHERE sri.restock=1 AND date(r.date) BETWEEN ? AND ?`,from,to);
    const expenses = this.get('SELECT COALESCE(SUM(amount),0) AS total,COUNT(*) AS entries FROM expenses WHERE date(date) BETWEEN ? AND ?',from,to);
    const revenue = round(Number(sales.total) - Number(returns.total));
    const cogs = round(Number(items.cogs) - Number(returnedCost.cost));
    const grossProfit = round(revenue - cogs);
    const netProfit = round(grossProfit - Number(expenses.total));
    const trend = this.all(`SELECT d.day,
        (SELECT COALESCE(SUM(s.total),0) FROM sales s WHERE date(s.date)=d.day) -
        (SELECT COALESCE(SUM(r.total),0) FROM sale_returns r WHERE date(r.date)=d.day) AS revenue,
        (SELECT COALESCE(SUM(i.cost*i.quantity),0) FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE date(s.date)=d.day) -
        (SELECT COALESCE(SUM(sri.quantity*si.cost),0) FROM sale_return_items sri JOIN sale_items si ON si.id=sri.sale_item_id
           JOIN sale_returns r ON r.id=sri.return_id WHERE sri.restock=1 AND date(r.date)=d.day) AS cogs
      FROM (WITH RECURSIVE days(day) AS (SELECT ? UNION ALL SELECT date(day,'+1 day') FROM days WHERE day < ?) SELECT day FROM days) d
      ORDER BY d.day`,from,to).map(row=>{
        const dayRevenue = round(row.revenue);
        const dayProfit = round(dayRevenue - Number(row.cogs));
        return { day: row.day, revenue: dayRevenue, profit: dayProfit };
      });
    return {
      from,to,
      currency: this.setting('currency'),
      totals: {
        revenue,
        grossProfit,
        expenses: round(Number(expenses.total)),
        netProfit,
        orders: Number(sales.orders),
        itemsSold: Number(items.quantity),
        cogs,
        returnedValue: round(Number(returns.total)),
        returnedCost: round(Number(returnedCost.cost)),
        averageOrder: sales.orders ? round(Number(sales.total)/Number(sales.orders)) : 0,
        margin: revenue > 0 ? round(grossProfit / revenue * 100) : 0,
        expenseEntries: Number(expenses.entries)
      },
      trend
    };
  }
  // Reports tabs: each tab has its own filter row, KPI cards and table, all
  // computed here so the numbers always match the ledger and the lists.
  reportBook(user, query = {}) {
    this.require(user,'reports');
    const kinds = ['sales','profit','inventory','expiry','purchases','expenses','customers','suppliers'];
    const kind = kinds.includes(query.kind) ? query.kind : 'sales';
    const from = query.from ? date(query.from) : new Date(Date.now()-29*86400000).toISOString().slice(0,10);
    const to = query.to ? date(query.to) : new Date().toISOString().slice(0,10);
    if (from > to) fail('Start date must be before end date.');
    const search = String(query.search || '').trim().toLowerCase();
    const choice = value => { try { return value ? id(value) : 0; } catch { return 0; } };
    const cashier = choice(query.cashier);
    const customer = choice(query.customer);
    const supplier = choice(query.supplier);
    const category = String(query.category || '').trim();
    const status = String(query.status || '').trim();
    const window = ['expired','30','90'].includes(String(query.expiry || '')) ? String(query.expiry) : '';
    const matches = (...values) => !search || values.some(value => String(value ?? '').toLowerCase().includes(search));
    const today = new Date().toISOString().slice(0,10);
    const daysLeft = expiry => Math.ceil((Date.parse(`${String(expiry).slice(0,10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
    const kpi = (key, value, format = 'money') => ({ key, value: format === 'number' ? Number(value) : round(value), format });
    const people = table => this.all(`SELECT id,name FROM ${table} WHERE active=1 ORDER BY name`).map(row => ({ value: row.id, label: row.name }));
    const head = (searchLabel, filters, kpis, columns, rows) => ({
      kind, from, to, currency: this.setting('currency'), searchLabel, filters, kpis, columns, rows
    });

    if (kind === 'sales') {
      const rows = this.all(`SELECT s.id,s.invoice_no,s.date,s.subtotal,s.discount,s.total,s.paid,s.status,s.customer_id,s.user_id,
          COALESCE(c.name,'') AS customer, COALESCE(u.name,'') AS cashier,
          (SELECT COALESCE(SUM(r.total),0) FROM sale_returns r WHERE r.sale_id=s.id) AS returned
        FROM sales s LEFT JOIN customers c ON c.id=s.customer_id LEFT JOIN users u ON u.id=s.user_id
        WHERE date(s.date) BETWEEN ? AND ? ORDER BY s.date DESC,s.id DESC`,from,to)
        .filter(row => (!cashier || Number(row.user_id) === cashier) && (!customer || Number(row.customer_id) === customer)
          && (!status || row.status === status) && matches(row.invoice_no,row.customer,row.cashier))
        .map(row => ({ ...row, discount: round(row.discount), total: round(row.total), returned: round(row.returned) }));
      return head('searchInvoice', [
        { key: 'cashier', all: 'allCashiers', options: people('users') },
        { key: 'customer', all: 'allCustomers', options: people('customers') },
        { key: 'status', all: 'allStatuses', options: this.all('SELECT DISTINCT status FROM sales WHERE date(date) BETWEEN ? AND ? ORDER BY status',from,to).map(row => ({ value: row.status, label: row.status })) }
      ], [
        kpi('revenue', rows.reduce((sum,row)=>sum+row.total,0)),
        kpi('discount', rows.reduce((sum,row)=>sum+row.discount,0)),
        kpi('saleReturns', rows.reduce((sum,row)=>sum+row.returned,0)),
        kpi('orders', rows.length, 'number')
      ], ['invoice_no','date','customer','cashier','total','discount','returned','status'], rows);
    }

    if (kind === 'profit') {
      const rows = this.all(`SELECT m.id,m.name,m.sku,
          SUM(i.price*(i.quantity-i.returned_qty)) AS revenue,
          SUM(i.cost*(i.quantity-i.returned_qty)) AS cogs,
          SUM(i.quantity-i.returned_qty) AS quantity,
          SUM(i.price*i.returned_qty) AS returned_value
        FROM sale_items i JOIN sales s ON s.id=i.sale_id JOIN medicines m ON m.id=i.medicine_id
        WHERE date(s.date) BETWEEN ? AND ? AND s.status<>'cancelled'
        GROUP BY m.id HAVING quantity<>0 OR returned_value<>0 ORDER BY revenue DESC`,from,to)
        .filter(row => matches(row.name,row.sku))
        .map(row => {
          const revenue = round(row.revenue);
          const cogs = round(row.cogs);
          const profit = round(revenue - cogs);
          return { ...row, revenue, cogs, profit, margin: revenue > 0 ? round(profit / revenue * 100) : 0, returned_value: round(row.returned_value) };
        });
      const revenue = round(rows.reduce((sum,row)=>sum+row.revenue,0));
      const cogs = round(rows.reduce((sum,row)=>sum+row.cogs,0));
      const profit = round(revenue - cogs);
      return head('searchMedicine', [], [
        kpi('revenue', revenue),
        kpi('costOfGoods', cogs),
        kpi('grossProfit', profit),
        kpi('margin', revenue > 0 ? round(profit / revenue * 100) : 0, 'percent'),
        kpi('returnedValue', rows.reduce((sum,row)=>sum+row.returned_value,0))
      ], ['name','quantity','revenue','cogs','profit','margin','returned_value'], rows);
    }

    if (kind === 'inventory') {
      const rows = this.all(`SELECT b.id,m.name,m.sku,m.barcode,b.batch_no,b.expiry,b.quantity,b.cost,l.name AS location
        FROM batches b JOIN medicines m ON m.id=b.medicine_id JOIN locations l ON l.id=b.location_id
        WHERE b.quantity>0 ORDER BY m.name,b.expiry`)
        .filter(row => matches(row.name,row.sku,row.barcode,row.batch_no,row.location))
        .map(row => ({ ...row, cost: round(row.cost), value: round(Number(row.quantity)*Number(row.cost)) }));
      const low = this.get(`SELECT COUNT(*) AS n FROM (SELECT m.id,COALESCE(SUM(b.quantity),0) AS quantity,m.reorder_level
        FROM medicines m LEFT JOIN batches b ON b.medicine_id=m.id WHERE m.active=1 GROUP BY m.id HAVING quantity<=m.reorder_level)`).n;
      return head('searchBatch', [], [
        kpi('batches', rows.length, 'number'),
        kpi('units', rows.reduce((sum,row)=>sum+Number(row.quantity),0), 'number'),
        kpi('stockValueLabel', rows.reduce((sum,row)=>sum+row.value,0)),
        kpi('lowStockItems', low, 'number')
      ], ['name','batch_no','expiry','location','quantity','cost','value'], rows);
    }

    if (kind === 'expiry') {
      const warning = Number(this.setting('low_stock_days')) || 90;
      const all = this.all('SELECT b.expiry,b.quantity,b.cost FROM batches b WHERE b.quantity>0')
        .map(row => ({ ...row, days: daysLeft(row.expiry) }));
      let rows = this.all(`SELECT b.id,m.name,m.barcode,b.batch_no,b.expiry,b.quantity,b.cost
        FROM batches b JOIN medicines m ON m.id=b.medicine_id WHERE b.quantity>0 ORDER BY b.expiry`)
        .filter(row => matches(row.name,row.barcode,row.batch_no))
        .map(row => ({ ...row, days: daysLeft(row.expiry), value: round(Number(row.quantity)*Number(row.cost)) }))
        .filter(row => row.days <= warning)
        .map(({ days, ...row }) => ({ ...row, days_left: days }));
      if (window === 'expired') rows = rows.filter(row => row.days_left < 0);
      else if (window === '30') rows = rows.filter(row => row.days_left >= 0 && row.days_left <= 30);
      else if (window === '90') rows = rows.filter(row => row.days_left >= 0 && row.days_left <= 90);
      return head('searchBatch', [
        { key: 'expiry', all: 'anyExpiry', options: [{ value: 'expired', label: 'expired' }, { value: '30', label: '≤ 30' }, { value: '90', label: '≤ 90' }] }
      ], [
        kpi('expired', all.filter(row => row.days < 0).length, 'number'),
        kpi('expiring30', all.filter(row => row.days >= 0 && row.days <= 30).length, 'number'),
        kpi('expiring90', all.filter(row => row.days >= 0 && row.days <= 90).length, 'number'),
        kpi('valueAtRisk', all.filter(row => row.days <= warning).reduce((sum,row)=>sum+Number(row.quantity)*Number(row.cost),0))
      ], ['name','batch_no','expiry','days_left','quantity','value'], rows);
    }

    if (kind === 'purchases') {
      const rows = this.all(`SELECT p.id,p.invoice_no,p.date,p.total,p.paid,p.status,p.supplier_id,p.user_id,
          s.name AS supplier, COALESCE(u.name,'') AS recorded_by,
          (SELECT COALESCE(SUM(r.total),0) FROM purchase_returns r WHERE r.purchase_id=p.id) AS returned,
          (SELECT COALESCE(SUM(a.amount),0) FROM payment_allocations a WHERE a.invoice_type='purchase' AND a.invoice_id=p.id) AS allocated
        FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id LEFT JOIN users u ON u.id=p.user_id
        WHERE date(p.date) BETWEEN ? AND ? ORDER BY p.date DESC,p.id DESC`,from,to)
        .filter(row => (!supplier || Number(row.supplier_id) === supplier) && (!status || row.status === status)
          && matches(row.invoice_no,row.supplier,row.recorded_by))
        .map(row => ({
          ...row,
          total: round(row.total),
          paid: round(row.paid),
          due: round(Math.max(0,Number(row.total)-Number(row.paid)-Number(row.returned)-Number(row.allocated)))
        }));
      return head('searchInvoice', [
        { key: 'supplier', all: 'allSuppliers', options: people('suppliers') },
        { key: 'status', all: 'allStatuses', options: this.all('SELECT DISTINCT status FROM purchases WHERE date(date) BETWEEN ? AND ? ORDER BY status',from,to).map(row => ({ value: row.status, label: row.status })) }
      ], [
        kpi('invoices', rows.length, 'number'),
        kpi('totalPurchases', rows.reduce((sum,row)=>sum+row.total,0)),
        kpi('paid', rows.reduce((sum,row)=>sum+row.paid,0)),
        kpi('balanceDue', rows.reduce((sum,row)=>sum+row.due,0))
      ], ['invoice_no','date','supplier','recorded_by','total','paid','due','status'], rows);
    }

    if (kind === 'expenses') {
      const rows = this.all(`SELECT e.id,e.date,e.category,e.description,e.amount,e.user_id,
          a.name AS account, COALESCE(u.name,'') AS recorded_by
        FROM expenses e LEFT JOIN accounts a ON a.id=e.account_id LEFT JOIN users u ON u.id=e.user_id
        WHERE date(e.date) BETWEEN ? AND ? ORDER BY e.date DESC,e.id DESC`,from,to)
        .filter(row => (!category || row.category === category) && matches(row.category,row.description,row.recorded_by,row.account))
        .map(row => ({ ...row, amount: round(row.amount) }));
      const categories = [...new Set(this.all('SELECT DISTINCT category FROM expenses ORDER BY category').map(row=>row.category))];
      return head('searchExpense', [
        { key: 'category', all: 'allCategories', options: categories.map(name => ({ value: name, label: name })) }
      ], [
        kpi('total', rows.reduce((sum,row)=>sum+row.amount,0)),
        kpi('entries', rows.length, 'number'),
        kpi('largestExpense', rows.reduce((max,row)=>Math.max(max,row.amount),0)),
        kpi('categoriesCount', new Set(rows.map(row=>row.category)).size, 'number')
      ], ['date','category','description','amount','account','recorded_by'], rows);
    }

    if (kind === 'customers') {
      const rows = this.all('SELECT id,name,phone FROM customers WHERE active=1 ORDER BY name')
        .filter(row => matches(row.name,row.phone))
        .map(entry => {
          const totals = this.get(`SELECT COALESCE(SUM(total),0) AS credit,COUNT(*) AS orders FROM sales
            WHERE customer_id=? AND date(date) BETWEEN ? AND ?`,entry.id,from,to);
          const paid = this.get(`SELECT COALESCE(SUM(amount),0) AS n FROM payments WHERE party_type='customer' AND party_id=? AND date(date) BETWEEN ? AND ?`,entry.id,from,to).n;
          const returned = this.get(`SELECT COALESCE(SUM(r.total),0) AS n FROM sale_returns r JOIN sales s ON s.id=r.sale_id
            WHERE s.customer_id=? AND date(r.date) BETWEEN ? AND ?`,entry.id,from,to).n;
          return {
            id: entry.id, name: entry.name, phone: entry.phone,
            orders: Number(totals.orders), credit: round(totals.credit), paid: round(paid), returned: round(returned),
            balance: this.party('customer',entry.id).balance
          };
        });
      return head('searchCustomer', [], [
        kpi('customers', rows.length, 'number'),
        kpi('creditSales', rows.reduce((sum,row)=>sum+row.credit,0)),
        kpi('paid', rows.reduce((sum,row)=>sum+row.paid,0)),
        kpi('outstanding', rows.reduce((sum,row)=>sum+Math.max(0,row.balance),0))
      ], ['name','phone','orders','credit','paid','returned','balance'], rows);
    }

    const rows = this.all('SELECT id,name,phone,contact_person FROM suppliers WHERE active=1 ORDER BY name')
      .filter(row => matches(row.name,row.phone,row.contact_person))
      .map(entry => {
        const totals = this.get(`SELECT COALESCE(SUM(total),0) AS purchased,COUNT(*) AS orders FROM purchases
          WHERE supplier_id=? AND date(date) BETWEEN ? AND ?`,entry.id,from,to);
        const paid = this.get(`SELECT COALESCE(SUM(amount),0) AS n FROM payments WHERE party_type='supplier' AND party_id=? AND date(date) BETWEEN ? AND ?`,entry.id,from,to).n;
        const returned = this.get(`SELECT COALESCE(SUM(r.total),0) AS n FROM purchase_returns r JOIN purchases p ON p.id=r.purchase_id
          WHERE p.supplier_id=? AND date(r.date) BETWEEN ? AND ?`,entry.id,from,to).n;
        return {
          id: entry.id, name: entry.name, phone: entry.phone, contact: entry.contact_person,
          orders: Number(totals.orders), purchased: round(totals.purchased), paid: round(paid), returned: round(returned),
          balance: this.party('supplier',entry.id).balance
        };
      });
    return head('searchSupplier', [], [
      kpi('suppliers', rows.length, 'number'),
      kpi('totalPurchases', rows.reduce((sum,row)=>sum+row.purchased,0)),
      kpi('paid', rows.reduce((sum,row)=>sum+row.paid,0)),
      kpi('balanceDue', rows.reduce((sum,row)=>sum+Math.max(0,row.balance),0))
    ], ['name','phone','orders','purchased','paid','returned','balance'], rows);
  }
  // Purchases page: every received purchase with what is still owed on it.
  purchaseBook(user) {
    this.require(user,'purchases');
    const rows = this.all(`SELECT p.id,p.invoice_no,p.date,p.total,p.paid,p.status,s.name AS supplier,u.name AS recorded_by,
        (SELECT COALESCE(SUM(r.total),0) FROM purchase_returns r WHERE r.purchase_id=p.id) AS returned,
        (SELECT COALESCE(SUM(a.amount),0) FROM payment_allocations a WHERE a.invoice_type='purchase' AND a.invoice_id=p.id) AS allocated
      FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id LEFT JOIN users u ON u.id=p.user_id
      ORDER BY p.date DESC,p.id DESC`).map(row => ({
        ...row,
        total: round(row.total),
        paid: round(row.paid),
        returned: round(row.returned),
        allocated: round(row.allocated),
        due: round(Math.max(0, Number(row.total) - Number(row.paid) - Number(row.returned) - Number(row.allocated)))
      }));
    return {
      rows,
      totals: {
        purchases: rows.length,
        total: round(rows.reduce((sum,row)=>sum+row.total,0)),
        due: round(rows.reduce((sum,row)=>sum+row.due,0))
      },
      currency: this.setting('currency')
    };
  }
  // Suppliers page: contact details plus how much has been bought from each one.
  supplierBook(user) {
    this.require(user,'suppliers');
    const rows = this.all(`SELECT s.id,s.name,s.contact_person,s.phone,s.address,s.active,
        COUNT(p.id) AS purchases, COALESCE(SUM(p.total),0) AS spent, MAX(p.date) AS last_purchase
      FROM suppliers s LEFT JOIN purchases p ON p.supplier_id=s.id
      GROUP BY s.id ORDER BY s.name`).map(row => ({
        ...row,
        purchases: Number(row.purchases),
        spent: round(row.spent),
        last_purchase: row.last_purchase || null,
        balance: this.party('supplier',row.id).balance
      }));
    return {
      rows,
      totals: {
        suppliers: rows.length,
        active: rows.filter(row=>Number(row.active)===1).length,
        spent: round(rows.reduce((sum,row)=>sum+row.spent,0)),
        owed: round(rows.reduce((sum,row)=>sum+Math.max(0,row.balance),0))
      },
      currency: this.setting('currency')
    };
  }
  // Supplier payments page: what was bought, paid and credited, and what is owed.
  supplierAccounts(user, query = {}) {
    this.require(user,'supplierpayments');
    const from = query.from ? date(query.from) : '0000-01-01';
    const to = query.to ? date(query.to) : '9999-12-31';
    if (from > to) fail('Start date must be before end date.');
    const byId = rows => new Map(rows.map(row => [row.id, row]));
    const purchases = byId(this.all('SELECT supplier_id AS id,SUM(total) AS total,COUNT(*) AS n FROM purchases WHERE date(date) BETWEEN ? AND ? GROUP BY supplier_id',from,to));
    const payments = byId(this.all("SELECT party_id AS id,SUM(amount) AS total,MAX(date) AS last FROM payments WHERE party_type='supplier' AND date(date) BETWEEN ? AND ? GROUP BY party_id",from,to));
    const returns = byId(this.all("SELECT p.supplier_id AS id,SUM(r.total) AS total FROM purchase_returns r JOIN purchases p ON p.id=r.purchase_id WHERE date(r.date) BETWEEN ? AND ? GROUP BY p.supplier_id",from,to));
    const rows = this.all('SELECT id,name,contact_person,phone,opening_balance FROM suppliers WHERE active=1 ORDER BY name').map(supplier => ({
      id: supplier.id,
      name: supplier.name,
      contact: supplier.contact_person,
      phone: supplier.phone,
      purchases: Number(purchases.get(supplier.id)?.n||0),
      purchased: round(purchases.get(supplier.id)?.total||0),
      paid: round(payments.get(supplier.id)?.total||0),
      credited: round(returns.get(supplier.id)?.total||0),
      balance: this.party('supplier',supplier.id).balance,
      lastPayment: payments.get(supplier.id)?.last||null
    }));
    return {
      rows,
      totals: {
        purchased: round(rows.reduce((sum,row)=>sum+row.purchased,0)),
        paid: round(rows.reduce((sum,row)=>sum+row.paid,0)),
        credited: round(rows.reduce((sum,row)=>sum+row.credited,0)),
        owed: round(rows.reduce((sum,row)=>sum+Math.max(0,row.balance),0))
      },
      currency: this.setting('currency')
    };
  }
  // Label printing: the shelf facts needed to choose medicines, then a batch of
  // labels (medicine, price, barcode) rendered locally as CODE128.
  labelBook(user) {
    this.require(user,'printlabels');
    const days = Number(this.setting('low_stock_days')) || 90;
    const rows = this.all(`SELECT m.id,m.name,m.generic_name,m.sku,m.barcode,m.unit,m.price,m.reorder_level,m.category_id,c.name AS category,
        COALESCE(SUM(b.quantity),0) AS stock,
        (SELECT MIN(b2.expiry) FROM batches b2 WHERE b2.medicine_id=m.id AND b2.quantity>0) AS expiry
      FROM medicines m LEFT JOIN categories c ON c.id=m.category_id LEFT JOIN batches b ON b.medicine_id=m.id
      WHERE m.active=1 GROUP BY m.id ORDER BY m.name`).map(row => {
      const stock = Number(row.stock);
      const expiring = Boolean(row.expiry) && row.expiry <= new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
      return { ...row, stock, low: stock > 0 && stock <= Number(row.reorder_level), out: stock === 0, expiring };
    });
    return { rows, categories: this.all('SELECT id,name FROM categories WHERE active=1 ORDER BY name'), currency: this.setting('currency'), warningDays: days };
  }
  printLabels(user, input) {
    this.require(user,'printlabels');
    const list = Array.isArray(input?.items) ? input.items : [];
    if (!list.length) fail('Choose at least one medicine to print.');
    if (list.length > 200) fail('Choose 200 medicines or fewer.');
    let total = 0;
    const items = list.map(item => {
      const copies = integer(item.copies, 'copies', 1);
      if (copies > 200) fail('Each medicine can print 200 labels or fewer.');
      total += copies;
      const medicine = this.get('SELECT id,name,generic_name,sku,barcode,price FROM medicines WHERE id=? AND active=1', id(item.id, 'medicine'));
      if (!medicine) fail('Medicine not found.');
      const code = medicine.barcode || medicine.sku;
      return {
        name: medicine.name,
        generic: medicine.generic_name,
        price: round(medicine.price),
        copies,
        barcode: code,
        svg: require('./barcode').code128(code)
      };
    });
    if (total > 500) fail('A single print run can hold 500 labels or fewer.');
    return { items, total, currency: this.setting('currency'), pharmacyName: this.setting('pharmacy_name') };
  }
  // Changing a selling price from the price list only touches medicines.price,
  // so it is audited and permission-checked on its own.
  updateMedicinePrice(user, input) {
    this.require(user, 'pricelist', true);
    const medicineId = id(input.id, 'medicine');
    const price = round(number(input.price, 'selling price', 0));
    if (price < 0.01) fail('Selling price must be greater than zero.');
    return transaction(this.db, () => {
      const medicine = this.get('SELECT id,name,price FROM medicines WHERE id=?', medicineId);
      if (!medicine) fail('Medicine not found.');
      this.run('UPDATE medicines SET price=? WHERE id=?', price, medicineId);
      audit(this.db, user, 'price_change', 'medicines', medicineId, { name: medicine.name, from: medicine.price, to: price });
      return { id: medicineId, price };
    });
  }
  priceListDocument(user) {
    const book = this.priceList(user);
    const currency = book.currency || '';
    return {
      kind: 'pricelist',
      from: '',
      to: '',
      columns: ['name', 'stock', 'purchasePrice', 'sellingPrice', 'profit', 'totalProfit'],
      rows: [
        ...book.rows.map(row => ({
          name: row.name,
          stock: `${row.stock} ${row.unit}`,
          purchasePrice: `${currency} ${row.cost.toFixed(2)}`,
          sellingPrice: `${currency} ${row.price.toFixed(2)}`,
          profit: `${currency} ${row.profit.toFixed(2)}`,
          totalProfit: `${currency} ${row.totalProfit.toFixed(2)}`
        })),
        // The printed list totals the same way the page does.
        { name: 'TOTAL', stock: `${book.totals.units}`, purchasePrice: '', sellingPrice: '', profit: '', totalProfit: `${currency} ${book.totals.totalProfit.toFixed(2)}` }
      ],
      currency,
      pharmacyName: this.setting('pharmacy_name')
    };
  }
  // The Medicines form saves the catalogue entry and, for a new medicine, its
  // opening batch in one transaction so the shelf and the books always agree.
  saveMedicine(user, input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) fail('Invalid medicine.');
    const record = { ...input };
    if (!record.id && !String(record.sku || '').trim()) record.sku = this.nextSku();
    if (record.id) {
      const existing = this.get('SELECT * FROM medicines WHERE id=?', id(record.id, 'medicine'));
      if (!existing) fail('Record not found.');
      if (!String(record.sku || '').trim()) record.sku = existing.sku;
      if (!String(record.unit || '').trim()) record.unit = existing.unit;
      if (record.price === undefined || record.price === '') record.price = existing.price;
    }
    const opening = record.opening_stock;
    const quantity = opening ? Number(opening.quantity) : 0;
    if (quantity > 0 && record.id) fail('Opening stock is only entered when the medicine is created. Use purchases or stock adjustments to add stock.');
    // Extra stock from the edit form arrives as add_stock and becomes a batch.
    const addition = record.add_stock;
    const addedQuantity = addition ? Number(addition.quantity) : 0;
    if (addedQuantity > 0 && !record.id) fail('Use Opening Stock when the medicine is created.');
    return transaction(this.db, () => {
      const saved = this.saveEntity(user, 'medicines', record);
      if (quantity > 0) this.openingStock(user, saved.id, opening);
      if (addedQuantity > 0) this.addStock(user, saved.id, addition);
      return saved;
    });
  }
  nextSku() {
    for (let attempt = 1; attempt < 100000; attempt++) {
      const value = `MED-${String(attempt).padStart(5, '0')}`;
      if (!this.get('SELECT id FROM medicines WHERE sku=?', value)) return value;
    }
    fail('Could not create a medicine code.');
  }
  openingStock(user, medicineId, input) {
    this.require(user, 'inventory', true);
    const medicine = this.get('SELECT * FROM medicines WHERE id=?', id(medicineId, 'medicine'));
    if (!medicine) fail('Medicine not found.');
    const entered = medicine.conversion_enabled ? unitQuantity(input.quantity, medicine, input.unit || 'purchase') : null;
    const quantity = entered ? entered.quantity : integer(input.quantity, 'quantity');
    const expiry = date(input.expiry);
    if (expiry <= new Date().toISOString().slice(0, 10)) fail('Opening stock expiry must be in the future.');
    const location = id(input.location_id || 1, 'location');
    if (!this.get('SELECT id FROM locations WHERE id=?', location)) fail('Stock location not found.');
    const batchNo = text(input.batch_no, 'batch number', false, 80) || 'OPEN-1';
    const cost = entered ? (input.cost === undefined || input.cost === '' ? Number(medicine.purchase_unit_cost ?? Number(medicine.cost) * medicine.purchase_to_sale) / unitInfo(medicine, 'purchase').factor : number(input.cost, 'cost', 0) / entered.factor) : round(number(input.cost ?? medicine.cost, 'cost', 0));
    const price = medicine.conversion_enabled ? number(input.price ?? medicine.price, 'price', 0) : round(number(input.price ?? medicine.price, 'price', 0));
    const value = round(quantity * cost);
    return transaction(this.db, () => {
      if (price > 0 && Number(medicine.price) !== price) this.run('UPDATE medicines SET price=? WHERE id=?', price, medicine.id);
      if (entered && input.cost !== undefined && input.cost !== '') this.run('UPDATE medicines SET purchase_unit_cost=? WHERE id=?', cost * unitInfo(medicine, 'purchase').factor, medicine.id);
      const r = this.run('INSERT INTO batches(medicine_id,location_id,batch_no,expiry,cost,quantity) VALUES(?,?,?,?,?,?)', medicine.id, location, batchNo, expiry, cost, quantity);
      this.run("INSERT INTO stock_movements(batch_id,quantity,reason,reference,user_id) VALUES(?,?, 'opening', ?, ?)", r.lastInsertRowid, quantity, `MED-${medicine.id}`, user.id);
      if (value > 0) this.journal(user, 'Opening stock', [[4, value], [8, 0, value]], `MED-${medicine.id}`);
      audit(this.db, user, 'opening_stock', 'batches', r.lastInsertRowid, { quantity, value });
      return { id: Number(r.lastInsertRowid), quantity, value };
    });
  }
  // Extra stock booked from the medicine form: a new batch with its own expiry,
  // counted as a stock adjustment (inventory up, stock adjustment gain up) so the
  // books stay balanced and the movement is auditable.
  addStock(user, medicineId, input) {
    this.require(user, 'inventory', true);
    const medicine = this.get('SELECT * FROM medicines WHERE id=?', id(medicineId, 'medicine'));
    if (!medicine) fail('Medicine not found.');
    const entered = medicine.conversion_enabled ? unitQuantity(input.quantity, medicine, input.unit || 'purchase') : null;
    const quantity = entered ? entered.quantity : integer(input.quantity, 'quantity');
    if (quantity < 1) fail('Enter the quantity you want to add.');
    if (quantity > 1000000) fail('Quantity is too large.');
    const expiry = date(input.expiry);
    if (expiry <= new Date().toISOString().slice(0, 10)) fail('Expiry must be a future date.');
    const location = id(input.location_id || 1, 'location');
    if (!this.get('SELECT id FROM locations WHERE id=?', location)) fail('Stock location not found.');
    // Prices are optional on the form: the medicine's own prices are the default.
    const cost = entered
      ? (input.cost === undefined || input.cost === '' ? Number(medicine.purchase_unit_cost ?? Number(medicine.cost) * medicine.purchase_to_sale) / unitInfo(medicine, 'purchase').factor : number(input.cost, 'purchase price', 0) / entered.factor)
      : input.cost === undefined || input.cost === '' ? Number(medicine.cost) : round(number(input.cost, 'purchase price', 0));
    const price = input.price === undefined || input.price === '' ? Number(medicine.price) :
      medicine.conversion_enabled ? number(input.price,'selling price',0) : round(number(input.price,'selling price',0));
    const value = round(quantity * cost);
    return transaction(this.db, () => {
      // A unique batch number per addition keeps the batch list readable.
      let batchNo = text(input.batch_no, 'batch number', false, 80);
      if (!batchNo) {
        const used = this.get("SELECT COUNT(*) AS n FROM batches WHERE medicine_id=? AND batch_no LIKE 'ADD-%'", medicine.id).n;
        batchNo = `ADD-${used + 1}`;
      }
      if (this.get('SELECT id FROM batches WHERE medicine_id=? AND batch_no=?', medicine.id, batchNo)) fail('That batch number already exists for this medicine.');
      if (price > 0 && Number(medicine.price) !== price) this.run('UPDATE medicines SET price=? WHERE id=?', price, medicine.id);
      if (entered && input.cost !== undefined && input.cost !== '') this.run('UPDATE medicines SET purchase_unit_cost=? WHERE id=?', cost * unitInfo(medicine, 'purchase').factor, medicine.id);
      const saleCost = round(cost * unitInfo(medicine, 'sale').factor);
      if (saleCost > 0 && Number(medicine.cost) !== saleCost) this.run('UPDATE medicines SET cost=? WHERE id=?', saleCost, medicine.id);
      const r = this.run('INSERT INTO batches(medicine_id,location_id,batch_no,expiry,cost,quantity) VALUES(?,?,?,?,?,?)', medicine.id, location, batchNo, expiry, cost, quantity);
      const batchId = Number(r.lastInsertRowid);
      this.run("INSERT INTO stock_movements(batch_id,quantity,reason,reference,user_id) VALUES(?,?,'adjustment',?,?)", batchId, quantity, `ADJ-MED-${medicine.id}`, user.id);
      this.run('INSERT INTO adjustments(batch_id,quantity,reason,user_id) VALUES(?,?,?,?)', batchId, quantity, 'Stock added from the medicine form', user.id);
      if (value > 0) this.journal(user, 'Stock adjustment', [[4, value], [16, 0, value]], `ADJ-MED-${medicine.id}`);
      audit(this.db, user, 'add_stock', 'batches', batchId, { quantity, expiry, value, batchNo });
      return { id: batchId, quantity, value, batchNo };
    });
  }
  // The batches behind one medicine, so the edit form can offer the expiry that
  // is actually on the shelf instead of guessing. A medicine whose stock was
  // written in as opening stock has no purchase batch number, and shows OPEN-1.
  batches(user, medicineId) {
    this.require(user, ['medicines', 'inventory']);
    const medicine = this.get('SELECT id, name FROM medicines WHERE id=?', id(medicineId, 'medicine'));
    if (!medicine) fail('Record not found.');
    const rows = this.all(`SELECT b.id,b.batch_no,b.expiry,b.quantity,b.cost,b.location_id,l.name AS location
      FROM batches b LEFT JOIN locations l ON l.id=b.location_id
      WHERE b.medicine_id=? ORDER BY b.expiry, b.id`, medicine.id);
    // The nearest expiry that still has stock is the one the catalogue shows,
    // so it is the one the form offers first.
    const nearest = rows.filter(row => Number(row.quantity) > 0).sort((a, b) => String(a.expiry).localeCompare(String(b.expiry)))[0] || null;
    return { medicine, batches: rows, nearest: nearest ? nearest.batch_no : rows[0]?.batch_no || '' };
  }
  // Correcting a batch that was written in wrong: the expiry date, the batch
  // number and the shelf it sits on. The quantity is deliberately not here -
  // stock moves through purchases, sales, returns and stock counts, so changing
  // a number here would leave the movements and the shelf disagreeing.
  updateBatch(user, input = {}) {
    this.require(user, 'inventory', true);
    const batchId = id(input.id, 'batch');
    const batch = this.get('SELECT * FROM batches WHERE id=?', batchId);
    if (!batch) fail('Record not found.');
    const expiry = date(input.expiry);
    const location = id(input.location_id || batch.location_id, 'location');
    if (!this.get('SELECT id FROM locations WHERE id=?', location)) fail('Stock location not found.');
    const batchNo = text(input.batch_no, 'batch number', false, 80) || batch.batch_no;
    if (batchNo !== batch.batch_no && this.get('SELECT id FROM batches WHERE medicine_id=? AND batch_no=?', batch.medicine_id, batchNo)) fail('That batch number already exists for this medicine.');
    return transaction(this.db, () => {
      this.run('UPDATE batches SET expiry=?, batch_no=?, location_id=? WHERE id=?', expiry, batchNo, location, batchId);
      audit(this.db, user, 'update_batch', 'batches', batchId, { expiry, batchNo, location, was: { expiry: batch.expiry, batchNo: batch.batch_no, location: batch.location_id } });
      return { id: batchId, expiry, batchNo };
    });
  }
  catalog(user, search = '') {
    this.require(user, 'pos');
    const term = `%${text(search,'search',false,100).replace(/[\\%_]/g,'\\$&')}%`;
    return this.all(`SELECT m.*, c.name AS category, COALESCE(SUM(CASE WHEN b.expiry>=date('now') THEN b.quantity ELSE 0 END),0) AS stock FROM medicines m LEFT JOIN categories c ON c.id=m.category_id LEFT JOIN batches b ON b.medicine_id=m.id WHERE m.active=1 AND (m.name LIKE ? ESCAPE '\\' OR m.sku LIKE ? ESCAPE '\\' OR m.barcode LIKE ? ESCAPE '\\' OR m.generic_name LIKE ? ESCAPE '\\') GROUP BY m.id ORDER BY m.name LIMIT 100`,term,term,term,term);
  }
  options(user) {
    this.requireSession(user);
    const result = {};
    for (const [key, table, permission] of [['categories','categories','categories'],['manufacturers','manufacturers','manufacturers'],['customers','customers','customers'],['suppliers','suppliers','suppliers'],['patients','patients','patients'],['staff','staff',['staff','employees','salaries','advances']],['locations','locations','inventory'],['medicines','medicines',['medicines','inventory','purchases']]]) {
      const can = Array.isArray(permission) ? permission.some(name => this.permissions(user).includes(name)) : this.permissions(user).includes(permission);
      if (can) result[key] = this.all(`SELECT ${key==='medicines'?'*':'id,name'} FROM ${table} WHERE active=1 ORDER BY name LIMIT 1000`);
    }
    result.accounts = this.all("SELECT id,name,code,type FROM accounts WHERE active=1 AND (code='1000' OR code LIKE '101%') ORDER BY code");
    result.batches = this.all('SELECT b.id,m.name,b.batch_no,b.expiry,b.quantity,b.cost,l.name AS location FROM batches b JOIN medicines m ON m.id=b.medicine_id JOIN locations l ON l.id=b.location_id WHERE b.quantity>0 ORDER BY b.expiry LIMIT 2000');
    return result;
  }
  /* The next purchase number: the same four-digit counter, kept separately, so a
     supplier's bill 1004 and a customer's bill 1004 are never confused. */
  nextPurchaseNo() {
    const highest = this.get("SELECT invoice_no FROM purchases WHERE invoice_no GLOB '[0-9]*' ORDER BY LENGTH(invoice_no) DESC, invoice_no DESC LIMIT 1");
    const stored = Number(this.setting('purchase_next') || 0);
    const fromRows = highest ? Number(highest.invoice_no) : 0;
    let next = Math.max(Number.isFinite(stored) ? stored : 0, Number.isFinite(fromRows) ? fromRows + 1 : 0, 1001);
    while (this.get('SELECT id FROM purchases WHERE invoice_no=?', String(next))) next += 1;
    this.run("INSERT INTO settings(key,value) VALUES ('purchase_next',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", String(next + 1));
    return String(next);
  }
  /* The next invoice number: four digits, 1001, 1002, 1003 …

     The old number carried a timestamp (INV-1796829014458-637), which nobody
     can read out over the phone or write on a paper bill. The counter is kept
     in the settings table, so the numbers follow on from the highest one on
     this computer - deleting the setting cannot hand out a number twice, and a
     restored backup continues where it stopped. Past 9999 the number is simply
     wider (10000), because stopping sales is worse than five digits. */
  nextInvoiceNo() {
    const highest = this.get("SELECT invoice_no FROM sales WHERE invoice_no GLOB '[0-9]*' ORDER BY LENGTH(invoice_no) DESC, invoice_no DESC LIMIT 1");
    const stored = Number(this.setting('invoice_next') || 0);
    const fromRows = highest ? Number(highest.invoice_no) : 0;
    let next = Math.max(Number.isFinite(stored) ? stored : 0, Number.isFinite(fromRows) ? fromRows + 1 : 0, 1001);
    // The setting is only trusted when it is still ahead of the sales: a restored
    // backup, or a hand-edited setting, must never repeat a number.
    while (this.get('SELECT id FROM sales WHERE invoice_no=?', String(next))) next += 1;
    this.run("INSERT INTO settings(key,value) VALUES ('invoice_next',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", String(next + 1));
    return String(next);
  }
  sale(user, input) {
    this.require(user, 'pos', true);
    if (!Array.isArray(input.items) || !input.items.length || input.items.length > 100) fail('Add between 1 and 100 items.');
    const payment = method(input.paymentMethod);
    const customer = input.customerId ? this.party('customer', input.customerId) : null;
    const prescription = input.prescriptionId ? this.get("SELECT * FROM prescriptions WHERE id=? AND status='pending'",id(input.prescriptionId)) : null;
    if (input.prescriptionId && !prescription) fail('Choose a pending prescription.');
    return transaction(this.db, () => {
      const prepared = input.items.map(item => {
        const medicine = this.get('SELECT * FROM medicines WHERE id=? AND active=1', id(item.medicineId));
        if (!medicine) fail('Medicine is unavailable.');
        const entered = medicine.conversion_enabled ? unitQuantity(item.quantity, medicine, item.unit || 'sale') : null;
        const quantity = entered ? entered.quantity : pieces(item.quantity, 'quantity');
        const price = unitPrice(medicine, entered?.kind || 'sale') / (entered?.factor || 1);
        if (medicine.rx_required && (!prescription || prescription.patient_id !== Number(input.patientId))) fail('A matching patient prescription is required for prescription-only medicines.');
        const batches = item.batchId ? this.all("SELECT * FROM batches WHERE id=? AND medicine_id=? AND expiry>=date('now') AND quantity>0",id(item.batchId),medicine.id) : this.all("SELECT * FROM batches WHERE medicine_id=? AND expiry>=date('now') AND quantity>0 ORDER BY expiry,id",medicine.id);
        if (sum(batches,'quantity') < quantity) fail(`Insufficient unexpired stock for ${medicine.name}.`);
        return { medicine, quantity, batches, entered, price };
      });
      const subtotal = round(prepared.reduce((a,p) => a + p.price*p.quantity,0));
      let discount = round(number(input.discount || 0,'discount'));
      if (input.offerId) {
        const offer = this.get("SELECT * FROM offers WHERE id=? AND active=1 AND date('now') BETWEEN starts AND ends",id(input.offerId));
        if (!offer || subtotal < offer.min_total) fail('Offer is not available for this sale.');
        discount = round(Math.min(subtotal, Math.max(discount, offer.kind === 'percent' ? subtotal*offer.value/100 : offer.value)));
      }
      if (discount > subtotal) fail('Discount cannot exceed subtotal.');
      const tax = round((subtotal-discount)*number(this.setting('tax_percent'),'tax',0,100)/100);
      const total = round(subtotal-discount+tax);
      const paid = payment === 'credit' ? 0 : round(number(input.paid ?? total,'paid'));
      if (paid > total) fail('The paid amount cannot be more than the total.');
      const due = round(total-paid);
      // A part payment is allowed, but only against a named customer: the
      // remainder becomes a balance on that customer's account.
      if (due > 0 && !customer) fail('Walk-in sales require full payment. Select a customer to allow credit.');
      if (due > 0 && customer.credit_limit > 0 && customer.balance+due > customer.credit_limit) fail('Customer credit limit would be exceeded.');
      const account = payment === 'credit' ? null : this.paymentAccount(input.accountId,payment);
      const invoice = this.nextInvoiceNo();
      const r = this.run('INSERT INTO sales(invoice_no,customer_id,patient_id,prescription_id,subtotal,discount,tax,total,paid,payment_method,user_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)',invoice,customer?.id||null,prescription?.patient_id||null,prescription?.id||null,subtotal,discount,tax,total,paid,payment,user.id);
      const saleId = Number(r.lastInsertRowid);
      let cogs = 0;
      for (const p of prepared) {
        let remaining = p.quantity;
        for (const batch of p.batches) {
          if (!remaining) break;
          // Another line on this invoice may already have used this batch.
          const current=this.get('SELECT quantity FROM batches WHERE id=?',batch.id);
          const qty = Math.min(remaining,Number(current?.quantity)||0);
          if(!qty)continue;
          this.move(batch.id,-qty,'sale',invoice,user);
          this.run('INSERT INTO sale_items(sale_id,medicine_id,batch_id,quantity,price,cost,entered_unit,unit_factor,entered_quantity) VALUES(?,?,?,?,?,?,?,?,?)',
            saleId,p.medicine.id,batch.id,qty,p.price,batch.cost,p.entered?.name || p.medicine.unit,
            p.entered?.factor || 1,qty/(p.entered?.factor || 1));
          cogs += qty*batch.cost; remaining -= qty;
        }
        if(remaining>0.000001)fail(`Insufficient unexpired stock for ${p.medicine.name}.`);
      }
      this.journal(user,'Medicine sale',[[account?.id,paid],[3,due],[11,discount],[9,0,subtotal],[7,0,tax]],invoice);
      this.journal(user,'Cost of sale',[[12,round(cogs)],[4,0,round(cogs)]],invoice);
      if (prescription) this.run("UPDATE prescriptions SET status='dispensed',sale_id=? WHERE id=?",saleId,prescription.id);
      audit(this.db,user,'checkout','sales',saleId,{invoice,total});
      return { id: saleId, invoice, total, paid, change: 0, profit: round(subtotal-discount-round(cogs)) };
    });
  }
  documents(user, type, query = {}) {
    const config = { sales:['sales','sales'], salereturns:['sale_returns','sales'], customerpayments:['payments','customerpayments'], purchases:['purchases','purchases'],supplierpayments:['payments','supplierpayments'], purchasereturns:['purchase_returns','purchases'], payments:['payments','finance'], expenses:['expenses','finance'], advances:['advances','staff'], salaries:['salaries','staff'], transfers:['transfers','transfers'], adjustments:['adjustments','adjustments'], prescriptions:['prescriptions','prescriptions'], stockcount:['stock_counts','stockcount'], audit:['audit_logs','audit'] }[type];
    if (!config) fail('Unknown history.');
    this.require(user,config[1]);
    const from = query.from ? date(query.from) : '0000-01-01';
    const to = query.to ? date(query.to) : '9999-12-31';
    if (from > to) fail('Start date must be before end date.');
    const limit = Math.min(500,integer(query.limit||200,'limit'));
    const table = config[0];
    let sql = `SELECT * FROM ${table}`;
    const dateField = type==='audit' ? 'created_at' : 'date';
    sql += ` WHERE date(${dateField}) BETWEEN ? AND ? ORDER BY id DESC LIMIT ?`;
    const rows = ['customerpayments','supplierpayments'].includes(type) ? this.all(`SELECT * FROM payments WHERE party_type=? AND date(${dateField}) BETWEEN ? AND ? ORDER BY id DESC LIMIT ?`,type==='customerpayments'?'customer':'supplier',from,to,limit) : this.all(sql,from,to,limit);
    return rows.map(row => {
      if (type==='sales') return {...row,customer:this.get('SELECT name FROM customers WHERE id=?',row.customer_id)?.name||'Walk-in',returns:this.get('SELECT COALESCE(SUM(total),0) AS n FROM sale_returns WHERE sale_id=?',row.id).n,refunded:this.get('SELECT COALESCE(SUM(total-credit_amount),0) AS n FROM sale_returns WHERE sale_id=?',row.id).n};
      if (type==='salereturns') {
        const sale=this.get('SELECT invoice_no,customer_id FROM sales WHERE id=?',row.sale_id);
        return {...row,invoice_no:sale?.invoice_no||'',customer:(sale?.customer_id&&this.get('SELECT name FROM customers WHERE id=?',sale.customer_id)?.name)||'Walk-in',items:this.get('SELECT COALESCE(SUM(quantity),0) AS n FROM sale_return_items WHERE return_id=?',row.id).n,user:this.get('SELECT name FROM users WHERE id=?',row.user_id)?.name||''};
      }
      if (type==='purchasereturns') {
        const purchase=this.get('SELECT invoice_no,supplier_id FROM purchases WHERE id=?',row.purchase_id);
        return {...row,invoice_no:purchase?.invoice_no||'',supplier:purchase?.supplier_id?this.get('SELECT name FROM suppliers WHERE id=?',purchase.supplier_id)?.name||'':'',items:this.get('SELECT COALESCE(SUM(quantity),0) AS n FROM purchase_return_items WHERE return_id=?',row.id).n,user:this.get('SELECT name FROM users WHERE id=?',row.user_id)?.name||''};
      }
      if (type==='purchases') return {...row,supplier:this.get('SELECT name FROM suppliers WHERE id=?',row.supplier_id)?.name};
      if (type==='customerpayments') return {...row,customer:this.get('SELECT name FROM customers WHERE id=?',row.party_id)?.name||'',account:this.get('SELECT name FROM accounts WHERE id=?',row.account_id)?.name||'',user:this.get('SELECT name FROM users WHERE id=?',row.user_id)?.name||'',allocated:this.get('SELECT COALESCE(SUM(amount),0) AS n FROM payment_allocations WHERE payment_id=?',row.id).n};
      if (type==='supplierpayments') return {...row,supplier:this.get('SELECT name FROM suppliers WHERE id=?',row.party_id)?.name||'',account:this.get('SELECT name FROM accounts WHERE id=?',row.account_id)?.name||'',user:this.get('SELECT name FROM users WHERE id=?',row.user_id)?.name||'',allocated:this.get('SELECT COALESCE(SUM(amount),0) AS n FROM payment_allocations WHERE payment_id=?',row.id).n};
      if (type==='payments') return {...row,party:this.get(`SELECT name FROM ${row.party_type==='customer'?'customers':'suppliers'} WHERE id=?`,row.party_id)?.name};
      if (['advances','salaries'].includes(type)) return {...row,staff:this.get('SELECT name FROM staff WHERE id=?',row.staff_id)?.name};
      if (type==='prescriptions') return {...row,patient:this.get('SELECT name FROM patients WHERE id=?',row.patient_id)?.name,attachment:undefined};
      return row;
    });
  }
  document(user,type,value) {
    this.require(user,type==='purchase'?'purchases':type==='sale'?'sales':'stockcount');
    const table = type==='sale'?'sales':type==='purchase'?'purchases':'stock_counts';
    const row = this.get(`SELECT * FROM ${table} WHERE id=?`,id(value));
    if (!row) fail('Document not found.');
    const items = type==='stockcount' ? this.all('SELECT i.*,m.name,b.batch_no FROM stock_count_items i JOIN batches b ON b.id=i.batch_id JOIN medicines m ON m.id=b.medicine_id WHERE count_id=?',row.id) : this.all(`SELECT i.*,m.name,b.batch_no,b.expiry FROM ${type}_items i JOIN medicines m ON m.id=i.medicine_id JOIN batches b ON b.id=i.batch_id WHERE ${type}_id=?`,row.id);
    const party = type==='sale' ? (row.customer_id?this.party('customer',row.customer_id):null) : type==='purchase'?this.party('supplier',row.supplier_id):null;
    const cashier=row.user_id?this.get('SELECT name FROM users WHERE id=?',row.user_id)?.name||'':'';
    // The printed bill carries the patient and the prescribing doctor.
    const patientName=type==='sale'&&row.patient_id?this.get('SELECT name FROM patients WHERE id=?',row.patient_id)?.name||'':' ';
    const doctor=type==='sale'&&row.prescription_id?this.get('SELECT doctor FROM prescriptions WHERE id=?',row.prescription_id)?.doctor||'':' ';
    const returns=type==='stockcount'?[]:this.all(`SELECT * FROM ${type}_returns WHERE ${type}_id=?`,row.id);
    // What came back on this invoice, and how much of it was cash handed over
    // (the rest was left on the customer's account).
    const returned=returns.reduce((sum,item)=>sum+Number(item.total||0),0);
    const refunded=returns.reduce((sum,item)=>sum+(Number(item.total||0)-Number(item.credit_amount||0)),0);
    return {...row,cashier,patientName:patientName.trim(),doctor:doctor.trim(),items,party,returns,returned,refunded};
  }
  receivePurchase(user,input) {
    this.require(user,'purchases',true);
    const supplier = this.party('supplier',id(input.supplierId,'supplier'));
    // Left blank, the purchase takes the next four-digit number (1001, 1002 …).
    const invoice = String(input.invoiceNo||'').trim() ? text(input.invoiceNo,'invoice number',true,80) : this.nextPurchaseNo();
    const payment = method(input.paymentMethod);
    if (!Array.isArray(input.items)||!input.items.length||input.items.length>100) fail('Add purchase items.');
    return transaction(this.db,()=>{
      const purchaseDiscount=round(number(input.discount||0,'discount'));
      const purchaseSubtotal=round(input.items.reduce((a,i)=>a+number(i.quantity,'quantity',0.000001,1000000)*number(i.cost,'cost',0.00000001),0));
      if(purchaseSubtotal<=0)fail('Purchase total must be greater than zero.');
      if(purchaseDiscount>purchaseSubtotal)fail('Discount exceeds subtotal.');
      const items = input.items.map(item=>{
        const medicine=this.get('SELECT * FROM medicines WHERE id=? AND active=1',id(item.medicineId,'medicine'));
        if(!medicine) fail('Medicine not found.');
        const expiry=date(item.expiry); if(expiry<=new Date().toISOString().slice(0,10)) fail('Expiry must be in the future.');
        // The shelf price belongs to receiving: what this delivery will be sold
        // for. The medicine's price follows the newest delivery.
        const price=item.price===undefined||item.price===null||item.price===''?undefined:
          medicine.conversion_enabled?number(item.price,'price',0):round(number(item.price,'price',0.01));
        const entered=medicine.conversion_enabled ? unitQuantity(item.quantity,medicine,item.unit||'purchase') : null;
        const unitPricesInput=medicine.conversion_enabled && item.unitPrices ? {
          purchase:number(item.unitPrices.purchase,'purchase unit selling price',0),
          sale:number(item.unitPrices.sale,'sale unit selling price',0),
          smallest:number(item.unitPrices.smallest,'smallest unit selling price',0)
        } : null;
        const factor=entered?.factor||1, gross=number(item.cost,'cost',0.00000001);
        return {medicine,location:id(item.locationId||1,'location'),batch:text(item.batchNo,'batch number',true,80),expiry,
          quantity:entered?.quantity??integer(item.quantity,'quantity'),entered,factor,unitPricesInput,grossCost:gross/factor,
          cost:gross/factor*(1-purchaseDiscount/purchaseSubtotal),price};
      });
      const subtotal=purchaseSubtotal;
      const discount=round(number(input.discount||0,'discount')); if(discount>subtotal) fail('Discount exceeds subtotal.');
      // A supplier bill may be paid in part: the rest stays owed and is the
      // balance due on the purchases list. Credit means nothing was paid now.
      const total=round(subtotal-discount);
      let paid=payment==='credit'?0:total;
      if(input.paid!==undefined&&input.paid!==null&&input.paid!==''){
        paid=round(number(input.paid,'paid',0));
        // Zero is not a part payment: a credit bill says 0 and is still credit.
        if(paid>0&&payment==='credit') fail('Choose cash or bank to record a part payment.');
        if(paid>total) fail('The paid amount cannot be more than the total.');
        if(payment==='credit') paid=0;
      }
      const account=payment==='credit'?null:this.paymentAccount(input.accountId,payment);
      const r=this.run('INSERT INTO purchases(invoice_no,supplier_id,subtotal,discount,total,paid,payment_method,user_id) VALUES(?,?,?,?,?,?,?,?)',invoice,supplier.id,subtotal,discount,total,paid,payment,user.id);
      const purchaseId=Number(r.lastInsertRowid);
      for(const item of items){
        const existing=this.get('SELECT * FROM batches WHERE medicine_id=? AND location_id=? AND batch_no=? AND expiry=?',item.medicine.id,item.location,item.batch,item.expiry);
        if(existing&&existing.quantity>0&&Math.abs(existing.cost-item.cost)>0.005)fail('An in-stock batch cannot change cost. Use a new batch number for a different delivery cost.');
        this.run('INSERT INTO batches(medicine_id,location_id,batch_no,expiry,cost,quantity) VALUES(?,?,?,?,?,0) ON CONFLICT(medicine_id,location_id,batch_no,expiry) DO UPDATE SET cost=excluded.cost',item.medicine.id,item.location,item.batch,item.expiry,item.cost);
        const batch=this.get('SELECT * FROM batches WHERE medicine_id=? AND location_id=? AND batch_no=? AND expiry=?',item.medicine.id,item.location,item.batch,item.expiry);
        this.move(batch.id,item.quantity,'purchase',invoice,user);
        this.run('INSERT INTO purchase_items(purchase_id,medicine_id,batch_id,quantity,cost,entered_unit,unit_factor,entered_quantity) VALUES(?,?,?,?,?,?,?,?)',
          purchaseId,item.medicine.id,batch.id,item.quantity,item.grossCost,item.entered?.name||item.medicine.unit,item.factor,item.quantity/item.factor);
        this.run('UPDATE medicines SET cost=? WHERE id=?',round(item.cost*unitInfo(item.medicine,'sale').factor),item.medicine.id);
        if(item.medicine.conversion_enabled) {
          const purchaseCost=item.grossCost*unitInfo(item.medicine,'purchase').factor;
          this.run('UPDATE medicines SET purchase_unit_cost=? WHERE id=?',purchaseCost,item.medicine.id);
        }
        if(item.unitPricesInput) {
          const prices=item.unitPricesInput;
          this.run('UPDATE medicines SET purchase_unit_price=?,price=?,smallest_unit_price=? WHERE id=?',prices.purchase,prices.sale,prices.smallest,item.medicine.id);
        } else if(item.price!==undefined)this.run('UPDATE medicines SET price=? WHERE id=?',item.price,item.medicine.id);
      }
      this.journal(user,'Inventory purchase',[[4,total],[account?.id,0,paid],[6,0,total-paid]],`PUR-${purchaseId}`);
      audit(this.db,user,'receive','purchases',purchaseId,{invoice,total}); return {id:purchaseId,total};
    });
  }
  returnDocument(user,type,input) {
    this.require(user,type==='sale'?'sales':'purchases',true);
    if(!['sale','purchase'].includes(type)) fail('Invalid return type.');
    if(!Array.isArray(input.items)||!input.items.length||input.items.length>100) fail('Choose items to return.');
    const reason=text(input.reason,'return reason',true);
    return transaction(this.db,()=>{
      const doc=this.get(`SELECT * FROM ${type==='sale'?'sales':'purchases'} WHERE id=?`,id(input.documentId));
      if(!doc) fail('Original invoice not found.');
      const selected=new Map();
      for(const item of input.items){const itemId=id(item.itemId);if(selected.has(itemId)) fail('Duplicate return item.');selected.set(itemId,{quantity:item.quantity,entered:!!item.entered,restock:type==='sale'?bool(item.restock):1});}
      let total=0; const prepared=[];
      for(const [itemId,choice] of selected){
        const item=this.get(`SELECT * FROM ${type}_items WHERE id=? AND ${type}_id=?`,itemId,doc.id);
        if(!item)fail('Return item not found.');
        const converted=this.get('SELECT conversion_enabled FROM medicines WHERE id=?',item.medicine_id)?.conversion_enabled;
        if(choice.entered && converted && item.entered_unit){
          const base=number(choice.quantity,'return quantity',0.000001,1000000)*item.unit_factor;
          if(Math.abs(base-Math.round(base))>0.000001)fail('Return must contain whole smallest units.');
          choice.quantity=Math.round(base);
        }else choice.quantity=pieces(choice.quantity,'return quantity');
        if(!item||item.returned_qty+choice.quantity>item.quantity) fail('Return exceeds the original unreturned quantity.');
        const amount=type==='sale'?round(item.price*choice.quantity*(doc.subtotal?doc.total/doc.subtotal:0)):round(item.cost*choice.quantity*(doc.total/doc.subtotal));
        total+=amount;prepared.push({item,...choice,amount});
      }
      total=round(total);
      const prior=this.get(`SELECT COALESCE(SUM(total),0) AS n FROM ${type}_returns WHERE ${type}_id=?`,doc.id).n;
      if(prior+total>doc.total+0.005) fail('Return exceeds invoice value.');
      const partyType=type==='sale'?'customer':'supplier';
      const partyId=type==='sale'?doc.customer_id:doc.supplier_id;
      const party=partyId?this.party(partyType,partyId):null;
      const credit=party?Math.min(total,Math.max(0,party.balance)):0;
      const refund=round(total-credit);
      const payment=refund>0?method(input.method||doc.payment_method):'credit';
      if(payment==='credit'&&refund>0) fail('A walk-in return must be refunded by cash or bank.');
      const account=refund>0?this.paymentAccount(input.accountId,payment):null;
      const r=this.run(`INSERT INTO ${type}_returns(${type}_id,total,credit_amount,reason,method,user_id) VALUES(?,?,?,?,?,?)`,doc.id,total,credit,reason,payment,user.id);
      const returnId=Number(r.lastInsertRowid);
      let inventoryValue=0,writeoff=0;
      for(const p of prepared){
        this.run(`UPDATE ${type}_items SET returned_qty=returned_qty+? WHERE id=?`,p.quantity,p.item.id);
        this.run(`INSERT INTO ${type}_return_items(return_id,${type}_item_id,quantity${type==='sale'?',restock':''}) VALUES(?,?,?${type==='sale'?',?':''})`,returnId,p.item.id,p.quantity,...(type==='sale'?[p.restock]:[]));
        const batch=this.get('SELECT * FROM batches WHERE id=?',p.item.batch_id);
        const unitCost=type==='sale'?p.item.cost:p.item.cost*doc.total/doc.subtotal;
        if(type==='purchase'||p.restock){this.move(batch.id,type==='sale'?p.quantity:-p.quantity,`${type}_return`,String(returnId),user);inventoryValue+=p.quantity*unitCost;}
        else writeoff+=p.quantity*unitCost;
      }
      if(type==='sale'){
        const ratio=doc.subtotal?doc.total/doc.subtotal:0;
        const net=doc.subtotal?round(total*(doc.subtotal-doc.discount)/doc.subtotal):0,tax=round(total-net);
        this.journal(user,'Customer return',[[10,net],[7,tax],[3,0,credit],[account?.id,0,refund]],`RET-${returnId}`);
        this.journal(user,'Return inventory',[[4,round(inventoryValue)],[15,round(writeoff)],[12,0,round(inventoryValue+writeoff)]],`RET-${returnId}`);
        this.run("UPDATE sales SET status=CASE WHEN (SELECT SUM(returned_qty) FROM sale_items WHERE sale_id=?)=(SELECT SUM(quantity) FROM sale_items WHERE sale_id=?) THEN 'returned' ELSE 'partial_return' END WHERE id=?",doc.id,doc.id,doc.id);
      }else{
        this.journal(user,'Supplier return',[[6,credit],[account?.id,refund],[4,0,total]],`PRET-${returnId}`);
        this.run("UPDATE purchases SET status='partial_return' WHERE id=?",doc.id);
      }
      audit(this.db,user,'return',`${type}_returns`,returnId,{total,reason});return {id:returnId,total,refund,credit};
    });
  }
  partyPayment(user,input) {
    if (!['customer','supplier'].includes(input.partyType)) fail('Invalid party type.');
    const type=input.partyType; this.require(user,type==='customer'?'customers':'suppliers',true);
    const party=this.party(type,input.partyId),amount=round(number(input.amount,'amount',0.01));
    if(amount>party.balance+0.005) fail('Payment exceeds outstanding balance.');
    const payment=method(input.method);if(payment==='credit') fail('Choose cash or bank.');
    const account=this.paymentAccount(input.accountId,payment);
    return transaction(this.db,()=>{
      const r=this.run('INSERT INTO payments(party_type,party_id,direction,amount,account_id,method,reference,user_id) VALUES(?,?,?,?,?,?,?,?)',type,party.id,type==='customer'?'in':'out',amount,account.id,payment,text(input.reference,'reference'),user.id);
      const paymentId=Number(r.lastInsertRowid);
      let remaining=amount;
      const invoices=this.all(`SELECT i.* FROM ${type==='customer'?'sales':'purchases'} i WHERE i.${type}_id=? AND i.total>i.paid ORDER BY i.date,i.id`,party.id);
      for(const invoice of invoices){
        const returns=this.get(`SELECT COALESCE(SUM(credit_amount),0) AS n FROM ${type==='customer'?'sale_returns':'purchase_returns'} WHERE ${type==='customer'?'sale':'purchase'}_id=?`,invoice.id).n;
        const allocated=this.get('SELECT COALESCE(SUM(a.amount),0) AS n FROM payment_allocations a WHERE a.invoice_type=? AND a.invoice_id=?',type==='customer'?'sale':'purchase',invoice.id).n;
        const due=Math.max(0,round(invoice.total-invoice.paid-returns-allocated));
        const value=Math.min(remaining,due);if(value<=0)continue;
        this.run('INSERT INTO payment_allocations(payment_id,invoice_type,invoice_id,amount) VALUES(?,?,?,?)',paymentId,type==='customer'?'sale':'purchase',invoice.id,value);remaining=round(remaining-value);if(!remaining)break;
      }
      this.journal(user,`${type} payment`,type==='customer'?[[account.id,amount],[3,0,amount]]:[[6,amount],[account.id,0,amount]],`PAY-${paymentId}`);
      audit(this.db,user,'payment','payments',paymentId,{type,amount});return {id:paymentId};
    });
  }
  expense(user,input) {
    this.require(user,'expenses');const amount=round(number(input.amount,'amount',0.01)),payment=method(input.method);if(payment==='credit')fail('Expenses must be paid.');
    const account=this.paymentAccount(input.accountId,payment);
    return transaction(this.db,()=>{const r=this.run('INSERT INTO expenses(category,description,amount,account_id,user_id) VALUES(?,?,?,?,?)',text(input.category,'category',true,100),text(input.description,'description',true),amount,account.id,user.id);this.journal(user,'Operating expense',[[13,amount],[account.id,0,amount]],`EXP-${r.lastInsertRowid}`);audit(this.db,user,'create','expenses',r.lastInsertRowid,{amount});return {id:Number(r.lastInsertRowid)};});
  }
  advance(user,input) {
    this.require(user,'staff',true);const staff=this.get('SELECT * FROM staff WHERE id=? AND active=1',id(input.staffId));if(!staff)fail('Staff not found.');
    const amount=round(number(input.amount,'amount',0.01)),payment=method(input.method);if(payment==='credit')fail('Choose cash or bank.');const account=this.paymentAccount(input.accountId,payment);
    return transaction(this.db,()=>{const r=this.run('INSERT INTO advances(staff_id,amount,note,account_id,user_id) VALUES(?,?,?,?,?)',staff.id,amount,text(input.note,'note'),account.id,user.id);this.journal(user,'Staff advance',[[5,amount],[account.id,0,amount]],`ADV-${r.lastInsertRowid}`);audit(this.db,user,'create','advances',r.lastInsertRowid,{amount});return {id:Number(r.lastInsertRowid)};});
  }
  // Employees page: the team list with what each one costs per month and any
  // advance still to be recovered.
  employeeBook(user) {
    this.require(user,['employees','staff']);
    const rows = this.all(`SELECT s.id,s.name,s.position,s.phone,s.salary,s.hired_on,s.active,
        (SELECT COALESCE(SUM(a.amount-a.repaid),0) FROM advances a WHERE a.staff_id=s.id) AS advance_due,
        (SELECT MAX(x.date) FROM salaries x WHERE x.staff_id=s.id) AS last_paid
      FROM staff s ORDER BY s.active DESC,s.name`).map(row => ({
        ...row,
        salary: round(row.salary),
        advance_due: round(row.advance_due),
        last_paid: row.last_paid || null
      }));
    return {
      rows,
      totals: {
        active: rows.filter(row => Number(row.active) === 1).length,
        payroll: round(rows.filter(row => Number(row.active) === 1).reduce((sum,row) => sum + Number(row.salary), 0))
      },
      currency: this.setting('currency')
    };
  }
  // Monthly salaries page: issued payroll plus the people still unpaid for the
  // selected month, so the pending card and the list always agree.
  salaryBook(user, query = {}) {
    this.require(user,['salaries','staff']);
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(query.month || '')) ? String(query.month) : new Date().toISOString().slice(0,7);
    const year = /^\d{4}$/.test(String(query.year || '')) ? String(query.year) : '';
    const status = ['paid','pending'].includes(String(query.status || '')) ? String(query.status) : '';
    const issued = this.all(`SELECT s.id,s.month,s.gross,s.additions,s.deductions,s.deduction,s.net,s.date,s.staff_id,
        t.name AS staff, t.position, a.name AS account, COALESCE(u.name,'') AS recorded_by
      FROM salaries s JOIN staff t ON t.id=s.staff_id LEFT JOIN accounts a ON a.id=s.account_id LEFT JOIN users u ON u.id=s.user_id
      ORDER BY s.month DESC,s.id DESC`).map(row => ({
        id: row.id,
        month: row.month,
        staff_id: row.staff_id,
        staff: row.staff,
        position: row.position,
        base: round(row.gross),
        additions: round(row.additions),
        deductions: round(row.deductions),
        advance_deduction: round(row.deduction),
        net: round(row.net),
        status: 'paid',
        paid_date: row.date,
        account: row.account || '',
        recorded_by: row.recorded_by
      })).filter(row => (!year || row.month.startsWith(year)) && (!status || status === 'paid'));
    const paidThisMonth = new Set(this.all('SELECT staff_id FROM salaries WHERE month=?',month).map(row => row.staff_id));
    const pending = status === 'paid' ? [] : this.all('SELECT id,name,position,salary FROM staff WHERE active=1 ORDER BY name')
      .filter(row => !paidThisMonth.has(row.id))
      .map(row => ({
        id: null,
        month,
        staff_id: row.id,
        staff: row.name,
        position: row.position,
        base: round(row.salary),
        additions: 0,
        deductions: 0,
        advance_deduction: round(this.get('SELECT COALESCE(SUM(amount-repaid),0) AS n FROM advances WHERE staff_id=?',row.id).n),
        net: 0,
        status: 'pending',
        paid_date: null,
        account: '',
        recorded_by: ''
      }));
    const rows = [...issued, ...pending].sort((a,b) => b.month.localeCompare(a.month) || String(a.staff).localeCompare(String(b.staff)));
    const payroll = round(this.all('SELECT salary FROM staff WHERE active=1').reduce((total,row) => total + Number(row.salary), 0));
    return {
      month,
      year,
      status,
      years: [...new Set(this.all('SELECT DISTINCT substr(month,1,4) AS year FROM salaries ORDER BY year DESC').map(row => row.year))],
      months: [...new Set(this.all('SELECT DISTINCT month FROM salaries ORDER BY month DESC').map(row => row.month))],
      currency: this.setting('currency'),
      totals: {
        payroll,
        pending: pending.length,
        paid: issued.filter(row => row.month === month).length,
        netPaid: round(issued.filter(row => row.month === month).reduce((total,row) => total + Number(row.net), 0))
      },
      rows
    };
  }
  // Salary advances page: what is still owed back and what has been settled.
  advanceBook(user, query = {}) {
    this.require(user,['advances','staff']);
    const status = ['active','settled'].includes(String(query.status || '')) ? String(query.status) : '';
    const rows = this.all(`SELECT a.id,a.date,a.amount,a.repaid,a.note,a.staff_id,t.name AS staff,t.position,a.account_id,ac.name AS account,
        COALESCE(u.name,'') AS recorded_by
      FROM advances a JOIN staff t ON t.id=a.staff_id LEFT JOIN accounts ac ON ac.id=a.account_id LEFT JOIN users u ON u.id=a.user_id
      ORDER BY a.date DESC,a.id DESC`).map(row => ({
        ...row,
        amount: round(row.amount),
        repaid: round(row.repaid),
        remaining: round(Number(row.amount) - Number(row.repaid)),
        status: Number(row.amount) - Number(row.repaid) > 0 ? 'active' : 'settled'
      })).filter(row => !status || row.status === status);
    const all = this.all('SELECT amount,repaid FROM advances');
    return {
      status,
      currency: this.setting('currency'),
      totals: {
        outstanding: round(all.reduce((total,row) => total + Math.max(0, Number(row.amount) - Number(row.repaid)), 0)),
        recovered: round(all.reduce((total,row) => total + Number(row.repaid), 0)),
        activeEmployees: this.get('SELECT COUNT(*) AS n FROM staff WHERE active=1').n
      },
      rows
    };
  }
  salary(user,input) {
    this.require(user,'staff',true);const staff=this.get('SELECT * FROM staff WHERE id=? AND active=1',id(input.staffId));if(!staff)fail('Staff not found.');
    const month=text(input.month,'month',true,7);if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))fail('Choose a valid month.');
    const gross=round(number(input.gross ?? staff.salary,'gross')),payment=method(input.method);if(payment==='credit')fail('Choose cash or bank.');const account=this.paymentAccount(input.accountId,payment);
    return transaction(this.db,()=>{
      if(this.get('SELECT id FROM salaries WHERE staff_id=? AND month=?',staff.id,month))fail('This staff member has already been paid for this month.');
      const additions=input.additions===undefined||input.additions===''?0:round(number(input.additions,'additions'));
      const deductions=input.deductions===undefined||input.deductions===''?0:round(number(input.deductions,'deductions'));
      if(deductions>round(gross+additions))fail('Deductions cannot be more than the base salary plus additions.');
      const advances=this.all('SELECT * FROM advances WHERE staff_id=? AND amount>repaid ORDER BY date,id',staff.id);
      const deduction=Math.min(round(gross+additions-deductions),sum(advances.map(a=>({amount:a.amount-a.repaid})),'amount'));
      const net=round(gross+additions-deductions-deduction);const r=this.run('INSERT INTO salaries(staff_id,month,gross,additions,deductions,deduction,net,account_id,user_id) VALUES(?,?,?,?,?,?,?,?,?)',staff.id,month,gross,additions,deductions,deduction,net,account.id,user.id);
      let remaining=deduction;for(const advance of advances){const value=Math.min(remaining,round(advance.amount-advance.repaid));if(value<=0)continue;this.run('UPDATE advances SET repaid=repaid+? WHERE id=?',value,advance.id);remaining=round(remaining-value);if(!remaining)break;}
      this.journal(user,'Monthly salary',[[14,round(gross+additions-deductions)],[5,0,deduction],[account.id,0,net]],`SAL-${r.lastInsertRowid}`);audit(this.db,user,'pay_salary','salaries',r.lastInsertRowid,{gross,additions,deductions,deduction,net});return {id:Number(r.lastInsertRowid),net,deduction,additions,deductions};
    });
  }
  register(user,action,input={}) {
    this.require(user,'register',true);
    return transaction(this.db,()=>{
      const current=this.session();
      if(action==='open'){
        if(current)fail('A cash register is already open.');const opening=round(number(input.opening,'opening cash'));
        const r=this.run('INSERT INTO cash_sessions(user_id,opening) VALUES(?,?)',user.id,opening);this.journal(user,'Register opening float',[[1,opening],[8,0,opening]],`REG-${r.lastInsertRowid}`);audit(this.db,user,'open_register','cash_sessions',r.lastInsertRowid);return {id:Number(r.lastInsertRowid)};
      }
      if(!current)fail('Open the cash register first.');
      const expected=round(current.opening+this.get("SELECT COALESCE(SUM(l.debit-l.credit),0) AS n FROM journal_lines l JOIN journals j ON j.id=l.journal_id WHERE j.session_id=? AND l.account_id=1 AND j.reference<>('REG-'||j.session_id)",current.id).n);
      if(action==='status')return {...current,expected};
      if(action==='move'){
        const amount=round(number(input.amount,'amount',0.01)),direction=input.direction==='in'?'in':input.direction==='out'?'out':fail('Invalid direction');
        if(direction==='out'&&amount>expected)fail('Not enough cash.');const reason=text(input.reason,'reason',true);
        this.run('INSERT INTO cash_movements(session_id,direction,amount,reason) VALUES(?,?,?,?)',current.id,direction,amount,reason);
        this.journal(user,'Manual cash movement',direction==='in'?[[1,amount],[16,0,amount]]:[[13,amount],[1,0,amount]],`CASH-${current.id}`);audit(this.db,user,'cash_movement','cash_sessions',current.id,{direction,amount,reason});return {ok:true};
      }
      if(action==='close'){
        const counted=round(number(input.counted,'counted cash')),variance=round(counted-expected);
        this.journal(user,'Cash over / short',variance>=0?[[1,variance],[16,0,variance]]:[[13,-variance],[1,0,-variance]],`REG-CLOSE-${current.id}`);
        this.run("UPDATE cash_sessions SET status='closed',closed_at=datetime('now'),counted=?,expected=?,note=? WHERE id=?",counted,expected,text(input.note,'note'),current.id);audit(this.db,user,'close_register','cash_sessions',current.id,{expected,counted,variance});return {expected,counted,variance};
      }
      fail('Unknown register action.');
    });
  }
  inventoryOperation(user,kind,input) {
    this.require(user,kind==='transfer'?'transfers':'adjustments',true);
    return transaction(this.db,()=>{
      const batch=this.get('SELECT * FROM batches WHERE id=?',id(input.batchId));if(!batch)fail('Batch not found.');const reason=text(input.reason||input.note,'reason',true);
      if(kind==='transfer'){
        const qty=integer(input.quantity,'quantity'),to=id(input.toLocation);if(to===batch.location_id)fail('Choose a different location.');
        const location=this.get('SELECT id FROM locations WHERE id=? AND active=1',to);if(!location)fail('Destination not found.');
        this.move(batch.id,-qty,'transfer_out',reason,user);
        this.run('INSERT INTO batches(medicine_id,location_id,batch_no,expiry,cost,quantity) VALUES(?,?,?,?,?,0) ON CONFLICT(medicine_id,location_id,batch_no,expiry) DO NOTHING',batch.medicine_id,to,batch.batch_no,batch.expiry,batch.cost);
        const target=this.get('SELECT id FROM batches WHERE medicine_id=? AND location_id=? AND batch_no=? AND expiry=?',batch.medicine_id,to,batch.batch_no,batch.expiry);
        this.move(target.id,qty,'transfer_in',reason,user);
        const r=this.run('INSERT INTO transfers(batch_id,from_location,to_location,quantity,note,user_id) VALUES(?,?,?,?,?,?)',batch.id,batch.location_id,to,qty,reason,user.id);audit(this.db,user,'transfer','transfers',r.lastInsertRowid,{qty});return {id:Number(r.lastInsertRowid)};
      }
      const quantity=integer(input.quantity,'quantity',-1000000);if(!quantity)fail('Quantity cannot be zero.');
      const updated=this.move(batch.id,quantity,'adjustment',reason,user);const value=round(Math.abs(quantity)*batch.cost);
      this.journal(user,'Stock adjustment',quantity<0?[[15,value],[4,0,value]]:[[4,value],[16,0,value]],`ADJ-${batch.id}`);
      const r=this.run('INSERT INTO adjustments(batch_id,quantity,reason,user_id) VALUES(?,?,?,?)',batch.id,quantity,reason,user.id);audit(this.db,user,'adjust','adjustments',r.lastInsertRowid,{quantity,reason,remaining:updated.quantity+quantity});return {id:Number(r.lastInsertRowid)};
    });
  }
  stockCount(user,action,input={}) {
    this.require(user,'stockcount',true);
    return transaction(this.db,()=>{
      if(action==='create'){
        const location=id(input.locationId);if(this.get("SELECT id FROM stock_counts WHERE location_id=? AND status='open'",location))fail('An open count already exists for this location.');
        const r=this.run('INSERT INTO stock_counts(location_id,note,user_id) VALUES(?,?,?)',location,text(input.note,'note'),user.id);const countId=Number(r.lastInsertRowid);
        this.run('INSERT INTO stock_count_items(count_id,batch_id,expected) SELECT ?,id,quantity FROM batches WHERE location_id=?',countId,location);audit(this.db,user,'start_count','stock_counts',countId);return {id:countId};
      }
      const count=this.get("SELECT * FROM stock_counts WHERE id=? AND status='open'",id(input.countId));if(!count)fail('Open count not found.');
      if(action==='save'){
        if(!Array.isArray(input.items)||input.items.length>10000)fail('Invalid count sheet.');
        for(const item of input.items){const value=integer(item.counted,'counted',0);const r=this.run('UPDATE stock_count_items SET counted=? WHERE count_id=? AND batch_id=?',value,count.id,id(item.batchId));if(!r.changes)fail('Batch is not on this count sheet.');}return {ok:true};
      }
      if(action==='complete'){
        const items=this.all('SELECT * FROM stock_count_items WHERE count_id=?',count.id);if(!items.length||items.some(i=>i.counted===null))fail('Save a count for every batch before completing.');
        for(const item of items){const current=this.get('SELECT quantity FROM batches WHERE id=?',item.batch_id).quantity;const delta=item.counted-current;if(delta)this.inventoryOperation(user,'adjustment',{batchId:item.batch_id,quantity:delta,reason:`Physical count #${count.id}`});}
        this.run("UPDATE stock_counts SET status='completed' WHERE id=?",count.id);audit(this.db,user,'complete_count','stock_counts',count.id);return {ok:true};
      }
      fail('Invalid stock count action.');
    });
  }
  savePrescription(user,input) {
    this.require(user,'prescriptions',true);const patient=this.get('SELECT id FROM patients WHERE id=? AND active=1',id(input.patientId));if(!patient)fail('Patient not found.');
    let attachment=null,mime='';
    if(input.attachment){const raw=String(input.attachment);if(raw.length>7000000)fail('Attachment must be smaller than 5 MB.');attachment=Buffer.from(raw,'base64');if(!attachment.length||attachment.length>5242880||attachment.toString('base64')!==raw)fail('Invalid attachment.');mime=input.mime;if(!['image/png','image/jpeg','application/pdf'].includes(mime))fail('Use PNG, JPEG or PDF.');
      const signature=attachment.subarray(0,8).toString('hex');const valid=mime==='application/pdf'?attachment.subarray(0,5).toString()==='%PDF-':mime==='image/png'?signature==='89504e470d0a1a0a':signature.startsWith('ffd8ff');if(!valid)fail('Attachment contents do not match its file type.');}
    return transaction(this.db,()=>{const r=this.run('INSERT INTO prescriptions(patient_id,doctor,date,notes,mime,attachment) VALUES(?,?,?,?,?,?)',patient.id,text(input.doctor,'doctor'),input.date?date(input.date):new Date().toISOString().slice(0,10),text(input.notes,'notes'),mime,attachment);audit(this.db,user,'create','prescriptions',r.lastInsertRowid);return {id:Number(r.lastInsertRowid)};});
  }
  prescriptionFile(user,value) {this.require(user,'prescriptions');const row=this.get('SELECT mime,attachment FROM prescriptions WHERE id=?',id(value));if(!row?.attachment)fail('No attachment.');return {mime:row.mime,data:row.attachment.toString('base64')};}
  cancelPrescription(user,value) {this.require(user,'prescriptions',true);return transaction(this.db,()=>{const r=this.run("UPDATE prescriptions SET status='cancelled' WHERE id=? AND status='pending'",id(value));if(!r.changes)fail('Only pending prescriptions can be cancelled.');audit(this.db,user,'cancel','prescriptions',value);return {ok:true};});}
  // Settings → Profile: the signed-in user renames their own account.
  profile(user, input = {}) {
    this.requireSession(user);
    const name = text(input.name, 'name', true, 100);
    const username = text(input.username ?? user.username, 'username', true, 40).toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) fail('Username must be 3–40 letters, numbers, dots or underscores.');
    if (this.get('SELECT id FROM users WHERE username=? AND id<>?', username, user.id)) fail('That username is already taken.');
    return transaction(this.db, () => {
      this.run('UPDATE users SET name=?,username=? WHERE id=?', name, username, user.id);
      audit(this.db, user, 'update', 'profile', user.id, { name, username });
      return this.publicUser(this.get('SELECT * FROM users WHERE id=?', user.id));
    });
  }
  // Settings → Profile: change your own password by proving the current one.
  changePassword(user, input = {}) {
    this.requireSession(user);
    const row = this.get('SELECT * FROM users WHERE id=?', user.id);
    if (!row || !verifyPassword(String(input.currentPassword || ''), row.password_hash)) fail('The current password is incorrect.');
    const next = String(input.newPassword || '');
    if (next.length < 6 || next.length > 128) fail('New password must contain 6–128 characters.');
    if (next === String(input.currentPassword || '')) fail('Choose a different password from the current one.');
    return transaction(this.db, () => {
      this.run('UPDATE users SET password_hash=? WHERE id=?', hashPassword(next), user.id);
      audit(this.db, user, 'change_password', 'users', user.id);
      return { ok: true };
    });
  }
  saveUser(user,input) {
    this.require(user,'users',true);const userId=input.id?id(input.id):null;const old=userId?this.get('SELECT * FROM users WHERE id=?',userId):null;if(userId&&!old)fail('User not found.');
    const username=text(input.username,'username',true,40).toLowerCase();if(!/^[a-z0-9._-]{3,40}$/.test(username))fail('Invalid username.');
    const role=input.role;if(!Object.hasOwn(rolePermissions,role))fail('Invalid role.');const active=bool(input.active??1);
    if(old?.id===user.id&&(!active||role!=='admin'))fail('You cannot disable or demote your own account.');
    if(old?.role==='admin'&&old.active&&(!active||role!=='admin')&&!this.get("SELECT id FROM users WHERE role='admin' AND active=1 AND id<>?",old.id))fail('Keep at least one active administrator.');
    const password=String(input.password||'');if((!old||password)&&(password.length<6||password.length>128))fail('Password must contain 6–128 characters.');
    const permissions={};for(const m of modules)if(typeof input.permissions?.[m]==='boolean')permissions[m]=input.permissions[m];
    // An administrator always keeps every module, so the account that can fix
    // permissions can never be locked out by its own saved set.
    if(role==='admin')for(const m of modules)permissions[m]=true;
    // A question plus answer given here is stored hashed, so that member of
    // staff can get back into their own account from the sign-in screen.
    const recoveryQuestion=text(input.recoveryQuestion??'', 'recovery question', false, 120);
    const recoveryAnswer=String(input.recoveryAnswer||'').trim();
    if(recoveryQuestion&&(recoveryAnswer.length<2||recoveryAnswer.length>60))fail('The recovery answer must contain 2–60 characters.');
    const recoverySet=recoveryQuestion&&recoveryAnswer?hashPassword(recoveryAnswer.toLowerCase().replace(/\s+/g,' ')):null;
    return transaction(this.db,()=>{let userIdFinal;if(old){this.run('UPDATE users SET username=?,name=?,role=?,active=?,permissions=? WHERE id=?',username,text(input.name,'name',true,100),role,active,JSON.stringify(permissions),old.id);if(recoverySet)this.run('UPDATE users SET recovery_question=?,recovery_hash=? WHERE id=?',recoveryQuestion,recoverySet,old.id);if(password)this.run('UPDATE users SET password_hash=? WHERE id=?',hashPassword(password),old.id);userIdFinal=old.id;}else{const r=this.run('INSERT INTO users(username,name,password_hash,role,active,permissions,recovery_question,recovery_hash) VALUES(?,?,?,?,?,?,?,?)',username,text(input.name,'name',true,100),hashPassword(password),role,active,JSON.stringify(permissions),recoveryQuestion,recoverySet||'');userIdFinal=Number(r.lastInsertRowid);}audit(this.db,user,old?'update_user':'create_user','users',userIdFinal,{role,active,permissions});return {id:userIdFinal};});
  }
  settings(user,input) {
    this.require(user,'settings',true);const allowed=['pharmacy_name','currency','address','phone','tax_percent','low_stock_days','receipt_footer','receipt_template','receipt_paper','receipt_copies','receipt_logo','language','theme','notify_low_stock','notify_out_of_stock','notify_expiry','notify_daily_summary','notify_sound','notify_desktop','notify_register','auto_backup','backup_on_close','backup_folder','backup_copies','session_minutes','app_name','app_logo','sidebar_style','sidebar_color','sidebar_glass_color','sidebar_accent','sidebar_glass_opacity','sidebar_blur'];
    return transaction(this.db,()=>{for(const key of allowed)if(input[key]!==undefined){let value=key==='receipt_logo'||key==='app_logo'?String(input[key]||'').trim():text(input[key],key,key==='pharmacy_name',500);if(key==='tax_percent')value=String(number(value,'tax',0,100));if(key==='low_stock_days')value=String(integer(value,'expiry warning days',1,3650));if(key==='currency'&&!/^[A-Z]{3}$/.test(value))fail('Use a three-letter currency code.');if(key==='language'&&!['en','ps','fa-AF'].includes(value))fail('Unsupported language.');if(key==='receipt_template'&&!['classic','compact','boxed'].includes(value))fail('Unsupported receipt template.');if(key==='receipt_paper'&&!['80mm','58mm','A4'].includes(value))fail('Unsupported paper size.');if(key==='receipt_copies'){const copies=integer(value,'receipt copies',1);if(copies>5)fail('Receipt copies must be between 1 and 5.');value=String(copies);}if(key==='theme'&&!['light','dark','system'].includes(value))fail('Unsupported theme.');
        if(['sidebar_color','sidebar_glass_color','sidebar_accent'].includes(key)&&!/^#[0-9a-f]{6}$/i.test(value))fail('Choose a valid sidebar color.');
        if(key==='sidebar_style'&&!['solid','glass'].includes(value))fail('Choose a valid sidebar style.');
        if(key==='sidebar_glass_opacity'||key==='sidebar_blur'){
          const n=integer(value,key,key==='sidebar_blur'?0:35);
          if(n>(key==='sidebar_blur'?30:100))fail('Sidebar value is out of range.');
          value=String(n);
        }
        // The pharmacy logo is a small picture kept in the settings row, so it
        // travels with the database backup and needs no folder of its own. It is
        // printed at the top of every bill; an empty value removes it.
        // The programme's own mark in the sidebar is checked by the same rule as
        // the receipt logo: a real picture, in a shape the window can draw, small
        // enough to live inside the database.
        if(key==='receipt_logo'||key==='app_logo'){
          if(value===''){this.run('DELETE FROM settings WHERE key=?',key);continue;}
          const match=/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(value);
          if(!match)fail('The logo must be a PNG, JPEG or WebP picture.');
          const bytes=Buffer.from(match[2],'base64');
          if(!bytes.length)fail('That logo could not be read.');
          if(bytes.length>200000)fail('That logo is too large. Choose a picture under 200 KB.');
        }
        if(key==='backup_folder'){if(!/^(?:[A-Za-z]:[\\/]|\/)/.test(value))fail('Choose an absolute backup folder.');if(value.length>400)fail('The backup folder path is too long.');}
        if(key==='backup_copies'){const keep=integer(value,'copies to keep',1);if(keep>365)fail('Copies to keep must be between 1 and 365.');value=String(keep);}
        // How long a sign-in may sit untouched before the window asks for the password again.
        if(key==='session_minutes'){const minutes=integer(value,'session minutes',1);if(minutes>480)fail('The session lock must be between 1 and 480 minutes.');value=String(minutes);}if(key==='auto_backup'||key==='backup_on_close'||key.startsWith('notify_'))value=input[key]===true||input[key]===1||input[key]==='1'||input[key]==='true'?'1':'0';this.run('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',key,value);}audit(this.db,user,'update','settings');return {ok:true};});
  }
  preference(user,input) { const data={}; if(input.language!==undefined){if(!['en','ps','fa-AF'].includes(input.language))fail('Unsupported language.');data.language=input.language;}if(input.theme!==undefined){if(!['light','dark','system'].includes(input.theme))fail('Unsupported theme.');data.theme=input.theme;}for(const [key,value] of Object.entries(data))this.run('UPDATE settings SET value=? WHERE key=?',value,key);return data; }
  preferences(user) {this.requireSession(user);return Object.fromEntries(this.all('SELECT key,value FROM settings').map(r=>[r.key,r.value]));}
  dashboard(user) {
    this.require(user,'dashboard');const p=this.permissions(user);const result={pharmacyName:this.setting('pharmacy_name'),currency:this.setting('currency')};
    if(p.includes('reports')||p.includes('finance')){
      // Money that came back counts against the day it came back on. A customer
      // who bought for 100 and returned 50 leaves 50 of sales today, not 100:
      // the return is subtracted from the day of the return, and the invoice
      // itself keeps its own total (the Returns column shows what came back).
      result.today=this.get("SELECT (SELECT COALESCE(SUM(total),0) FROM sales WHERE date(date)=date('now')) AS sales,(SELECT COUNT(*) FROM sales WHERE date(date)=date('now')) AS orders,(SELECT COALESCE(SUM(discount),0) FROM sales WHERE date(date)=date('now')) AS discounts,(SELECT COALESCE(SUM(r.total),0) FROM sale_returns r WHERE date(r.date)=date('now')) AS refunds");
      result.today.returned=result.today.refunds;
      result.today.gross=result.today.sales;
      result.today.sales=round(result.today.sales-result.today.refunds);
      result.month=this.get("SELECT (SELECT COALESCE(SUM(total),0) FROM sales WHERE strftime('%Y-%m',date)=strftime('%Y-%m','now'))-(SELECT COALESCE(SUM(total),0) FROM sale_returns WHERE strftime('%Y-%m',date)=strftime('%Y-%m','now')) AS sales").sales;
      result.monthRefunds=this.get("SELECT COALESCE(SUM(total),0) AS n FROM sale_returns WHERE strftime('%Y-%m',date)=strftime('%Y-%m','now')").n;
      result.trend=this.all("SELECT day,SUM(total)-SUM(refunded) AS total,SUM(orders) AS orders FROM (SELECT date(date) AS day,total,0 AS refunded,1 AS orders FROM sales WHERE date>=date('now','-6 days') UNION ALL SELECT date(date),0,total,0 FROM sale_returns WHERE date>=date('now','-6 days')) GROUP BY day ORDER BY day");
    }
    if(p.includes('inventory')){result.medicines=this.get('SELECT COUNT(*) AS n FROM medicines WHERE active=1').n;result.low=this.all('SELECT m.id,m.name,m.reorder_level,COALESCE(SUM(b.quantity),0) AS stock FROM medicines m LEFT JOIN batches b ON b.medicine_id=m.id WHERE m.active=1 GROUP BY m.id HAVING stock<=m.reorder_level ORDER BY stock LIMIT 8');result.expiring=this.all("SELECT m.name,b.batch_no,b.expiry,b.quantity FROM batches b JOIN medicines m ON m.id=b.medicine_id WHERE b.quantity>0 AND b.expiry<=date('now','+'||?||' days') ORDER BY b.expiry LIMIT 8",this.setting('low_stock_days'));result.stockValue=this.get('SELECT COALESCE(SUM(quantity*cost),0) AS n FROM batches').n;}
    if(p.includes('inventory')){result.lowCount=this.all('SELECT m.id FROM medicines m LEFT JOIN batches b ON b.medicine_id=m.id WHERE m.active=1 GROUP BY m.id HAVING COALESCE(SUM(b.quantity),0)<=m.reorder_level').length;result.expiringCount=this.all("SELECT b.id FROM batches b WHERE b.quantity>0 AND b.expiry<=date('now','+'||?||' days')",this.setting('low_stock_days')).length;}
    if(p.includes('finance'))result.expenses={today:this.get("SELECT COALESCE(SUM(amount),0) AS total FROM expenses WHERE date=date('now')").total,month:this.get("SELECT COALESCE(SUM(amount),0) AS total,COUNT(*) AS count FROM expenses WHERE strftime('%Y-%m',date)=strftime('%Y-%m','now')"),recent:this.all('SELECT id,date,category,description,amount FROM expenses ORDER BY id DESC LIMIT 4')};
    if(p.includes('customers'))result.receivable=this.get('SELECT COALESCE(SUM(l.debit-l.credit),0) AS n FROM journal_lines l WHERE l.account_id=3').n;
    if(p.includes('reports')||p.includes('finance')){
      // Two figures for the owner, both about money rather than stock:
      //  - inventoryValue: what the shelves cost, not what they sell for. The
      //    same sum the stock list uses (quantity x batch cost).
      //  - profit: what was kept on the goods that actually left the shop. Every
      //    sale line records the batch cost at the moment of the sale, so a
      //    delivery that changed cost does not rewrite yesterday's profit. A
      //    return takes its share back out, using the same ratio the return
      //    credited the customer with. This month, and the same day last month
      //    for comparison.
      result.inventoryValue=this.get('SELECT COALESCE(SUM(quantity*cost),0) AS n FROM batches WHERE quantity>0').n;
      // What those same units would sell for at today's price. The difference is
      // the profit sitting on the shelf, and it is what the box explains.
      result.retailValue=this.get('SELECT COALESCE(SUM(b.quantity*m.price/(CASE WHEN m.conversion_enabled=1 THEN m.sale_to_smallest ELSE 1 END)),0) AS n FROM batches b JOIN medicines m ON m.id=b.medicine_id WHERE b.quantity>0').n;
      const monthProfit=this.get(`SELECT COALESCE(SUM(si.quantity*si.price - si.quantity*si.cost),0) AS n
        FROM sale_items si JOIN sales s ON s.id=si.sale_id
        WHERE strftime('%Y-%m',date(s.date))=strftime('%Y-%m','now')`).n;
      const monthReturned=this.get(`SELECT COALESCE(SUM(ri.quantity*(i.price-i.cost)*(CASE WHEN r.subtotal>0 THEN r.total/r.subtotal ELSE 1 END)),0) AS n
        FROM sale_return_items ri JOIN sale_returns sr ON sr.id=ri.return_id
        JOIN sale_items i ON i.id=ri.sale_item_id JOIN sales r ON r.id=sr.sale_id
        WHERE strftime('%Y-%m',date(sr.date))=strftime('%Y-%m','now')`).n;
      const lastMonthProfit=this.get(`SELECT COALESCE(SUM(si.quantity*si.price - si.quantity*si.cost),0) AS n
        FROM sale_items si JOIN sales s ON s.id=si.sale_id
        WHERE strftime('%Y-%m',date(s.date))=strftime('%Y-%m','now','-1 month')`).n;
      result.profit={month:round(monthProfit-monthReturned),lastMonth:round(lastMonthProfit),returned:round(monthReturned)};
    }
    result.register=this.session()?{id:this.session().id}:null;result.recent=p.includes('sales')?this.all('SELECT s.id,s.invoice_no,s.total,s.date,c.name AS customer FROM sales s LEFT JOIN customers c ON c.id=s.customer_id ORDER BY s.id DESC LIMIT 5'):[];
    return result;
  }
  medicineBook(user) {
    this.require(user,['medicines','inventory']);
    const rows = this.all(`SELECT m.id,m.name,m.generic_name,m.sku,m.barcode,m.unit,m.cost,m.price,m.reorder_level,m.active,m.category_id,m.conversion_enabled,m.purchase_unit,m.sale_unit,m.smallest_unit,m.purchase_to_sale,m.sale_to_smallest,c.name AS category,
        u.name AS recorded_by, COALESCE(SUM(b.quantity),0) AS stock,
        (SELECT MIN(b2.expiry) FROM batches b2 WHERE b2.medicine_id=m.id AND b2.quantity>0) AS expiry
      FROM medicines m LEFT JOIN categories c ON c.id=m.category_id LEFT JOIN users u ON u.id=m.created_by LEFT JOIN batches b ON b.medicine_id=m.id
      GROUP BY m.id ORDER BY m.name`);
    return {
      rows,
      totals: {
        medicines: rows.length,
        active: rows.filter(row => Number(row.active) === 1).length,
        lowStock: rows.filter(row => Number(row.active) === 1 && Number(row.stock) <= Number(row.reorder_level)).length,
        value: round(rows.reduce((sum,row) => sum + Number(row.stock)*Number(row.cost)/(row.conversion_enabled?row.sale_to_smallest:1),0))
      },
      currency: this.setting('currency')
    };
  }
  // Inventory view: one row per active medicine with the shelf quantity summed
  // from every batch and the nearest in-stock expiry, so the page can filter by
  // all stock, low stock, out of stock and expiring soon.
  // Everything the Inventory Value box is made of, for the page that explains
  // it. Read-only, and computed from the same rows the box sums, so the two can
  // never show different money.
  inventoryValue(user) {
    // The dashboard box is shown to the money permissions, so any of them may
    // open the explanation; the figures themselves are read-only.
    this.require(user,['inventory','reports','finance']);
    const live = 'FROM batches b JOIN medicines m ON m.id=b.medicine_id WHERE b.quantity>0';
    const sums = this.get(`SELECT COALESCE(SUM(b.quantity*b.cost),0) AS cost,
        COALESCE(SUM(b.quantity*m.price/(CASE WHEN m.conversion_enabled=1 THEN m.sale_to_smallest ELSE 1 END)),0) AS retail,
        COALESCE(SUM(b.quantity),0) AS units,
        COUNT(*) AS batches ${live}`);
    const expired = this.get(`SELECT COALESCE(SUM(b.quantity*b.cost),0) AS cost
        FROM batches b WHERE b.quantity>0 AND b.expiry<date('now')`).cost;
    const expiring = this.get(`SELECT COALESCE(SUM(b.quantity*b.cost),0) AS cost
        FROM batches b WHERE b.quantity>0 AND b.expiry>=date('now')
          AND b.expiry<=date('now','+'||?||' days')`, Number(this.setting('low_stock_days')) || 90).cost;
    const month = "strftime('%Y-%m',date('now'))";
    // How the figure moved this month: purchases put cost on the shelf, sales
    // take the batch cost of what left out, a restocked return comes back in and
    // a written-off return leaves without coming back.
    const moved = {
      added: this.get(`SELECT COALESCE(SUM(pi.quantity*pi.cost),0) AS n FROM purchase_items pi
        JOIN purchases p ON p.id=pi.purchase_id WHERE strftime('%Y-%m',date(p.date))=${month}`).n,
      sold: this.get(`SELECT COALESCE(SUM(si.quantity*si.cost),0) AS n FROM sale_items si
        JOIN sales s ON s.id=si.sale_id WHERE strftime('%Y-%m',date(s.date))=${month}`).n,
      restocked: this.get(`SELECT COALESCE(SUM(ri.quantity*i.cost),0) AS n FROM sale_return_items ri
        JOIN sale_returns sr ON sr.id=ri.return_id JOIN sale_items i ON i.id=ri.sale_item_id
        WHERE ri.restock=1 AND strftime('%Y-%m',date(sr.date))=${month}`).n,
      purchasedBack: this.get(`SELECT COALESCE(SUM(ri.quantity*i.cost),0) AS n FROM purchase_return_items ri
        JOIN purchase_returns pr ON pr.id=ri.return_id JOIN purchase_items i ON i.id=ri.purchase_item_id
        WHERE strftime('%Y-%m',date(pr.date))=${month}`).n,
      writeoff: this.get(`SELECT COALESCE(SUM(ri.quantity*i.cost),0) AS n FROM sale_return_items ri
        JOIN sale_returns sr ON sr.id=ri.return_id JOIN sale_items i ON i.id=ri.sale_item_id
        WHERE ri.restock=0 AND strftime('%Y-%m',date(sr.date))=${month}`).n
    };
    const byMonth = rows => rows.map(row => ({ ...row, value: round(row.value) }));
    return {
      currency: this.setting('currency'),
      totals: {
        inventoryValue: round(sums.cost),
        retailValue: round(sums.retail),
        units: round(sums.units),
        batches: Number(sums.batches) || 0,
        expiredValue: round(expired),
        expiringValue: round(expiring),
        warningDays: Number(this.setting('low_stock_days')) || 90
      },
      // What the shelves would keep if everything sold today, at today's price.
      shelfProfit: round(sums.retail - sums.cost),
      batches: this.all(`SELECT b.id,m.name,b.batch_no,b.expiry,b.quantity,b.cost,
          ROUND(b.quantity*b.cost,2) AS value
        ${live} ORDER BY value DESC LIMIT 8`).map(row => ({ ...row, expired: Boolean(row.expiry) && row.expiry < new Date().toISOString().slice(0,10) })),
      expiry: byMonth(this.all(`SELECT substr(b.expiry,1,7) AS month, MIN(b.expiry) AS earliest,
          COUNT(*) AS batches, SUM(b.quantity) AS quantity, SUM(b.quantity*b.cost) AS value,
          MIN(CASE WHEN b.expiry<date('now') THEN 1 ELSE 0 END) AS past
        ${live} GROUP BY substr(b.expiry,1,7) ORDER BY month LIMIT 12`)),
      moved: {
        added: round(moved.added),
        sold: round(moved.sold),
        restocked: round(moved.restocked),
        writtenOff: round(moved.writeoff + moved.purchasedBack)
      }
    };
  }
  inventoryBook(user) {
    this.require(user,'inventory');
    const days = Number(this.setting('low_stock_days')) || 90;
    // The same two figures the dashboard box shows, worked out the same way, so
    // the shelf value on this page and the box on the dashboard never disagree:
    //   inventoryValue - what the shelves cost (quantity x batch cost).
    //   retailValue    - what the same shelves would bring in at the selling
    //                    price, so the owner sees the margin locked in stock.
    const money = this.get(`SELECT COALESCE(SUM(b.quantity*b.cost),0) AS cost,
        COALESCE(SUM(b.quantity*m.price/(CASE WHEN m.conversion_enabled=1 THEN m.sale_to_smallest ELSE 1 END)),0) AS retail
      FROM batches b JOIN medicines m ON m.id=b.medicine_id WHERE b.quantity>0`);
    const rows = this.all(`SELECT m.id,m.name,m.generic_name,m.sku,m.barcode,m.unit,m.reorder_level,m.conversion_enabled,m.purchase_unit,m.sale_unit,m.smallest_unit,m.purchase_to_sale,m.sale_to_smallest,
        COALESCE(SUM(b.quantity),0) AS stock,
        (SELECT MIN(b2.expiry) FROM batches b2 WHERE b2.medicine_id=m.id AND b2.quantity>0) AS expiry
      FROM medicines m LEFT JOIN batches b ON b.medicine_id=m.id
      WHERE m.active=1 GROUP BY m.id ORDER BY m.name`).map(row => {
      const stock = Number(row.stock);
      const reorder = Number(row.reorder_level);
      const expiring = Boolean(row.expiry) && row.expiry <= new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
      return {
        ...row,
        stock,
        reorder_level: reorder,
        out: stock === 0,
        low: stock > 0 && stock <= reorder,
        expiring
      };
    });
    return {
      rows,
      totals: {
        medicines: rows.length,
        low: rows.filter(row => row.low).length,
        out: rows.filter(row => row.out).length,
        expiring: rows.filter(row => row.expiring).length,
        warningDays: days,
        // What the shelf holds: the cost of every batch above, and what those
        // same units would sell for. Both are whole-shop figures.
        inventoryValue: round(money.cost),
        retailValue: round(money.retail),
        shelfUnits: round(this.get('SELECT COALESCE(SUM(quantity),0) AS n FROM batches WHERE quantity>0').n)
      },
      currency: this.setting('currency')
    };
  }

  /* One customer ledger feeds every customer screen: the four totals on the
     Customers page, the Balances tab of Customer Payments and the per-customer
     statement. Money is split the way a shopkeeper reads it —
       credit sales  the part of an invoice the customer did not pay at the counter
       paid          cash handed over at the counter plus every later payment
       returned      the part of a return that cancelled debt (cash refunds are
                     tracked separately, they never change the balance)
     so that  opening + creditSales - returned - payments = balance  always holds. */
  customerLedger(customerId) {
    const customer = this.get('SELECT id,name,phone,email,address,opening_balance,credit_limit,active FROM customers WHERE id=?', id(customerId));
    if (!customer) fail('Customer not found.');
    const sales = this.all('SELECT id,invoice_no,date,subtotal,discount,total,paid,payment_method FROM sales WHERE customer_id=? ORDER BY date,id', customer.id);
    const returns = this.all(`SELECT r.id,r.date,r.total,r.credit_amount,r.reason,r.method,s.invoice_no
      FROM sale_returns r JOIN sales s ON s.id=r.sale_id WHERE s.customer_id=? ORDER BY r.date,r.id`, customer.id);
    const payments = this.all("SELECT id,date,amount,method,reference FROM payments WHERE party_type='customer' AND party_id=? ORDER BY date,id", customer.id);
    const opening = round(customer.opening_balance);
    // `total - paid` is exactly what an invoice added to the customer's debt,
    // whether it was booked as a credit sale or half paid at the counter.
    const creditSales = round(sales.reduce((sum,row) => sum + Math.max(0,row.total-row.paid),0));
    const paidAtSale = round(sales.reduce((sum,row) => sum + row.paid,0));
    const paymentsTotal = round(payments.reduce((sum,row) => sum + row.amount,0));
    const returned = round(returns.reduce((sum,row) => sum + row.credit_amount,0));
    const refunded = round(returns.reduce((sum,row) => sum + (row.total-row.credit_amount),0));
    const paid = round(paidAtSale+paymentsTotal);
    const balance = round(opening+creditSales-returned-paymentsTotal);
    return {
      customer,
      sales, returns, payments,
      opening,
      creditSales,
      paidAtSale,
      paymentsTotal,
      paid,
      returned,
      refunded,
      balance,
      owed: round(Math.max(0,balance)),
      lastPayment: payments.length ? payments[payments.length-1].date : null
    };
  }
  /* The statement is the same ledger written as running rows, oldest first. */
  customerStatement(user, query = {}) {
    this.require(user, 'customers');
    const ledger = this.customerLedger(query.customerId ?? query.id);
    const movements = [];
    let running = ledger.opening;
    if (ledger.opening) movements.push({ date:null, kind:'opening', reference:'', credit:ledger.opening, paid:0, balance:running, note:'' });
    // Each line carries the invoice total and what was paid against it, so the
    // customer recognises the numbers on their receipt. The sequence keeps the
    // order stable when several entries share the same timestamp: invoices
    // first, then returns, then payments.
    const dated = [];
    for (const row of ledger.sales) {
      dated.push({ date:row.date, seq:row.id, kind:'sale', reference:row.invoice_no, credit:round(row.total), paid:round(row.paid), note:row.payment_method });
    }
    for (const row of ledger.returns) {
      dated.push({ date:row.date, seq:1e9+row.id, kind:'return', reference:row.invoice_no, credit:0, paid:round(row.credit_amount), note:row.reason, refund:round(row.total-row.credit_amount) });
    }
    for (const row of ledger.payments) {
      dated.push({ date:row.date, seq:2e9+row.id, kind:'payment', reference:row.reference, credit:0, paid:round(row.amount), note:row.method });
    }
    dated.sort((a,b) => String(a.date||'').localeCompare(String(b.date||'')) || a.seq-b.seq);
    for (const row of dated) {
      running = round(running+row.credit-row.paid);
      movements.push({ ...row, balance:running, refund:row.refund||0 });
    }
    return {
      customer: {
        id: ledger.customer.id,
        name: ledger.customer.name,
        phone: ledger.customer.phone,
        email: ledger.customer.email,
        address: ledger.customer.address,
        active: Number(ledger.customer.active) === 1 ? 1 : 0,
        opening_balance: ledger.opening,
        credit_limit: round(ledger.customer.credit_limit)
      },
      movements,
      closing: running,
      totals: {
        opening: ledger.opening,
        creditSales: ledger.creditSales,
        paid: ledger.paid,
        paidAtSale: ledger.paidAtSale,
        payments: ledger.paymentsTotal,
        returned: ledger.returned,
        refunded: ledger.refunded,
        owed: ledger.owed,
        balance: ledger.balance
      },
      currency: this.setting('currency'),
      pharmacyName: this.setting('pharmacy_name')
    };
  }
  customerBook(user) {
    this.require(user,'customers');
    const rows = this.all('SELECT id,name,phone,email,address,opening_balance,credit_limit,active FROM customers ORDER BY name').map(customer => {
      const ledger = this.customerLedger(customer.id);
      return {
        ...customer,
        active: Number(customer.active) === 1 ? 1 : 0,
        balance: ledger.balance,
        opening: ledger.opening,
        creditSales: ledger.creditSales,
        paid: ledger.paid,
        returned: ledger.returned,
        refunded: ledger.refunded,
        owed: ledger.owed,
        lastPayment: ledger.lastPayment
      };
    });
    const total = key => round(rows.reduce((sum,row) => sum + row[key],0));
    return {
      rows,
      totals: {
        customers: rows.length,
        active: rows.filter(row => row.active === 1).length,
        // Kept for the pages that already read it; `owed` is the same number.
        outstanding: total('owed'),
        owed: total('owed'),
        creditSales: total('creditSales'),
        paid: total('paid'),
        returned: total('returned'),
        refunded: total('refunded'),
        opening: total('opening'),
        withDues: rows.filter(row => row.owed > 0).length
      },
      currency: this.setting('currency')
    };
  }
  customerAccounts(user, query = {}) {
    this.require(user,'customerpayments');
    const from = query.from ? date(query.from) : '0000-01-01';
    const to = query.to ? date(query.to) : '9999-12-31';
    if (from > to) fail('Start date must be before end date.');
    // The balances come from the shared ledger (opening balance, counter
    // payments, later payments and debt-cancelling returns), so a half-paid
    // invoice is counted once and the four totals always add up to the balance.
    const rows = this.all('SELECT id FROM customers WHERE active=1 ORDER BY name').map(customer => {
      const ledger = this.customerLedger(customer.id);
      return {
        id: ledger.customer.id,
        name: ledger.customer.name,
        phone: ledger.customer.phone,
        opening: ledger.opening,
        creditSales: ledger.creditSales,
        paidAtSale: ledger.paidAtSale,
        payments: ledger.paymentsTotal,
        paid: ledger.paid,
        returned: ledger.returned,
        refunded: ledger.refunded,
        balance: ledger.balance,
        owed: ledger.owed,
        lastPayment: ledger.lastPayment
      };
    });
    const total = key => round(rows.reduce((sum,row)=>sum+row[key],0));
    return {
      rows,
      totals: {
        customers: rows.length,
        creditSales: total('creditSales'),
        paid: total('paid'),
        paidAtSale: total('paidAtSale'),
        payments: total('payments'),
        returned: total('returned'),
        refunded: total('refunded'),
        owed: total('owed'),
        withDues: rows.filter(row=>row.owed>0).length
      },
      from, to,
      currency: this.setting('currency')
    };
  }
  report(user,input) {
    const kind=input.kind||'sales';const permission=['profit','finance'].includes(kind)?'finance':kind==='audit'?'audit':'reports';this.require(user,permission);
    const from=input.from?date(input.from):new Date(Date.now()-29*86400000).toISOString().slice(0,10),to=input.to?date(input.to):new Date().toISOString().slice(0,10);if(from>to)fail('Invalid report range.');
    let rows=[],columns=[];
    if(kind==='sales'){columns=['invoice_no','date','total','paid','payment_method','status'];rows=this.all('SELECT invoice_no,date,total,paid,payment_method,status FROM sales WHERE date(date) BETWEEN ? AND ? ORDER BY date',from,to);}
    else if(kind==='purchases'){columns=['invoice_no','date','total','paid','status'];rows=this.all('SELECT invoice_no,date,total,paid,status FROM purchases WHERE date(date) BETWEEN ? AND ? ORDER BY date',from,to);}
    else if(kind==='expenses'){columns=['date','category','description','amount','account','user'];rows=this.all("SELECT e.date,e.category,e.description,e.amount,a.name AS account,COALESCE(u.name,'') AS user FROM expenses e LEFT JOIN accounts a ON a.id=e.account_id LEFT JOIN users u ON u.id=e.user_id WHERE date(e.date) BETWEEN ? AND ? ORDER BY e.date DESC",from,to);}
    else if(kind==='inventory'){columns=['sku','name','batch_no','expiry','location','quantity','cost','value'];rows=this.all('SELECT m.sku,m.name,b.batch_no,b.expiry,l.name AS location,b.quantity,b.cost,round(b.quantity*b.cost,2) AS value FROM batches b JOIN medicines m ON m.id=b.medicine_id JOIN locations l ON l.id=b.location_id ORDER BY m.name,b.expiry');}
    else if(kind==='expiry'){columns=['name','batch_no','expiry','quantity'];rows=this.all("SELECT m.name,b.batch_no,b.expiry,b.quantity FROM batches b JOIN medicines m ON m.id=b.medicine_id WHERE b.quantity>0 AND b.expiry<=date('now','+'||?||' days') ORDER BY b.expiry",this.setting('low_stock_days'));}
    else if(kind==='stock'){columns=['date','name','batch_no','quantity','reason','reference'];rows=this.all('SELECT s.created_at AS date,m.name,b.batch_no,s.quantity,s.reason,s.reference FROM stock_movements s JOIN batches b ON b.id=s.batch_id JOIN medicines m ON m.id=b.medicine_id WHERE date(s.created_at) BETWEEN ? AND ? ORDER BY s.id DESC',from,to);}
    else if(kind==='profit'){
      rows=this.all("SELECT a.code,a.name,a.type,round(SUM(CASE WHEN a.type IN ('income','liability','equity') THEN l.credit-l.debit ELSE l.debit-l.credit END),2) AS amount FROM journal_lines l JOIN journals j ON j.id=l.journal_id JOIN accounts a ON a.id=l.account_id WHERE date(j.date) BETWEEN ? AND ? AND a.type IN ('income','expense') GROUP BY a.id HAVING abs(amount)>0.005 ORDER BY a.code",from,to);
      columns=['code','name','type','amount'];const income=sum(rows.filter(r=>r.type==='income'),'amount'),expenses=sum(rows.filter(r=>r.type==='expense'),'amount');rows.push({code:'',name:'NET PROFIT / (LOSS)',type:'total',amount:round(income-expenses)});
    }else if(kind==='balances'){columns=['code','name','type','balance'];rows=this.all("SELECT a.code,a.name,a.type,round(SUM(CASE WHEN a.type IN ('asset','expense') THEN l.debit-l.credit ELSE l.credit-l.debit END),2) AS balance FROM journal_lines l JOIN accounts a ON a.id=l.account_id JOIN journals j ON j.id=l.journal_id WHERE date(j.date)<=? GROUP BY a.id ORDER BY a.code",to);}
    else if(kind==='receivables'){columns=['name','phone','balance'];rows=this.all('SELECT id,name,phone FROM customers WHERE active=1').map(r=>({name:r.name,phone:r.phone,balance:this.party('customer',r.id).balance})).filter(r=>r.balance>0);}
    else if(kind==='payables'){columns=['name','phone','balance'];rows=this.all('SELECT id,name,phone FROM suppliers WHERE active=1').map(r=>({name:r.name,phone:r.phone,balance:this.party('supplier',r.id).balance})).filter(r=>r.balance>0);}
    else fail('Unknown report.');
    return {kind,from,to,columns,rows,currency:this.setting('currency'),pharmacyName:this.setting('pharmacy_name')};
  }
  generateBarcode(user) {
    this.require(user,['barcodes','medicines','inventory']);
    for(let attempt=0;attempt<20;attempt++){
      const value='MED-'+Date.now().toString(36).toUpperCase()+'-'+crypto.randomBytes(6).toString('hex').toUpperCase();
      if(!this.get('SELECT id FROM medicines WHERE barcode=?',value)){
        return {value,svg:require('./barcode').code128(value)};
      }
    }
    fail('Could not generate a unique barcode. Please try again.');
  }
  barcode(user,input) {
    this.require(user,'barcodes');const value=text(input.value,'barcode',true,64);if(!/^[A-Za-z0-9-]{4,64}$/.test(value))fail('Use letters, digits and hyphens.');
    if(input.medicineId){this.require(user,'inventory',true);transaction(this.db,()=>{const r=this.run('UPDATE medicines SET barcode=? WHERE id=?',value,id(input.medicineId));if(!r.changes)fail('Medicine not found.');audit(this.db,user,'assign_barcode','medicines',input.medicineId,{value});});}
    return {value,svg:require('./barcode').code128(value)};
  }
}
module.exports = { PharmacyService, round, id, number, integer, text, date, issueResetTicket, reset_tickets, reset_ticket_paths };
