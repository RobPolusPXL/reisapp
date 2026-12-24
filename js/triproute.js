// De reisweg van een reis berekenen: heen- en terugreis, haltes en wat er bij een halte hoort.
// Hier staat alleen logica, geen HTML; de tests staan in tests/.
import { get } from './store.js';
import { nameOf } from './data.js';
import { airportByCode } from './airports.js';
import { fmtDate } from './ui.js';
import { AP_MODES } from './trips.js';

/** Thuisland: het land waar je het vaakst vertrekt volgens de eerste vlucht van elke reis. */
export function homeCountry(state = get()) {
  const count = {};
  for (const t of state.trips || []) {
    const f = (t.items || []).filter(i => i.type === 'flight' && i.f?.from).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'))[0];
    const c = f && airportByCode(f.f.from)?.c;
    if (c) count[c] = (count[c] || 0) + 1;
  }
  return Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}

// Nederlandse namen voor veelvoorkomende luchthavensteden (de bron heeft Engelse namen).
const NL_CITY = {
  Brussels: 'Brussel', Vienna: 'Wenen', Lisbon: 'Lissabon', Prague: 'Praag', Cologne: 'Keulen', Warsaw: 'Warschau', Athens: 'Athene',
  Copenhagen: 'Kopenhagen', Munich: 'München', Geneva: 'Genève', Rome: 'Rome', Venice: 'Venetië', Florence: 'Florence', Naples: 'Napels',
  Seville: 'Sevilla', Zurich: 'Zürich', Moscow: 'Moskou', 'Saint Petersburg': 'Sint-Petersburg', Bucharest: 'Boekarest', Belgrade: 'Belgrado',
  Brasov: 'Brașov', Cairo: 'Caïro', Edinburgh: 'Edinburgh', 'New York': 'New York', Marrakesh: 'Marrakech', Dubrovnik: 'Dubrovnik',
};
export const cityNl = c => NL_CITY[c] || c;
/** Luchthavens waarvan de stad in de lijst misleidt (Charleroi staat als 'Brussels'): eigen naam. */
export const AP_NAME = { BRU: 'Brussel-Zaventem', CRL: 'Charleroi', NRN: 'Weeze', CGN: 'Keulen-Bonn', EIN: 'Eindhoven', BVA: 'Beauvais', HHN: 'Hahn' };

const apOf = (t, w) => { const a = t.ap; if (!a) return null; const x = w === 'terug' && a.same !== false ? (a.heen && { mode: a.heen.mode }) : a[w]; return x?.mode && AP_MODES[x.mode] ? x : null; };
const dayDiff = (a, b) => (a && b) ? Math.abs(Math.round((new Date(b) - new Date(a)) / 864e5)) : 0;
export const flightOf = (step, items = []) => step?.flight ? items.find(i => i.id === step.flight) : null;
/** Een stap met een gekoppelde vlucht neemt van/naar uit die vlucht, zodat stap en vlucht nooit uit elkaar lopen. */
export const stepEnds = (s, items) => { const f = flightOf(s, items)?.f; return { from: f?.from || s.from, to: f?.to || s.to }; };
export const flightsOf = t => (t.items || []).filter(i => i.type === 'flight').sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || String(a.f?.dep || '').localeCompare(String(b.f?.dep || '')));

