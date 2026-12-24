// Beslist wat er moet gebeuren als de gegevens op dit toestel en online verschillen.
// 'base' is de versie die dit toestel het laatst met online gelijk had. Daarmee is te zien wie wat veranderde,
// zodat een leeg of verouderd toestel nooit de online gegevens kan overschrijven.
import { normalize } from './store.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Staat er iets in dat de moeite is om te bewaren? Instellingen tellen niet mee. */
export const hasData = s => Boolean(
  Object.keys(s.countries).length || s.trips.length || Object.keys(s.credits).length || Object.values(s.places).some(l => l.length));

/** Voegt één waarde samen: wie veranderd is, wint; veranderden ze allebei, dan wint de nieuwste kant. */
function pick(base, local, remote, localNewer) {
  if (same(local, remote)) return local;
  if (same(local, base)) return remote;
  if (same(remote, base)) return local;
  if (local === undefined) return remote;   // hier verwijderd maar daar gewijzigd: de wijziging blijft
  if (remote === undefined) return local;
  return localNewer ? local : remote;
}

function mergeMap(base = {}, local, remote, localNewer) {
  const out = {};
  for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    const v = pick(base[k], local[k], remote[k], localNewer);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function mergeList(base = [], local, remote, localNewer) {
  const byId = l => Object.fromEntries(l.map(x => [x.id, x]));
  return Object.values(mergeMap(byId(base), byId(local), byId(remote), localNewer));
}

/** Voegt twee versies samen, per reis, land, plaats en credit. */
export function mergeStates(base, local, remote) {
  const b = base || {}, newer = local.updatedAt > remote.updatedAt;
  const places = {};
  for (const k of Object.keys(remote.places)) places[k] = mergeList(b.places?.[k], local.places[k] || [], remote.places[k], newer);
  return normalize({
    ...remote,
    countries: mergeMap(b.countries, local.countries, remote.countries, newer),
    credits: mergeMap(b.credits, local.credits, remote.credits, newer),
    trips: mergeList(b.trips, local.trips, remote.trips, newer),
    places,
    travelers: [...new Set([...remote.travelers, ...local.travelers])],
    settings: mergeMap(b.settings, local.settings, remote.settings, newer),
    updatedAt: Math.max(Date.now(), local.updatedAt + 1, remote.updatedAt + 1),
  });
}

/**
 * Vergelijkt de drie versies. Geeft { action, state }:
 * - 'gelijk'     niets te doen
 * - 'overnemen'  online is nieuwer en hier is niets veranderd
 * - 'schrijven'  alleen hier veranderd (of er staat online nog niets)
 * - 'samenvoegen' aan beide kanten veranderd: state is het resultaat, voor hier én online
 */
export function reconcile({ base = null, local, remote = null }) {
  if (!remote) return hasData(local) ? { action: 'schrijven', state: local } : { action: 'gelijk', state: local };
  if (local.updatedAt === remote.updatedAt) return { action: 'gelijk', state: local };
  const localChanged = base ? local.updatedAt !== base.updatedAt : hasData(local);
  if (!localChanged) return { action: 'overnemen', state: remote };
  if (base && remote.updatedAt === base.updatedAt) return { action: 'schrijven', state: local };
  return { action: 'samenvoegen', state: mergeStates(base, local, remote) };
}
