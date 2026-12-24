import { get, subscribe, getTrip, update } from '../store.js';
import { nameOf } from '../data.js';
import { loadAirports, pruneAutoAirports } from '../airports.js';
import { actIc } from '../acticons.js';
import { esc, ic, ICONS, fmtRange, fmtDate, daysBetween, scoreH, confirmSheet } from '../ui.js';
import { TYPES, matesText, nightsBetween, nightsLabel } from '../trips.js';
import { stayStops, staysAt } from '../triproute.js';
import { flagsHtml, bigStamps, transportHtml, metroHtml, XALL_ICON } from '../tripview.js';
import { openItemForm } from '../itemform.js';
import { openTripForm } from '../tripform.js';

export function mount(el, { params }) {
  const id = params[0];

  const itemRow = i => {
    const [label, baseIcon] = TYPES[i.type] || ['Item', 'dots'];
    const icon = i.type === 'activity' && i.icon && ICONS[i.icon] ? i.icon : baseIcon;
    let sub = '';
    if (i.type === 'stay' && i.date && i.dateEnd && i.dateEnd !== i.date) {
      sub = fmtRange(i.date, i.dateEnd);
      const n = nightsBetween(i.date, i.dateEnd);
      if (n) sub += ` · ${nightsLabel(n)}`;
    } else if (i.type === 'activity' && i.date && i.dateEnd && i.dateEnd !== i.date) sub = fmtRange(i.date, i.dateEnd);
    else if (i.date) sub = fmtDate(i.date);
    let extra = '';
    if (i.type === 'flight') {
      const route = [i.f?.from, i.f?.to].filter(Boolean).join(' → ');
      const px = i.f?.pax?.length ? i.f.pax : (i.f?.seat ? [{ seat: i.f.seat }] : []);
      const seats = px.filter(x => x.seat).map(x => x.name ? `${x.name.split(' ')[0]} ${x.seat}` : x.seat);
      if (route) extra += `<div class="s s-route">${[i.f?.from, i.f?.to].filter(Boolean).map(esc).join('<svg class="s-arr" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15M14 6l6 6-6 6"/></svg>')}</div>`;
      if (seats.length) extra += `<div class="s">${esc(seats.join(' · '))}</div>`;
    }
    const right = i.score ? `${scoreH(String(i.score).replace('.', ','))}` : ic('chev', 20);
    return `<button type="button" class="item" data-item="${esc(i.id)}"><span class="ico">${i.type === 'activity' ? actIc(i.icon, 22) : ic(icon, 22)}</span><span class="grow"><div class="t">${esc(i.name)}</div>${sub ? `<div class="s">${esc(sub)}</div>` : ''}${extra}</span><span class="r">${right}</span></button>`;
  };

  const draw = () => {
    const t = getTrip(id);
    if (!t) { location.hash = '#/reizen'; return; }
    const d = daysBetween(t.start, t.end);
    const countries = [...new Set(t.legs.map(l => nameOf(l.c)))].join(', ');
    const all = [...(t.items || [])].sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
    const inMetro = new Set(stayStops(t).flatMap(st => staysAt(t, st).map(x => x.id)));   // verblijven en activiteiten die al bij een land in de reisweg staan
    const sec = (title, type) => { const l = all.filter(i => i.type === type && !inMetro.has(i.id)); return l.length ? `<section class="card"><div class="card-head"><h2>${title}</h2></div><div class="items">${l.map(itemRow).join('')}</div></section>` : ''; };
    const pass = get().settings?.look === 'paspoort';
    const btns = `<button type="button" class="icon-btn" id="edit" aria-label="Reis bewerken">${ic('edit', 22)}</button>
        <button type="button" class="icon-btn" id="del" aria-label="Reis verwijderen">${ic('trash', 22)}</button>`;
    const head = pass ? `<div class="page paper">
      <header class="page-head"><a class="icon-btn" href="#/reizen" aria-label="Terug naar reizen">${ic('back', 26)}</a><span style="flex:1"></span>${btns}</header>
      <h1 class="ptitle">${esc(t.title || countries || 'Reis')}</h1>
      <div class="pmeta">${esc(fmtRange(t.start, t.end))} · ${d} ${d === 1 ? 'dag' : 'dagen'}${t.mates?.length ? ' · met ' + esc(matesText(t.mates)) : ''}</div>
      ${bigStamps(t)}` : `<div class="page">
      <header class="page-head"><a class="icon-btn" href="#/reizen" aria-label="Terug naar reizen">${ic('back', 26)}</a>
        <div style="flex:1;min-width:0"><h1 style="font-size:22px">${esc(t.title || countries || 'Reis')}</h1>
        <div class="sub">${esc(fmtRange(t.start, t.end))} · ${d} ${d === 1 ? 'dag' : 'dagen'}</div>${t.mates?.length ? `<div class="sub">Met ${esc(matesText(t.mates))}</div>` : ''}</div>
        ${btns}
      </header>
      ${flagsHtml(t)}`;
    el.innerHTML = `${head}
      <div class="trip-secs">
        ${metroHtml(t)}
        ${transportHtml(t)}
        ${sec('Verblijven', 'stay')}${sec('Gedaan', 'activity')}${sec('Gegeten', 'food')}
        <button type="button" class="btn dashed" id="add">${ic('plus', 20)}Item toevoegen</button>
      </div></div>`;
  };
  draw();
  loadAirports().then(() => draw());
  const unsub = subscribe(draw);

  const onClick = e => {
    const t = getTrip(id);
    if (!t) return;
    const xa = e.target.closest('.xall');
    if (xa) {
      const exps = [...el.querySelectorAll('.metro [data-exp]')];
      const open = exps.some(x => el.querySelector('#' + x.dataset.exp)?.hidden);
      exps.forEach(x => { const b = el.querySelector('#' + x.dataset.exp); if (b) b.hidden = !open; x.setAttribute('aria-expanded', String(open)); });
      xa.innerHTML = open ? XALL_ICON.close : XALL_ICON.open; xa.setAttribute('aria-label', open ? 'Alles inklappen' : 'Alles uitklappen'); xa.setAttribute('aria-expanded', String(open));
      return;
    }
    const ex = e.target.closest('[data-exp]');
    if (ex) { const box = el.querySelector('#' + ex.dataset.exp); const open = box.hidden; box.hidden = !open; ex.setAttribute('aria-expanded', String(open));
      const xb = el.querySelector('.xall');
      if (xb) { const allOpen = [...el.querySelectorAll('.metro [data-exp]')].every(x => !el.querySelector('#' + x.dataset.exp)?.hidden); xb.innerHTML = allOpen ? XALL_ICON.close : XALL_ICON.open; xb.setAttribute('aria-label', allOpen ? 'Alles inklappen' : 'Alles uitklappen'); xb.setAttribute('aria-expanded', String(allOpen)); }
      return; }
    const it = e.target.closest('[data-item]');
    if (it) { openItemForm(id, t.items.find(x => x.id === it.dataset.item)); return; }
    if (e.target.closest('#add')) { openItemForm(id, null, { type: 'activity', date: t.start }); return; }
    if (e.target.closest('#edit')) { openTripForm(t); return; }
    if (e.target.closest('#del')) {
      confirmSheet('Deze reis verwijderen?', 'Verwijderen', () => {
        update(st => { st.trips = st.trips.filter(x => x.id !== id); pruneAutoAirports(st); });
        location.hash = '#/reizen';
      });
    }
  };
  el.addEventListener('click', onClick);
  return () => { unsub(); el.removeEventListener('click', onClick); };
}
