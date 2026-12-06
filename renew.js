'use strict';
/* Renewing the Serial key without reinstalling the pharmacy.

   When a licence ends, the sign-in screen offers one button: Renew Serial key.
   The owner prints a new TIT1 serial in the License Generator and sends it; the
   pharmacist types the pharmacy name and that serial and presses Enter. This
   module decides whether the serial is good, and what licence it describes. It
   writes nothing, so the rule can be tested on its own; main.js writes the
   result into license.json and into the database.

   A serial is self-contained: a base32 payload carrying the product, the plan,
   the issue date and the expiry, plus an Ed25519 signature over that payload.

       TIT1<base32 payload>.<base32 signature>

   It is checked here in this order:
     1. it reads back at all (right prefix, both halves, a readable payload);
     2. it was signed by the owner's key — when build/license-public.pem is
        installed, the signature and the key id are verified, so a hand-written
        serial cannot pass. Without that file renewal still works (the expiry in
        the serial is what the application enforces), but nothing is claimed
        about the issuer;
     3. it has not already ended, and it ends later than the licence on this
        computer. A renewal moves the end date forward; it never shortens a
        licence that still has time left.

   Nothing here asks for a password, and nothing needs a network: the Owner's
   signature is checked offline with Node's own crypto. */
const crypto = require('node:crypto');
const licence = require('./license');

const PREFIX = 'TIT1';
const ALPHABET = licence.ALPHABET;
const PUBLIC_KEY_FILE = 'license-public.pem';

// What is typed, reduced to the characters a serial is made of: upper case, the
// grouping the generator prints (dashes, spaces, line breaks) dropped. The
// prefix is checked against this, before the Crockford confusions are folded,
// because folding I -> 1 would turn the TIT1 prefix into T1T1.
function serialText(value) {
  return String(value || '').toUpperCase().replace(/[^0-9A-Z.]/g, '');
}
// The confusions a serial read over the phone collects: O/0, I/1, L/1.
function foldedText(value) {
  return String(value || '').replace(/O/g, '0').replace(/[IL]/g, '1');
}

function base32Bytes(text) {
  let bits = 0;
  let buffer = 0;
  const bytes = [];
  for (const char of text) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) throw new Error('invalid character');
    buffer = (buffer << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((buffer >>> (bits - 8)) & 255);
      bits -= 8;
      buffer &= (1 << bits) - 1;
    }
  }
  return Buffer.from(bytes);
}

function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

// The exact bytes the generator signed. The key order is fixed; do not reorder.
function signedBytes(payload) {
  return Buffer.from(JSON.stringify({
    v: payload.v, k: payload.k, id: payload.id, pr: payload.pr,
    d: payload.d, i: payload.i, x: payload.x
  }), 'utf8');
}

// The short id of a key pair: six bytes of the public key hash, in base32. It is
// the `k` field of every serial that pair issues.
function keyId(publicKeyPem) {
  const der = crypto.createPublicKey(publicKeyPem).export({ type: 'spki', format: 'der' });
  const digest = crypto.createHash('sha256').update(der).digest().subarray(0, 6);
  let bits = 0;
  let buffer = 0;
  let out = '';
  for (const byte of digest) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  // The last few bits still make a character, exactly as the generator pads it.
  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 31];
  return out;
}

// The moment the licence ends, in milliseconds: 0 for a lifetime serial.
function endsAt(payload) {
  if (!payload || !payload.x) return 0;
  // A plain date is valid through its whole last day; a timestamp ends at that
  // minute (the short plans, e.g. 10 Minutes).
  const text = String(payload.x).includes('T') ? String(payload.x) : `${payload.x}T23:59:59Z`;
  const moment = Date.parse(text);
  return Number.isFinite(moment) ? moment : 0;
}

/* Reads and checks one serial.
   Returns { valid: true, payload, endsAt, signed } or
           { valid: false, reason, payload? } with a code the screen translates. */
function readSerial(serial, publicKeyPem = '') {
  const typed = serialText(serial);
  if (!typed) return { valid: false, reason: 'serial-required' };
  if (!typed.startsWith(PREFIX)) return { valid: false, reason: 'serial-key-invalid' };
  const body = foldedText(typed.slice(PREFIX.length));
  const dot = body.indexOf('.');
  const payloadPart = dot < 0 ? '' : body.slice(0, dot);
  const signaturePart = dot < 0 ? '' : body.slice(dot + 1);
  if (!payloadPart || !signaturePart) return { valid: false, reason: 'serial-key-incomplete' };

  let payload;
  let signature;
  try { payload = JSON.parse(base32Bytes(payloadPart).toString('utf8')); } catch { return { valid: false, reason: 'serial-key-invalid' }; }
  try { signature = base32Bytes(signaturePart); } catch { return { valid: false, reason: 'serial-key-invalid' }; }
  if (!payload || typeof payload !== 'object') return { valid: false, reason: 'serial-key-invalid' };
  // '' (lifetime) or a date, or a date and time for a licence shorter than a day.
  if (typeof payload.x !== 'string' || (payload.x && !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}Z)?$/.test(payload.x))) {
    return { valid: false, reason: 'serial-key-invalid' };
  }

  // The serial exactly as the generator prints it, rebuilt from the bytes that
  // were signed. The install key is hashed from this, so a serial typed with an
  // O for a 0 still produces the key the owner sees in the generator.
  const canonical = `${PREFIX}${base32Encode(base32Bytes(payloadPart))}.${base32Encode(signature)}`;

  if (!publicKeyPem) {
    // No public key installed: the serial's own expiry is still enforced, but
    // the issuer cannot be confirmed. Reported, not silently ignored.
    return { valid: true, payload, canonical, endsAt: endsAt(payload), signed: false };
  }
  let key;
  try { key = crypto.createPublicKey(publicKeyPem); } catch { return { valid: false, reason: 'serial-key-invalid' }; }
  if (payload.k !== keyId(publicKeyPem)) {
    return { valid: false, reason: 'serial-other-key-pair', payload };
  }
  let verified = false;
  try { verified = crypto.verify(null, signedBytes(payload), key, signature); } catch { verified = false; }
  if (!verified) return { valid: false, reason: 'serial-signature-invalid', payload };
  return { valid: true, payload, canonical, endsAt: endsAt(payload), signed: true };
}

