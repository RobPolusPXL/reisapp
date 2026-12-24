import './helpers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { reconcile } = await import('../js/syncmerge.js');
const { normalize } = await import('../js/store.js');

const S = (updatedAt, trips = [], more = {}) => normalize({ updatedAt, trips: trips.map(([id, title]) => ({ id, title, start: '2026-01-01' })), ...more });
const titles = s => Object.fromEntries(s.trips.map(t => [t.id, t.title]));

test('nieuw leeg toestel met een gewijzigd thema overschrijft de online reizen niet', () => {
  const r = reconcile({ local: S(200, [], { settings: { theme: 'blauw' } }), remote: S(100, [['a', 'A']]) });
  assert.equal(r.action, 'overnemen');
  assert.deepEqual(titles(r.state), { a: 'A' });
});
test('eerste login met al een reis op het toestel: beide blijven', () => {
  const r = reconcile({ local: S(200, [['b', 'B']]), remote: S(100, [['a', 'A']]) });
  assert.equal(r.action, 'samenvoegen');
  assert.deepEqual(titles(r.state), { a: 'A', b: 'B' });
});
test('alleen hier veranderd: schrijven, ook een verwijdering', () => {
  const base = S(100, [['a', 'A']]);
  assert.equal(reconcile({ base, local: S(200, []), remote: base }).action, 'schrijven');
});
test('alleen online veranderd: overnemen', () => {
  const base = S(100, [['a', 'A']]);
  assert.equal(reconcile({ base, local: base, remote: S(200, [['a', 'A2']]) }).action, 'overnemen');
});
test('twee toestellen wijzigen elk een andere reis: niets gaat verloren', () => {
  const base = S(100, [['a', 'A'], ['b', 'B'], ['c', 'C']]);
  const r = reconcile({ base, local: S(200, [['a', 'A nieuw'], ['b', 'B']]), remote: S(300, [['a', 'A'], ['b', 'B nieuw'], ['c', 'C'], ['d', 'D']]) });
  assert.deepEqual(titles(r.state), { a: 'A nieuw', b: 'B nieuw', d: 'D' });
  assert.ok(r.state.updatedAt > 300);
});
test('dezelfde reis op twee toestellen gewijzigd: de nieuwste wint', () => {
  const base = S(100, [['a', 'A']]);
  assert.deepEqual(titles(reconcile({ base, local: S(300, [['a', 'hier']]), remote: S(200, [['a', 'daar']]) }).state), { a: 'hier' });
  assert.deepEqual(titles(reconcile({ base, local: S(200, [['a', 'hier']]), remote: S(300, [['a', 'daar']]) }).state), { a: 'daar' });
});
test('nog niets online', () => {
  assert.equal(reconcile({ local: S(1, [['a', 'A']]) }).action, 'schrijven');
  assert.equal(reconcile({ local: S(1) }).action, 'gelijk');
});
test('leeg land uit een oudere versie wordt opgeruimd', () => {
  assert.deepEqual(normalize({ countries: { '': { s: 'v' }, BE: { s: 'v' } } }).countries, { BE: { s: 'v' } });
});
