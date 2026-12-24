// De reisweg tonen: vlaggen, metrolijn, vluchtkaartjes en paspoortstempels.
import { nameOf, flag } from './data.js';
import { airportByCode } from './airports.js';
import { actIc } from './acticons.js';
import { esc, ic, fmtDate, fmtRange, scoreH } from './ui.js';
import { MODES, AP_MODES, nightsBetween, nightsLabel } from './trips.js';
import { cityNl, flightOf, stepEnds, flightsOf, partsData, staysAt, entries, stationsOf, kmBetween } from './triproute.js';

export const MODE_COLOR = { plane: '#0E7C66', boat: '#1f78c8', car: '#d97706', train: '#7c3aed', bus: '#b45309', other: '#64748b', taxi: '#d97706', lift: '#d97706' };

export const flagsHtml = t => `<div class="fvs">${entries(t).map(e => `<span class="fv" title="${esc(nameOf(e.c))} · ${esc(MODES[e.mode]?.[0] || '')}">${flag(e.c)}<span class="fm">${ic(MODES[e.mode]?.[1] || 'dots', 12)}</span></span>`).join('')}</div>`;
const apH = (code, right) => { const a = airportByCode(code); return `<div class="ap${right ? ' r' : ''}">${a?.c ? flag(a.c) : ''}<b>${esc(code || '?')}</b>${a ? `<small>${esc(cityNl(a.city || a.name || ''))}</small>` : ''}</div>`; };
const lineH = mode => `<div class="fc-l"><span></span>${ic(MODES[mode]?.[1] || 'dots', 16)}<span></span></div>`;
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

const xsv = d => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
/** Iconen voor de knop "alles uit-/inklappen" in de Reisweg. */
const XALL_ICON = { open: xsv('m7 15 5 5 5-5M7 9l5-5 5 5'), close: xsv('m7 20 5-5 5 5M7 4l5 5 5-5') };
const HOUSE_D = 'M13.6 3.6a2.2 2.2 0 0 1 2.8 0l10.4 8.6a2.4 2.4 0 0 1 .9 1.9V26a2 2 0 0 1-2 2H4.3a2 2 0 0 1-2-2V14.1a2.4 2.4 0 0 1 .9-1.9z';
/** Thuishalte: de vlag van thuis in de vorm van een huisje. */
export const houseDot = (c, color, id) => `<span class="hdot"><svg viewBox="0 0 30 30" width="32" height="32" aria-hidden="true"><defs><clipPath id="${id}"><path d="${HOUSE_D}"/></clipPath></defs>${c ? `<image href="assets/flags/${String(c).toLowerCase()}.svg" x="0" y="0" width="30" height="30" preserveAspectRatio="none" clip-path="url(#${id})"/>` : `<path d="${HOUSE_D}" fill="${color}"/>`}<path d="${HOUSE_D}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/></svg></span>`;
const modeColor = m => MODE_COLOR[m] || MODE_COLOR.other;
/** Stukje lijn naast een halte; een boot krijgt een stippellijn. */
const segment = (cls, m) => m ? `<span class="${cls}${m === 'boat' ? ' dash' : ''}" style="--c:${modeColor(m)}"></span>` : '';

/** Eén verblijf, activiteit of restaurant in een opengeklapt land. */
function stayHtml(x) {
  const icon = x.type === 'stay' ? ic('bed', 18) : x.type === 'food' ? ic('fork', 18) : actIc(x.icon, 18);
  const nights = x.type === 'stay' && nightsBetween(x.date, x.dateEnd);
  const when = x.dateEnd && x.dateEnd !== x.date ? fmtRange(x.date, x.dateEnd) : fmtDate(x.date);
  return `<button type="button" class="mstay" data-item="${esc(x.id)}">${icon}<span class="grow"><b>${esc(x.name)}</b>${
    x.date ? `<small>${esc(when)}${nights ? ' · ' + esc(nightsLabel(nights)) : ''}</small>` : ''
  }</span>${x.score ? scoreH(String(x.score).replace('.', ',')) : ''}</button>`;
}

/** Een halte: luchthaven, land of thuis. Een land met verblijven of activiteiten kan openklappen. */
function stationHtml(s, i, out, stays, expId) {
  const inc = i ? s.mode : null, ring = s.airport ? modeColor('plane') : modeColor(out || inc);
  const nights = stays.filter(x => x.type === 'stay').reduce((a, x) => a + (nightsBetween(x.date, x.dateEnd) || 0), 0);
  const label = s.kind === 'home' ? (s.airport ? 'luchthaven' : i ? 'thuis' : 'vertrek') : s.sub;
  const dot = s.kind === 'house' ? houseDot(s.c, ring, `hs${i}`) : `<span class="mdot" style="--c:${ring}">${s.c ? flag(s.c) : ''}</span>`;
  const text = s.code
    ? `<b class="mcode">${esc(s.code)}</b><small>${esc([s.name, label].filter(Boolean).join(' · '))}</small>`
    : `<b>${esc(s.name)}</b>${label ? `<small>${esc(label)}</small>` : ''}`;
  const inner = `<div class="mrail">${segment('mup', inc)}${segment('mdn', out)}${dot}</div>
      <div class="mtx">${text}</div>${s.kind === 'home' && s.sub ? `<span class="mdate">${esc(s.sub)}</span>` : ''}${
    nights ? `<span class="mnights">${esc(nightsLabel(nights))}</span>` : ''}${expId ? `<span class="mchev">${ic('chev', 13)}</span>` : ''}`;
  if (!expId) return `<div class="mst ${s.kind}">${inner}</div>`;
  const sorted = [...stays.filter(x => x.type === 'stay'), ...stays.filter(x => x.type !== 'stay')];
  return `<button type="button" class="mst ${s.kind} tap" data-exp="${expId}" aria-expanded="false">${inner}</button>
        <div class="mexp" id="${expId}" hidden><div class="mrail">${segment('mfull', out)}</div><div class="mbox"><div class="mstays">${sorted.map(stayHtml).join('')}</div></div></div>`;
}

