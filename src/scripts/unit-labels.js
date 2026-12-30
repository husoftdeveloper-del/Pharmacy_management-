export function unitChoices(medicine) {
  if (!medicine?.conversion_enabled) return [{key:'sale',name:medicine?.unit||'piece',factor:1}];
  const sale = Number(medicine.sale_to_smallest);
  return [
    {key:'purchase',name:medicine.purchase_unit,factor:Number(medicine.purchase_to_sale)*sale},
    {key:'sale',name:medicine.sale_unit,factor:sale},
    {key:'smallest',name:medicine.smallest_unit,factor:1}
  ];
}
export const unitChoice = (medicine,key) => unitChoices(medicine).find(unit=>unit.key===key)||unitChoices(medicine)[0];
export function unitSellingPrice(medicine,key) {
  const choice=unitChoice(medicine,key);
  if(!medicine?.conversion_enabled)return Number(medicine?.price)||0;
  const configured=key==='purchase'?medicine.purchase_unit_price:key==='smallest'?medicine.smallest_unit_price:medicine.price;
  return configured==null?Number(medicine.price)*choice.factor/unitChoice(medicine,'sale').factor:Number(configured);
}
export function unitPurchaseCost(medicine,key) {
  const choice=unitChoice(medicine,key);
  if(!medicine?.conversion_enabled)return Number(medicine?.cost)||0;
  const purchase=unitChoice(medicine,'purchase');
  return Number(medicine.purchase_unit_cost??Number(medicine.cost)*Number(medicine.purchase_to_sale))*choice.factor/purchase.factor;
}
export function stockText(medicine,stock) {
  if (!medicine?.conversion_enabled) return `${stock} ${medicine?.unit||''}`.trim();
  return unitChoices(medicine).map(unit=>`${Number((Number(stock)/unit.factor).toFixed(4))} ${unit.name}`).join(' · ');
}
export function stockParts(medicine,stock) {
  if(!medicine?.conversion_enabled)return [{name:medicine?.unit||'',quantity:Number(stock)||0}];
  let remaining=Math.max(0,Number(stock)||0);
  const parts=[],seen=new Set();
  for(const unit of unitChoices(medicine)){
    if(seen.has(unit.factor))continue;
    seen.add(unit.factor);
    const quantity=Math.floor(remaining/unit.factor);
    remaining-=quantity*unit.factor;
    if(quantity)parts.push({name:unit.name,quantity});
  }
  return parts.length?parts:[{name:medicine.smallest_unit,quantity:0}];
}
