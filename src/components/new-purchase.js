import {api, state, money, escapeHTML as e} from '../scripts/api.js';
import {t} from '../scripts/i18n.js';
import {icon, button, modal, toast, run, refreshOptions, optionsFor} from './ui.js';
import {purchasePayload} from '../scripts/payloads.js';
import {bindPaymentAccount} from './payment-fields.js';
import {unitChoices,unitChoice,unitPurchaseCost,unitSellingPrice} from '../scripts/unit-labels.js';

/* New Purchase, rebuilt to the approved screen: supplier and invoice number on
   one line, then one row per medicine (medicine, quantity, purchase price,
   selling price, expiry, line total), then Notes on the left and the money box
   on the right - subtotal, discount, total, paid and balance due - with Save
   Purchase at the bottom.

   Two database fields stay, though the design has no column for them: the stock
   location and the batch number. The batch is what expiry, FEFO picking and
   returns are built on, so it is written under the medicine name on each row
   and filled with the delivery note's number; the location is a small select at
   the end of the row, and is only shown when the shop has more than one. */

const round = value => Math.round((Number(value) || 0) * 100) / 100;
const currency = () => state.preferences.currency || '';

export async function newPurchase(onSaved) {
  const suppliers = optionsFor('suppliers');
  const medicines = optionsFor('medicines');
  const locations = optionsFor('locations');
  const accounts = state.options.accounts || [];
  const multiLocation = locations.length > 1;
  const today = new Date().toISOString().slice(0, 10);

  const m = modal(t('newPurchase'), `<form id="purchase-form" class="purchase-form" novalidate>
  <div class="pf-top">
    <label class="field"><span>${e(t('supplier'))} <b>*</b></span>
      <select name="supplier_id" required><option value="">${e(t('none'))}</option>${suppliers.map(s => `<option value="${s.id}">${e(s.name)}</option>`).join('')}</select>
    </label>
    <label class="field"><span>${e(t('invoiceNoShort'))}</span>
      <input name="invoice_no" maxlength="80" autocomplete="off" placeholder="${e(t('invoiceAutoNumber'))}">
    </label>
  </div>

  <div class="pf-lines-wrap">
    <div class="pf-lines-head">
      <span>${e(t('medicine'))}</span><span>${e(t('qty'))}</span><span>${e(t('purchasePrice'))}</span><span>${e(t('saleUnitSellingPrice'))}</span><span>${e(t('expiry'))}</span><span class="pf-num">${e(t('lineTotal'))}</span><span></span>
    </div>
    <div class="pf-lines" id="pf-lines"></div>
    <button type="button" class="btn btn-secondary pf-add" id="pf-add">${icon('plus',15)}<span>${e(t('addLine'))}</span></button>
  </div>

  <div class="pf-bottom">
    <label class="field pf-notes"><span>${e(t('notes'))}</span><textarea name="notes" rows="5" maxlength="500" placeholder="${e(t('notesHint'))}"></textarea></label>
    <div class="pf-total">
      <div class="pf-row"><span>${e(t('subtotal'))}</span><strong id="pf-subtotal">0.00</strong></div>
      <label class="pf-row pf-discount"><span>${e(t('discount'))} (${e(currency())})</span><input name="discount" type="number" step="0.01" min="0" value="0"></label>
      <div class="pf-row pf-grand"><span>${e(t('total'))}</span><strong id="pf-total">0.00</strong></div>
      <label class="pf-row pf-paid"><span>${e(t('paid'))} (${e(currency())})</span><input name="paid" type="number" step="0.01" min="0" value="0"></label>
      <div class="pf-row pf-balance"><span>${e(t('balanceDue'))}</span><b id="pf-balance">0.00</b></div>
      <label class="field"><span>${e(t('payment'))}</span>
        <select name="method">${['credit', 'cash', 'bank'].map(v => `<option value="${v}"${v === 'credit' ? ' selected' : ''}>${e(t(v))}</option>`).join('')}</select>
      </label>
      <label class="field"><span>${e(t('account'))}</span>
        <select name="account_id">${accounts.map(a => `<option value="${a.id}">${e(a.name)}</option>`).join('')}</select>
      </label>
    </div>
  </div>

  <div class="form-error" role="alert"></div>
  <footer class="form-footer pf-footer">
    <button type="button" class="btn btn-secondary" data-close>${e(t('cancel'))}</button>
    <button type="submit" class="btn btn-primary">${icon('check',16)}<span>${e(t('savePurchase'))}</span></button>
  </footer>
</form>`);

  // The dialog is wider than the default 580px: five figures and a date on one
  // row plus two prices per row do not fit a narrow window.
  m.root.querySelector('.modal').classList.add('modal-purchase');
  const form = m.root.querySelector('#purchase-form');
  const lines = form.querySelector('#pf-lines');
  const $ = selector => form.querySelector(selector);
  let index = 0;

  const lineTotal = line => round(Number(line.querySelector('[name=qty]').value) * Number(line.querySelector('[name=cost]').value));

  // Every figure in the right-hand box is derived from the rows above it.
  const recalc = () => {
    const subtotal = round([...lines.querySelectorAll('.pf-line')].reduce((sum, line) => sum + lineTotal(line), 0));
    const discount = Math.min(subtotal, Math.max(0, Number($('[name=discount]').value) || 0));
    const total = round(subtotal - discount);
    const paid = Number($('[name=paid]').value) || 0;
    $('#pf-subtotal').textContent = money(subtotal);
    $('#pf-total').textContent = money(total);
    const balance = round(total - paid);
    $('#pf-balance').textContent = money(Math.max(0, balance));
    $('#pf-balance').classList.toggle('pf-over', balance < -0.005);
    // Credit means the whole bill is owed; cash or bank needs an account to take
    // the money from, and bindPaymentAccount keeps that list to the right kind.
    const credit = $('[name=method]').value === 'credit';
    if (credit) {
      $('[name=paid]').value = 0;
      $('#pf-balance').textContent = money(total);
    } else if (!$('[name=paid]').dataset.touched) {
      $('[name=paid]').value = total;
      $('#pf-balance').textContent = money(0);
    }
    return {subtotal, total};
  };

  const addLine = medicineId => {
    const line = document.createElement('div');
    line.className = 'pf-line';
    line.dataset.line = String(++index);
    line.innerHTML = `
      <div class="pf-medicine">
        <div class="pf-medicine-pick">
          <select name="medicine_id" required aria-label="${e(t('medicine'))}">
            <option value="">${e(t('select'))}</option>
            ${medicines.map(option => `<option value="${option.id}"${String(option.id) === String(medicineId || '') ? ' selected' : ''}>${e(option.name)}</option>`).join('')}
          </select>
          <!-- The medicine that is not in the catalogue yet: receiving a
               delivery is exactly when a new medicine is noticed, so the row
               takes its name and prices here instead of sending the owner away
               to Medicines and back. It joins the catalogue and this line at
               once, and the stock comes from this very purchase. -->
          <button type="button" class="pf-new-medicine" title="${e(t('newMedicineHint'))}" aria-label="${e(t('newMedicine'))}">${icon('plus',14)}</button>
        </div>
        <div class="pf-quick" hidden>
          <input name="qm_name" maxlength="120" autocomplete="off" placeholder="${e(t('medicineName'))}" aria-label="${e(t('medicineName'))}">
          <input name="qm_unit" maxlength="20" autocomplete="off" placeholder="${e(t('unit'))}" aria-label="${e(t('unit'))}">
          <input name="qm_price" type="number" min="0" step="0.01" placeholder="${e(t('sellingPrice'))}" aria-label="${e(t('sellingPrice'))}">
          <button type="button" class="btn btn-primary pf-quick-save">${e(t('addMedicine'))}</button>
          <button type="button" class="icon-btn pf-quick-cancel" aria-label="${e(t('cancel'))}">${icon('close',14)}</button>
        </div>
        <div class="pf-batch">
          <input name="batch_no" maxlength="80" required aria-label="${e(t('batchNo'))}" placeholder="${e(t('batchNo'))}">
          ${multiLocation ? `<select name="location_id" aria-label="${e(t('stockLocation'))}">${locations.map(l => `<option value="${l.id}">${e(l.name)}</option>`).join('')}</select>` : `<input type="hidden" name="location_id" value="${locations[0]?.id || 1}">`}
        </div>
        <select name="unit" hidden aria-label="${e(t('unit'))}"></select>
      </div>
      <input name="qty" type="number" min="1" step="1" value="1" required aria-label="${e(t('qty'))}">
      <input name="cost" type="number" min="0" step="0.00000001" value="0" required aria-label="${e(t('purchasePrice'))}">
      <input name="price" type="number" min="0" step="0.01" value="0" aria-label="${e(t('sellingPrice'))}">
      <span class="pf-price-display" hidden></span>
      <input name="expiry" type="date" min="${today}" required aria-label="${e(t('expiry'))}">
      <span class="pf-line-total">0.00</span>
      <button type="button" class="icon-btn pf-remove" aria-label="${e(t('remove'))}">${icon('close',15)}</button>
      <div class="pf-unit-prices" hidden></div>`;
    lines.append(line);

    const paint = () => {
      line.querySelector('.pf-line-total').textContent = money(lineTotal(line));
      recalc();
    };
    line.querySelectorAll('input[type=number]').forEach(input => {
      input.oninput = paint;
      input.onchange = paint;
    });
    // Picking a medicine fills in the prices the shop already knows, so the
    // delivery can be received without retyping them. Both stay editable.
    line.querySelector('[name=medicine_id]').onchange = event => {
      const chosen = medicines.find(option => String(option.id) === String(event.target.value));
      const units=line.querySelector('[name=unit]');
      units.hidden=!chosen?.conversion_enabled;
      units.innerHTML=unitChoices(chosen).map(unit=>`<option value="${unit.key}">${e(unit.name)}</option>`).join('');
      const rates=line.querySelector('.pf-unit-prices');
      const priceInput=line.querySelector('[name=price]');
      const display=line.querySelector('.pf-price-display');
      rates.hidden=!chosen?.conversion_enabled;
      priceInput.hidden=!!chosen?.conversion_enabled;
      display.hidden=!chosen?.conversion_enabled;
      rates.innerHTML=chosen?.conversion_enabled?unitChoices(chosen).map(unit=>`
        <label><span>${e(t('sellingPrice'))} · ${e(unit.name)}</span>
          <input type="number" name="sell_${unit.key}" min="0" step="any" value="${unitSellingPrice(chosen,unit.key)}" required>
        </label>`).join(''):'';
      rates.querySelectorAll('input').forEach(input=>input.oninput=()=>{
        priceInput.value=String(Number(rates.querySelector('[name=sell_sale]').value)||0);
        display.textContent=money(Number(priceInput.value));
      });
      if (chosen) {
        if (chosen.cost !== undefined) line.querySelector('[name=cost]').value = unitPurchaseCost(chosen,'purchase');
        if (chosen.price !== undefined) priceInput.value = chosen.price;
        display.textContent=money(Number(priceInput.value));
      }
      paint();
    };
    line.querySelector('[name=unit]').onchange=event=>{
      const chosen=medicines.find(option=>String(option.id)===line.querySelector('[name=medicine_id]').value);
      if(chosen)line.querySelector('[name=cost]').value=unitPurchaseCost(chosen,event.target.value);
      paint();
    };
    // Adding a medicine from the delivery row. The small panel saves it in the
    // catalogue with its prices, then picks it on this line, so the delivery goes
    // on without a detour through the Medicines page and back.
    const quick = line.querySelector('.pf-quick');
    const quickSave = line.querySelector('.pf-quick-save');
    line.querySelector('.pf-new-medicine').onclick = () => {
      quick.hidden = !quick.hidden;
      if (!quick.hidden) quick.querySelector('[name=qm_name]').focus();
    };
    line.querySelector('.pf-quick-cancel').onclick = () => { quick.hidden = true; };
    quickSave.onclick = async () => {
      const name = quick.querySelector('[name=qm_name]').value.trim();
      if (!name) { toast(t('nameRequired')); quick.querySelector('[name=qm_name]').focus(); return; }
      const price = Number(quick.querySelector('[name=qm_price]').value) || 0;
      const cost = Number(line.querySelector('[name=cost]').value) || 0;
      quickSave.disabled = true;
      try {
        const saved = await api('saveMedicine', { record: {
          name,
          unit: quick.querySelector('[name=qm_unit]').value.trim() || 'piece',
          price: price || cost,
          cost,
          reorder_level: 0,
          active: 1
        } });
        await refreshOptions();
        const fresh = optionsFor('medicines');
        medicines.splice(0, medicines.length, ...fresh);
        const select = line.querySelector('[name=medicine_id]');
        select.innerHTML = `<option value="">${e(t('select'))}</option>` +
          fresh.map(option => `<option value="${option.id}"${Number(option.id) === Number(saved.id) ? ' selected' : ''}>${e(option.name)}</option>`).join('');
        select.value = String(saved.id);
        if (price) line.querySelector('[name=price]').value = round(price);
        quick.hidden = true;
        quick.querySelectorAll('input').forEach(input => { input.value = ''; });
        toast(t('medicineAdded'));
        paint();
        line.querySelector('[name=batch_no]').focus();
      } catch (failure) {
        toast(failure.message, 'error');
      } finally {
        quickSave.disabled = false;
      }
    };
    line.querySelector('.pf-remove').onclick = () => {
      // The last row is cleared instead of removed: a bill always has one line.
      if (lines.querySelectorAll('.pf-line').length === 1) {
        line.querySelectorAll('input').forEach(input => { if (input.type !== 'hidden') input.value = ''; });
        line.querySelector('[name=qty]').value = 1;
      } else line.remove();
      recalc();
    };
    paint();
    return line;
  };

  $('#pf-add').onclick = () => addLine().querySelector('[name=medicine_id]').focus();
  form.querySelectorAll('[name=discount],[name=paid]').forEach(input => {
    if (input.name === 'paid') input.oninput = () => { input.dataset.touched = '1'; recalc(); };
    else input.oninput = recalc;
  });
  $('[name=method]').onchange = recalc;
  // The cash and bank accounts are filtered and chosen by the shared helper, so
  // the dialog and the rest of the program agree on which account is which.
  bindPaymentAccount(form, {allowCredit: true});
  $('[name=method]').addEventListener('change', recalc);
  form.querySelector('[data-close]').onclick = m.close;

  form.onsubmit = async event => {
    event.preventDefault();
    const submit = form.querySelector('[type=submit]');
    const error = form.querySelector('.form-error');
    error.textContent = '';
    submit.disabled = true;
    try {
      const data = Object.fromEntries(new FormData(form));
      if (!data.supplier_id) throw new Error(t('chooseSupplier'));
      const rows = [...lines.querySelectorAll('.pf-line')];
      // The row's short labels (qty, cost, price) become the contract's names
      // (quantity, cost, price); purchasePayload sends them to the service.
      const items = rows.map(line => {
        const values = Object.fromEntries([...line.querySelectorAll('[name]')].map(field => [field.name, field.value]));
        return {...values, quantity: values.qty};
      });
      if (items.some(item => !item.medicine_id)) throw new Error(t('chooseMedicine'));
      if (items.some(item => !item.batch_no)) throw new Error(t('batchRequired'));
      if (items.some(item => !item.expiry)) throw new Error(t('expiryRequired'));
      if (Number(data.paid) > 0 && data.method === 'credit') throw new Error(t('chooseCashForPart'));
      const result = await api('purchase', purchasePayload(data, items));
      await refreshOptions();
      toast(t('recordSaved'));
      m.close();
      await onSaved?.();
      return result;
    } catch (failure) {
      error.textContent = failure.message;
      submit.disabled = false;
    }
  };

  addLine();
  // Save Purchase is the obvious last step, so it starts enabled and the first
  // empty row is where the cursor goes.
  form.querySelector('[name=supplier_id]').focus();
  return m;
}
