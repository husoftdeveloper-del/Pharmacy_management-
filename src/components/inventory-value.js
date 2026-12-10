import {api,state,money,escapeHTML as e} from '../scripts/api.js';
import {t} from '../scripts/i18n.js';
import {icon,modal} from '../components/ui.js';

/* Where the Inventory Value box comes from, in plain words.
   The box shows one figure. This dialog shows which batches make that figure,
   how it moved this month, and what the shelves would bring in if they sold out
   today. Every number comes from the same call the box uses (inventoryValue),
   so the dialog can never disagree with the box. Nothing is written here.

   It is a dialog rather than a page on purpose: it opens from the box on the
   dashboard, so it needs no new menu entry and no new permission. */
const currencyOf=book=>e(book.currency||state.preferences.currency||'');
const amount=(book,value)=>'<span class="iv-money"><small>'+currencyOf(book)+'</small>'+money(value)+'</span>';

export async function openInventoryValue(){
  const book=await api('inventoryValue');
  const totals=book.totals||{},moved=book.moved||{};
  const num=value=>new Intl.NumberFormat(document.documentElement.lang||'en').format(Number(value)||0);
  const row=(label,value,cls)=>'<div class="iv-row '+cls+'"><span>'+e(label)+'</span><strong>'+value+'</strong></div>';
  const heading=label=>'<h3 class="iv-section-title">'+e(t(label))+'</h3>';
  const table=(head,rows)=>rows.length
    ?'<div class="table-scroll"><table class="iv-table"><thead><tr>'+head+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>'
    :'<p class="iv-note">'+e(t('noData'))+'</p>';

  const batchRows=(book.batches||[]).map(item=>'<tr>'+
    '<td><span class="table-name">'+e(item.name)+'</span></td>'+
    '<td class="mono">'+e(item.batch_no||'-')+'</td>'+
    '<td class="nowrap">'+(item.expired?'<span class="badge warn">'+e(t('expired'))+'</span>':e(item.expiry||'-'))+'</td>'+
    '<td class="text-end">'+num(item.quantity)+'</td>'+
    '<td class="text-end nowrap">'+money(item.cost)+'</td>'+
    '<td class="text-end nowrap">'+money(item.value)+'</td>'+
  '</tr>');

  const expiryRows=(book.expiry||[]).map(item=>'<tr>'+
    '<td class="nowrap">'+(item.past?'<span class="badge warn">'+e(t('expired'))+'</span>':e(item.month))+'</td>'+
    '<td class="text-end">'+num(item.batches)+'</td>'+
    '<td class="text-end">'+num(item.quantity)+'</td>'+
    '<td class="text-end nowrap">'+money(item.value)+'</td>'+
  '</tr>');

  const body='<div class="iv-dialog">'+
    '<section class="iv-hero">'+
      '<span class="iv-hero-icon">'+icon('coins',20)+'</span>'+
      '<div><span class="iv-hero-label">'+e(t('stockValue'))+'</span>'+
      '<div class="iv-hero-amount">'+amount(book,totals.inventoryValue||0)+'</div>'+
      '<p>'+e(t('inventoryValueAtCost'))+'</p></div>'+
    '</section>'+

    '<div class="iv-grid">'+
      row(t('retailValue'),amount(book,totals.retailValue||0),'')+
      row(t('shelfProfit'),amount(book,book.shelfProfit||0),'')+
      row(t('shelfUnits'),num(totals.units),'')+
      row(t('batches'),num(totals.batches),'')+
      row(t('expiringValue'),amount(book,totals.expiringValue||0),'')+
      row(t('expiredValue'),amount(book,totals.expiredValue||0),'')+
    '</div>'+

    heading('howItIsCounted')+
    '<ol class="iv-steps">'+
      '<li><strong>'+e(t('stepPurchase'))+'</strong><span>'+e(t('stepPurchaseHint'))+'</span></li>'+
      '<li><strong>'+e(t('stepSale'))+'</strong><span>'+e(t('stepSaleHint'))+'</span></li>'+
      '<li><strong>'+e(t('stepReturn'))+'</strong><span>'+e(t('stepReturnHint'))+'</span></li>'+
      '<li><strong>'+e(t('stepNotProfit'))+'</strong><span>'+e(t('stepNotProfitHint'))+'</span></li>'+
    '</ol>'+

    heading('movedThisMonth')+
    '<div class="iv-grid iv-grid-moved">'+
      row(t('addedByPurchases'),'+ '+amount(book,moved.added||0),'plus')+
      row(t('takenBySales'),'- '+amount(book,moved.sold||0),'minus')+
      row(t('backFromReturns'),'+ '+amount(book,moved.restocked||0),'plus')+
      row(t('writtenOffReturns'),'- '+amount(book,moved.writtenOff||0),'minus')+
    '</div>'+
    '<p class="iv-note">'+e(t('movedThisMonthHint'))+'</p>'+

    heading('biggestBatches')+
    table('<th>'+e(t('medicine'))+'</th><th>'+e(t('batchShort'))+'</th><th>'+e(t('expiry'))+
      '</th><th class="text-end">'+e(t('quantity'))+'</th><th class="text-end">'+e(t('cost'))+
      '</th><th class="text-end">'+e(t('value'))+'</th>',batchRows)+
    '<p class="iv-note">'+e(t('biggestBatchesHint'))+'</p>'+

    heading('expiryByMonth')+
    table('<th>'+e(t('expiry'))+'</th><th class="text-end">'+e(t('batches'))+
      '</th><th class="text-end">'+e(t('quantity'))+'</th><th class="text-end">'+e(t('value'))+'</th>',expiryRows)+
    '<p class="iv-note">'+e(t('expiryByMonthHint'))+'</p>'+

    '<p class="iv-formula">'+e(t('inventoryValueFormula'))+'</p>'+
  '</div>';

  const dialog=modal(t('stockValue'),body+'<div class="iv-actions">'+
    '<button class="btn btn-secondary" type="button" data-go="inventory">'+icon('box',16)+'<span>'+e(t('inventory'))+'</span></button>'+
    '<button class="btn btn-secondary" type="button" data-go="reports">'+icon('chart',16)+'<span>'+e(t('inventoryReport'))+'</span></button>'+
    '<button class="btn btn-primary" type="button" data-close-dialog>'+icon('check',16)+'<span>'+e(t('close'))+'</span></button>'+
  '</div>',true);
  dialog.root.querySelector('[data-close-dialog]').onclick=dialog.close;
  dialog.root.querySelectorAll('[data-go]').forEach(node=>node.onclick=()=>{
    const page=node.dataset.go;
    dialog.close();
    window.dispatchEvent(new CustomEvent('navigate',{detail:{page}}));
  });
  return dialog;
}
