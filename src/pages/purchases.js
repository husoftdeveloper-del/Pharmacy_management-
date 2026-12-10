import {api,state,money,escapeHTML as e,dateTime} from '../scripts/api.js';
import {t} from '../scripts/i18n.js';
import {icon,button,table,modal,form,field,bindForm,toast,run,badge,refreshOptions,optionsFor} from '../components/ui.js';
import {openReturn,showDocument} from '../components/documents.js';
import {purchasePayload} from '../scripts/payloads.js';
import {bindPaymentAccount} from '../components/payment-fields.js';
import {newPurchase} from '../components/new-purchase.js';

/* Purchases: every received purchase with its supplier, date, total, balance
   due and who recorded it. New Purchase keeps the batch-aware receiving form. */
export async function render(root){
  root.innerHTML=`
    <header class="page-heading purchase-heading">
      <div><h1>${e(t('purchases'))}</h1></div>
      <div class="heading-actions">${button(t('newPurchase'),'plus','primary','id="new-purchase"')}</div>
    </header>
    <section class="card purchase-search-card">
      <label class="purchase-search">${icon('search',18)}<input id="purchase-search" type="search" autocomplete="off" placeholder="${e(t('search'))}" aria-label="${e(t('search'))}"></label>
    </section>
    <section class="card purchase-card">
      <div class="table-scroll"><table class="purchase-table">
        <thead><tr><th>${e(t('invoiceNoShort'))}</th><th>${e(t('supplier'))}</th><th>${e(t('date'))}</th><th>${e(t('total'))}</th><th>${e(t('balanceDue'))}</th><th>${e(t('recordedBy'))}</th><th class="text-end">${e(t('actions'))}</th></tr></thead>
        <tbody id="purchase-rows"></tbody>
      </table></div>
    </section>`;

  let rows=[],search='',timer;
  const paint=()=>{
    const term=search.trim().toLowerCase();
    const visible=term?rows.filter(row=>[row.invoice_no,row.supplier,row.recorded_by].some(value=>String(value||'').toLowerCase().includes(term))):rows;
    root.querySelector('#purchase-rows').innerHTML=visible.length?visible.map(row=>`<tr>
        <td><span class="mono">${e(row.invoice_no)}</span>${badge(row.status)}</td>
        <td>${row.supplier?e(row.supplier):'<span class="muted">—</span>'}</td>
        <td class="muted nowrap">${e(dateTime(row.date))}</td>
        <td class="nowrap">${money(row.total)}</td>
        <td class="nowrap"><strong class="${row.due>0?'negative':'positive'}">${money(row.due)}</strong></td>
        <td>${row.recorded_by?e(row.recorded_by):'<span class="muted">—</span>'}</td>
        <td class="text-end nowrap"><button class="btn btn-ghost btn-sm" data-view="${row.id}">${e(t('view'))}</button><button class="btn btn-ghost btn-sm" data-return="${row.id}">${e(t('return'))}</button></td>
      </tr>`).join(''):`<tr><td colspan="7" class="purchase-empty-cell"><div class="purchase-empty"><div class="purchase-empty-icon">${icon('clipboard',26)}</div><h3>${e(t(search?'noPurchaseMatch':'noPurchases'))}</h3><p>${e(t('noPurchasesHint'))}</p></div></td></tr>`;
    root.querySelectorAll('[data-view]').forEach(node=>node.onclick=()=>run(()=>showDocument('purchase',Number(node.dataset.view))));
    root.querySelectorAll('[data-return]').forEach(node=>node.onclick=()=>run(()=>openReturn('purchase',Number(node.dataset.return),load)));
  };
  async function load(){
    const book=await api('purchaseBook');
    rows=book.rows||[];
    paint();
  }
  root.querySelector('#purchase-search').oninput=event=>{search=event.target.value;clearTimeout(timer);timer=setTimeout(paint,160);};

  // New Purchase lives in its own file: the form is long enough to read on its
  // own, and this page only owns the list.
  root.querySelector('#new-purchase').onclick=()=>newPurchase(load);
  await run(load);
  return ()=>clearTimeout(timer);
}
