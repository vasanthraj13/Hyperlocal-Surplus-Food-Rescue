const assert = require('node:assert/strict');
const test = require('node:test');
const { linearPrice, matchDeals } = require('../dist/domain.js');

test('linear price decays from start price to floor by expiry', () => {
  const startsAt = '2026-01-01T00:00:00.000Z';
  const expiresAt = '2026-01-01T01:00:00.000Z';

  assert.equal(linearPrice(200, 100, startsAt, expiresAt, Date.parse(startsAt)), 200);
  assert.equal(linearPrice(200, 100, startsAt, expiresAt, Date.parse(startsAt) + 30 * 60_000), 150);
  assert.equal(linearPrice(200, 100, startsAt, expiresAt, Date.parse(expiresAt)), 100);
});

test('concierge only returns matching candidates supplied by the active-deal query', () => {
  const deals = [
    { id: 'one', title: 'Protein Tiffin', merchant: 'Kitchen A', zone: 'Alipore', cuisine: 'South Indian', tags: ['Veg', 'High-Protein'], price: 160, expiresAt: '2026-01-01T01:00:00Z' },
    { id: 'two', title: 'Meat Bowl', merchant: 'Kitchen B', zone: 'Salt Lake', cuisine: 'Cafe', tags: ['High-Protein'], price: 150, expiresAt: '2026-01-01T00:30:00Z' },
  ];

  assert.deepEqual(matchDeals('vegetarian high-protein under ₹180', deals).map((deal) => deal.id), ['one']);
  assert.deepEqual(matchDeals('under ₹1000', []), []);
});