/** Vliegstappen zonder gekoppelde vlucht koppelen aan een vlucht met dezelfde van/naar, of aan een aansluitende reeks (BRU → MAD → SJO). */
function linkFlights(steps, fl, taken) {
  const out = [];
  for (const s of steps) {
    if (s.mode !== 'plane') { out.push(s); continue; }
    if (s.flight && fl.some(i => i.id === s.flight) && !taken.has(s.flight)) { taken.add(s.flight); out.push(s); continue; }
    const from = String(s.from || '').toUpperCase(), to = String(s.to || '').toUpperCase();
    const free = fl.filter(i => !taken.has(i.id));
    const direct = free.find(i => i.f.from === from && (!to || i.f.to === to));
    if (direct) { taken.add(direct.id); out.push({ ...s, flight: direct.id }); continue; }
    const start = free.find(i => i.f.from === from);
    if (start && to) {
      const chain = [start];
      while (chain.length < 4 && chain[chain.length - 1].f.to !== to) {
        const last = chain[chain.length - 1];
        const nx = free.find(i => !chain.includes(i) && i.f.from === last.f.to && dayDiff(last.date, i.date) <= 1);
        if (!nx) break;
        chain.push(nx);
      }
      if (chain[chain.length - 1].f.to === to) { chain.forEach(c => { taken.add(c.id); out.push({ mode: 'plane', from: c.f.from, to: c.f.to, flight: c.id }); }); continue; }
    }
    if (!s.flight) out.push(s);   // een stap van een verwijderde vlucht valt weg
  }
  return out;
}
const fstep = f => ({ mode: 'plane', from: f.f.from, to: f.f.to, flight: f.id });
/**
 * Heen en terug van een reis. Volgorde van wat telt:
 * 1. vluchten waarbij je zelf 'Deel van' koos (Heenreis / Terugreis; Onderweg nooit),
 * 2. wat in de heen/terugreis van het reisformulier staat (vliegstappen gekoppeld aan de vluchten),
 * 3. anders: de eerste vlucht van de reis is de heenreis, de laatste vlucht terug naar het vertrekland de terugreis.
 * Daarna aangevuld met aansluitende vluchten (overstappen) tot in het eerste / vanaf het laatste bezochte land.
 */
export const partsData = t => {
  const ctry = code => airportByCode(code)?.c;
  const fl = (t.items || []).filter(i => i.type === 'flight' && i.f?.from && i.f?.to)
    .sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || String(a.f.dep || '').localeCompare(String(b.f.dep || '')));
  const filled = a => (a || []).filter(x => x.from || x.to || x.flight);
  const taken = new Set(fl.filter(i => i.f.part).map(i => i.id));   // zelf ingedeelde vluchten niet automatisch elders gebruiken
  const byPart = k => fl.filter(i => i.f.part === k).map(fstep);
  const free = () => fl.filter(i => !taken.has(i.id));
  const stays = (t.legs || []).filter(l => l.c && !l.transit);
  const merge = (steps, parts, atStart) => {
    if (!parts.length) return steps;
    const all = [...steps.filter(x => x.mode === 'plane' && x.flight), ...parts];
    // In volgorde van datum/uur; bij gelijke datum zonder uur: in de volgorde waarin ze op elkaar aansluiten.
    let rest0 = fl.filter(f => all.some(x => x.flight === f.id)); const ord = [];
    while (rest0.length) {
      const prev = ord[ord.length - 1];
      const nx = (prev && rest0.find(f => f.f.from === prev.f.to && dayDiff(prev.date, f.date) <= 1)) || rest0.find(f => !rest0.some(g => g !== f && g.f.to === f.f.from && (g.date || '') <= (f.date || ''))) || rest0[0];
      ord.push(nx); rest0 = rest0.filter(f => f !== nx);
    }
    const planes = ord.map(fstep);
    const i = steps.findIndex(x => x.mode === 'plane'), rest = steps.filter(x => x.mode !== 'plane' || !x.flight);
    if (i < 0) return atStart ? [...planes, ...rest] : [...rest, ...planes];
    return [...steps.slice(0, i).filter(x => x.mode !== 'plane'), ...planes, ...steps.slice(i).filter(x => x.mode !== 'plane')];
  };
  // Heen
  let heen = merge(linkFlights(filled(t.heen), fl, taken), byPart('heen'), false);
  if (!heen.length && free().length && (!t.legs?.length || t.legs[0].mode === 'plane')) { const f = free()[0]; taken.add(f.id); heen = [fstep(f)]; }
  for (let n = 0; n < 4; n++) {   // overstappen erbij tot in het eerste bezochte land
    const last = heen[heen.length - 1];
    if (!last || last.mode !== 'plane' || !stays.length || ctry(stepEnds(last, t.items).to) === stays[0].c) break;
    const lf = fl.find(i => i.id === last.flight), to = String(stepEnds(last, t.items).to || '').toUpperCase();
    const nx = free().find(i => i.f.from === to && (!lf || (dayDiff(lf.date, i.date) <= 1 && (i.date || '') >= (lf.date || ''))));
    if (!nx) break;
    taken.add(nx.id); heen = [...heen, fstep(nx)];
  }
  // Terug
  const homes = new Set([homeCountry(), heen[0] && (heen[0].mode === 'plane' ? ctry(stepEnds(heen[0], t.items).from) : heen[0].from)].filter(Boolean));
  let terug = merge(linkFlights(filled(t.terug), fl, taken), byPart('terug'), true);
  if (!terug.length) {
    const back = [...free()].reverse().find(i => homes.has(ctry(i.f.to)) && !(stays.length && ctry(i.f.to) === stays[stays.length - 1].c));
    // Geen vlucht terug naar huis (bv. de laatste aansluiting ontbreekt): dan de laatste vlucht die het laatste bezochte land verlaat.
    const leave = !back && stays.length && [...free()].reverse().find(i => ctry(i.f.from) === stays[stays.length - 1].c);
    if (back || leave) { taken.add((back || leave).id); terug = [fstep(back || leave)]; }
  }
  for (let n = 0; n < 4; n++) {   // overstappen ervoor vanaf het laatste bezochte land
    const first = terug[0];
    if (!first || first.mode !== 'plane' || !stays.length || ctry(stepEnds(first, t.items).from) === stays[stays.length - 1].c) break;
    const ff = fl.find(i => i.id === first.flight), from = String(stepEnds(first, t.items).from || '').toUpperCase();
    const pv = free().find(i => i.f.to === from && (!ff || (dayDiff(i.date, ff.date) <= 1 && (i.date || '') <= (ff.date || ''))));
    if (!pv) break;
    taken.add(pv.id); terug = [fstep(pv), ...terug];
  }
  return { heen, terug };
};

