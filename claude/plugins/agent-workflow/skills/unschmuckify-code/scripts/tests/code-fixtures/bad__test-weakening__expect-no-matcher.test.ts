import { renderInvoice } from './invoice';

test('renders the total', () => {
  const html = renderInvoice({ lines: [{ qty: 2, price: 5 }] });
  expect(html.includes('Total: 10'));
});
