'use strict';

// Quantities in enabled medicines are stored in whole smallest units. Prices
// on the medicine are per sale unit; batch costs are per smallest unit.
function unitSettings(record = {}) {
  const enabled = Number(record.conversion_enabled || 0);
  if (![0, 1].includes(enabled)) throw new Error('Invalid unit conversion setting.');
  if (!enabled) return {
    conversion_enabled: 0, purchase_unit: '', sale_unit: '', smallest_unit: '',
    purchase_to_sale: 1, sale_to_smallest: 1
  };
  const label = key => {
    const value = String(record[key] || '').trim();
    if (!value || value.length > 40) throw new Error('Enter all three unit names.');
    return value;
  };
  const ratio = key => {
    const value = Number(record[key]);
    if (!Number.isSafeInteger(value) || value < 1 || value > 100000)
      throw new Error('Conversion ratios must be positive whole numbers up to 100000.');
    return value;
  };
  const purchase_unit = label('purchase_unit'), sale_unit = label('sale_unit'), smallest_unit = label('smallest_unit');
  const purchase_to_sale = ratio('purchase_to_sale'), sale_to_smallest = ratio('sale_to_smallest');
  if ((purchase_unit.toLowerCase() === sale_unit.toLowerCase() && purchase_to_sale !== 1) ||
      (sale_unit.toLowerCase() === smallest_unit.toLowerCase() && sale_to_smallest !== 1) ||
      (purchase_unit.toLowerCase() === smallest_unit.toLowerCase() && purchase_to_sale * sale_to_smallest !== 1))
    throw new Error('Identical unit names must have a ratio of 1.');
  return { conversion_enabled: 1, purchase_unit, sale_unit, smallest_unit, purchase_to_sale, sale_to_smallest };
}

function unitInfo(medicine, kind = 'sale') {
  if (!['purchase', 'sale', 'smallest'].includes(kind)) throw new Error('Invalid unit selection.');
  if (!medicine.conversion_enabled) return { name: medicine.unit || 'piece', factor: 1 };
  const factor = kind === 'purchase' ? medicine.purchase_to_sale * medicine.sale_to_smallest :
    kind === 'sale' ? medicine.sale_to_smallest : 1;
  return { name: medicine[kind + '_unit'], factor };
}

function unitQuantity(value, medicine, kind = 'sale') {
  const info = unitInfo(medicine, kind);
  const quantity = Number(value);
  const base = quantity * info.factor;
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1000000 ||
      base < 0.999999 || base > 1000000000 || Math.abs(base - Math.round(base)) > 0.000001)
    throw new Error('Quantity must convert to a whole number of smallest units.');
  return { quantity: Math.round(base), entered: quantity, name: info.name, factor: info.factor, kind };
}

function unitPrices(record, previous = {}) {
  if (!record.conversion_enabled) return {
    purchase_unit_cost: null, purchase_unit_price: null, smallest_unit_price: null
  };
  const price = (key, fallback) => {
    const value = Number(record[key] ?? previous[key] ?? fallback);
    if (!Number.isFinite(value) || value < 0 || value > 1e10) throw new Error('Invalid unit price.');
    return value;
  };
  return {
    price: price('price',Number(previous.price||0)),
    purchase_unit_cost: price('purchase_unit_cost', Number(record.cost || 0) * record.purchase_to_sale),
    purchase_unit_price: price('purchase_unit_price', Number(record.price || 0) * record.purchase_to_sale),
    smallest_unit_price: price('smallest_unit_price', Number(record.price || 0) / record.sale_to_smallest)
  };
}

function unitPrice(medicine, kind = 'sale') {
  const info = unitInfo(medicine, kind);
  if (!medicine.conversion_enabled) return Number(medicine.price);
  const value = kind === 'purchase' ? medicine.purchase_unit_price :
    kind === 'smallest' ? medicine.smallest_unit_price : medicine.price;
  return value == null ? Number(medicine.price) * info.factor / unitInfo(medicine, 'sale').factor : Number(value);
}

module.exports = { unitSettings, unitInfo, unitQuantity, unitPrices, unitPrice };
