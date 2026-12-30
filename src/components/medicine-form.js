import {api,state,escapeHTML as e,today} from '../scripts/api.js';
import {t} from '../scripts/i18n.js';
import {icon,modal,toast,run} from './ui.js';

/* The New Medicine form: name, barcode with a side-icon generator, generic name,
   brand, company, category, dosage form, unit, reorder level and quantity, both
   prices, and a collapsible Opening Stock section that creates the first batch.
   Saving goes through the saveMedicine channel so the catalogue entry and its
   opening batch are written together. */
const dosageForms=['tablet','capsule','syrup','suspension','injection','cream','ointment','drops','inhaler','sachet','powder','spray','other'];
const units=['piece','tablet','capsule','bottle','box','strip','sachet','ml','gram','tube','vial','ampoule'];
const barcodeTypes=[{value:'internal',label:'internal'},{value:'manufacturer',label:'manufacturer'}];

const option=(values,current)=>(values||[]).map(item=>{
  const value=item.value??item.id??item;
  const label=item.label??item.name??t(value)??value;
  return `<option value="${e(value)}" ${String(value)===String(current??'')?'selected':''}>${e(label)}</option>`;
}).join('');

const withCurrent=(list,current)=>current&&!list.includes(current)?[current,...list]:list;

function select(name,label,values,current,placeholder=t('select')){return `<label class="mf-field"><span>${e(label)}</span><span class="mf-select">${icon('chevron',15)}<select name="${e(name)}"><option value="">${e(placeholder)}</option>${option(values,current)}</select></span></label>`;}
function input(name,label,value='',type='text',extra=''){return `<label class="mf-field"><span>${e(label)}</span><input name="${e(name)}" type="${type}" value="${e(value)}" ${type==='number'?'step="any" min="0"':''} maxlength="${type==='number'?18:180}" autocomplete="off" ${extra}></label>`;}

