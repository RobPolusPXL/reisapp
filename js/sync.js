// Optionele synchronisatie via Firebase (Auth met Google + Firestore).
// Zonder ingevulde js/firebase-config.js doet dit module niets en blijft alles lokaal.
import { get, onWrite, applyRemote, normalize } from './store.js';
import { reconcile, mergeStates } from './syncmerge.js';
import { FIREBASE_CONFIG } from './firebase-config.js';
import { esc } from './ui.js';

const SDK = 'https://www.gstatic.com/firebasejs/11.10.0/';
const configured = Boolean(FIREBASE_CONFIG?.apiKey && FIREBASE_CONFIG?.projectId);

let status = { state: configured ? 'uit' : 'niet-ingesteld', user: null, error: '' };
const listeners = new Set();
export const onStatus = fn => { listeners.add(fn); return () => listeners.delete(fn); };
function setStatus(p) { status = { ...status, ...p }; listeners.forEach(f => f(status)); }

let fb = null, initPromise = null, unsubSnap = null, pushTimer = null, ref = null, userId = null;
let writing = false, again = false;

function init() {
  if (!configured) return Promise.resolve(null);
  initPromise ||= (async () => {
    const [app, auth, fs] = await Promise.all([
      import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js'),
    ]);
    const a = app.initializeApp(FIREBASE_CONFIG);
    const authI = auth.getAuth(a);
    const db = fs.initializeFirestore(a, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
    fb = { auth, fs, authI, db };
    auth.onAuthStateChanged(authI, user => {
      setStatus({ user: user ? { name: user.displayName || user.email, email: user.email } : null });
      user ? start(user) : stop();
    });
    return fb;
  })().catch(err => { setStatus({ state: 'fout', error: err.message }); initPromise = null; return null; });
  return initPromise;
}

// De versie die dit toestel het laatst met online gelijk had, per account.
const BASE_KEY = 'reisapp.sync';
function readBase(uid) {
  try { const b = JSON.parse(localStorage.getItem(BASE_KEY)); return b?.uid === uid ? b.state : null; } catch { return null; }
}
function saveBase(uid, state) { try { localStorage.setItem(BASE_KEY, JSON.stringify({ uid, state })); } catch { /* opslag kan geweigerd worden */ } }

const parseRemote = snap => snap.exists() ? normalize(JSON.parse(snap.data().json)) : null;
const OFFLINE = ['unavailable', 'failed-precondition', 'deadline-exceeded'];

function push() {
  if (!ref) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(write, 600);
}

/** Schrijft naar online, maar leest eerst wat er staat: een ander toestel kan intussen iets veranderd hebben. */
async function write() {
  if (!ref) return;
  if (writing) { again = true; return; }
  writing = true;
  const target = ref, uid = userId, sent = structuredClone(get());
  const stamp = sent.updatedAt;
  try {
    const res = await fb.fs.runTransaction(fb.db, async tx => {
      const r = reconcile({ base: readBase(uid), local: sent, remote: parseRemote(await tx.get(target)) });
      if (r.action === 'schrijven' || r.action === 'samenvoegen') tx.set(target, { json: JSON.stringify(r.state), updatedAt: r.state.updatedAt });
      return { action: r.action, state: structuredClone(r.state) };
    });
    if (ref !== target) return;   // intussen uitgelogd of van account gewisseld
    const changedMeanwhile = get().updatedAt !== stamp;
    if (res.action === 'overnemen' || res.action === 'samenvoegen') {
      applyRemote(changedMeanwhile ? mergeStates(readBase(uid), get(), res.state) : structuredClone(res.state));
    }
    saveBase(uid, res.state);
    if (changedMeanwhile) again = true;
    setStatus({ state: 'verbonden', error: '' });
  } catch (err) {
    // Offline blijft de wijziging hier staan; ze gaat mee zodra er weer verbinding is.
    if (OFFLINE.includes(err.code)) setStatus({ state: 'offline', error: '' });
    else setStatus({ state: 'fout', error: err instanceof SyntaxError ? 'Online gegevens zijn onleesbaar' : err.message });
  } finally {
    writing = false;
    if (again) { again = false; push(); }
  }
}

function start(user) {
  stop();
  ref = fb.fs.doc(fb.db, 'users', user.uid);
  userId = user.uid;
  setStatus({ state: 'verbinden', error: '' });
  unsubSnap = fb.fs.onSnapshot(ref, { includeMetadataChanges: true }, snap => {
    if (snap.metadata.hasPendingWrites || snap.metadata.fromCache) return;   // alleen afgaan op wat echt online staat
    if (writing) { again = true; return; }
    let remote;
    try { remote = parseRemote(snap); } catch { setStatus({ state: 'fout', error: 'Online gegevens zijn onleesbaar' }); return; }
    const r = reconcile({ base: readBase(userId), local: get(), remote });
    if (r.action === 'schrijven' || r.action === 'samenvoegen') { push(); return; }
    if (r.action === 'overnemen') applyRemote(remote);
    if (remote) saveBase(userId, get());
    setStatus({ state: 'verbonden', error: '' });
  }, err => setStatus({ state: 'fout', error: err.message }));
}
function stop() {
  unsubSnap?.(); unsubSnap = null; ref = null; userId = null;
  clearTimeout(pushTimer);
  if (status.state !== 'niet-ingesteld') setStatus({ state: 'uit' });
}

onWrite(push);
globalThis.addEventListener?.('online', push);

/** Bij het opstarten: herstel een bestaande login. */
export function initSync() { if (configured) init(); }

const FOUTEN = {
  'auth/unauthorized-domain': 'Dit domein staat niet bij de toegestane domeinen in Firebase (Authentication → Settings → Authorized domains).',
  'auth/network-request-failed': 'Geen verbinding met Firebase. Controleer je internet en probeer opnieuw.',
  'auth/internal-error': 'Inloggen mislukte door een fout bij Google. Probeer het opnieuw.',
};
let bezig = false;

export async function signIn() {
  if (bezig) return;                      // tweede tik tijdens het inloggen negeren
  bezig = true;
  setStatus({ busy: true, error: '' });
  try {
    const f = await init();
    if (!f) return;
    const provider = new f.auth.GoogleAuthProvider();
    try { await f.auth.signInWithPopup(f.authI, provider); }
    catch (err) {
      if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(err.code)) await f.auth.signInWithRedirect(f.authI, provider);
      else if (!['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(err.code)) setStatus({ state: 'fout', error: FOUTEN[err.code] || err.message });
    }
  } finally {
    bezig = false;
    setStatus({ busy: false });
  }
}
export async function signOut() { const f = await init(); if (f) await f.auth.signOut(f.authI); }

/** HTML voor de kaart in Instellingen. */
export function syncCardHtml() {
  const s = status;
  let body;
  if (!configured) body = `<p class="muted" style="margin:0">Synchronisatie staat nog niet aan. Vul <code>js/firebase-config.js</code> in (zie README); tot dan blijven je gegevens alleen op dit toestel.</p>`;
  else if (!s.user) body = `<p class="muted" style="margin:0 0 12px">Log in om je gegevens op al je toestellen te hebben.</p><button type="button" class="btn primary block" id="sync-in"${s.busy ? ' disabled aria-busy="true"' : ''}>${s.busy ? 'Bezig met inloggen…' : 'Inloggen met Google'}</button>`;
  else body = `<p style="margin:0 0 4px;font-weight:600">${esc(s.user.name)}</p>
    <p class="muted" style="margin:0 0 12px">${{ verbonden: 'Gesynchroniseerd', verbinden: 'Verbinden…', fout: 'Fout bij synchroniseren', offline: 'Offline. Je wijzigingen gaan mee zodra je weer verbinding hebt.', uit: 'Niet verbonden' }[s.state] || ''}</p>
    <button type="button" class="btn block" id="sync-out">Uitloggen</button>`;
  return `<section class="card"><div class="card-head"><h2>Synchronisatie</h2></div>${body}${s.error ? `<p role="alert" style="margin:12px 0 0;color:var(--danger);font-size:14px">${esc(s.error)}</p>` : ''}</section>`;
}
