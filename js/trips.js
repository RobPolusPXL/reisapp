// Gedeelde onderdelen voor reizen: vervoer, itemtypes, formulieren
import { get, update, newId, mergeDuplicateFlights } from './store.js';
import { list, byCode, nameOf, flag, searchCountries } from './data.js';
import { loadAirlines, airlineByName, attachAirlineSearch } from './airlines.js';
import { scanBoardingPass } from './boardingpass.js';
import { loadAirports, airportByCode, attachAirportSearch, ensureMyAirport } from './airports.js';
import { actIc } from './acticons.js';
import { esc, ic, openSheet, toast, daysBetween, snorTxt, iconPick, fmtDate, fmtRange, scoreH } from './ui.js';

export const MODES = {
  plane: ['Vliegtuig', 'plane'], car: ['Auto', 'car'], train: ['Trein', 'train'],
  bus: ['Bus', 'bus'], boat: ['Boot', 'boat'], other: ['Anders', 'dots'],
};
/** Vervoer van thuis naar de luchthaven (en terug). */
export const AP_MODES = { car: ['Auto', 'car'], train: ['Trein', 'train'], taxi: ['Taxi', 'car'], bus: ['Bus', 'bus'], lift: ['Gebracht', 'car'] };
const apOf = (t, w) => { const a = t.ap; if (!a) return null; const x = w === 'terug' && a.same !== false ? (a.heen && { mode: a.heen.mode }) : a[w]; return x?.mode && AP_MODES[x.mode] ? x : null; };
const transitTxt = m => m === 'plane' ? 'Enkel overstap met het vliegtuig' : 'Enkel doorgereden';
export const TYPES = {
  flight: ['Vlucht', 'plane'], stay: ['Verblijf', 'bed'], food: ['Restaurant', 'fork'], activity: ['Activiteit', 'ticket'],
};
/** Aantal nachten tussen inchecken en uitchecken, of null als dat niet kan. */
export function nightsBetween(a, b) {
  if (!a || !b) return null;
  const n = daysBetween(a, b) - 1;
  return n >= 0 ? n : null;
}
export const nightsLabel = n => `${n} ${n === 1 ? 'nacht' : 'nachten'}`;
export const CLASSES = ['Economy', 'Premium economy', 'Business', 'First'];

export const countryOptions = sel =>
  '<option value="">Kies een land</option>' + list.map(c => `<option value="${c.c}"${c.c === sel ? ' selected' : ''}>${esc(c.n)}</option>`).join('');

/** Landkeuze die eruitziet als een gewone keuzelijst; bovenaan de lijst staat een zoekveld. Een verborgen veld houdt de landcode bij (formulieren lezen het gewoon als `name`). */
export const countryPick = (name, sel, label, id = '') => `<div class="cpick">
  <input type="hidden" name="${name}" value="${esc(sel || '')}">
  <button type="button" class="cp-btn${sel ? '' : ' empty'}"${id ? ` id="${id}"` : ''} aria-label="${esc(label)}" aria-haspopup="listbox"><span>${esc(sel ? nameOf(sel) : 'Kies een land')}</span></button>
  <div class="cp-panel" hidden><input type="search" class="cp-in" placeholder="Zoek een land" aria-label="Zoek een land" autocomplete="off" autocapitalize="words" enterkeyhint="done"><ul class="cp-list"></ul></div></div>`;
/** Zet een landkeuze (verborgen veld + zichtbare naam) op een code. */
export function setCountryPick(form, name, code) {
  const h = form.elements[name]; if (!h) return;
  h.value = code || '';
  const btn = h.closest('.cpick')?.querySelector('.cp-btn');
  if (btn) { btn.querySelector('span').textContent = code ? nameOf(code) : 'Kies een land'; btn.classList.toggle('empty', !code); }
}
/** Koppelt alle landkeuzes binnen `root` (ook later toegevoegde). */
export function bindCountryPick(root) {
  const closeAll = except => root.querySelectorAll('.cp-panel:not([hidden])').forEach(p => { if (p.parentElement !== except) p.hidden = true; });
  const draw = box => {
    const q = box.querySelector('.cp-in').value;
    const cur = box.querySelector('input[type=hidden]').value;
    box.querySelector('.cp-list').innerHTML = searchCountries(q, 300).map(c => `<li><button type="button" data-pick="${c.c}"${c.c === cur ? ' aria-selected="true"' : ''}>${flag(c.c)}<span>${esc(c.n)}</span></button></li>`).join('') || '<li class="empty">Geen landen gevonden.</li>';
  };
  const pick = (box, code) => { setCountryPick(box.closest('form') || root, box.querySelector('input[type=hidden]').name, code); box.querySelector('.cp-panel').hidden = true; };
  root.addEventListener('click', e => {
    const btn = e.target.closest?.('.cp-btn');
    if (btn) {
      const box = btn.parentElement, panel = box.querySelector('.cp-panel');
      closeAll(box);
      panel.hidden = !panel.hidden;
      panel.classList.remove('up');
      if (!panel.hidden) { const inp = panel.querySelector('.cp-in'); inp.value = ''; draw(box); panel.querySelector('[aria-selected]')?.scrollIntoView({ block: 'center' }); const r = panel.getBoundingClientRect(), vh = window.visualViewport?.height || window.innerHeight; if (r.bottom > vh - 8 && btn.getBoundingClientRect().top > r.height + 16) panel.classList.add('up'); inp.focus({ preventScroll: true }); }
      return;
    }
    const it = e.target.closest?.('[data-pick]');
    if (it) { e.stopPropagation(); pick(it.closest('.cpick'), it.dataset.pick); return; }
    if (!e.target.closest?.('.cp-panel')) closeAll(null);
  });
  root.addEventListener('input', e => { if (e.target.classList?.contains('cp-in')) draw(e.target.closest('.cpick')); });
  root.addEventListener('keydown', e => {
    if (!e.target.classList?.contains('cp-in')) return;
    const box = e.target.closest('.cpick');
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const f = box.querySelector('[data-pick]'); if (f) pick(box, f.dataset.pick); }
    if (e.key === 'Escape') { e.stopPropagation(); box.querySelector('.cp-panel').hidden = true; box.querySelector('.cp-btn').focus(); }
  });
}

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
const cityNl = c => NL_CITY[c] || c;

export function tripStats(state) {
  const countries = new Set();
  let days = 0;
  for (const t of state.trips) {
    t.legs.forEach(l => l.c && !l.transit && countries.add(l.c));   // overstappen (transit) tellen niet mee
    days += daysBetween(t.start, t.end);
  }
  const conts = new Set([...countries].map(c => byCode.get(c)?.k).filter(Boolean));
  return { trips: state.trips.length, days, countries: countries.size, continents: conts.size, cities: state.places.cities.length };
}

export function confirmSheet(text, yesLabel, onYes) {
  const sh = openSheet(`<h2>${esc(text)}</h2><div class="pair"><button type="button" class="btn" data-close>Annuleren</button><button type="button" class="btn primary" data-yes>${esc(yesLabel)}</button></div>`, { title: text });
  sh.el.querySelector('[data-yes]').addEventListener('click', () => { sh.close(); onYes(); });
}

const val = (f, n) => (f.elements[n]?.value ?? '').trim();