export function medicineForm(record={},editing=false){
  const categories=state.options.categories||[];
  const companies=state.options.manufacturers||[];
  return `<form class="medicine-form" novalidate>
    <div class="mf-grid">
      <label class="mf-field mf-full"><span>${e(t('name'))} <b>*</b></span><input name="name" value="${e(record.name??'')}" maxlength="180" autocomplete="off" required></label>
      <label class="mf-field"><span>${e(t('barcode'))}</span><span class="barcode-input-wrap"><input name="barcode" value="${e(record.barcode??'')}" maxlength="64" autocomplete="off" placeholder="${e(t('barcodePlaceholder'))}"><button class="barcode-generate-btn" type="button" data-generate-barcode aria-label="${e(t('generateBarcode'))}" title="${e(t('generateBarcode'))}">${icon('barcode',19)}</button></span></label>
      ${select('barcode_type',t('barcodeType'),barcodeTypes,record.barcode_type||'internal')}
      ${input('generic_name',t('genericName'),record.generic_name??'')}
      ${input('brand',t('brand'),record.brand??'')}
      ${select('manufacturer_id',t('company'),companies,record.manufacturer_id,t('none'))}
      ${select('category_id',t('category'),categories,record.category_id,t('none'))}
      ${select('dosage_form',t('dosageForm'),dosageForms,record.dosage_form||'')}
      ${select('unit',t('unit'),withCurrent(units,record.unit),record.unit||'piece')}
      <label class="mf-field"><span>${e(t('unitConversion'))}</span><select name="conversion_enabled"><option value="0" ${!record.conversion_enabled?'selected':''}>${e(t('disabled'))}</option><option value="1" ${record.conversion_enabled?'selected':''}>${e(t('enabled'))}</option></select></label>
      <div class="mf-grid mf-full" data-unit-fields ${record.conversion_enabled?'':'hidden'}>
        <div class="unit-setup-intro mf-full">
          <strong>${e(t('unitQuickSetup'))}</strong><small>${e(t('unitQuickSetupHint'))}</small>
          <div class="unit-setup-presets">
            <button type="button" data-unit-preset="strips">Box · Strip · Tablet</button>
            <button type="button" data-unit-preset="tablets">Box · Tablet</button>
          </div>
        </div>
        ${input('purchase_unit',t('purchaseUnit'),record.purchase_unit||'Box')}
        ${input('sale_unit',t('saleUnit'),record.sale_unit||'Strip')}
        ${input('smallest_unit',t('smallestUnit'),record.smallest_unit||'Tablet')}
        ${input('purchase_to_sale',t('saleUnitsPerPurchase'),record.purchase_to_sale||1,'number','')}
        ${input('sale_to_smallest',t('smallestUnitsPerSale'),record.sale_to_smallest||1,'number','')}
        ${input('purchase_unit_cost',t('purchaseUnitCost'),record.purchase_unit_cost??'','number')}
        ${input('purchase_unit_price',t('purchaseUnitSellingPrice'),record.purchase_unit_price??'','number')}
        ${input('unit_sale_price',t('saleUnitSellingPrice'),record.price??'','number')}
        ${input('smallest_unit_price',t('smallestUnitSellingPrice'),record.smallest_unit_price??'','number')}
        <div class="unit-setup-preview mf-full" data-unit-preview aria-live="polite"></div>
      </div>
      <label class="mf-field"><span>${e(t('reorderLevel'))}</span><input name="reorder_level" type="number" min="0" step="1" value="${e(record.reorder_level??0)}"><small>${e(t('reorderLevelHint'))}</small></label>
      ${input('reorder_qty',t('reorderQty'),record.reorder_qty??0,'number')}
      <div data-legacy-prices>${editing?input('cost',t('purchasePrice'),record.cost??0,'number')+input('price',t('sellingPrice'),record.price??'','number','required'):''}</div>
      ${input('storage',t('storage'),record.storage??'')}
    </div>
    ${editing?`<details class="opening-stock add-stock"><summary><span class="opening-stock-icon">${icon('box',17)}</span><span>${e(t('addStock'))}</span>${icon('chevron',16)}</summary>
      <p class="add-stock-hint">${e(t('addStockHint'))}</p>
      <div class="mf-grid opening-grid">
        ${input('add_quantity',t('quantity'),'','number')}
        <label class="mf-field"><span>${e(t('expiry'))}</span><input name="add_expiry" type="date" min="${e(today())}" value=""></label>
        ${input('add_cost',t('purchasePrice'),'','number')}
        ${input('add_price',t('sellingPrice'),'','number')}
      </div></details>`:`<details class="opening-stock" ${record.openingOpen?'open':''}><summary><span class="opening-stock-icon">${icon('box',17)}</span><span>${e(t('openingStock'))}</span>${icon('chevron',16)}</summary>
      <div class="mf-grid opening-grid">
        ${input('opening_quantity',t('quantity'),'','number')}
        <label class="mf-field"><span>${e(t('expiry'))}</span><input name="opening_expiry" type="date" min="${e(today())}" value=""></label>
        <div data-legacy-prices>${input('opening_cost',t('purchasePrice'),'','number')}${input('opening_price',t('sellingPrice'),'','number','required')}</div>
      </div></details>`}
    <div class="form-error" role="alert"></div>
    <footer class="medicine-form-footer">
      <button class="btn btn-secondary" type="button" data-cancel>${e(t('cancel'))}</button>
      ${editing?'':`<button class="btn btn-soft" type="button" data-save-new>${e(t('saveAndNew'))}</button>`}
      <button class="btn btn-primary" type="submit">${e(editing?t('save'):t('save'))}</button>
    </footer>
  </form>`;
}

