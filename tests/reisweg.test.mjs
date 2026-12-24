import { flight, visit } from './helpers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { partsData, stationsOf, staysAt } = await import('../js/triproute.js');

const trip = (legs, items = [], more = {}) => ({ id: 't', start: '2026-02-01', end: '2026-02-13', legs, items, ...more });
const route = t => stationsOf(t).map(s => s.code || s.c).join(' ');
const ids = steps => steps.map(s => s.flight);

const florida = () => trip([visit('US'), visit('BS', 'boat'), visit('US', 'boat'), visit('PT')], [
  flight('1', 'DUS', 'LIS', '2026-02-01'), flight('2', 'LIS', 'MIA', '2026-02-01'),
  flight('3', 'MIA', 'LIS', '2026-02-11'), flight('4', 'LIS', 'DUS', '2026-02-13'),
]);

test('heen met overstap, onderweg een vlucht en terug', () => {
  const d = partsData(florida());
  assert.deepEqual([ids(d.heen), ids(d.terug)], [['1', '2'], ['4']]);
  assert.equal(route(florida()), 'DUS LIS US BS US PT DUS');
  assert.equal(stationsOf(florida()).filter(s => s.flightIn).length, 4);
});
test('een overstapland dat ook in de route staat, komt niet dubbel', () => {
  const t = florida(); t.legs.unshift({ c: 'PT', mode: 'plane', transit: true });
  assert.equal(route(t), 'DUS LIS US BS US PT DUS');
});
test('een verwijderde vlucht verdwijnt uit de Reisweg', () => {
  const t = florida(), d = partsData(t);
  Object.assign(t, d, { items: t.items.filter(i => i.id !== '1') });
  assert.equal(route(t), 'LIS US BS US PT DUS');
});
test('zelf gekozen "Deel van" gaat voor', () => {
  const t = trip([visit('PT')], [flight('1', 'BRU', 'LIS', '2026-02-01', { part: 'heen' }), flight('2', 'LIS', 'BRU', '2026-02-05', { part: 'terug' })]);
  assert.deepEqual([ids(partsData(t).heen), ids(partsData(t).terug)], [['1'], ['2']]);
});
test('autoreis begint en eindigt thuis', () => {
  const st = stationsOf(trip([{ c: 'LU', mode: 'car', transit: true }, visit('FR', 'car')], [], { from: 'BE' }));
  assert.deepEqual(st.map(s => [s.kind, s.c]), [['house', 'BE'], ['small', 'LU'], ['stay', 'FR'], ['house', 'BE']]);
});
test('verblijf bij het tweede bezoek aan hetzelfde land', () => {
  const t = florida(); t.items.push({ id: 'h', type: 'stay', name: 'Hotel', stop: { c: 'US', n: 2 } });
  assert.equal(staysAt(t, { c: 'US', n: 1 }).length, 0);
  assert.equal(staysAt(t, { c: 'US', n: 2 }).length, 1);
});