/** "Joke", "Joke en Rob", "Joke, Rob en An" */
export function matesText(mates) {
  const m = (mates || []).filter(Boolean);
  return m.length < 2 ? m.join('') : m.slice(0, -1).join(', ') + ' en ' + m[m.length - 1];
}


// ---- Eén weergave van de reisweg: Heenreis → Route → Terugreis ----
// Alles wat getoond wordt komt uit wat in de reis is opgeslagen (heen, legs, terug); er wordt niets bij gegokt.
// Zonder ingevulde heen/terug wordt die afgeleid uit de vluchten (partsData).
const STEP_MODES = ['plane', 'car', 'train', 'boat'];
const dayDiff = (a, b) => (a && b) ? Math.abs(Math.round((new Date(b) - new Date(a)) / 864e5)) : 0;
const flightOf = (step, items = []) => step?.flight ? items.find(i => i.id === step.flight) : null;
/** Een stap met een gekoppelde vlucht neemt van/naar uit die vlucht, zodat stap en vlucht nooit uit elkaar lopen. */
const stepEnds = (s, items) => { const f = flightOf(s, items)?.f; return { from: f?.from || s.from, to: f?.to || s.to }; };
const placeOf = (x, mode) => {
  if (!x) return null;
  if (mode === 'plane') { const a = airportByCode(x); return a ? { c: a.c, code: a.code, name: cityNl(a.city || a.name || a.code) } : { code: String(x).toUpperCase() }; }
  return { c: x };
};
const stepsInfo = (steps, items) => {
  const nr = steps.map(x => flightOf(x, items)?.f?.number || '').filter(Boolean).join(', ');
  if (steps.length === 1) return [MODES[steps[0].mode]?.[0] || '', nr].filter(Boolean).join(' · ');
  if (steps.every(x => x.mode === 'plane')) {
    const via = steps.slice(0, -1).map(x => placeOf(stepEnds(x, items).to, 'plane')?.name).filter(Boolean).join(', ');
    return `${steps.length} vluchten${nr ? ' · ' + nr : ''}${via ? ' · overstap in ' + via : ''}`;
  }
  const n = steps.map(x => (MODES[x.mode]?.[0] || '').toLowerCase());
  return n[0].charAt(0).toUpperCase() + n[0].slice(1) + n.slice(1).map(x => ', daarna ' + x).join('');
};
const conn = mode => `<span class="rd-ln"></span><span class="rd-mi" title="${esc(MODES[mode]?.[0] || '')}">${ic(MODES[mode]?.[1] || 'dots', 20)}</span><span class="rd-ln"></span>`;
const dot = p => `<span class="rd-p">${p?.c ? flag(p.c) : ''}${p?.code ? `<b>${esc(p.code)}</b>` : ''}</span>`;
/** Heenreis of terugreis: titel met datum, één lijn met vlaggen en vervoer, info eronder. */
function partHtml(title, date, steps, items) {
  steps = steps.filter(x => x.from || x.to || x.flight);
  if (!steps.length) return '';
  const ends = steps.map(s => stepEnds(s, items));
  const places = [placeOf(ends[0].from, steps[0].mode), ...ends.map((e, i) => placeOf(e.to, steps[i].mode))];
  const row = places.map((p, i) => (i ? conn(steps[i - 1].mode) : '') + dot(p)).join('');
  return `<div class="rd"><h3>${esc(title)}${date ? ` <small>${esc(fmtDate(date))}</small>` : ''}</h3><div class="rd-row">${row}</div><div class="rd-info">${esc(stepsInfo(steps, items))}</div></div>`;
}
/** Route: de landen die je bezocht, met het vervoer ertussen; doorgereden landen lichter. */
function routeHtml(legs) {
  legs = legs.filter(l => l.c);
  if (!legs.length) return '';
  const row = legs.map((l, i) => (i ? conn(l.mode) : '') + `<span class="rd-p${l.transit ? ' lt' : ''}" title="${esc(nameOf(l.c))}${l.transit ? ' (doorgereden)' : ''}">${flag(l.c)}</span>`).join('');
  const names = legs.filter(l => !l.transit).map(l => nameOf(l.c)).filter((n, i, a) => n !== a[i - 1]);
  return `<div class="rd"><h3>Route</h3><div class="rd-row">${row}</div><div class="rd-info">${esc(names.join(', '))}</div></div>`;
}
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
    out.push({ ...s, flight: undefined });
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
/** De volledige reisweg in de volgorde van het formulier: Heenreis, Route, Terugreis. */
export function journeyHtml(t) {
  const d = partsData(t), it = t.items || [];
  const dateOf = (steps, fallback, first) => flightOf(first ? steps[0] : steps[steps.length - 1], it)?.date || fallback;
  return partHtml('Heenreis', dateOf(d.heen, t.start, true), d.heen, it) + routeHtml(t.legs || []) + partHtml('Terugreis', dateOf(d.terug, t.end, false), d.terug, it);
}