/** Landt deze vlucht dichter bij huis dan ze vertrekt? Dan vliegt het vliegtuigje de andere kant uit. */
function fliesHome(f, homeAp) {
  if (!f || !homeAp) return false;
  const start = kmBetween(homeAp, f.f.from), end = kmBetween(homeAp, f.f.to);
  return start != null && end != null && end < start - 1;
}

/** De verplaatsing tussen halte s en de volgende halte nx. */
function linkHtml(t, s, i, nx, homeAp, nextId) {
  const out = nx.mode, color = modeColor(out);
  // Elke vlucht, boot en trein krijgt een icoon; auto en bus alleen bij vertrek en na een overnachting (nieuwe rit).
  if (['car', 'bus', 'other'].includes(out) && s.kind === 'small') return `<div class="mgap thin"><div class="mrail">${segment('mfull', out)}</div></div>`;
  const f = nx.flightIn && t.items.find(x => x.id === nx.flightIn);
  const icon = `<span class="mico${fliesHome(f, homeAp) ? ' back' : ''}" style="color:${color}">${ic((nx.ap ? AP_MODES[out] : MODES[out])?.[1] || 'dots', 15)}</span>`;
  const rail = `<div class="mrail">${segment('mfull', out)}${icon}</div>`;
  const info = txt => `<span class="minfo" style="color:${color}">${esc(txt)}</span>`;
  if (nx.ap) {
    const name = out === 'lift' && nx.kind === 'house' && i > 0 ? 'Gehaald' : AP_MODES[out][0];
    return `<div class="mgap">${rail}${info([name, nx.ap.note].filter(Boolean).join(' · '))}</div>`;
  }
  if (!f) return `<div class="mgap">${rail}</div>`;
  const id = nextId('mf'), times = [f.f?.dep, f.f?.arr].filter(Boolean).join(' – ');
  return `<button type="button" class="mgap tap" data-exp="${id}" aria-expanded="false">${rail}${info(times || MODES[out]?.[0] || '')}<span class="mchev">${ic('chev', 13)}</span></button>
        <div class="mexp" id="${id}" hidden><div class="mrail">${segment('mfull', out)}</div><div class="mbox">${flightCard(t, f)}</div></div>`;
}

/** De Reisweg als metrolijn, van vertrek tot thuiskomst. */
export function metroHtml(t) {
  const st = stationsOf(t);
  if (st.length < 2) return '';
  const first = partsData(t).heen[0];
  const homeAp = first?.mode === 'plane' ? stepEnds(first, t.items).from : flightsOf(t)[0]?.f?.from;
  const visits = {};
  let n = 0;
  const nextId = prefix => `${prefix}${n++}`;
  const rows = st.map((s, i) => {
    const nx = st[i + 1], out = nx?.mode || null;
    let stays = [];
    if (s.kind === 'stay') { visits[s.c] = (visits[s.c] || 0) + 1; stays = staysAt(t, { c: s.c, n: visits[s.c] }); }
    const row = stationHtml(s, i, out, stays, stays.length ? nextId('ms') : '');
    return out ? row + linkHtml(t, s, i, nx, homeAp, nextId) : row;
  }).join('');
  const button = rows.includes('data-exp=') ? `<button type="button" class="icon-btn xall">${XALL_ICON.open}</button>` : '';
  return `<section class="card"><div class="card-head"><h2>Reisweg</h2>${button}</div><div class="metro">${rows}</div></section>`;
}

/** Klapt onderdelen van de Reisweg in `root` open of dicht en zet de knop "alles uit-/inklappen" gelijk. */
export function toggleRoute(root, buttons, open) {
  for (const b of buttons) { root.querySelector('#' + b.dataset.exp).hidden = !open; b.setAttribute('aria-expanded', String(open)); }
  const all = root.querySelector('.xall');
  if (!all) return;
  const allOpen = [...root.querySelectorAll('.metro [data-exp]')].every(b => b.getAttribute('aria-expanded') === 'true');
  all.innerHTML = allOpen ? XALL_ICON.close : XALL_ICON.open;
  all.setAttribute('aria-label', allOpen ? 'Alles inklappen' : 'Alles uitklappen');
  all.setAttribute('aria-expanded', String(allOpen));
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