/* The licence a good serial describes, ready to be written.
   `current` is what this computer has now ({ found, expiresAt }), and
   `remembered` is the day kept in the database when license.json is gone.
   Throws an Error whose `code` is one of the renewal messages. */
function renewal({ serial, pharmacy, publicKeyPem = '', current = null, remembered = null, now = Date.now() } = {}) {
  const name = String(pharmacy || '').trim().slice(0, 120);
  if (!name) throw renewalError('pharmacy-required');

  const checked = readSerial(serial, publicKeyPem);
  if (!checked.valid) throw renewalError(checked.reason);

  const ends = checked.endsAt;
  // A serial that has already ended cannot renew anything: the owner has to
  // print a new one.
  if (checked.payload.x && now >= ends) throw renewalError('serial-already-ended');

  // The licence this computer has now, counted the same way as the serial: whole
  // days from 2025-01-01, 0 meaning "never ends", plus the minute of the last
  // day for a licence that ends at a time. A renewal must end on a later day
  // than this one, or on the same day at a time not earlier; anything else would
  // take licence time away from a paying customer, so it is refused.
  const here = currentLicence(current, remembered);
  const days = licence.dayNumberFrom(checked.payload.x);
  const minutes = licence.minuteOfDay(checked.payload.x);
  if (!endsLater(here, { days, minutes })) throw renewalError('serial-not-longer');

  // The short key the setup uses: it holds the same last valid day, so the
  // License tab and the sign-in screen keep agreeing with the serial.
  const key = licence.installKeyFor(checked.canonical || serialText(serial), checked.payload.x || '');
  return {
    key,
    days,
    minutes,
    expiresOn: checked.payload.x ? checked.payload.x.slice(0, 10) : '',
    expiresAt: checked.payload.x ? new Date(ends).toISOString().replace('.000Z', 'Z') : '',
    product: String(checked.payload.pr || ''),
    plan: String(checked.payload.d || ''),
    licenseId: String(checked.payload.id || ''),
    signed: checked.signed,
    pharmacy: name
  };
}

// What this computer has now: { days, minutes }. `days` 0 is a licence for life,
// null means nothing at all (a fresh install). The file is read first; when it is
// gone the day kept in the database is the licence.
function currentLicence(current, remembered) {
  if (current && current.found) {
    return { days: Number(current.days) || 0, minutes: current.minutes === undefined ? null : current.minutes };
  }
  if (remembered && remembered.days !== null && remembered.days !== undefined && remembered.days !== '') {
    const days = Number(remembered.days);
    if (Number.isFinite(days) && days >= 0) {
      const raw = remembered.minutes;
      const minutes = raw === null || raw === undefined || raw === '' ? null : Number(raw);
      return { days, minutes: Number.isFinite(minutes) ? minutes : null };
    }
  }
  return null;
}

// Does the serial's licence end later than the one already here? Equal is fine
// (the same serial typed twice), and a licence for life is never replaced by a
// dated one.
function endsLater(here, there) {
  if (!here) return true;                       // nothing on this computer yet
  if (here.days === 0) return there.days === 0; // life can only be renewed by life
  if (there.days === 0) return true;            // life ends later than anything
  if (there.days !== here.days) return there.days > here.days;
  // Same last day: a licence that ends at a time is the finer of the two.
  if (here.minutes === null || here.minutes === undefined) return true;
  if (there.minutes === null || there.minutes === undefined) return false;
  return there.minutes >= here.minutes;
}

function renewalError(code) {
  const labels = {
    'pharmacy-required': 'Type the pharmacy name.',
    'serial-required': 'Type the Serial key.',
    'serial-key-incomplete': 'The Serial key is incomplete.',
    'serial-key-invalid': 'The Serial key is not valid.',
    'serial-other-key-pair': 'The Serial key was issued by a different key pair.',
    'serial-signature-invalid': 'The Serial key was edited or forged.',
    'serial-already-ended': 'The Serial key has already ended.',
    'serial-not-longer': 'The Serial key ends before the licence on this computer.'
  };
  const error = new Error(labels[code] || 'The Serial key could not be used.');
  error.code = code;
  return error;
}

module.exports = {
  PREFIX, PUBLIC_KEY_FILE,
  serialText, foldedText, base32Bytes, base32Encode, signedBytes, keyId, endsAt, readSerial,
  currentLicence, endsLater, renewal, renewalError
};
