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
export function stockText(medicine,stock) {
  if (!medicine?.conversion_enabled) return `${stock} ${medicine?.unit||''}`.trim();
  return unitChoices(medicine).map(unit=>`${Number((Number(stock)/unit.factor).toFixed(4))} ${unit.name}`).join(' · ');
}