function readForm(form){
  const data=new FormData(form);
  const value=name=>String(data.get(name)??'').trim();
  const numeric=name=>value(name)===''?0:Number(value(name));
  const opening=form.querySelector('[name=opening_quantity]')?{
    quantity:numeric('opening_quantity'),expiry:value('opening_expiry'),
    cost:numeric('opening_cost'),price:numeric('opening_price')
  }:null;
  const record={
    name:value('name'),generic_name:value('generic_name'),brand:value('brand'),barcode:value('barcode'),
    barcode_type:value('barcode_type')||'internal',dosage_form:value('dosage_form'),
    category_id:value('category_id')||null,manufacturer_id:value('manufacturer_id')||null,
    unit:value('unit')||'piece',cost:opening?opening.cost:numeric('cost'),price:opening?opening.price:numeric('price'),
    reorder_level:numeric('reorder_level'),reorder_qty:numeric('reorder_qty'),storage:value('storage'),
    conversion_enabled:numeric('conversion_enabled'),purchase_unit:value('purchase_unit'),
    sale_unit:value('sale_unit'),smallest_unit:value('smallest_unit'),
    purchase_to_sale:numeric('purchase_to_sale'),sale_to_smallest:numeric('sale_to_smallest'),
    purchase_unit_cost:numeric('purchase_unit_cost'),purchase_unit_price:numeric('purchase_unit_price'),
    smallest_unit_price:numeric('smallest_unit_price')
  };
  if(record.conversion_enabled){
    record.unit=record.sale_unit;
    record.price=numeric('unit_sale_price');
    record.cost=Math.round(record.purchase_unit_cost/record.purchase_to_sale*100)/100;
    if(opening){opening.cost=record.purchase_unit_cost;opening.price=record.price;}
  }
  if(opening&&opening.quantity>0)record.opening_stock={quantity:opening.quantity,expiry:opening.expiry,cost:opening.cost,unit:'purchase'};
  // The edit form can also book extra stock: a positive quantity becomes a new
  // batch with its own expiry, stored as a stock adjustment.
  const addition=form.querySelector('[name=add_quantity]')?{
    quantity:numeric('add_quantity'),expiry:value('add_expiry'),
    cost:value('add_cost')===''?undefined:numeric('add_cost'),
    price:value('add_price')===''?undefined:numeric('add_price')
  }:null;
  if(addition&&addition.quantity>0)record.add_stock=addition;
  return record;
}

/* Correcting what was written in wrong. A medicine's batch carries the expiry
   date the whole expiry watch is built on, and until now there was no way back
   from a date typed a year off: the edit form only ever added stock. This small
   dialog lists the batches that are actually there, opens on the nearest one
   (the same date the catalogue row shows) and changes the date, the batch number
   or the shelf. Quantity stays out of it, so the stock movements still add up. */
