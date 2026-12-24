import './helpers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { parseBcbp } = await import('../js/boardingpass.js');
const { mergeDuplicateFlights } = await import('../js/store.js');

const leg = (from, to, nr, day, seat, extra = '') =>
  'ABC123 ' + from + to + 'TP ' + nr.padStart(4, '0') + ' ' + String(day).padStart(3, '0') + 'Y' + seat.padStart(4, '0') + '0001 1' + extra.length.toString(16).padStart(2, '0').toUpperCase() + extra;
const pass = (...legs) => 'M' + legs.length + 'POLUS/ROB MR'.padEnd(20) + 'E' + legs.join('');

test('één vlucht', () => {
  const [f, ...rest] = parseBcbp(pass(leg('BRU', 'LIS', '641', 121, '12A')), { start: '2027-05-01', end: '2027-05-05' });
  assert.equal(rest.length, 0);
  assert.deepEqual([f.name, f.pnr, f.number, f.from, f.to, f.date, f.seat, f.cls], ['Rob Polus', 'ABC123', 'TP 641', 'BRU', 'LIS', '2027-05-01', '12A', 'Economy']);
});
test('twee vluchten op één pas', () => {
  const fl = parseBcbp(pass(leg('DUS', 'LIS', '541', 32, '9C', 'x'.repeat(37)), leg('LIS', 'MIA', '225', 32, '36D')), { start: '2026-02-01', end: '2026-02-13' });
  assert.deepEqual(fl.map(f => [f.from, f.to, f.number, f.seat]), [['DUS', 'LIS', 'TP 541', '9C'], ['LIS', 'MIA', 'TP 225', '36D']]);
});
test('over nieuwjaar: elk zijn eigen jaar', () => {
  const trip = { start: '2026-12-15', end: '2027-01-05' }, date = d => parseBcbp(pass(leg('BRU', 'YVR', '1', d, '1A')), trip)[0].date;
  assert.deepEqual([date(349), date(5)], ['2026-12-15', '2027-01-05']);
});
test('geen boarding pass', () => {
  assert.deepEqual(parseBcbp('https://example.com'), []);
  assert.deepEqual(parseBcbp('M' + 'x'.repeat(70)), []);
});
test('dezelfde vlucht van twee reizigers wordt één vlucht', () => {
  const f = (id, name) => ({ id, type: 'flight', date: '2026-02-01', f: { number: 'TP 541', from: 'DUS', to: 'LIS', pax: [{ name, seat: '' }] } });
  const out = mergeDuplicateFlights([f('1', 'Rob'), f('2', 'Joke')]);
  assert.deepEqual([out.length, out[0].f.pax.map(p => p.name)], [1, ['Rob', 'Joke']]);
});
