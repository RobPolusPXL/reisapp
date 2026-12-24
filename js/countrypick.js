// Landkeuze voor formulieren: ziet eruit als een gewone keuzelijst, met een zoekveld bovenaan.
import { nameOf, flag, searchCountries } from './data.js';
import { esc } from './ui.js';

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