export async function openBatchForm(record={},done){
  const medicineId=Number(record.id||0);
  if(!medicineId)return;
  const data=await run(()=>api('medicineBatches',{medicineId}));
  if(!data)return;
  const batches=data.batches||[];
  if(!batches.length){
    toast(t('noBatches'),'error');
    return;
  }
  const nearest=batches.find(row=>row.batch_no===data.nearest)||batches[0];
  const locations=state.options.locations||[];
  const m=modal(t('editBatch'),`<form class="medicine-form" novalidate>
    <div class="mf-grid">
      <label class="mf-field mf-full"><span>${e(t('medicine'))}</span><input name="medicine" value="${e(data.medicine.name||'')}" disabled></label>
      <label class="mf-field mf-full"><span>${e(t('batch'))}</span>
        <span class="mf-select">${icon('chevron',15)}<select name="batch_id">${batches.map(row=>`<option value="${row.id}" ${row.id===nearest.id?'selected':''}>${e(row.batch_no)} · ${e(row.expiry||'—')} · ${e(String(row.quantity))} ${e(t('piece'))}</option>`).join('')}</select></span>
      </label>
      <label class="mf-field"><span>${e(t('expiry'))}</span><input name="expiry" type="date" value="${e(nearest.expiry||'')}" required></label>
      <label class="mf-field"><span>${e(t('batchNo'))}</span><input name="batch_no" value="${e(nearest.batch_no||'')}" maxlength="80" autocomplete="off"></label>
      <label class="mf-field"><span>${e(t('location'))}</span><span class="mf-select">${icon('chevron',15)}<select name="location_id">${locations.map(location=>`<option value="${location.value??location.id}" ${Number(location.value??location.id)===Number(nearest.location_id)?'selected':''}>${e(location.label??location.name??'')}</option>`).join('')}</select></span></label>
    </div>
    <p class="add-stock-hint">${e(t('editBatchHint'))}</p>
    <div class="form-error" role="alert"></div>
    <footer class="medicine-form-footer">
      <button class="btn btn-secondary" type="button" data-cancel>${e(t('cancel'))}</button>
      <button class="btn btn-primary" type="submit">${e(t('save'))}</button>
    </footer></form>`);
  const form=m.root.querySelector('form');
  const error=form.querySelector('.form-error');
  const submit=form.querySelector('[type=submit]');
  // Choosing another batch fills the three fields from that batch, so the
  // dialog always shows what is about to be changed.
  form.querySelector('[name=batch_id]').onchange=event=>{
    const chosen=batches.find(row=>row.id===Number(event.target.value));
    if(!chosen)return;
    form.querySelector('[name=expiry]').value=chosen.expiry||'';
    form.querySelector('[name=batch_no]').value=chosen.batch_no||'';
    form.querySelector('[name=location_id]').value=String(chosen.location_id??'');
  };
  form.querySelector('[data-cancel]').onclick=()=>m.close();
  form.onsubmit=async event=>{
    event.preventDefault();
    error.textContent='';
    const payload={
      id:Number(form.querySelector('[name=batch_id]').value),
      expiry:form.querySelector('[name=expiry]').value,
      batch_no:form.querySelector('[name=batch_no]').value.trim(),
      location_id:form.querySelector('[name=location_id]').value||nearest.location_id
    };
    if(!payload.expiry){error.textContent=t('expiryRequired');return;}
    submit.disabled=true;
    const saved=await run(()=>api('updateBatch',payload));
    submit.disabled=false;
    if(!saved)return;
    toast(t('recordSaved'));
    m.close();
    await done?.();
  };
}

