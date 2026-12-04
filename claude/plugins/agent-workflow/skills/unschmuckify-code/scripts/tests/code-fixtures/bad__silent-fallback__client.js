const API_URL = process.env.API_URL || 'https://api.example.com';

async function listOrders(customerId) {
  return fetch(`${API_URL}/customers/${customerId}/orders`)
    .then((r) => r.json())
    .catch(() => []);
}

module.exports = { listOrders };