/** Bezochte landen van de route als 'stops'; komt een land meer dan eens voor, dan krijgt het een volgnummer (Verenigde Staten 1, 2). */
export function stayStops(t) {
  const seen = {};
  return (t?.legs || []).filter(l => l.c && !l.transit).map(l => {
    seen[l.c] = (seen[l.c] || 0) + 1;
    return { c: l.c, n: seen[l.c] };
  }).map((x, _, all) => ({ ...x, label: nameOf(x.c) + (all.filter(y => y.c === x.c).length > 1 ? ` (${x.n === 1 ? '1e' : x.n + 'e'} keer)` : '') }));
}
/** Verblijven, activiteiten en restaurants die bij een stop horen. Zonder gekozen land: bij een reis met één bezocht land hoort alles daarbij. */
export function staysAt(t, stop, types = ['stay', 'activity', 'food']) {
  const stops = stayStops(t);
  return (t.items || []).filter(i => types.includes(i.type)).filter(i => {
    if (i.stop?.c) return i.stop.c === stop.c && (i.stop.n || 1) === stop.n;
    return stops.length === 1 || new Set(stops.map(x => x.c)).size === 1 && stop.n === 1;
  }).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
}

/** Bezochte landen in volgorde met het vervoer waarmee je binnenkwam; doorgereden landen tellen niet. */
export function entries(t) {
  const d = partsData(t), out = [];
  (t.legs || []).forEach((l, i) => {
    if (!l.c || l.transit || out.some(x => x.c === l.c)) return;
    const mode = i === 0 && d.heen.length ? d.heen[d.heen.length - 1].mode : l.mode;
    out.push({ c: l.c, mode: mode || 'other' });
  });
  return out;
}