export function openMedicineForm(record={},done){
  const editing=Boolean(record.id);
  // The form is a plain set of inputs, so the id it edits is kept here: without
  // it the save would look like a brand-new medicine and hit the unique barcode.
  const editingId=editing?Number(record.id):null;
  const m=modal(t(editing?'editMedicine':'newMedicine'),medicineForm(record,editing));
  m.root.querySelector('.modal').classList.add('modal-medicine');
  const form=m.root.querySelector('form');
  const toggleUnits=()=>{
    const enabled=form.querySelector('[name=conversion_enabled]').value==='1';
    form.querySelector('[data-unit-fields]').hidden=!enabled;
    form.querySelectorAll('[data-legacy-prices]').forEach(node=>node.hidden=enabled);
  };
  form.querySelector('[name=conversion_enabled]').onchange=toggleUnits;
  toggleUnits();
  const field=name=>form.querySelector(`[name=${name}]`);
  const updateUnitPreview=()=>{
    const purchase=field('purchase_unit').value.trim()||t('purchaseUnit');
    const sale=field('sale_unit').value.trim()||t('saleUnit');
    const smallest=field('smallest_unit').value.trim()||t('smallestUnit');
    const perPurchase=Number(field('purchase_to_sale').value)||0;
    const perSale=Number(field('sale_to_smallest').value)||0;
    form.querySelector('[data-unit-preview]').textContent=`1 ${purchase} = ${perPurchase} ${sale} = ${perPurchase*perSale} ${smallest} · 1 ${sale} = ${perSale} ${smallest}`;
    field('purchase_to_sale').parentElement.querySelector('span').textContent=`1 ${purchase} = … ${sale}`;
    field('sale_to_smallest').parentElement.querySelector('span').textContent=`1 ${sale} = … ${smallest}`;
    for(const [name,label,unit] of [
      ['purchase_unit_cost','purchasePrice',purchase],['purchase_unit_price','sellingPrice',purchase],
      ['unit_sale_price','sellingPrice',sale],['smallest_unit_price','sellingPrice',smallest]
    ])field(name).parentElement.querySelector('span').textContent=`${t(label)} · ${unit}`;
  };
  for(const name of ['purchase_unit','sale_unit','smallest_unit','purchase_to_sale','sale_to_smallest'])field(name).addEventListener('input',updateUnitPreview);
  form.querySelectorAll('[data-unit-preset]').forEach(button=>button.onclick=()=>{
    const tablets=button.dataset.unitPreset==='tablets';
    for(const [name,value] of Object.entries({purchase_unit:'Box',sale_unit:tablets?'Tablet':'Strip',smallest_unit:'Tablet',purchase_to_sale:10,sale_to_smallest:tablets?1:10}))field(name).value=value;
    updateUnitPreview();
  });
  updateUnitPreview();
  const error=form.querySelector('.form-error');
  const submit=form.querySelector('[type=submit]');
  let busy=false;

  const clear=()=>{
    for(const field of form.querySelectorAll('input,select'))field.value='';
    form.querySelector('[name=barcode_type]').value='internal';
    form.querySelector('[name=unit]').value='piece';
    form.querySelector('[name=conversion_enabled]').value='0';
    for(const [key,value] of Object.entries({purchase_unit:'Box',sale_unit:'Strip',smallest_unit:'Tablet',purchase_to_sale:1,sale_to_smallest:1}))form.querySelector(`[name=${key}]`).value=value;
    for(const key of ['purchase_unit_cost','purchase_unit_price','unit_sale_price','smallest_unit_price'])form.querySelector(`[name=${key}]`).value='';
    toggleUnits();
    updateUnitPreview();
    form.querySelector('[name=reorder_level]').value='0';
    form.querySelector('[name=reorder_qty]').value='0';
    for(const name of ['opening_quantity','opening_expiry','opening_cost','opening_price','add_quantity','add_expiry','add_cost','add_price'])if(form.querySelector(`[name=${name}]`))form.querySelector(`[name=${name}]`).value='';
    form.querySelector('.opening-stock')?.removeAttribute('open');
    form.querySelector('[name=name]').focus();
  };
  const save=async(keepOpen)=>{
    if(busy)return;busy=true;submit.disabled=true;error.textContent='';
    try{
      const record=readForm(form);
      if(editingId)record.id=editingId;
      if(!record.name){error.textContent=t('nameRequired');return;}
      if(!editing&&!(record.price>0)){error.textContent=t('priceRequired');if(record.conversion_enabled){field('unit_sale_price').focus();}else{form.querySelector('.opening-stock').open=true;field('opening_price').focus();}return;}
      if(record.opening_stock&&!record.opening_stock.expiry){form.querySelector('.opening-stock').open=true;error.textContent=t('openingExpiryRequired');return;}
      if(record.add_stock&&!record.add_stock.expiry){
        const stockSection=form.querySelector('.add-stock');
        stockSection.open=true;error.textContent=t('addStockExpiryRequired');stockSection.querySelector('[name=add_expiry]').focus();return;
      }
      await api('saveMedicine',{record});
      toast(t('recordSaved'));
      await done?.();
      if(keepOpen){clear();}else{m.close();}
    }catch(failure){error.textContent=failure.message;}finally{busy=false;submit.disabled=false;}
  };
  submit.onclick=ev=>{ev.preventDefault();save(false);};
  form.onsubmit=ev=>{ev.preventDefault();save(false);};
  form.querySelector('[data-save-new]')?.addEventListener('click',()=>save(true));
  form.querySelector('[data-cancel]').onclick=()=>m.close();
  form.querySelector('[data-generate-barcode]').onclick=async ev=>{
    const button=ev.currentTarget;button.disabled=true;
    await run(async()=>{const result=await api('generateBarcode');form.querySelector('[name=barcode]').value=result.value;toast(t('barcodeGenerated'));});
    button.disabled=false;
  };
  setTimeout(()=>form.querySelector('[name=name]')?.focus(),40);
  return m;
}
