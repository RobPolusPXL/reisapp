// De reisweg tonen: vlaggen, metrolijn, vluchtkaartjes en paspoortstempels.
import { get } from './store.js';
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