/** Formulier voor een nieuwe of bestaande reis. */
export function openTripForm(trip = null, { onSaved } = {}) {
  const draft = trip ? structuredClone(trip) : { id: newId(), title: '', start: '', end: '', legs: [{ mode: 'plane', c: '' }], items: [], mates: [] };
  draft.mates ||= [];
  draft.ap = structuredClone(draft.ap || { heen: { mode: '', note: '' }, terug: { mode: '', note: '' }, same: true });
  draft.ap.heen ||= { mode: '', note: '' }; draft.ap.terug ||= { mode: '', note: '' };
  const pd = trip ? partsData(trip) : { heen: [], terug: [] };
  const hv = { heen: structuredClone(pd.heen), terug: structuredClone(pd.terug) };
  for (const w of ['heen', 'terug']) for (const x of hv[w]) if (typeof x.flight === 'string') { Object.assign(x, stepEnds(x, trip?.items)); x.flightId = x.flight; delete x.flight; }
  const stepsHtml = w => hv[w].map((s, i) => `<div class="stp"><div class="chips">${STEP_MODES.map(m => `<button type="button" class="ch${s.mode === m ? ' on' : ''}" data-mode="${w}-${i}-${m}" aria-label="${MODES[m][0]}">${ic(MODES[m][1], 20)}</button>`).join('')}<button type="button" class="icon-btn" style="flex:none;background:var(--bg)" data-rmstep="${w}-${i}" aria-label="Stap verwijderen">${ic('x', 20)}</button></div><div class="two2"><div class="pl">${stepPlace(w, i, 'from', s)}</div><div class="pl">${stepPlace(w, i, 'to', s)}</div></div>${s.mode === 'plane' ? `<label class="btn soft scan" style="margin-top:8px">${ic('plane', 18)}Boarding pass inlezen<input type="file" accept="image/*" data-bp="${w}-${i}" hidden></label>` : ''}</div>`).join('') + `<button type="button" class="btn soft" data-addstep="${w}">${ic('plus', 18)}Stap toevoegen</button>`;
  const stepPlace = (w, i, k, s) => s.mode === 'plane'
    ? `<input class="titel-in" data-ap="${w}-${i}-${k}" aria-label="${k === 'from' ? 'Van' : 'Naar'}" value="${esc(s[k] || '')}">`
    : countryPick(`${w}-${i}-${k}`, s[k], k === 'from' ? 'Van' : 'Naar');
  const apChips = w => `<div class="chips apc">${Object.entries(AP_MODES).map(([k, [n, icn]]) => `<button type="button" class="ch${draft.ap[w].mode === k ? ' on' : ''}" data-apm="${w}-${k}" aria-pressed="${draft.ap[w].mode === k}">${ic(icn, 18)}<span>${n}</span></button>`).join('')}</div>`;
  const sh = openSheet('', { title: trip ? 'Reis bewerken' : 'Nieuwe reis' });
  bindCountryPick(sh.el);
  const addMate = name => {
    name = (name || '').trim().replace(/\s+/g, ' ');
    if (name && !draft.mates.some(m => m.toLowerCase() === name.toLowerCase())) draft.mates.push(name);
  };
  const read = () => {
    const f = sh.el.querySelector('form');
    if (!f) return;
    draft.title = val(f, 'titel'); draft.start = val(f, 'start'); draft.end = val(f, 'einde');
    if (f.elements.vertrek) draft.from = val(f, 'vertrek');
    for (const w of ['heen', 'terug']) if (f.elements[`ap-${w}-note`]) draft.ap[w].note = val(f, `ap-${w}-note`);
    if (f.elements['ap-same']) draft.ap.same = f.elements['ap-same'].checked;
    for (const w of ['heen', 'terug']) hv[w].forEach((s, i) => {
      for (const k of ['from', 'to']) {
        const ap = f.querySelector(`[data-ap="${w}-${i}-${k}"]`);
        if (ap) s[k] = ap.value.trim().toUpperCase(); else if (f.elements[`${w}-${i}-${k}`]) s[k] = f.elements[`${w}-${i}-${k}`].value;
      }
    });
    draft.legs = draft.legs.map((_, i) => {
      const mode = val(f, `mode-${i}`) || 'plane';
      const leg = { mode, c: val(f, `land-${i}`) };
      if (f.elements[`transit-${i}`]?.checked) leg.transit = true;
      return leg;
    });
  };
  const render = (err = '') => {
    sh.setHtml(`<h2>${trip ? 'Reis bewerken' : 'Nieuwe reis'}</h2>
    <form class="form" novalidate>
      <div class="field"><label for="f-titel">Titel (optioneel)</label><input id="f-titel" name="titel" value="${esc(draft.title)}" placeholder="Bijvoorbeeld Tatra &amp; Energylandia"></div>
      <div class="pair"><div class="field"><label for="f-start">Start</label><input id="f-start" name="start" type="date" value="${esc(draft.start)}"></div>
      <div class="field"><label for="f-einde">Einde</label><input id="f-einde" name="einde" type="date" value="${esc(draft.end)}"></div></div>
      <div class="field"><label for="f-mate">Reisgenoten (optioneel)</label>
        ${draft.mates.length ? `<div class="mates">${draft.mates.map((m, i) => `<span class="mate">${esc(m)}<button type="button" data-rmmate="${i}" aria-label="${esc(m)} verwijderen">${ic('x', 16)}</button></span>`).join('')}</div>` : ''}
        <div class="mate-add"><input id="f-mate" name="mate" list="mates-dl" placeholder="Naam" autocomplete="off" enterkeyhint="done"><button type="button" class="btn soft" data-addmate>${ic('plus', 18)}Toevoegen</button></div>
        <datalist id="mates-dl">${[...new Set(get().trips.flatMap(t => t.mates || []))].filter(n => !draft.mates.includes(n)).map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist></div>
      <div class="label">Heenreis</div>
      <div data-sec="heen">${stepsHtml('heen')}</div>
      <div class="label">Route</div>
      <div class="field" data-vertrek${(draft.legs[0]?.mode || 'plane') === 'plane' ? ' hidden' : ''}><label for="f-vertrek">Vertrek uit</label>${countryPick('vertrek', draft.from || homeCountry(), 'Vertrek uit', 'f-vertrek')}</div>
      <div class="legs">${draft.legs.map((l, i) => `<div class="legrow" data-leg="${i}"><button type="button" class="grip" aria-label="Stop ${i + 1} verslepen" title="Sleep om te verplaatsen"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg></button><div style="flex:1;min-width:0"><div class="pair" style="align-items:center">
        <div class="field"><select name="mode-${i}" aria-label="Vervoer stop ${i + 1}">${Object.entries(MODES).map(([k, [n]]) => `<option value="${k}"${k === l.mode ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="field">${countryPick(`land-${i}`, l.c, `Land stop ${i + 1}`)}</div>
        ${draft.legs.length > 1 ? `<button type="button" class="icon-btn" style="flex:none;background:var(--bg)" data-rm="${i}" aria-label="Stop ${i + 1} verwijderen">${ic('x', 20)}</button>` : ''}
      </div>
      <label class="transit" data-transit="${i}"><input type="checkbox" name="transit-${i}"${l.transit ? ' checked' : ''}> <span>${transitTxt(l.mode)} (land telt niet mee als bezocht)</span></label></div></div>`).join('')}</div>
      <button type="button" class="btn soft" data-add>${ic('plus', 18)}Stop toevoegen</button>
      <div class="label">Terugreis</div>
      <div data-sec="terug">${stepsHtml('terug')}</div>
      <div class="label">Naar de luchthaven (optioneel)</div>
      ${apChips('heen')}
      <div class="field"><input name="ap-heen-note" aria-label="Notitie heen" value="${esc(draft.ap.heen.note || '')}" placeholder="Notitie, bijvoorbeeld parking of trein-uur"></div>
      <label class="transit"><input type="checkbox" name="ap-same" data-apsame${draft.ap.same !== false ? ' checked' : ''}> <span>Terug naar huis op dezelfde manier</span></label>
      ${draft.ap.same === false ? `<div class="label">Van de luchthaven naar huis</div>${apChips('terug')}<div class="field"><input name="ap-terug-note" aria-label="Notitie terug" value="${esc(draft.ap.terug.note || '')}" placeholder="Notitie"></div>` : ''}
      <p class="muted" role="alert" style="margin:0;color:var(--danger)">${esc(err)}</p>
      <div class="pair"><button type="button" class="btn" data-close>Annuleren</button><button type="submit" class="btn primary">Opslaan</button></div>
    </form>`);
    sh.el.querySelectorAll('[data-ap]').forEach(inp => attachAirportSearch(inp));
  };
  render();
  sh.el.addEventListener('click', e => {
    const am = e.target.closest('[data-addmate]'), rmm = e.target.closest('[data-rmmate]');
    if (am || rmm) {
      read();
      if (am) addMate(sh.el.querySelector('[name=mate]')?.value);
      else draft.mates.splice(+rmm.dataset.rmmate, 1);
      render();
      if (am) sh.el.querySelector('[name=mate]')?.focus();
      return;
    }
    const apm = e.target.closest('[data-apm]');
    if (apm) { const [w, m] = apm.dataset.apm.split('-'); read(); draft.ap[w].mode = draft.ap[w].mode === m ? '' : m; render(); return; }
    if (e.target.closest('[data-apsame]')) { read(); render(); return; }
    const md = e.target.closest('[data-mode]');
    if (md) {
      const [w, i, m] = md.dataset.mode.split('-'); read();
      const s = hv[w][+i];
      if ((s.mode === 'plane') !== (m === 'plane')) for (const k of ['from', 'to']) s[k] = s.mode === 'plane' ? (airportByCode(s[k])?.c || '') : '';
      s.mode = m; render(); return;
    }
    const ad = e.target.closest('[data-addstep]');
    if (ad) { const w = ad.dataset.addstep; read(); const prev = hv[w][hv[w].length - 1]; hv[w].push({ mode: prev?.mode || '', from: prev?.to || '', to: '' }); render(); return; }
    const rs = e.target.closest('[data-rmstep]');
    if (rs) { const [w, i] = rs.dataset.rmstep.split('-'); read(); hv[w].splice(+i, 1); render(); return; }
    const rm = e.target.closest('[data-rm]');
    const add = e.target.closest('[data-add]');
    if (!rm && !add) return;
    read();
    if (rm) draft.legs.splice(+rm.dataset.rm, 1); else draft.legs.push({ mode: 'car', c: '' });
    render();
  });
  // Stops verslepen: pak het handvat vast en sleep de rij omhoog of omlaag. De rij zelf verhuist pas bij het loslaten.
  sh.el.addEventListener('pointerdown', e => {
    const grip = e.target.closest('.grip');
    if (!grip) return;
    const box = sh.el.querySelector('.legs'), row = grip.closest('.legrow');
    if (!box || !row || box.children.length < 2) return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const rows = [...box.children];
    const from = rows.indexOf(row), startY = e.clientY;
    const mids = rows.map(r => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; });
    const step = rows.length > 1 ? mids[1] - mids[0] : 0;
    let to = from;
    row.classList.add('dragging');
    rows.forEach(r => { if (r !== row) r.style.transition = 'transform .15s'; });
    const move = ev => {
      const dy = ev.clientY - startY;
      row.style.transform = `translateY(${dy}px)`;
      const pos = mids[from] + dy;
      to = 0;
      rows.forEach((r, k) => { if (k !== from && mids[k] < pos) to++; });
      rows.forEach((r, k) => {
        if (k === from) return;
        let shift = 0;
        if (from < to && k > from && k <= to) shift = -step;
        if (from > to && k < from && k >= to) shift = step;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    const end = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      rows.forEach(r => { r.style.transform = ''; r.style.transition = ''; });
      row.classList.toggle('dragging', false);
      if (to === from) return;
      read();
      const [moved] = draft.legs.splice(from, 1);
      draft.legs.splice(to, 0, moved);
      render();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  });
  sh.el.addEventListener('change', async e => {
    const inp = e.target.closest?.('[data-bp]'); const file = inp?.files?.[0];
    if (!file) return;
    const [w, i] = inp.dataset.bp.split('-'); read();
    toast('Boarding pass lezen…');
    const r = await scanBoardingPass(file, { start: draft.start, end: draft.end });
    if (r.error) return toast({ decoder: 'Inlezen lukt niet op dit toestel.', 'geen-code': 'Geen streepjescode gevonden. Probeer een scherpere foto.', 'geen-boardingpass': 'Dit is geen boarding pass.' }[r.error]);
    const { bp, airline } = r, step = hv[w][+i];
    step.from = bp.from; step.to = bp.to;
    step.flight = { id: step.flight?.id || step.flightId || newId(), type: 'flight', name: [airline?.name || bp.carrier, bp.number.split(' ').pop()].filter(Boolean).join(' ') || 'Vlucht', date: bp.date || '', note: '', score: '', f: { airline: airline?.name || bp.carrier, ...(airline ? { airlineCode: airline.code } : {}), number: bp.number, from: bp.from, to: bp.to, ref: bp.pnr || '', pax: [{ name: bp.name, seat: bp.seat, cls: bp.cls }] } };
    render();
    toast(`${bp.name} · ${bp.number} ingelezen`);
  });
  sh.el.addEventListener('change', e => {
    if (e.target.name === 'mode-0') {
      const box = sh.el.querySelector('[data-vertrek]');
      if (box) box.hidden = e.target.value === 'plane';
    }
    const m = /^mode-(\d+)$/.exec(e.target.name || '');
    if (!m) return;
    const lab = sh.el.querySelector(`[data-transit="${m[1]}"]`);
    if (lab) lab.querySelector('span').textContent = `${transitTxt(e.target.value)} (land telt niet mee als bezocht)`;
  });
  sh.el.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.target.name !== 'mate') return;
    e.preventDefault();
    read(); addMate(e.target.value); render();
    sh.el.querySelector('[name=mate]')?.focus();
  });
  sh.el.addEventListener('submit', e => {
    e.preventDefault();
    read();
    addMate(sh.el.querySelector('[name=mate]')?.value);   // een ingetypte naam gaat niet verloren
    if (!draft.start) return render('Kies een startdatum.');
    if (draft.end && draft.end < draft.start) return render('Het einde ligt voor de start.');
    let legs = draft.legs.filter(l => l.c);
    if (!legs.length) {   // geen route ingevuld: elk land uit heen en terug in de reis, onderweg als doorgereden
      const cOf = (x, mode) => mode === 'plane' ? airportByCode(x)?.c : x;
      const hs = hv.heen.filter(x => x.from || x.to), ts = hv.terug.filter(x => x.from || x.to), home = homeCountry();
      hs.forEach((x, i) => { const c = cOf(x.to, x.mode); if (c) legs.push({ mode: x.mode || 'other', c, ...(i < hs.length - 1 ? { transit: true } : {}) }); });
      ts.forEach((x, i) => { const c = cOf(x.to, x.mode); if (c && !(i === ts.length - 1 && c === home)) legs.push({ mode: x.mode || 'other', c, transit: true }); });
    }
    if (!draft.title && !legs.length) return render('Geef een titel of kies minstens één land.');
    const cl = steps => steps.map(s => ({ mode: s.mode || 'other', from: s.from, to: s.to, ...(s.mode === 'plane' && (s.flight || s.flightId) ? { flight: s.flight?.id || s.flightId } : {}) })).filter(s => s.from || s.to);
    const flights = [...hv.heen, ...hv.terug].filter(s => s.mode === 'plane' && s.flight && typeof s.flight === 'object').map(s => s.flight);
    // Een stap die aan een bestaande vlucht hangt: pas je van/naar aan, dan volgt de vlucht mee (stap en vlucht blijven gelijk).
    const linked = new Map([...hv.heen, ...hv.terug].filter(s => s.mode === 'plane' && s.flightId && !s.flight).map(s => [s.flightId, s]));
    const items = (draft.items || []).filter(x => !flights.some(f => f.id === x.id)).map(x => {
      const s = linked.get(x.id);
      return s && x.f && (s.from !== x.f.from || s.to !== x.f.to) ? { ...x, f: { ...x.f, from: s.from || x.f.from, to: s.to || x.f.to } } : x;
    });
    const clean = { ...draft, legs, end: draft.end || draft.start, items: [...items, ...flights] };
    const heenC = cl(hv.heen), terugC = cl(hv.terug);
    if (heenC.length) clean.heen = heenC; else delete clean.heen;
    if (terugC.length) clean.terug = terugC; else delete clean.terug;
    if (!legs.length || legs[0].mode === 'plane' || !draft.from) delete clean.from;
    if (!clean.mates?.length) delete clean.mates;
    { const a = draft.ap, h = a.heen.mode ? { mode: a.heen.mode, ...(a.heen.note ? { note: a.heen.note } : {}) } : null, tr = a.terug.mode ? { mode: a.terug.mode, ...(a.terug.note ? { note: a.terug.note } : {}) } : null;
      if (h || (a.same === false && tr)) clean.ap = { ...(h ? { heen: h } : {}), ...(a.same === false ? { same: false, ...(tr ? { terug: tr } : {}) } : {}) }; else delete clean.ap; }
    update(st => {
      for (const f of flights) for (const k of ['from', 'to']) ensureMyAirport(st, airportByCode(f.f[k]), newId);
      const i = st.trips.findIndex(t => t.id === clean.id);
      if (i >= 0) st.trips[i] = clean; else st.trips.push(clean);
      const y = parseInt(clean.start.slice(0, 4), 10);
      // Een land telt als bezocht, tenzij alle stops in dat land enkel een overstap met het vliegtuig zijn.
      const counted = new Set(legs.filter(l => !l.transit).map(l => l.c));
      for (const c of counted) {
        const cur = st.countries[c] || {};
        if (cur.s !== 'v') st.countries[c] = { ...cur, s: 'v', y };
        else if (!cur.y) st.countries[c] = { ...cur, y };
      }
    });
    sh.close();
    toast('Reis opgeslagen');
    onSaved?.(clean);
  });
  return sh;
}

/** Formulier voor een item in een reis (vlucht, verblijf, restaurant, activiteit). */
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
export function openItemForm(tripId, item = null, { type = 'activity', date = '' } = {}) {
  const draft = item ? structuredClone(item) : { id: newId(), type, name: '', date, note: '', score: '', f: {} };
  draft.f ||= {};
  if (!draft.f.pax) draft.f.pax = (draft.f.seat || draft.f.cls) ? [{ name: '', seat: draft.f.seat || '', cls: draft.f.cls || '' }] : [];
  const sh = openSheet('', { title: item ? 'Item bewerken' : 'Item toevoegen' });
  const stopField = () => (stops => stops.length > 1 ? `<div class="field"><label for="i-stop">Land</label><select id="i-stop" name="stop"><option value="">Kies een land</option>${stops.map(x => `<option value="${x.c}:${x.n}"${draft.stop?.c === x.c && (draft.stop.n || 1) === x.n ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select></div>` : '')(stayStops(get().trips.find(x => x.id === tripId)));
  const read = () => {
    const f = sh.el.querySelector('form');
    if (!f) return;
    draft.type = val(f, 'type') || draft.type;
    draft.date = val(f, 'date'); draft.note = val(f, 'note');
    if (draft.type === 'activity') draft.icon = val(f, 'icon') || 'ticket'; else delete draft.icon;
    if (draft.type === 'stay' || draft.type === 'activity') draft.dateEnd = val(f, 'dateEnd'); else delete draft.dateEnd;
    if (['stay', 'activity', 'food'].includes(draft.type) && f.elements.stop) { const [c, n] = val(f, 'stop').split(':'); if (c) draft.stop = { c, n: +n || 1 }; else delete draft.stop; }
    if (!['stay', 'activity', 'food'].includes(draft.type)) delete draft.stop;
    if (draft.type === 'flight') {
      for (const k of ['airline', 'number', 'from', 'to', 'dep', 'arr', 'ref']) draft.f[k] = val(f, k);
      draft.f.part = val(f, 'part'); if (!draft.f.part) delete draft.f.part;
      draft.f.pax = [...f.querySelectorAll('[data-pax]')].map(r => ({
        name: r.querySelector('[name=pname]').value.trim(), seat: r.querySelector('[name=pseat]').value.trim().toUpperCase(), cls: r.querySelector('[name=pcls]').value,
      })).filter(x => x.name || x.seat || x.cls);
      delete draft.f.seat; delete draft.f.cls;
      for (const k of ['from', 'to']) if (/^[a-z]{3}$/i.test(draft.f[k])) draft.f[k] = draft.f[k].toUpperCase();
    } else { draft.name = val(f, 'name'); draft.score = val(f, 'score'); }
  };
  const fld = (n, label, type = 'text', v = '', ph = '', extra = '') => `<div class="field"><label for="i-${n}">${label}</label><input id="i-${n}" name="${n}" type="${type}" value="${esc(v)}" placeholder="${esc(ph)}"${extra}></div>`;
  const apAttr = ' autocomplete="off" autocapitalize="characters"';
  let endOpen = false;
  const paxRow = (x = {}) => `<div class="pax" data-pax>
      <input name="pname" list="trav-list" value="${esc(x.name || '')}" placeholder="Naam" aria-label="Naam reiziger" autocomplete="off">
      <input name="pseat" value="${esc(x.seat || '')}" placeholder="Plaats" aria-label="Zitplaats" autocapitalize="characters" autocomplete="off">
      <select name="pcls" aria-label="Klasse"><option value="">Klasse</option>${CLASSES.map(c => `<option${c === x.cls ? ' selected' : ''}>${c}</option>`).join('')}</select>
      <button type="button" class="icon-btn" data-delpax aria-label="Reiziger verwijderen" style="background:var(--bg)">${ic('trash', 18)}</button></div>`;
  const render = (err = '') => {
    const t = draft.type, f = draft.f;
    sh.setHtml(`<h2>${item ? 'Item bewerken' : 'Item toevoegen'}</h2>
    <form class="form" novalidate>
      <div class="field"><label for="i-type">Soort</label><select id="i-type" name="type">${Object.entries(TYPES).map(([k, [n]]) => `<option value="${k}"${k === t ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
      ${t === 'flight' ? `
        <label class="btn soft scan">${ic('plane', 18)}Boarding pass inlezen<input type="file" accept="image/*" id="bp-file" hidden></label>
        <div class="pair">${fld('airline', 'Maatschappij', 'text', f.airline, 'Maatschappij')}${fld('number', 'Vluchtnummer', 'text', f.number, 'Vluchtnummer')}</div>
        <div class="pair">${fld('from', 'Van', 'text', f.from, 'Luchthaven of stad', apAttr)}${fld('to', 'Naar', 'text', f.to, 'Luchthaven of stad', apAttr)}</div>
        ${fld('date', 'Datum', 'date', draft.date)}
        <div class="field"><label for="i-part">Deel van</label><select id="i-part" name="part">${[['', 'Automatisch'], ['heen', 'Heenreis'], ['terug', 'Terugreis'], ['onderweg', 'Onderweg']].map(([k, n]) => `<option value="${k}"${(f.part || '') === k ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="pair">${fld('dep', 'Vertrek', 'time', f.dep)}${fld('arr', 'Aankomst', 'time', f.arr)}</div>
        <div class="field"><label>Reizigers</label>
          <div class="pax-list">${(f.pax.length ? f.pax : [{}]).map(paxRow).join('')}</div>
          <button type="button" class="btn soft" data-addpax style="align-self:flex-start;margin-top:8px">${ic('plus', 18)}Reiziger toevoegen</button>
          <datalist id="trav-list">${get().travelers.map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist></div>
        ${fld('ref', 'Boekingsreferentie', 'text', f.ref, 'Boekingsreferentie')}`
      : `${fld('name', 'Naam', 'text', draft.name, 'Naam')}
        ${t === 'stay'
          ? `<div class="pair">${fld('date', 'Inchecken', 'date', draft.date)}${fld('dateEnd', 'Uitchecken', 'date', draft.dateEnd || '')}</div>
             <p class="muted" id="i-nights" style="margin:-4px 0 0;font-weight:600;color:var(--accent)">${(n => n === null ? '' : esc(nightsLabel(n)))(nightsBetween(draft.date, draft.dateEnd))}</p>
             ${stopField()}`
          : t === 'activity' && (endOpen || draft.dateEnd)
            ? `<div class="pair">${fld('date', 'Begint op', 'date', draft.date)}${fld('dateEnd', 'Eindigt op', 'date', draft.dateEnd || '')}</div>
               <button type="button" class="btn soft" data-noend style="align-self:flex-start">${ic('trash', 18)}Eén dag</button>`
            : `${fld('date', 'Datum', 'date', draft.date)}${t === 'activity' ? `<button type="button" class="btn soft" data-endday style="align-self:flex-start">${ic('plus', 18)}Eindigt op een andere dag</button>` : ''}`}
        ${t === 'activity' || t === 'food' ? stopField() : ''}
        <div class="field"><label for="i-score">Score (optioneel)</label><select id="i-score" name="score"><option value="">Geen score</option>${[1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map(n => `<option value="${n}"${String(draft.score) === String(n) ? ' selected' : ''}>${snorTxt(n)}</option>`).join('')}</select></div>`}
      ${t === 'activity' ? `<div class="field"><label>Icoon</label>${iconPick(draft.icon)}</div>` : ''}
      ${fld('note', 'Notitie', 'text', draft.note, 'Notitie')}
      <p class="muted" role="alert" style="margin:0;color:var(--danger)">${esc(err)}</p>
      <div class="pair">${item ? `<button type="button" class="btn danger" data-del>${ic('trash', 18)}Verwijderen</button>` : '<button type="button" class="btn" data-close>Annuleren</button>'}<button type="submit" class="btn primary">Opslaan</button></div>
    </form>`);
    if (t === 'flight') { const al = sh.el.querySelector('#i-airline'); if (al) attachAirlineSearch(al, a => { draft.f.airlineCode = a.code; const nr = sh.el.querySelector('#i-number'); if (nr && !nr.value.trim()) { nr.value = a.code + ' '; nr.focus(); } }); }
    if (t === 'flight') for (const id of ['i-from', 'i-to']) { const el = sh.el.querySelector('#' + id); if (el) attachAirportSearch(el); }
  };
  loadAirports(); loadAirlines();
  render();
  const scan = async file => {
    read();
    toast('Boarding pass lezen…');
    const trip = get().trips.find(x => x.id === tripId) || {};
    const r = await scanBoardingPass(file, { start: trip.start, end: trip.end });
    if (r.error) return toast({ decoder: 'Inlezen lukt niet op dit toestel.', 'geen-code': 'Geen streepjescode gevonden. Probeer een scherpere foto.', 'geen-boardingpass': 'Dit is geen boarding pass.' }[r.error]);
    const { bp, airline } = r;
    draft.f.airline = airline?.name || bp.carrier;
    if (airline) draft.f.airlineCode = airline.code; else delete draft.f.airlineCode;
    draft.f.number = bp.number; draft.f.from = bp.from; draft.f.to = bp.to;
    if (bp.date) draft.date = bp.date;
    if (bp.pnr) draft.f.ref = bp.pnr;
    const pax = draft.f.pax || [], same = pax.find(x => x.name && x.name.toLowerCase() === bp.name.toLowerCase());
    if (same) { same.seat = bp.seat || same.seat; same.cls = bp.cls || same.cls; }
    else if (pax.length === 1 && !pax[0].name && !pax[0].seat && !pax[0].cls) pax[0] = { name: bp.name, seat: bp.seat, cls: bp.cls };
    else pax.push({ name: bp.name, seat: bp.seat, cls: bp.cls });
    draft.f.pax = pax;
    render();
    toast(`${bp.name} · ${bp.number} ingelezen`);
  };
  sh.el.addEventListener('input', e => {
    if (e.target.name !== 'date' && e.target.name !== 'dateEnd') return;
    const out = sh.el.querySelector('#i-nights'); if (!out) return;
    const f = sh.el.querySelector('form'), n = nightsBetween(val(f, 'date'), val(f, 'dateEnd'));
    out.textContent = n === null ? '' : nightsLabel(n);
  });
  sh.el.addEventListener('change', e => {
    if (e.target.name === 'type') { read(); render(); return; }
    if (e.target.id === 'bp-file' && e.target.files[0]) { const f = e.target.files[0]; e.target.value = ''; scan(f); }
  });
  sh.el.addEventListener('click', e => {
    if (e.target.closest('[data-endday]')) { read(); endOpen = true; render(); sh.el.querySelector('#i-dateEnd')?.focus(); return; }
    if (e.target.closest('[data-noend]')) { read(); endOpen = false; draft.dateEnd = ''; render(); return; }
    if (e.target.closest('[data-addpax]')) { read(); draft.f.pax.push({}); render(); sh.el.querySelectorAll('[name=pname]')[draft.f.pax.length - 1]?.focus(); return; }
    const dp = e.target.closest('[data-delpax]');
    if (dp) { const rows = [...sh.el.querySelectorAll('[data-pax]')]; const i = rows.indexOf(dp.closest('[data-pax]')); rows[i].querySelector('[name=pname]').value = ''; rows[i].querySelector('[name=pseat]').value = ''; rows[i].querySelector('[name=pcls]').value = ''; read(); render(); return; }
    if (!e.target.closest('[data-del]')) return;
    confirmSheet('Dit item verwijderen?', 'Verwijderen', () => {
      update(st => { const t = st.trips.find(x => x.id === tripId); if (t) t.items = t.items.filter(i => i.id !== draft.id); });
      sh.close();
    });
  });
  sh.el.addEventListener('submit', e => {
    e.preventDefault();
    read();
    if (draft.type === 'flight') { const a = airlineByName(draft.f.airline); if (a) draft.f.airlineCode = a.code; else delete draft.f.airlineCode; }
    if (draft.type === 'flight') draft.name = [draft.f.airline, draft.f.number].filter(Boolean).join(' ') || 'Vlucht';
    else if (!draft.name) return render('Geef het item een naam.');
    if ((draft.type === 'stay' || draft.type === 'activity') && draft.date && draft.dateEnd && draft.dateEnd < draft.date) return render(draft.type === 'stay' ? 'Uitchecken ligt voor inchecken.' : 'De einddatum ligt voor de begindatum.');
    if (!draft.dateEnd) delete draft.dateEnd;
    let merged = false;
    update(st => {
      if (draft.type === 'flight') {
        for (const k of ['from', 'to']) ensureMyAirport(st, airportByCode(draft.f[k]), newId);
        for (const x of draft.f.pax) if (x.name && !st.travelers.includes(x.name)) st.travelers.push(x.name);
      }
      const t = st.trips.find(x => x.id === tripId);
      if (!t) return;
      t.items ||= [];
      const i = t.items.findIndex(x => x.id === draft.id);
      if (i >= 0) t.items[i] = draft; else t.items.push(draft);
      const before = t.items.length;
      t.items = mergeDuplicateFlights(t.items);
      merged = t.items.length < before;
    });
    sh.close();
    toast(merged ? 'Reiziger toegevoegd aan de bestaande vlucht' : 'Item opgeslagen');
  });
  return sh;
}

// ---- Reisoverzicht: vlaggen met vervoer, en het vervoer apart (vluchten / autoritten) ----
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
export const flagsHtml = t => `<div class="fvs">${entries(t).map(e => `<span class="fv" title="${esc(nameOf(e.c))} · ${esc(MODES[e.mode]?.[0] || '')}">${flag(e.c)}<span class="fm">${ic(MODES[e.mode]?.[1] || 'dots', 12)}</span></span>`).join('')}</div>`;
const apH = (code, right) => { const a = airportByCode(code); return `<div class="ap${right ? ' r' : ''}">${a?.c ? flag(a.c) : ''}<b>${esc(code || '?')}</b>${a ? `<small>${esc(cityNl(a.city || a.name || ''))}</small>` : ''}</div>`; };
const lineH = mode => `<div class="fc-l"><span></span>${ic(MODES[mode]?.[1] || 'dots', 16)}<span></span></div>`;
/** Vervoer apart: elke vlucht een kaartje (Heen / Tussendoor / Terug), autoritten van heen en terug met de landen waar je doorrijdt. */
const flightsOf = t => (t.items || []).filter(i => i.type === 'flight').sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || String(a.f?.dep || '').localeCompare(String(b.f?.dep || '')));
const flightLabel = (t, id) => { const d = partsData(t); return d.heen.some(s => s.flight === id) ? 'Heen' : d.terug.some(s => s.flight === id) ? 'Terug' : 'Onderweg'; };
/** Vluchtkaartje: Heen/Tussendoor/Terug, datum, luchthavens met stad, maatschappij en zitplaatsen. Tik opent de vlucht. */
function flightCard(t, i) {
  const px = i.f?.pax?.length ? i.f.pax : (i.f?.seat ? [{ seat: i.f.seat }] : []);
  const seats = px.filter(x => x.seat).map(x => x.name ? `${x.name.split(' ')[0]} ${x.seat}` : x.seat).join(' · ');
  return `<button type="button" class="fc" data-item="${esc(i.id)}"><div class="fc-h"><span>${flightLabel(t, i.id)}</span><span>${esc(fmtDate(i.date))}</span></div>
    <div class="fc-r">${apH(i.f?.from)}${lineH('plane')}${apH(i.f?.to, true)}</div>
    ${i.f?.airline || seats ? `<div class="fc-f"><span>${esc(i.f?.airline || '')}</span><span>${seats ? ic('seat', 14) + esc(seats) : ''}</span></div>` : ''}</button>`;
}
/** Vluchten die niet in de reisweg staan (bv. zonder plaats in de route) blijven apart zichtbaar. */
export function transportHtml(t) {
  const shown = new Set(stationsOf(t).map(s => s.flightIn).filter(Boolean));
  const key = i => [i.date, i.f?.number, i.f?.from, i.f?.to].join('|');
  const shownKeys = new Set(flightsOf(t).filter(i => shown.has(i.id)).map(key));   // dubbel ingelezen (zelfde vlucht, zelfde dag) niet nog eens tonen
  const fl = flightsOf(t).filter(i => !shown.has(i.id) && !shownKeys.has(key(i))).map(i => flightCard(t, i)).join('');
  return fl ? `<section class="card"><div class="card-head"><h2>Vluchten</h2></div>${fl}</section>` : '';
}

// ---- Reisweg als metrolijn: stations onder elkaar, de lijn kleurt per vervoer ----
export const MODE_COLOR = { plane: '#0E7C66', boat: '#1f78c8', car: '#d97706', train: '#7c3aed', bus: '#b45309', other: '#64748b', taxi: '#d97706', lift: '#d97706' };
/** Stations van de reis: vertrek, overstappen/doorgereden landen, bezochte landen, thuiskomst. Elk station krijgt het vervoer waarmee je er aankwam. */
/** Luchthavens waarvan de stad in de lijst misleidt (Charleroi staat als 'Brussels'): eigen naam. */
export const AP_NAME = { BRU: 'Brussel-Zaventem', CRL: 'Charleroi', NRN: 'Weeze', CGN: 'Keulen-Bonn', EIN: 'Eindhoven', BVA: 'Beauvais', HHN: 'Hahn' };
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
function kmBetween(a, b) {
  const A = airportByCode(a), B = airportByCode(b);
  if (A?.lat == null || B?.lat == null) return null;
  const r = Math.PI / 180, dLat = (B.lat - A.lat) * r, dLon = (B.lon - A.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(A.lat * r) * Math.cos(B.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const xsv = d => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
/** Iconen voor de knop "alles uit-/inklappen" in de Reisweg. */
export const XALL_ICON = { open: xsv('m7 15 5 5 5-5M7 9l5-5 5 5'), close: xsv('m7 20 5-5 5 5M7 4l5 5 5-5') };
const HOUSE_D = 'M13.6 3.6a2.2 2.2 0 0 1 2.8 0l10.4 8.6a2.4 2.4 0 0 1 .9 1.9V26a2 2 0 0 1-2 2H4.3a2 2 0 0 1-2-2V14.1a2.4 2.4 0 0 1 .9-1.9z';
/** Thuishalte: de vlag van thuis in de vorm van een huisje. */
export const houseDot = (c, color, id) => `<span class="hdot"><svg viewBox="0 0 30 30" width="32" height="32" aria-hidden="true"><defs><clipPath id="${id}"><path d="${HOUSE_D}"/></clipPath></defs>${c ? `<image href="assets/flags/${String(c).toLowerCase()}.svg" x="0" y="0" width="30" height="30" preserveAspectRatio="none" clip-path="url(#${id})"/>` : `<path d="${HOUSE_D}" fill="${color}"/>`}<path d="${HOUSE_D}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/></svg></span>`;
export function metroHtml(t) {
  const st = stationsOf(t);
  if (st.length < 2) return '';
  const it = t.items || [];
  const col = m => MODE_COLOR[m] || MODE_COLOR.other;
  const seg = (cls, m) => m ? `<span class="${cls}${m === 'boat' ? ' dash' : ''}" style="--c:${col(m)}"></span>` : '';
  let n = 0; const occ = {};
  const rows = st.map((s, i) => {
    const inc = i ? s.mode : null, nx = st[i + 1], out = nx?.mode || null;
    const ring = s.airport ? col('plane') : col(out || inc);
    let stays = [];
    if (s.kind === 'stay') { occ[s.c] = (occ[s.c] || 0) + 1; stays = staysAt(t, { c: s.c, n: occ[s.c] }); }
    const nights = stays.filter(x => x.type === 'stay').reduce((a, x) => a + (nightsBetween(x.date, x.dateEnd) || 0), 0);
    const sid = stays.length ? `ms${n++}` : '';
    const inner = `<div class="mrail">${seg('mup', inc)}${seg('mdn', out)}${s.kind === 'house' ? houseDot(s.c, ring, `hs${i}`) : `<span class="mdot" style="--c:${ring}">${s.c ? flag(s.c) : ''}</span>`}</div>
      <div class="mtx">${(() => {
        const lab = s.kind === 'home' ? (s.airport ? 'luchthaven' : i ? 'thuis' : 'vertrek') : s.sub;
        if (s.code) return `<b class="mcode">${esc(s.code)}</b><small>${esc([s.name, lab].filter(Boolean).join(' · '))}</small>`;
        return `<b>${esc(s.name)}</b>${lab ? `<small>${esc(lab)}</small>` : ''}`;
      })()}</div>${s.kind === 'home' && s.sub ? `<span class="mdate">${esc(s.sub)}</span>` : ''}${nights ? `<span class="mnights">${esc(nightsLabel(nights))}</span>` : ''}${sid ? `<span class="mchev">${ic('chev', 13)}</span>` : ''}`;
    const row = sid
      ? `<button type="button" class="mst ${s.kind} tap" data-exp="${sid}" aria-expanded="false">${inner}</button>
        <div class="mexp" id="${sid}" hidden><div class="mrail">${seg('mfull', out)}</div><div class="mbox"><div class="mstays">${[...stays.filter(x => x.type === 'stay'), ...stays.filter(x => x.type !== 'stay')].map(x => `<button type="button" class="mstay" data-item="${esc(x.id)}">${x.type === 'stay' ? ic('bed', 18) : x.type === 'food' ? ic('fork', 18) : actIc(x.icon, 18)}<span class="grow"><b>${esc(x.name)}</b>${x.date ? `<small>${esc(x.dateEnd && x.dateEnd !== x.date ? fmtRange(x.date, x.dateEnd) : fmtDate(x.date))}${x.type === 'stay' && nightsBetween(x.date, x.dateEnd) ? ' · ' + esc(nightsLabel(nightsBetween(x.date, x.dateEnd))) : ''}</small>` : ''}</span>${x.score ? scoreH(String(x.score).replace('.', ',')) : ''}</button>`).join('')}</div></div></div>`
      : `<div class="mst ${s.kind}">${inner}</div>`;
    if (!out) return row;
    // Icoon in de lijn: elke vlucht/boot/trein; met de auto (of bus) alleen bij vertrek en na een overnachting (nieuwe rit).
    const showIcon = !['car', 'bus', 'other'].includes(out) || s.kind !== 'small';
    if (!showIcon) return row + `<div class="mgap thin"><div class="mrail">${seg('mfull', out)}</div></div>`;
    const f = nx.flightIn && it.find(x => x.id === nx.flightIn);
    const times = f && (f.f?.dep || f.f?.arr) ? [f.f.dep, f.f.arr].filter(Boolean).join(' – ') : '';
    // Vlucht die dichter bij huis landt dan ze vertrekt: vliegtuigje omgekeerd.
    const homeAp = (() => { const h = partsData(t).heen[0]; return h?.mode === 'plane' ? stepEnds(h, it).from : (flightsOf(t)[0]?.f?.from); })();
    const back = f && homeAp && (() => { const d1 = kmBetween(homeAp, f.f.from), d2 = kmBetween(homeAp, f.f.to); return d1 != null && d2 != null && d2 < d1 - 1; })();
    const icon = `<span class="mico${back ? ' back' : ''}" style="color:${col(out)}">${ic((nx.ap ? AP_MODES[out] : MODES[out])?.[1] || 'dots', 15)}</span>`;
    if (nx.ap) return row + `<div class="mgap"><div class="mrail">${seg('mfull', out)}${icon}</div><span class="minfo" style="color:${col(out)}">${esc([out === 'lift' && nx.kind === 'house' && i > 0 ? 'Gehaald' : AP_MODES[out][0], nx.ap.note].filter(Boolean).join(' · '))}</span></div>`;
    if (f) {
      const id = `mf${n++}`;
      return row + `<button type="button" class="mgap tap" data-exp="${id}" aria-expanded="false"><div class="mrail">${seg('mfull', out)}${icon}</div><span class="minfo" style="color:${col(out)}">${esc(times || MODES[out]?.[0] || '')}</span><span class="mchev">${ic('chev', 13)}</span></button>
        <div class="mexp" id="${id}" hidden><div class="mrail">${seg('mfull', out)}</div><div class="mbox">${flightCard(t, f)}</div></div>`;
    }
    return row + `<div class="mgap"><div class="mrail">${seg('mfull', out)}${icon}</div></div>`;
  }).join('');
  // Instelling: Reisweg standaard uitgeklapt.
  const open = !!get().settings?.routeOpen;
  const body = open ? rows.replaceAll('aria-expanded="false"', 'aria-expanded="true"').replace(/(<div class="mexp" id="[^"]+") hidden>/g, '$1>') : rows;
  return `<section class="card"><div class="card-head"><h2>Reisweg</h2>${rows.includes('data-exp=') ? `<button type="button" class="icon-btn xall" aria-label="${open ? 'Alles inklappen' : 'Alles uitklappen'}" aria-expanded="${open}">${open ? XALL_ICON.close : XALL_ICON.open}</button>` : ''}</div><div class="metro">${body}</div></section>`;
}

// ---- Paspoortweergave (instelling): stempels per land ----
const STAMP_INK = ['#1d4f91', '#8a2b6b', '#2f6b3a', '#9a3324', '#6b4a1d'];
const dmyy = s => s ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(2, 4)}` : '';
const tilt = i => [-6, 4, -3, 5, -2][i % 5];
/** Kleine stempels voor het overzicht: vlag, vervoer en landcode. */
export function miniStamps(t) {
  return `<div class="pc-s">${entries(t).map((e, i) => `<span class="ministamp" style="--r:${tilt(i)}deg;--c:${STAMP_INK[i % 5]}">${flag(e.c)}<b>${ic(MODES[e.mode]?.[1] || 'dots', 11)}${esc(e.c)}</b></span>`).join('')}</div>`;
}
/** Grote stempels voor een geopende reis, met IN- en UIT-datum op het eerste en laatste land. */
export function bigStamps(t) {
  const es = entries(t), d = partsData(t), it = t.items || [];
  const inDate = flightOf(d.heen[d.heen.length - 1], it)?.date || t.start, outDate = flightOf(d.terug[0], it)?.date || t.end;
  return `<div class="stamps">${es.map((e, i) => {
    const a = i === 0 ? inDate : '', b = i === es.length - 1 ? outDate : '';
    return `<div class="stamp${e.mode === 'boat' ? ' round' : ''}" style="--r:${tilt(i)}deg;--c:${STAMP_INK[i % 5]}"><div class="st-top">${esc(nameOf(e.c))}</div><div class="st-f">${flag(e.c)}</div><div class="st-m">${ic(MODES[e.mode]?.[1] || 'dots', 16)}</div>${a || b ? `<div class="st-d">${a ? 'IN ' + dmyy(a) : ''}${a && b ? '<br>' : ''}${b ? 'UIT ' + dmyy(b) : ''}</div>` : ''}</div>`;
  }).join('')}</div>`;
}
