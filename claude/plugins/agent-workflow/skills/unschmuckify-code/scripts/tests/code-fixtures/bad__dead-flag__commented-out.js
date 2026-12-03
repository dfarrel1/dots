export function total(items) {
  // const tax = computeTax(items);
  // const discount = applyDiscount(items, tax);
  // return sum(items) + tax - discount;
  return items.reduce((a, b) => a + b.price, 0);
}