/** Stations van de reis: vertrek, overstappen/doorgereden landen, bezochte landen, thuiskomst. Elk station krijgt het vervoer waarmee je er aankwam. */
export function stationsOf(t) {
  const d = partsData(t), it = t.items || [];
  const heen = d.heen.filter(x => x.from || x.to || x.flight), terug = d.terug.filter(x => x.from || x.to || x.flight);
  const place = (code, mode) => {
    if (mode === 'plane') { const a = airportByCode(code); return { c: a?.c, code: a?.code || String(code || '?').toUpperCase(), name: a ? (AP_NAME[a.code] || cityNl(a.city || a.name || a.code)) : '' }; }
    return { c: code, name: nameOf(code) || '?' };
  };
  const st = [];
  const push = (p, kind, sub, mode, flightIn) => { if (!p?.c && !p?.name && !p?.code) return; st.push({ ...p, kind, sub, mode, flightIn }); };
  const fid = s => s?.flight && it.some(i => i.id === s.flight) ? s.flight : null;
  if (heen.length) {
    const e0 = stepEnds(heen[0], it);
    const apH = heen[0].mode === 'plane' && apOf(t, 'heen');
    if (apH) push({ c: homeCountry(), name: 'Thuis' }, 'house', '', null);
    push(place(e0.from, heen[0].mode), 'home', fmtDate(flightOf(heen[0], it)?.date || t.start), apH ? apH.mode : null, null);
    if (apH) Object.assign(st[st.length - 1], { ap: apH, airport: true });
    heen.slice(0, -1).forEach(s => push(place(stepEnds(s, it).to, s.mode), 'small', s.mode === 'plane' ? 'overstap' : '', s.mode, fid(s)));
  }
  const ctryOf = code => airportByCode(code)?.c;
  const cOfStep = (x, end) => { const e = stepEnds(x, it)[end]; return x.mode === 'plane' ? ctryOf(e) : e; };
  // Overstaplanden van heen/terug staan vaak ook als 'doorgereden' in de route: die niet dubbel tonen,
  // anders schuift de vlucht een station op en lijkt er een vlucht te ontbreken.
  const viaH = new Set(heen.slice(0, -1).map(x => cOfStep(x, 'to')).filter(Boolean));
  const viaT = new Set(terug.slice(0, -1).map(x => cOfStep(x, 'to')).filter(Boolean));
  let legs = (t.legs || []).filter(l => l.c);
  while (legs.length && legs[0].transit && viaH.has(legs[0].c)) legs = legs.slice(1);
  while (legs.length && legs[legs.length - 1].transit && viaT.has(legs[legs.length - 1].c)) legs = legs.slice(0, -1);
  const used = new Set([...heen, ...terug].map(fid).filter(Boolean));
  // Reis over land (auto, trein…) zonder heen/terug: start en eindig thuis, met het huisje.
  const home = t.from || homeCountry();
  const overland = home && legs.length && legs[0].mode !== 'plane' && legs.some(l => l.c !== home);
  let backMode = null;
  if (overland && !heen.length) {
    while (legs.length && legs[0].c === home) legs = legs.slice(1);
    push({ c: home, name: 'Thuis' }, 'house', '', null);
  }
  if (overland && !terug.length) {
    backMode = legs[legs.length - 1]?.mode || 'car';
    while (legs.length > 1 && legs[legs.length - 1].c === home) { backMode = legs[legs.length - 1].mode || backMode; legs = legs.slice(0, -1); }
  }
  legs.forEach((l, i) => {
    const first = i === 0 && heen.length, mode = first ? heen[heen.length - 1].mode : l.mode;
    let flightIn = first ? fid(heen[heen.length - 1]) : null;
    if (!first && mode === 'plane' && i > 0) {
      const f = flightsOf(t).find(x => !used.has(x.id) && ctryOf(x.f?.from) === legs[i - 1].c && ctryOf(x.f?.to) === l.c);
      if (f) { used.add(f.id); flightIn = f.id; }
    }
    push({ c: l.c, name: nameOf(l.c) }, l.transit ? 'small' : 'stay', l.transit && mode === 'plane' ? 'overstap' : '', st.length ? mode : null, flightIn);
  });
  if (backMode) push({ c: home, name: 'Thuis' }, 'house', '', backMode);
  if (terug.length) {
    terug.slice(0, -1).forEach(s => {
      const p = place(stepEnds(s, it).to, s.mode), last = st[st.length - 1];
      if (last && last.c === p.c && last.kind !== 'home' && s.mode !== 'plane') return;
      push(p, 'small', s.mode === 'plane' ? 'overstap' : '', s.mode, fid(s));
    });
    const l = terug[terug.length - 1];
    push(place(stepEnds(l, it).to, l.mode), 'home', fmtDate(flightOf(l, it)?.date || t.end), l.mode, fid(l));
    const apT = l.mode === 'plane' && apOf(t, 'terug');
    if (apT && st.length) { st[st.length - 1].airport = true; push({ c: homeCountry(), name: 'Thuis' }, 'house', '', apT.mode); st[st.length - 1].ap = apT; }
  }
  // Eerste terugvlucht hoort bij de verplaatsing vanuit het laatste land
  return st;
}

/** Afstand in km tussen twee luchthavens (grootcirkel); null als een van beide geen coördinaten heeft. */
export function kmBetween(a, b) {
  const A = airportByCode(a), B = airportByCode(b);
  if (A?.lat == null || B?.lat == null) return null;
  const r = Math.PI / 180, dLat = (B.lat - A.lat) * r, dLon = (B.lon - A.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(A.lat * r) * Math.cos(B.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
