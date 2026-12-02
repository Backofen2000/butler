/* Butler – die App. Ohne Baukasten, läuft direkt im Browser. */
'use strict';

/* ---------- Grundlagen ---------- */
const CFG = window.BUTLER_CONFIG || {};
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = () => $('#app');
const ACC_KEY = 'butler-accounts', ACTIVE_KEY = 'butler-active';
const DOMAIN = '@butler.app';

const TYPES = {
  einkauf: ['Einkaufen', 'Mit Bildern wie im Laden'],
  fahrt: ['Fahrdienst', 'Arzt, Friseur, Besuch'],
  arzt: ['Arzt und Apotheke', 'Rezept, Überweisung, Termin'],
  technik: ['Technik-Problem', 'Handy, iPad, Fernseher'],
  defekt: ['Etwas ist kaputt', 'Wasserhahn, Heizung, Lampe'],
  besuch: ['Zum Besprechen kommen', 'Briefe, Versicherung, Pläne'],
  sonst: ['Etwas anderes', 'Alles, was sonst anliegt'],
  notfall: ['Notfall', 'Sofort Hilfe']
};
const APPT_KINDS = ['Hausarzt', 'Zahnarzt', 'Augenarzt', 'Facharzt', 'Physiotherapie', 'Fußpflege', 'Friseur', 'Krankenhaus'];
const TZ = 'Europe/Berlin';
const dayKey = d => new Date(d).toLocaleDateString('sv-SE', { timeZone: TZ });
const todayKey = () => dayKey(Date.now());
const fmtDay = d => {
  const k = dayKey(d), t = todayKey(), m = dayKey(Date.now() + 864e5);
  return k === t ? 'Heute' : k === m ? 'Morgen' : new Date(d).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
};
const SUB = {
  arzt: ['Rezept in der Praxis abholen', 'Medikamente aus der Apotheke holen', 'Überweisung abholen', 'Arzttermin vereinbaren', 'Befund oder Brief abholen', 'Zum Termin begleiten'],
  defekt: ['Wasserhahn oder Toilette', 'Heizung', 'Licht oder Lampe', 'Tür, Fenster oder Rollladen', 'Haushaltsgerät', 'Fernseher oder Radio', 'Telefon'],
  technik: ['iPad', 'Handy', 'Fernseher', 'Internet oder WLAN', 'Drucker'],
  fahrt: ['Arzt', 'Friseur', 'Einkaufen', 'Besuch', 'Kirche']
};
const CATS = [['obst', 'Obst und Gemüse'], ['kuehl', 'Kühlregal'], ['fleisch', 'Fleisch und Wurst'], ['brot', 'Brot und Frühstück'], ['vorrat', 'Nudeln und Konserven'], ['tk', 'Tiefkühl'], ['suess', 'Süßes und Knabbern'], ['getr', 'Getränke und Kaffee'], ['alk', 'Wein, Bier und Sekt'], ['dro', 'Drogerie']];
const DUE = { heute: 'Heute', woche: 'Diese Woche', irgendwann: 'Irgendwann', datum: 'Bis zum …' };
const STATUS = { entwurf: ['Entwurf', ''], offen: ['Wartet auf Helfer', 'warn'], uebernommen: ['In Arbeit', ''], erledigt: ['Erledigt', 'ok'], storniert: ['Zurückgezogen', 'red'] };
const STORES = { aldi: 'Aldi', ecenter: 'E-Center', egal: 'Egal' };

/* ---------- Konten auf diesem Gerät ----------
   Jede angemeldete Person hat ihren eigenen Supabase-Zugang. So können Oma und Opa
   auf dem iPad zwischen sich wechseln, ohne jedes Mal ein Passwort einzutippen. */
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { } }
};
const clients = {};
function client(username) {
  if (!clients[username]) {
    clients[username] = window.supabase.createClient(CFG.url, CFG.anonKey, {
      auth: { storageKey: 'butler-auth-' + username, persistSession: true, autoRefreshToken: true }
    });
  }
  return clients[username];
}
const accounts = () => store.get(ACC_KEY, []);
let sb = null;      // aktiver Zugang
let me = null;      // aktives Profil
const cache = { products: null, people: null, groups: null };

/* ---------- Kleine Helfer ---------- */
function toast(msg, err) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.setAttribute('role', 'status');
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), err ? 5000 : 2800);
}
function fail(e) {
  console.error(e);
  let m = e?.message || String(e);
  if (/Invalid login/i.test(m)) m = 'Benutzername oder Passwort stimmt nicht.';
  if (/Failed to fetch|NetworkError/i.test(m)) m = 'Keine Verbindung zum Internet.';
  toast(m, true);
}
async function rpc(name, args) {
  const { data, error } = await sb.rpc(name, args);
  if (error) throw error;
  return data;
}
async function q(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}
function ask(title, text, okLabel = 'Ja', cancelLabel = 'Nein', danger) {
  return new Promise(res => {
    const d = document.createElement('dialog');
    d.innerHTML = `<div class="db"><h2>${esc(title)}</h2>${text ? `<p class="muted">${esc(text)}</p>` : ''}</div>
      <div class="df"><button class="btn ghost" value="0">${esc(cancelLabel)}</button><button class="btn ${danger ? 'red' : ''}" value="1">${esc(okLabel)}</button></div>`;
    d.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { d.close(); res(b.value === '1'); d.remove(); } });
    d.addEventListener('cancel', () => { res(false); d.remove(); });
    document.body.append(d); d.showModal();
  });
}
function dialog(html, onMount) {
  const d = document.createElement('dialog');
  d.innerHTML = html;
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal();
  onMount && onMount(d);
  return d;
}
function confetti() {
  const c = document.createElement('div'); c.className = 'confetti';
  const cols = ['#FFB400', '#00A8C8', '#0B3B6F', '#4CC38A', '#F2867E'];
  for (let i = 0; i < 60; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + 'vw';
    p.style.background = cols[i % cols.length];
    p.style.animationDelay = Math.random() * .5 + 's';
    c.append(p);
  }
  document.body.append(c); setTimeout(() => c.remove(), 2400);
}
const fmtDate = d => d ? new Date(d).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' }) : '';
const fmtTime = d => d ? new Date(d).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';
const ago = d => {
  const m = Math.round((Date.now() - new Date(d)) / 60000);
  if (m < 1) return 'gerade eben'; if (m < 60) return `vor ${m} Min.`;
  const h = Math.round(m / 60); if (h < 24) return `vor ${h} Std.`;
  return fmtDate(d);
};
function dueText(r) {
  if (r.type === 'fahrt' && r.depart_at) return `Abfahrt ${fmtDate(r.depart_at)}, ${fmtTime(r.depart_at)} Uhr`;
  if (r.due_kind === 'datum' && r.due_date) return 'Bis ' + fmtDate(r.due_date);
  return DUE[r.due_kind] || '';
}
function greeting() {
  const h = new Date().getHours();
  return h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend';
}
const name = id => cache.people?.[id]?.display_name || 'Jemand';
const isParent = () => me?.role === 'eltern';
const isAdmin = () => me?.role === 'admin';

/* ---------- An wen geht eine Anfrage? ---------- */
let myGroupIds = null;
async function loadTargets() {
  await groups();
  if (!myGroupIds) myGroupIds = (await q(sb.from('profile_groups').select('group_id').eq('profile_id', me.id))).map(x => x.group_id);
}
function isForMe(r) {
  if (!r.target_group && !r.target_person) return true;
  if (isAdmin()) return true;
  return r.target_person === me.id || (myGroupIds || []).includes(r.target_group);
}
function targetName(r) {
  if (r.target_person) return r.target_person === me?.id ? 'dich' : name(r.target_person);
  if (r.target_group) { const g = (cache.groups || []).find(x => x.id === r.target_group); return g ? (g.kind === 'familie' ? 'Familie ' : '') + g.name : 'eine Gruppe'; }
  return '';
}
function targetField(r = {}) {
  const cur = r.target_person ? 'p:' + r.target_person : r.target_group ? 'g:' + r.target_group : '';
  const gs = cache.groups || [];
  const ppl = Object.values(cache.people || {}).filter(p => p.active && p.role !== 'eltern').sort((a, b) => a.display_name.localeCompare(b.display_name));
  const opt = (v, l) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
  return `<label class="f" for="tg">An wen?</label><select class="in-f" id="tg">${opt('', 'Alle Helfer')}
    ${gs.some(g => g.kind === 'familie') ? `<optgroup label="Familien">${gs.filter(g => g.kind === 'familie').map(g => opt('g:' + g.id, 'Familie ' + g.name)).join('')}</optgroup>` : ''}
    ${gs.some(g => g.kind !== 'familie') ? `<optgroup label="Gruppen">${gs.filter(g => g.kind !== 'familie').map(g => opt('g:' + g.id, g.name)).join('')}</optgroup>` : ''}
    ${ppl.length ? `<optgroup label="Einzelne Personen">${ppl.map(p => opt('p:' + p.id, p.display_name)).join('')}</optgroup>` : ''}
  </select>`;
}
function targetArgs(root) {
  const v = root.querySelector('#tg')?.value || '';
  return { p_target_group: v.startsWith('g:') ? +v.slice(2) : null, p_target_person: v.startsWith('p:') ? v.slice(2) : null };
}

/* ---------- Produkte ---------- */
async function products() {
  if (!cache.products) {
    const rows = await q(sb.from('products').select('*').order('sort'));
    cache.products = Object.fromEntries(rows.map(p => [p.id, p]));
  }
  return cache.products;
}
function art(p, cls = 'art') {
  if (!p) return `<span class="${cls}"></span>`;
  if (p.image_url) return `<span class="${cls}"><img src="${esc(p.image_url)}" alt="" loading="lazy"></span>`;
  const d = { n: p.name, c: p.color, c2: p.color2, t: p.label };
  const f = ART[p.shape] || ART.custom;
  return `<span class="${cls}"><svg viewBox="0 0 120 120" aria-hidden="true">${f(d)}</svg></span>`;
}
function itemProduct(it) {
  return it.product_id ? cache.products?.[it.product_id] : { name: it.custom_name, shape: 'custom', color: '#8593A3', color2: '#8593A3', label: '' };
}

async function people() {
  if (!cache.people) {
    const rows = await q(sb.from('profiles').select('*'));
    cache.people = Object.fromEntries(rows.map(p => [p.id, p]));
  }
  return cache.people;
}

/* ---------- Anmeldung ---------- */
async function activate(username) {
  sb = client(username);
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { removeAccount(username); return false; }
  const prof = await q(sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle());
  if (!prof || !prof.active) { toast('Dieses Konto ist gesperrt.', true); await sb.auth.signOut(); removeAccount(username); return false; }
  me = prof;
  store.set(ACTIVE_KEY, username);
  cache.products = cache.people = cache.groups = null;
  myGroupIds = null;
  document.body.classList.toggle('big', isParent());
  listen();
  return true;
}
function removeAccount(username) {
  store.set(ACC_KEY, accounts().filter(a => a.username !== username));
  if (store.get(ACTIVE_KEY) === username) store.set(ACTIVE_KEY, null);
}
async function login(username, password) {
  username = username.trim().toLowerCase();
  const c = client(username);
  const { error } = await c.auth.signInWithPassword({ email: username + DOMAIN, password });
  if (error) throw error;
  const list = accounts().filter(a => a.username !== username);
  list.push({ username });
  store.set(ACC_KEY, list);
  return activate(username);
}
async function logout() {
  if (!(await ask('Abmelden?', 'Auf diesem Gerät muss danach wieder das Passwort eingegeben werden.', 'Abmelden', 'Abbrechen'))) return;
  const u = store.get(ACTIVE_KEY);
  try { await unsubscribePush(); } catch { }
  await sb.auth.signOut();
  removeAccount(u);
  me = sb = null;
  const rest = accounts();
  if (rest.length) await activate(rest[0].username);
  location.hash = '#/';
  route();
}

/* ---------- Live-Aktualisierung ---------- */
let channel = null, refreshTimer = null;
function listen() {
  if (channel) channel.unsubscribe();
  channel = sb.channel('butler-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'requests' }, softRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'shopping_items' }, softRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' }, softRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments' }, softRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'med_log' }, softRefresh)
    .subscribe();
}
function softRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    // nicht neu zeichnen, während jemand tippt oder ein Dialog offen ist
    const a = document.activeElement;
    if ($('dialog[open]') || (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) return;
    route(true);
  }, 600);
}

/* ---------- Kopf und Navigation ---------- */
function header(title, back) {
  const switchBtn = isParent() && accounts().length > 1
    ? `<button class="btn sec small" data-act="switch">Wechseln</button>` : '';
  return `<header class="top"><div class="in">
    ${back ? `<a class="iconbtn" href="${back}" aria-label="Zurück">${IC.back}</a>` : `<span class="logo">${BUTLER}</span>`}
    <b>${esc(title)}</b><span class="sp"></span>${switchBtn}
    ${!isParent() ? `` : `<a class="iconbtn" href="#/profil" aria-label="Einstellungen">${IC.gear}</a>`}
  </div></header>`;
}
IC.gear = I('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>');
const TAB_ICONS = {
  offen: IC.bell, meine: IC.tick, rangliste: IC.star, profil: IC.gear, admin: IC.defekt
};
function tabs(cur, counts = {}) {
  const t = [['offen', 'Offen', '#/'], ['meine', 'Meine', '#/meine'], ['rangliste', 'Punkte', '#/rangliste'], ['profil', 'Ich', '#/profil']];
  if (isAdmin()) t.splice(3, 0, ['admin', 'Verwalten', '#/admin']);
  return `<nav class="tabs">${t.map(([k, l, h]) => `<a href="${h}" ${k === cur ? 'aria-current="page"' : ''}>${TAB_ICONS[k]}<span>${l}${counts[k] ? `<span class="n">${counts[k]}</span>` : ''}</span></a>`).join('')}</nav>`;
}

/* ---------- Router ---------- */
async function route(soft) {
  const scrollY = window.scrollY;
  if (!CFG.url || !CFG.anonKey) return renderNoConfig();
  const h = location.hash.replace(/^#\/?/, '');
  const [page, arg] = h.split('/');

  if (!me) {
    const list = accounts();
    const active = store.get(ACTIVE_KEY);
    const pick = list.find(a => a.username === active) || list[0];
    if (pick && await activate(pick.username).catch(() => false)) { /* weiter */ }
    else if (page !== 'login') return renderLogin();
  }
  if (page === 'login') return renderLogin(arg === 'weitere');
  if (page === 'wer') return renderWho();
  try {
    await Promise.all([people(), products()]);
    await loadTargets();
    if (page === 'einkauf') await renderShop();
    else if (page === 'neu') await renderNew(arg);
    else if (page === 'aufgabe') await renderRequest(+arg);
    else if (page === 'profil') await renderProfile();
    else if (page === 'meine') await renderHelper('meine');
    else if (page === 'rangliste') await renderRanking();
    else if (page === 'admin') await renderAdmin(arg);
    else if (page === 'anfragen') await renderParentHome(true);
    else if (page === 'notfall') await renderEmergency(+arg);
    else if (page === 'termine') await renderAppointments();
    else if (page === 'termin') await renderNewAppointment();
    else if (isParent()) await renderParentHome();
    else await renderHelper('offen');
  } catch (e) { fail(e); }
  if (soft) window.scrollTo(0, scrollY); else window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => route());

/* ---------- Ohne Einstellungen ---------- */
function renderNoConfig() {
  app().innerHTML = `<div class="wrap center card stack"><span class="fig" style="width:90px;display:block">${BUTLER}</span>
    <h1>Fast geschafft</h1><p>In der Datei <b>config.js</b> fehlen noch die Supabase-Adresse und der öffentliche Schlüssel.
    Bitte nach der Anleitung (Schritt 4) eintragen.</p></div>`;
}

/* ---------- Anmelden ---------- */
function renderLogin(more) {
  app().innerHTML = `<main class="wrap"><div class="center stack">
    <div class="hello" style="justify-content:center;flex-direction:column;text-align:center"><span class="fig">${BUTLER}</span>
    <h1>${more ? 'Weitere Person' : 'Willkommen beim Butler'}</h1>
    <p class="muted">${more ? 'Zum Beispiel Opa auf demselben iPad.' : 'Bitte melden Sie sich einmal an. Danach bleibt das Gerät angemeldet.'}</p></div>
    <form class="card" id="lf">
      <label class="f" for="u">Benutzername</label><input class="in-f" id="u" autocomplete="username" autocapitalize="none" required>
      <label class="f" for="p">Passwort</label><input class="in-f" id="p" type="password" autocomplete="current-password" required>
      <button class="btn wide" style="margin-top:18px">Anmelden</button>
      ${more ? `<a class="btn ghost wide" style="margin-top:10px" href="#/">Abbrechen</a>` : ''}
    </form></div></main>`;
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    const b = e.target.querySelector('button'); b.disabled = true;
    try {
      if (await login($('#u').value, $('#p').value)) { location.hash = '#/'; route(); }
    } catch (err) { fail(err); }
    b.disabled = false;
  };
}

/* „Mit wem habe ich die Ehre?“ – für das gemeinsame iPad */
async function renderWho() {
  const list = accounts();
  const names = {};
  for (const a of list) {
    const c = client(a.username);
    const { data } = await c.auth.getSession();
    if (!data.session) continue;
    const p = await c.from('profiles').select('display_name').eq('id', data.session.user.id).maybeSingle();
    names[a.username] = p.data?.display_name || a.username;
  }
  document.body.classList.add('big');
  app().innerHTML = `<main class="wrap"><div class="hello"><span class="fig">${BUTLER}</span><h1>Mit wem habe ich die Ehre?</h1></div>
    <div class="who">${Object.entries(names).map(([u, n]) => `<button data-u="${esc(u)}">${esc(n)}</button>`).join('')}</div></main>`;
  app().onclick = async e => {
    const b = e.target.closest('[data-u]'); if (!b) return;
    app().onclick = null;
    me = null;
    if (await activate(b.dataset.u)) { location.hash = '#/'; route(); }
  };
}

/* ---------- Startseite Oma und Opa ---------- */
async function myRequests(all) {
  let qq = sb.from('requests').select('*').neq('status', 'entwurf').order('created_at', { ascending: false });
  if (!all) qq = qq.in('status', ['offen', 'uebernommen']);
  else qq = qq.limit(40);
  const rows = await q(qq);
  const parents = Object.values(cache.people).filter(p => p.role === 'eltern').map(p => p.id);
  return rows.filter(r => r.created_by === me.id || (isParent() && parents.includes(r.created_by)));
}
function reqCard(r, opts = {}) {
  const [st, cls] = STATUS[r.status];
  const who = r.assignee ? (isParent() ? `${esc(name(r.assignee))} kümmert sich darum` : `bei ${esc(name(r.assignee))}`) : '';
  return `<a class="card req ${r.type === 'notfall' && ['offen', 'uebernommen'].includes(r.status) ? 'alarm' : ''}" href="${r.type === 'notfall' && isParent() ? '#/notfall/' : '#/aufgabe/'}${r.id}" style="color:inherit;text-decoration:none">
    <span class="ic">${IC[r.type] || IC.sonst}</span>
    <div class="grow"><h3>${esc(r.title)}</h3>
      <div class="meta">${opts.from ? `von ${esc(name(r.created_by))} · ` : ''}${esc(dueText(r))}${r.status === 'offen' && !isParent() ? ` · ${ago(r.sent_at || r.created_at)}` : ''}</div>
      <div class="row" style="margin-top:6px;gap:8px"><span class="pill ${cls}">${st}</span>${who ? `<span class="muted" style="font-size:.9em">${who}</span>` : ''}
      ${!isParent() && r.status === 'offen' ? `<span class="pill gold">+${r.points} Punkte</span>` : ''}
      ${r.needs_license ? `<span class="pill">Führerschein</span>` : ''}
      ${targetName(r) && r.status === 'offen' ? `<span class="pill">An ${esc(targetName(r))}</span>` : ''}</div>
      ${opts.thumbs || ''}
    </div></a>`;
}
async function renderParentHome(all) {
  const [reqs, meds, appts] = await Promise.all([myRequests(all), todaysMeds(me.id), upcomingAppointments(3)]);
  const firstName = me.display_name;
  const sos = reqs.find(r => r.type === 'notfall' && ['offen', 'uebernommen'].includes(r.status));
  app().innerHTML = header('Butler') + `<main class="wrap">
    <div class="hello"><span class="fig">${BUTLER}</span><div><h1>${greeting()}, ${esc(firstName)}.</h1><p class="muted">Womit darf ich Ihnen helfen?</p></div></div>
    ${sos ? `<a class="sos" href="#/notfall/${sos.id}">${IC.notfall}<span><b>Notfall gemeldet</b><small>${sos.assignee ? esc(name(sos.assignee)) + ' kommt' : 'Ihre Familie ist alarmiert'}</small></span></a>`
      : `<button class="sos" data-act="sos">${IC.notfall}<span><b>Notfall</b><small>Sofort die Familie rufen</small></span></button>`}
    ${medCard(meds)}
    <div class="tiles">
      ${Object.entries(TYPES).filter(([k]) => k !== 'notfall').map(([k, [t, s]]) => `<a class="tile ${k === 'einkauf' ? 'main' : ''}" href="${k === 'einkauf' ? '#/einkauf' : '#/neu/' + k}">
        <span class="ic">${IC[k]}</span><b>${t}</b><span>${s}</span></a>`).join('')}
      <a class="tile" href="#/termine"><span class="ic">${IC.cal}</span><b>Termine</b><span>Arzt, Friseur, mit Abfahrtszeit</span></a>
    </div>
    ${appts.length ? `<div class="row between" style="margin:28px 0 12px"><h2>Nächste Termine</h2><a class="btn ghost small" href="#/termine">Alle Termine</a></div>
      <div class="list">${appts.map(apptCard).join('')}</div>` : ''}
    <div class="row between" style="margin:28px 0 12px"><h2>${all ? 'Alle Ihre Anfragen' : 'Ihre offenen Anfragen'}</h2>
      <a class="btn ghost small" href="${all ? '#/' : '#/anfragen'}">${all ? 'Nur offene' : 'Alle zeigen'}</a></div>
    <div class="list">${reqs.length ? reqs.map(r => reqCard(r)).join('') : `<div class="card empty">Im Moment ist nichts offen.</div>`}</div>
  </main>`;
  bindHeader();
  app().onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.act === 'sos') return sosDialog();
      if (b.dataset.med) return toggleMed(b);
    } catch (err) { fail(err); }
  };
}
function bindHeader() {
  const s = $('[data-act=switch]');
  if (s) s.onclick = () => { location.hash = '#/wer'; };
}

/* ---------- Laden: Einkaufen mit Bildern ---------- */
let shopCat = 'obst', shopSearch = '';
async function renderShop() {
  const list = await rpc('current_shopping_list');
  const items = await q(sb.from('shopping_items').select('*').eq('request_id', list.id).order('created_at'));
  const P = cache.products;
  const inList = Object.fromEntries(items.filter(i => i.product_id).map(i => [i.product_id, i]));
  const frequent = await frequentProducts();
  const cats = [...(frequent.length ? [['oft', 'Oft gekauft']] : []), ...CATS];
  if (!cats.find(c => c[0] === shopCat)) shopCat = cats[0][0];
  const term = shopSearch.trim().toLowerCase();
  const shown = Object.values(P).filter(p => p.active && (term ? p.name.toLowerCase().includes(term) : shopCat === 'oft' ? frequent.includes(p.id) : p.category === shopCat));
  const count = items.reduce((s, i) => s + i.qty, 0);
  const sent = list.status !== 'entwurf';

  app().innerHTML = header('Einkaufen', '#/') + `<main class="wrap">
    ${sent ? `<div class="card" style="margin-bottom:14px;background:var(--okbg);border-color:transparent">Dieser Einkaufszettel ist schon abgeschickt${list.assignee ? ` – ${esc(name(list.assignee))} kümmert sich darum` : ''}. Sie können trotzdem noch etwas ergänzen.</div>` : ''}
    <div class="shop"><section>
      <div class="search"><input class="in-f" id="sq" type="search" placeholder="Suchen, z. B. Milch" value="${esc(shopSearch)}" aria-label="Produkt suchen"></div>
      ${term ? '' : `<div class="cats" role="tablist">${cats.map(([k, l]) => `<button class="chip" data-cat="${k}" aria-pressed="${k === shopCat}">${l}</button>`).join('')}</div>`}
      <div class="grid">${shown.map(p => `<button class="prod" data-add="${p.id}" ${inList[p.id] ? 'data-in' : ''}>
        ${art(p)}<b>${esc(p.name)}</b><small>${esc(p.size)}</small>${inList[p.id] ? `<span class="q">${inList[p.id].qty}</span>` : ''}</button>`).join('')}
        <button class="prod" data-custom style="justify-content:center;align-items:center;text-align:center;min-height:180px"><span class="ic" style="width:56px;height:56px;border-radius:16px;background:var(--tint);display:grid;place-items:center;font-size:32px;color:var(--brand)">+</span><b>Etwas anderes</b><small>selbst eintippen</small></button>
      </div>
    </section>
    <aside class="card basket" id="basket"><h2>Ihr Einkaufszettel</h2>
      ${items.length ? items.map(i => {
        const p = itemProduct(i);
        return `<div class="item">${art(p)}<div class="nm">${esc(p?.name)}<br><small class="muted">${esc(p?.size || i.note || '')}</small></div>
        <div class="qty"><button data-minus="${i.id}" aria-label="Weniger">−</button><b>${i.qty}</b><button data-plus="${i.id}" aria-label="Mehr">+</button></div></div>`;
      }).join('') : `<p class="muted">Noch leer. Tippen Sie einfach auf ein Produkt.</p>`}
      <button class="btn wide" style="margin-top:14px" data-send ${items.length ? '' : 'disabled'}>${sent ? 'Änderungen melden' : 'Einkauf abschicken'}</button>
    </aside></div></main>
    <div class="bar shopbar"><b class="grow">${count} ${count === 1 ? 'Artikel' : 'Artikel'}</b><button class="btn sec" data-basket>Zettel ansehen</button></div>`;
  bindHeader();

  const sq = $('#sq');
  sq.oninput = () => { shopSearch = sq.value; clearTimeout(sq._t); sq._t = setTimeout(() => { route(true).then(() => { const n = $('#sq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); }, 350); };
  app().onclick = async e => {
    const t = e.target.closest('button'); if (!t) return;
    try {
      if ('basket' in t.dataset) { $('#basket').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      if (t.dataset.cat) { shopCat = t.dataset.cat; return route(true); }
      if (t.dataset.add) {
        const ex = inList[t.dataset.add];
        if (ex) await q(sb.from('shopping_items').update({ qty: Math.min(99, ex.qty + 1) }).eq('id', ex.id));
        else await q(sb.from('shopping_items').insert({ request_id: list.id, product_id: t.dataset.add, qty: 1 }));
        return route(true);
      }
      if (t.dataset.plus || t.dataset.minus) {
        const it = items.find(i => i.id === +(t.dataset.plus || t.dataset.minus));
        const n = it.qty + (t.dataset.plus ? 1 : -1);
        if (n < 1) await q(sb.from('shopping_items').delete().eq('id', it.id));
        else await q(sb.from('shopping_items').update({ qty: Math.min(99, n) }).eq('id', it.id));
        return route(true);
      }
      if ('custom' in t.dataset) {
        const d = dialog(`<form method="dialog"><div class="db"><h2>Etwas anderes</h2>
          <label class="f" for="cn">Was soll mitgebracht werden?</label><input class="in-f" id="cn" required maxlength="80" placeholder="z. B. Hustenbonbons">
          <label class="f" for="cz">Menge oder Hinweis (freiwillig)</label><input class="in-f" id="cz" maxlength="80" placeholder="z. B. die gelbe Packung"></div>
          <div class="df"><button class="btn ghost" value="0" formnovalidate>Abbrechen</button><button class="btn" value="1">Auf den Zettel</button></div></form>`);
        d.addEventListener('close', async () => {
          if (d.returnValue !== '1') return;
          try { await q(sb.from('shopping_items').insert({ request_id: list.id, custom_name: d.querySelector('#cn').value.trim(), note: d.querySelector('#cz').value.trim() })); route(true); } catch (err) { fail(err); }
        });
        return;
      }
      if ('send' in t.dataset) return sendListDialog(list);
    } catch (err) { fail(err); }
  };
}
async function frequentProducts() {
  const rows = await q(sb.from('shopping_items').select('product_id').not('product_id', 'is', null).order('created_at', { ascending: false }).limit(200));
  const n = {};
  rows.forEach(r => n[r.product_id] = (n[r.product_id] || 0) + 1);
  return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 16).map(e => e[0]);
}
function dueFields(r = {}) {
  const kind = r.due_kind || 'woche';
  return `<label class="f">Bis wann?</label><div class="chips" data-group="due">${Object.entries(DUE).map(([k, l]) => `<button type="button" class="chip" data-v="${k}" aria-pressed="${k === kind}">${l}</button>`).join('')}</div>
    <input class="in-f" type="date" id="dd" style="margin-top:10px;${kind === 'datum' ? '' : 'display:none'}" value="${r.due_date || ''}" aria-label="Datum">`;
}
function bindChips(root) {
  root.querySelectorAll('[data-group]').forEach(g => g.addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    g.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === b));
    if (g.dataset.group === 'due') root.querySelector('#dd').style.display = b.dataset.v === 'datum' ? '' : 'none';
  }));
}
const chipVal = (root, g) => root.querySelector(`[data-group=${g}] [aria-pressed=true]`)?.dataset.v;
function sendListDialog(list) {
  const d = dialog(`<form method="dialog"><div class="db"><h2>Einkauf abschicken</h2>
    ${dueFields(list)}
    ${targetField(list)}
    <label class="f">Welcher Laden?</label><div class="chips" data-group="store">${Object.entries(STORES).map(([k, l]) => `<button type="button" class="chip" data-v="${k}" aria-pressed="${k === (list.store || 'egal')}">${l}</button>`).join('')}</div>
    <label class="f" for="sn">Noch etwas dazu? (freiwillig)</label><textarea class="in-f" id="sn" maxlength="500">${esc(list.note || '')}</textarea></div>
    <div class="df"><button class="btn ghost" value="0" formnovalidate>Zurück</button><button class="btn" value="1">Abschicken</button></div></form>`, bindChips);
  d.addEventListener('close', async () => {
    if (d.returnValue !== '1') return;
    const due = chipVal(d, 'due'), dd = d.querySelector('#dd').value || null;
    if (due === 'datum' && !dd) return toast('Bitte ein Datum wählen.', true);
    try {
      await rpc('send_shopping_list', { p_id: list.id, p_due_kind: due, p_due_date: due === 'datum' ? dd : null, p_store: chipVal(d, 'store'), p_note: d.querySelector('#sn').value, ...targetArgs(d) });
      toast('Abgeschickt. Ihre Helfer werden benachrichtigt.');
      location.hash = '#/';
    } catch (err) { fail(err); }
  });
}

/* ---------- Neue Anfrage (Fahrdienst, Technik, …) ---------- */
async function renderNew(type) {
  if (!TYPES[type] || type === 'einkauf' || type === 'notfall') { location.hash = '#/'; return; }
  const [title, sub] = TYPES[type];
  app().innerHTML = header(title, '#/') + `<main class="wrap" style="max-width:720px"><form class="card" id="nf">
    <div class="row"><span class="tile" style="min-height:0;padding:0;border:0;box-shadow:none"><span class="ic">${IC[type]}</span></span><div><h1>${title}</h1><p class="muted">${sub}</p></div></div>
    ${SUB[type] ? `<label class="f">Worum geht es?</label><div class="chips" data-group="sub">${SUB[type].map(s => `<button type="button" class="chip" data-v="${esc(s)}" aria-pressed="false">${esc(s)}</button>`).join('')}</div>` : ''}
    <label class="f" for="nt">${type === 'fahrt' ? 'Wohin soll es gehen?' : 'Kurz beschreiben'}</label>
    <input class="in-f" id="nt" maxlength="100" placeholder="${type === 'fahrt' ? 'z. B. Augenarzt Dr. Müller, Hauptstraße 5' : 'z. B. Der Fernseher zeigt kein Bild'}">
    <label class="f" for="nn">Weitere Hinweise (freiwillig)</label><textarea class="in-f" id="nn" maxlength="1000"></textarea>
    ${type === 'fahrt' ? `<label class="f" for="fd">Wann ist die Abfahrt?</label><div class="row"><input class="in-f grow" type="date" id="fd" required><input class="in-f" style="width:140px" type="time" id="ft" required value="09:00"></div>` : dueFields()}
    ${targetField()}
    <button class="btn wide" style="margin-top:20px">Anfrage abschicken</button></form></main>`;
  bindHeader();
  const f = $('#nf'); bindChips(f);
  f.onsubmit = async e => {
    e.preventDefault();
    const subv = chipVal(f, 'sub');
    const text = $('#nt').value.trim();
    const t = [subv, text].filter(Boolean).join(': ') || title;
    let args = { p_type: type, p_title: t.slice(0, 140), p_note: $('#nn').value, p_due_kind: 'woche', p_due_date: null, p_depart_at: null, p_store: null, ...targetArgs(f) };
    if (type === 'fahrt') {
      const at = new Date($('#fd').value + 'T' + $('#ft').value);
      if (isNaN(at)) return toast('Bitte Datum und Uhrzeit wählen.', true);
      args = { ...args, p_due_kind: 'datum', p_due_date: $('#fd').value, p_depart_at: at.toISOString() };
    } else {
      args.p_due_kind = chipVal(f, 'due');
      args.p_due_date = args.p_due_kind === 'datum' ? ($('#dd').value || null) : null;
      if (args.p_due_kind === 'datum' && !args.p_due_date) return toast('Bitte ein Datum wählen.', true);
    }
    f.querySelector('button.btn').disabled = true;
    try { await rpc('create_request', args); toast('Abgeschickt. Ihre Helfer werden benachrichtigt.'); location.hash = '#/'; }
    catch (err) { fail(err); f.querySelector('button.btn').disabled = false; }
  };
}

/* ---------- Eine Anfrage im Detail ---------- */
async function renderRequest(id) {
  const r = await q(sb.from('requests').select('*').eq('id', id).maybeSingle());
  if (!r) { app().innerHTML = header('Nicht gefunden', '#/') + `<main class="wrap"><div class="card empty">Diese Anfrage gibt es nicht mehr.</div></main>`; return; }
  const [items, comments] = await Promise.all([
    r.type === 'einkauf' ? q(sb.from('shopping_items').select('*').eq('request_id', id).order('created_at')) : [],
    q(sb.from('comments').select('*').eq('request_id', id).order('created_at'))
  ]);
  const mine = r.assignee === me.id;
  const parentsIds = Object.values(cache.people).filter(p => p.role === 'eltern').map(p => p.id);
  const canCancel = !['erledigt', 'storniert'].includes(r.status) && (r.created_by === me.id || isAdmin() || (isParent() && parentsIds.includes(r.created_by)));
  const [st, cls] = STATUS[r.status];
  const bought = items.filter(i => i.bought).length;
  const back = isParent() ? '#/' : mine ? '#/meine' : '#/';

  app().innerHTML = header(TYPES[r.type][0], back) + `<main class="wrap" style="max-width:820px"><div class="stack">
    <div class="card stack">
      <div class="row"><span class="pill ${cls}">${st}</span>${!isParent() ? `<span class="pill gold">${r.points} Punkte</span>` : ''}${r.needs_license ? '<span class="pill">Führerschein nötig</span>' : ''}${r.store ? `<span class="pill">${esc(STORES[r.store] || r.store)}</span>` : ''}${targetName(r) ? `<span class="pill">An ${esc(targetName(r))}</span>` : ''}</div>
      <h1>${esc(r.title)}</h1>
      <p class="muted">Von ${esc(name(r.created_by))} · ${esc(dueText(r))}${r.assignee ? ` · ${isParent() ? esc(name(r.assignee)) + ' kümmert sich darum' : 'übernommen von ' + esc(name(r.assignee))}` : ''}</p>
      ${r.note ? `<p style="white-space:pre-wrap">${esc(r.note)}</p>` : ''}
      ${!isParent() && cache.people[r.created_by]?.phone ? `<a class="btn sec" href="tel:${esc(cache.people[r.created_by].phone.replace(/[^0-9+]/g, ''))}">${IC.phone} ${esc(name(r.created_by))} anrufen</a>` : ''}
      <div class="row">
        ${!isParent() && r.status === 'offen' && (isForMe(r) || r.type === 'notfall') ? `<button class="btn ok" data-act="take">Ich übernehme das</button>` : ''}
        ${(mine || isAdmin()) && r.status === 'uebernommen' ? `<button class="btn ok" data-act="done">${IC.tick} Erledigt</button><button class="btn warn" data-act="giveback">Abgeben</button>` : ''}
        ${isParent() && r.type === 'einkauf' && ['offen', 'uebernommen'].includes(r.status) ? `<a class="btn sec" href="#/einkauf">Zettel ergänzen</a>` : ''}
        ${canCancel ? `<button class="btn red" data-act="cancel">${isParent() || r.created_by === me.id ? 'Zurückziehen' : 'Absagen'}</button>` : ''}
      </div>
    </div>
    ${r.type === 'einkauf' ? `<div class="card"><div class="row between"><h2>Einkaufszettel</h2>${!isParent() ? `<span class="pill ${bought === items.length && items.length ? 'ok' : ''}">${bought} von ${items.length} im Wagen</span>` : ''}</div>
      <div class="list" style="margin-top:12px">${items.map(i => {
        const p = itemProduct(i);
        const canTick = mine && r.status === 'uebernommen';
        return `<button class="buy" ${canTick ? `data-buy="${i.id}"` : 'disabled'} aria-pressed="${i.bought}">${art(p)}
          <span class="grow"><b>${i.qty} × ${esc(p?.name)}</b><br><small class="muted">${esc([p?.size, i.note].filter(Boolean).join(' · '))}</small></span>
          ${canTick || i.bought ? `<span class="tick">${i.bought ? IC.tick : ''}</span>` : ''}</button>`;
      }).join('')}</div></div>` : ''}
    <div class="card stack"><h2>Nachrichten</h2>
      ${comments.length ? comments.map(c => `<div class="cm"><small>${esc(name(c.author))} · ${ago(c.created_at)}</small><div style="white-space:pre-wrap">${esc(c.body)}</div></div>`).join('') : '<p class="muted">Noch keine Nachrichten.</p>'}
      <form id="cf" class="row"><input class="in-f grow" id="ct" maxlength="2000" placeholder="${isParent() ? 'Eine Nachricht schreiben' : 'z. B. Bin um 15 Uhr da'}" aria-label="Nachricht"><button class="btn">Senden</button></form>
      ${!isParent() && r.status === 'erledigt' ? '' : ''}
      ${isParent() && r.status === 'erledigt' ? `<button class="btn sec" data-thanks>${IC.heart} Danke sagen</button>` : ''}
    </div></div></main>`;
  bindHeader();

  $('#cf').onsubmit = async e => {
    e.preventDefault();
    const v = $('#ct').value.trim(); if (!v) return;
    try { await q(sb.from('comments').insert({ request_id: id, body: v })); route(true); } catch (err) { fail(err); }
  };
  app().onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.buy) {
        const it = items.find(i => i.id === +b.dataset.buy);
        await q(sb.from('shopping_items').update({ bought: !it.bought }).eq('id', it.id));
        return route(true);
      }
      if ('thanks' in b.dataset) {
        await q(sb.from('comments').insert({ request_id: id, body: '❤️ Vielen Dank!' }));
        confetti(); return route(true);
      }
      const act = b.dataset.act;
      if (act === 'take') {
        await rpc('take_request', { p_id: id }); confetti(); toast('Super, danke! Die Aufgabe gehört jetzt dir.'); return route(true);
      }
      if (act === 'done') {
        if (r.type === 'einkauf' && bought < items.length && !(await ask('Nicht alles im Wagen', `${items.length - bought} Artikel sind noch nicht abgehakt. Trotzdem als erledigt melden?`, 'Ja, erledigt', 'Zurück'))) return;
        await rpc('complete_request', { p_id: id }); confetti(); toast(`Erledigt! Danke dir.`); location.hash = '#/meine'; return;
      }
      if (act === 'giveback') {
        const d = dialog(`<form method="dialog"><div class="db"><h2>Aufgabe abgeben?</h2><p class="muted">Sie geht zurück an alle Helfer. Kein Problem, das passiert.</p>
          <label class="f" for="gr">Grund (freiwillig)</label><input class="in-f" id="gr" maxlength="200" placeholder="z. B. Bin krank"></div>
          <div class="df"><button class="btn ghost" value="0">Doch nicht</button><button class="btn warn" value="1">Abgeben</button></div></form>`);
        d.addEventListener('close', async () => {
          if (d.returnValue !== '1') return;
          try { await rpc('give_back_request', { p_id: id, p_reason: d.querySelector('#gr').value }); toast('Abgegeben.'); location.hash = '#/'; } catch (err) { fail(err); }
        });
        return;
      }
      if (act === 'cancel') {
        if (!(await ask('Anfrage zurückziehen?', 'Dann wird sie nicht mehr erledigt. Ihre Helfer bekommen Bescheid.', 'Ja, zurückziehen', 'Nein, behalten', true))) return;
        await rpc('cancel_request', { p_id: id }); toast('Zurückgezogen.'); location.hash = '#/'; return;
      }
    } catch (err) { fail(err); }
  };
}

/* ---------- Helfer ---------- */
async function renderHelper(tab) {
  const rows = await q(sb.from('requests').select('*').in('status', ['offen', 'uebernommen']).order('created_at', { ascending: true }));
  const urgent = r => (r.type === 'notfall' ? 0 : 1);
  const open = rows.filter(r => r.status === 'offen' && (r.type === 'notfall' || isForMe(r))).sort((a, b) => urgent(a) - urgent(b));
  const mine = rows.filter(r => r.status === 'uebernommen' && r.assignee === me.id).sort((a, b) => urgent(a) - urgent(b));
  const list = tab === 'meine' ? mine : open;
  const appts = tab === 'offen' ? await upcomingAppointments(5, 7) : [];
  const shopIds = list.filter(r => r.type === 'einkauf').map(r => r.id);
  const items = shopIds.length ? await q(sb.from('shopping_items').select('*').in('request_id', shopIds)) : [];
  const thumbs = r => {
    const its = items.filter(i => i.request_id === r.id);
    if (!its.length) return '';
    return `<div class="thumbs">${its.slice(0, 8).map(i => art(itemProduct(i))).join('')}${its.length > 8 ? `<span class="pill">+${its.length - 8}</span>` : ''}</div>`;
  };
  const firstName = me.display_name.split(' ')[0];
  app().innerHTML = header('Butler') + `<main class="wrap">
    <div class="hello"><span class="fig" style="width:72px;height:72px">${BUTLER}</span><div><h1>${tab === 'meine' ? 'Deine Aufgaben' : `Hallo ${esc(firstName)}!`}</h1>
    <p class="muted">${tab === 'meine' ? (mine.length ? 'Das hast du übernommen.' : '') : open.length ? `${open.length} ${open.length === 1 ? 'Aufgabe wartet' : 'Aufgaben warten'} auf jemanden.` : 'Gerade ist alles versorgt.'}</p></div></div>
    ${!me.has_license && tab !== 'meine' && open.some(r => r.needs_license) ? `<p class="muted">Fahrdienste kann nur übernehmen, wer einen Führerschein hat.</p>` : ''}
    <div class="list">${list.length ? list.map(r => reqCard(r, { from: true, thumbs: thumbs(r) })).join('') :
      `<div class="card empty"><span class="fig">${BUTLER}</span>${tab === 'meine' ? 'Du hast gerade nichts übernommen. Schau unter „Offen“.' : 'Alles erledigt. Danke!'}</div>`}</div>
    ${tab === 'offen' ? `<div class="row between" style="margin:28px 0 12px"><h2>Termine diese Woche</h2><a class="btn ghost small" href="#/termine">Alle Termine</a></div>
      <div class="list">${appts.length ? appts.map(apptCard).join('') : '<div class="card empty">Keine Termine in den nächsten 7 Tagen.</div>'}</div>` : ''}
  </main>` + tabs(tab, { offen: open.length, meine: mine.length });
  bindHeader();
}

/* Rangliste und Punkte */
function level(p) {
  const lv = [[0, 'Lehrling'], [100, 'Page'], [250, 'Kammerdiener'], [500, 'Hausmeister'], [1000, 'Oberbutler'], [2000, 'Legende']];
  let i = lv.findLastIndex(l => p >= l[0]);
  const next = lv[i + 1];
  return { name: lv[i][1], next: next?.[1], need: next ? next[0] - p : 0, pct: next ? Math.round((p - lv[i][0]) / (next[0] - lv[i][0]) * 100) : 100 };
}
async function renderRanking() {
  const rows = await rpc('ranking');
  const mine = rows.find(r => r.profile_id === me.id);
  const pts = mine ? +mine.points : 0;
  const L = level(pts);
  const groups = [...new Set(rows.map(r => r.group_name))];
  app().innerHTML = header('Punkte') + `<main class="wrap" style="max-width:760px"><div class="stack">
    <div class="score"><span class="fig" style="width:72px;height:72px;flex:none">${BUTLER}</span><div class="grow">
      <div class="num">${pts}</div><div>Punkte · Rang <b>${L.name}</b></div>
      <div class="lvl"><i style="width:${L.pct}%"></i></div>
      <small>${L.next ? `Noch ${L.need} Punkte bis ${L.next}` : 'Höchster Rang erreicht!'}</small></div></div>
    <p class="muted">Punkte gibt es fürs Erledigen. Wer einspringt, wenn jemand abgeben musste oder eine Aufgabe lange wartet, bekommt 10 Punkte extra.</p>
    ${groups.length ? groups.map(g => {
      const rs = rows.filter(r => r.group_name === g);
      return `<div class="card"><h2>Familie ${esc(g)}</h2>${rs.map((r, i) => `<div class="rank ${r.profile_id === me.id ? 'me' : ''}"><span class="pos ${i === 0 && +r.points > 0 ? 'g1' : ''}">${i + 1}</span>
        <span class="grow"><b>${esc(r.display_name)}</b><br><small class="muted">${r.done} erledigt</small></span><b>${r.points}</b></div>`).join('')}</div>`;
    }).join('') : `<div class="card empty">Du bist noch keiner Familie zugeordnet. Das macht der Admin.</div>`}
  </div></main>` + tabs('rangliste');
  bindHeader();
}

/* ---------- Profil, Push, Gerät ---------- */
async function renderProfile() {
  const pushState = await pushStatus();
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  app().innerHTML = header(isParent() ? 'Einstellungen' : 'Ich', isParent() ? '#/' : '') + `<main class="wrap" style="max-width:720px"><div class="stack">
    <div class="card"><h2>${esc(me.display_name)}</h2><p class="muted">Angemeldet als „${esc(me.username)}“ · ${me.role === 'eltern' ? 'Oma/Opa' : me.role === 'admin' ? 'Admin' : 'Helfer'}${me.has_license ? ' · Führerschein' : ''}</p></div>
    <div class="card stack"><h2>Benachrichtigungen</h2>
      ${ios && !standalone ? `<p>Auf iPhone und iPad gehen Benachrichtigungen nur, wenn der Butler auf dem Home-Bildschirm liegt: unten auf <b>Teilen</b> tippen, dann <b>Zum Home-Bildschirm</b>. Danach den Butler von dort öffnen.</p>` : ''}
      <p>${pushState === 'on' ? 'Dieses Gerät bekommt Benachrichtigungen.' : pushState === 'denied' ? 'Benachrichtigungen sind in den Geräte-Einstellungen blockiert.' : pushState === 'unsupported' ? 'Dieses Gerät oder dieser Browser kann keine Benachrichtigungen empfangen.' : pushState === 'nokey' ? 'Benachrichtigungen sind noch nicht eingerichtet (Admin: Verwalten → Benachrichtigungen).' : 'Dieses Gerät bekommt noch keine Benachrichtigungen.'}</p>
      ${pushState === 'off' ? `<button class="btn" data-act="push-on">${IC.bell} Benachrichtigungen einschalten</button>` : ''}
      ${pushState === 'on' ? `<div class="row"><button class="btn sec" data-act="push-test">Test schicken</button><button class="btn ghost" data-act="push-off">Ausschalten</button></div>` : ''}
    </div>
    <div class="card stack"><h2>Dieses Gerät</h2>
      <p class="muted">Angemeldet: ${accounts().map(a => esc(a.username)).join(', ')}</p>
      <div class="row"><a class="btn sec" href="#/login/weitere">Weitere Person anmelden</a>${accounts().length > 1 ? `<a class="btn sec" href="#/wer">Person wechseln</a>` : ''}
      <button class="btn ghost" data-act="logout">${esc(me.display_name)} abmelden</button></div></div>
    <p class="muted" style="text-align:center">Butler · Version 2</p>
  </div></main>` + (isParent() ? '' : tabs('profil'));
  bindHeader();
  app().onclick = async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    try {
      if (b.dataset.act === 'logout') return logout();
      if (b.dataset.act === 'push-on') { await subscribePush(); toast('Eingeschaltet.'); return route(true); }
      if (b.dataset.act === 'push-off') { await unsubscribePush(); toast('Ausgeschaltet.'); return route(true); }
      if (b.dataset.act === 'push-test') {
        const reg = await navigator.serviceWorker.ready;
        await reg.showNotification('Butler', { body: 'So sieht eine Benachrichtigung aus.', icon: 'icon-192.png' });
      }
    } catch (err) { fail(err); }
  };
}

let vapidCache = '';
async function vapidKey() {
  const row = await q(sb.from('settings').select('value').eq('key', 'vapid_public_key').maybeSingle());
  vapidCache = row?.value || '';
  return vapidCache;
}
async function pushStatus() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (!(await vapidKey())) return 'nokey';
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return 'off';
  const rows = await q(sb.from('push_subscriptions').select('id').eq('endpoint', sub.endpoint).eq('profile_id', me.id));
  return rows.length ? 'on' : 'off';
}
function b64ToBytes(s) {
  const pad = '='.repeat((4 - s.length % 4) % 4);
  const b = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, c => c.charCodeAt(0));
}
async function subscribePush() {
  // iPhone/iPad: Die Erlaubnis-Frage muss sofort beim Tippen kommen, noch vor jeder Netzwerkanfrage.
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Benachrichtigungen wurden nicht erlaubt. Bitte in den Einstellungen des Geräts erlauben.');
  const key = vapidCache || await vapidKey();
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
  const j = sub.toJSON();
  await q(sb.from('push_subscriptions').upsert({ profile_id: me.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, device: navigator.userAgent.slice(0, 200) }, { onConflict: 'profile_id,endpoint' }));
}
async function unsubscribePush() {
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  await q(sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint).eq('profile_id', me.id));
  // nur ganz abmelden, wenn sonst niemand auf diesem Gerät das Abo nutzt
  if (accounts().length <= 1) await sub.unsubscribe();
}

/* ---------- Verwalten (Admin) ---------- */
async function renderAdmin(section) {
  if (!isAdmin()) { location.hash = '#/'; return; }
  if (section === 'benutzer') return adminUsers();
  if (section === 'produkte') return adminProducts();
  if (section === 'push') return adminPush();
  if (section === 'aufgaben') return adminRequests();
  if (section === 'medikamente') return adminMeds();
  app().innerHTML = header('Verwalten') + `<main class="wrap" style="max-width:760px"><div class="tiles">
    <a class="tile" href="#/admin/benutzer"><span class="ic">${IC.besuch}</span><b>Benutzer und Familien</b><span>Anlegen, Passwort, Führerschein, Gruppen</span></a>
    <a class="tile" href="#/admin/produkte"><span class="ic">${IC.einkauf}</span><b>Produkte und Fotos</b><span>Fotos aus Open Food Facts, neue Produkte</span></a>
    <a class="tile" href="#/admin/aufgaben"><span class="ic">${IC.doc}</span><b>Alle Aufgaben</b><span>Auch erledigte und zurückgezogene</span></a>
    <a class="tile" href="#/admin/medikamente"><span class="ic">${IC.pill}</span><b>Medikamente</b><span>Uhrzeiten für Oma und Opa, heute genommen?</span></a>
    <a class="tile" href="#/termine"><span class="ic">${IC.cal}</span><b>Termine</b><span>Arzttermine eintragen, Fahrdienst</span></a>
    <a class="tile" href="#/admin/push"><span class="ic">${IC.bell}</span><b>Benachrichtigungen</b><span>Einmalig einrichten</span></a>
  </div></main>` + tabs('admin');
  bindHeader();
}

async function groups() {
  if (!cache.groups) cache.groups = await q(sb.from('groups').select('*').order('kind').order('name'));
  return cache.groups;
}
async function adminUsers() {
  const [gs, pg, settings] = await Promise.all([groups(), q(sb.from('profile_groups').select('*')), q(sb.from('settings').select('*'))]);
  cache.people = null; await people();
  const ppl = Object.values(cache.people).sort((a, b) => a.role.localeCompare(b.role) || a.display_name.localeCompare(b.display_name));
  const gOf = id => pg.filter(x => x.profile_id === id).map(x => gs.find(g => g.id === x.group_id)?.name).filter(Boolean);
  const onlyKids = settings.find(s => s.key === 'points_only_grandkids')?.value !== false;
  const ROLE = { eltern: 'Oma/Opa', helfer: 'Helfer', admin: 'Admin' };
  app().innerHTML = header('Benutzer', '#/admin') + `<main class="wrap" style="max-width:900px"><div class="stack">
    <div class="row between"><h1>Benutzer</h1><button class="btn" data-act="new">Neuer Benutzer</button></div>
    <div class="list">${ppl.map(p => `<button class="card req" data-edit="${p.id}" style="text-align:left;width:100%;${p.active ? '' : 'opacity:.5'}">
      <span class="ic">${p.role === 'eltern' ? IC.heart : IC.besuch}</span>
      <div class="grow"><h3>${esc(p.display_name)} <small class="muted">(${esc(p.username)})</small></h3>
      <div class="row" style="gap:6px;margin-top:4px"><span class="pill">${ROLE[p.role]}</span>${p.has_license ? '<span class="pill ok">Führerschein</span>' : ''}${gOf(p.id).map(g => `<span class="pill gold">${esc(g)}</span>`).join('')}${p.active ? '' : '<span class="pill red">gesperrt</span>'}</div></div></button>`).join('')}</div>
    <div class="card stack"><h2>Familien und Gruppen</h2>
      <p class="muted">Familien bekommen eine eigene Rangliste. Gruppen (Kinder, Enkelkinder, Partner) dienen zum Sortieren.</p>
      <div class="row">${gs.map(g => `<span class="pill ${g.kind === 'familie' ? 'gold' : ''}">${esc(g.name)}</span>`).join('')}</div>
      <form id="gf" class="row"><input class="in-f grow" id="gn" placeholder="Neuer Name" maxlength="40" required><select class="in-f" id="gk" style="width:auto"><option value="familie">Familie</option><option value="gruppe">Gruppe</option></select><button class="btn sec">Hinzufügen</button></form>
      <label class="check"><input type="checkbox" id="ok" ${onlyKids ? 'checked' : ''}> Punkte nur für die Gruppe „Enkelkinder“</label>
    </div></div></main>` + tabs('admin');
  bindHeader();
  $('#ok').onchange = async e => { try { await q(sb.from('settings').upsert({ key: 'points_only_grandkids', value: e.target.checked })); toast('Gespeichert.'); } catch (err) { fail(err); } };
  $('#gf').onsubmit = async e => { e.preventDefault(); try { await q(sb.from('groups').insert({ name: $('#gn').value.trim(), kind: $('#gk').value })); cache.groups = null; route(true); } catch (err) { fail(err); } };
  app().onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.act === 'new') userDialog(null, gs, []);
    if (b.dataset.edit) userDialog(cache.people[b.dataset.edit], gs, pg.filter(x => x.profile_id === b.dataset.edit).map(x => x.group_id));
  };
}
function userDialog(p, gs, mineG) {
  const isNew = !p;
  const d = dialog(`<form method="dialog" id="uf"><div class="db"><h2>${isNew ? 'Neuer Benutzer' : esc(p.display_name)}</h2>
    <label class="f" for="un">Anzeigename</label><input class="in-f" id="un" required maxlength="40" value="${esc(p?.display_name || '')}" placeholder="z. B. Lena">
    ${isNew ? `<label class="f" for="uu">Benutzername (zum Anmelden)</label><input class="in-f" id="uu" required pattern="[a-zA-Z0-9._\\-]{2,30}" autocapitalize="none" placeholder="z. B. lena">
    <label class="f" for="up">Passwort (mindestens 6 Zeichen)</label><input class="in-f" id="up" required minlength="6" autocomplete="new-password">` : ''}
    <label class="f">Rolle</label><div class="chips" data-group="role">${[['helfer', 'Helfer'], ['eltern', 'Oma/Opa'], ['admin', 'Admin']].map(([k, l]) => `<button type="button" class="chip" data-v="${k}" aria-pressed="${(p?.role || 'helfer') === k}">${l}</button>`).join('')}</div>
    ${!isNew ? `<label class="f" for="uph">Telefon (für Notfälle, freiwillig)</label><input class="in-f" id="uph" type="tel" maxlength="30" value="${esc(p.phone || '')}" placeholder="z. B. 0171 1234567">` : ''}
    <label class="check"><input type="checkbox" id="ul" ${p?.has_license ? 'checked' : ''}> Hat Führerschein (darf Fahrdienste übernehmen)</label>
    ${!isNew ? `<label class="check"><input type="checkbox" id="ua" ${p.active ? 'checked' : ''}> Aktiv (darf sich anmelden)</label>` : ''}
    <label class="f">Familien und Gruppen</label>${gs.map(g => `<label class="check"><input type="checkbox" name="g" value="${g.id}" ${mineG.includes(g.id) ? 'checked' : ''}> ${esc(g.name)} <small class="muted">${g.kind === 'familie' ? 'Familie' : 'Gruppe'}</small></label>`).join('')}
    ${!isNew ? `<hr style="border:0;border-top:1px solid var(--line);margin:18px 0"><div class="row"><button type="button" class="btn sec small" data-pw>Neues Passwort setzen</button>${p.id !== me.id ? `<button type="button" class="btn red small" data-del>Benutzer löschen</button>` : ''}</div>` : ''}
    </div><div class="df"><button class="btn ghost" value="0" formnovalidate>Abbrechen</button><button class="btn" value="1">Speichern</button></div></form>`, bindChips);
  d.addEventListener('click', async e => {
    if (e.target.closest('[data-pw]')) {
      const pw = prompt('Neues Passwort für ' + p.display_name + ' (mindestens 6 Zeichen):');
      if (!pw) return;
      try { await rpc('admin_set_password', { p_id: p.id, p_password: pw }); toast('Passwort geändert.'); } catch (err) { fail(err); }
    }
    if (e.target.closest('[data-del]')) {
      if (!(await ask(p.display_name + ' löschen?', 'Das kann nicht rückgängig gemacht werden. Anfragen dieser Person werden mit gelöscht.', 'Endgültig löschen', 'Abbrechen', true))) return;
      try { await rpc('admin_delete_user', { p_id: p.id }); d.close(); toast('Gelöscht.'); cache.people = null; route(true); } catch (err) { fail(err); }
    }
  });
  d.querySelector('form').addEventListener('submit', async e => {
    if (e.submitter?.value !== '1') return;
    e.preventDefault();
    const gIds = [...d.querySelectorAll('input[name=g]:checked')].map(i => +i.value);
    const role = chipVal(d, 'role');
    try {
      if (isNew) await rpc('admin_create_user', { p_username: d.querySelector('#uu').value.trim(), p_password: d.querySelector('#up').value, p_display_name: d.querySelector('#un').value.trim(), p_role: role, p_has_license: d.querySelector('#ul').checked, p_groups: gIds });
      else {
        await rpc('admin_update_user', { p_id: p.id, p_display_name: d.querySelector('#un').value.trim(), p_role: role, p_has_license: d.querySelector('#ul').checked, p_active: d.querySelector('#ua').checked, p_groups: gIds });
        const ph = d.querySelector('#uph').value.trim() || null;
        if (ph !== (p.phone || null)) await q(sb.from('profiles').update({ phone: ph }).eq('id', p.id));
      }
      d.close(); toast('Gespeichert.'); cache.people = null; route(true);
    } catch (err) { fail(err); }
  });
}

let prodFilter = '';
async function adminProducts() {
  cache.products = null; await products();
  const term = prodFilter.toLowerCase();
  const list = Object.values(cache.products).filter(p => !term || p.name.toLowerCase().includes(term));
  app().innerHTML = header('Produkte', '#/admin') + `<main class="wrap"><div class="stack">
    <div class="row between"><h1>Produkte</h1><button class="btn" data-new>Neues Produkt</button></div>
    <p class="muted">Tippen Sie auf ein Produkt, um Namen oder Foto zu ändern. Fotos kommen aus der freien Datenbank Open Food Facts.</p>
    <input class="in-f" id="pf" type="search" placeholder="Produkt suchen" value="${esc(prodFilter)}">
    <div class="grid">${list.map(p => `<button class="prod" data-p="${esc(p.id)}" style="${p.active ? '' : 'opacity:.45'}">${art(p)}<b>${esc(p.name)}</b><small>${esc(p.size)} · ${esc((CATS.find(c => c[0] === p.category) || [, p.category])[1])}</small></button>`).join('')}</div>
  </div></main>` + tabs('admin');
  bindHeader();
  const pf = $('#pf');
  pf.oninput = () => { prodFilter = pf.value; clearTimeout(pf._t); pf._t = setTimeout(() => route(true).then(() => { const n = $('#pf'); n.focus(); }), 350); };
  app().onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.p) productDialog(cache.products[b.dataset.p]);
    if ('new' in b.dataset) productDialog(null);
  };
}
function productDialog(p) {
  const isNew = !p;
  p = p || { id: '', name: '', size: '', category: 'obst', shape: 'custom', color: '#8593A3', color2: '#8593A3', label: '', image_url: '', active: true, alcohol: false };
  const d = dialog(`<form method="dialog"><div class="db"><h2>${isNew ? 'Neues Produkt' : esc(p.name)}</h2>
    <div style="width:140px;margin:10px 0" id="prev">${art(p)}</div>
    <label class="f" for="pn">Name</label><input class="in-f" id="pn" required maxlength="80" value="${esc(p.name)}">
    <label class="f" for="ps">Größe</label><input class="in-f" id="ps" maxlength="40" value="${esc(p.size)}" placeholder="z. B. 500 g">
    <label class="f" for="pc">Abteilung</label><select class="in-f" id="pc">${CATS.map(([k, l]) => `<option value="${k}" ${k === p.category ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <label class="f" for="pi">Foto-Adresse</label><input class="in-f" id="pi" value="${esc(p.image_url || '')}" placeholder="leer = gezeichnetes Bild">
    <div class="row" style="margin-top:10px"><input class="in-f grow" id="os" placeholder="Foto suchen, z. B. ${esc(p.name || 'Milch')}" value="${esc(p.name)}"><button type="button" class="btn sec" data-off>Suchen</button></div>
    <div id="offr" class="offgrid" style="margin-top:10px"></div>
    <label class="check"><input type="checkbox" id="pa" ${p.active ? 'checked' : ''}> Im Laden anzeigen</label>
    </div><div class="df"><button class="btn ghost" value="0" formnovalidate>Abbrechen</button><button class="btn" value="1">Speichern</button></div></form>`);
  const prev = () => { d.querySelector('#prev').innerHTML = art({ ...p, image_url: d.querySelector('#pi').value.trim() }); };
  d.querySelector('#pi').oninput = prev;
  d.addEventListener('click', async e => {
    const pick = e.target.closest('[data-img]');
    if (pick) { d.querySelector('#pi').value = pick.dataset.img; prev(); return; }
    if (!e.target.closest('[data-off]')) return;
    const box = d.querySelector('#offr');
    box.innerHTML = '<p class="muted">Suche läuft …</p>';
    try {
      const res = await offSearch(d.querySelector('#os').value);
      box.innerHTML = res.length ? res.map(r => `<button type="button" data-img="${esc(r.img)}"><img src="${esc(r.thumb)}" alt="" loading="lazy">${esc(r.name)}</button>`).join('') : '<p class="muted">Nichts gefunden. Anderes Wort versuchen.</p>';
    } catch (err) { box.innerHTML = '<p class="muted">Open Food Facts ist gerade nicht erreichbar.</p>'; }
  });
  d.querySelector('form').addEventListener('submit', async e => {
    if (e.submitter?.value !== '1') return;
    e.preventDefault();
    const row = {
      name: d.querySelector('#pn').value.trim(), size: d.querySelector('#ps').value.trim(), category: d.querySelector('#pc').value,
      image_url: d.querySelector('#pi').value.trim() || null, active: d.querySelector('#pa').checked
    };
    try {
      if (isNew) await q(sb.from('products').insert({ ...row, id: 'p' + Date.now().toString(36), label: row.name.slice(0, 10).toUpperCase(), shape: 'box', color: '#0B3B6F', color2: '#00A8C8', alcohol: row.category === 'alk' }));
      else await q(sb.from('products').update(row).eq('id', p.id));
      d.close(); toast('Gespeichert.'); cache.products = null; route(true);
    } catch (err) { fail(err); }
  });
}
async function offSearch(term) {
  const u = new URL('https://world.openfoodfacts.org/cgi/search.pl');
  u.search = new URLSearchParams({ search_terms: term, search_simple: 1, action: 'process', json: 1, page_size: 24, countries_tags_en: 'germany', fields: 'code,product_name,product_name_de,brands,image_front_small_url,image_front_url' });
  const r = await fetch(u);
  const j = await r.json();
  return (j.products || []).filter(p => p.image_front_url).map(p => ({
    name: [p.brands?.split(',')[0], p.product_name_de || p.product_name].filter(Boolean).join(' · '),
    thumb: p.image_front_small_url || p.image_front_url, img: p.image_front_url
  }));
}

async function adminRequests() {
  const rows = await q(sb.from('requests').select('*').neq('status', 'entwurf').order('created_at', { ascending: false }).limit(100));
  app().innerHTML = header('Alle Aufgaben', '#/admin') + `<main class="wrap" style="max-width:820px"><div class="list">
    ${rows.length ? rows.map(r => reqCard(r, { from: true })).join('') : '<div class="card empty">Noch keine Aufgaben.</div>'}</div></main>` + tabs('admin');
  bindHeader();
}

async function adminPush() {
  const key = await vapidKey();
  app().innerHTML = header('Benachrichtigungen', '#/admin') + `<main class="wrap" style="max-width:760px"><div class="stack">
    <div class="card stack"><h2>Schlüsselpaar</h2>
    ${key ? `<p>Der öffentliche Schlüssel ist gespeichert:</p><div class="code">${esc(key)}</div>
      <p class="muted">Nur neu erzeugen, wenn etwas schiefgegangen ist. Danach muss jedes Gerät Benachrichtigungen neu einschalten.</p>` :
      `<p>Für Benachrichtigungen braucht der Butler ein Schlüsselpaar. Das wird hier auf Ihrem Gerät erzeugt.</p>`}
      <button class="btn ${key ? 'ghost' : ''}" data-gen>${key ? 'Neues Schlüsselpaar erzeugen' : 'Schlüsselpaar erzeugen'}</button>
      <div id="out"></div></div></div></main>` + tabs('admin');
  bindHeader();
  $('[data-gen]').onclick = async () => {
    if (key && !(await ask('Wirklich neu erzeugen?', 'Alle Geräte müssen Benachrichtigungen danach neu einschalten.', 'Neu erzeugen', 'Abbrechen', true))) return;
    try {
      const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
      const pub = btoa(String.fromCharCode(...raw)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const priv = (await crypto.subtle.exportKey('jwk', kp.privateKey)).d;
      await q(sb.from('settings').upsert({ key: 'vapid_public_key', value: pub }));
      await q(sb.from('push_subscriptions').delete().neq('id', 0));
      $('#out').innerHTML = `<p><b>Jetzt beide Werte in Supabase eintragen</b> (Anleitung, Schritt 6). Der geheime Schlüssel wird nur dieses eine Mal angezeigt und nirgends gespeichert. Nicht weitergeben!</p>
        <label class="f">VAPID_PUBLIC_KEY</label><div class="code">${pub}</div><button class="btn sec small" data-copy="${pub}">Kopieren</button>
        <label class="f">VAPID_PRIVATE_KEY (geheim)</label><div class="code">${priv}</div><button class="btn sec small" data-copy="${priv}">Kopieren</button>`;
      $('#out').onclick = e => { const c = e.target.closest('[data-copy]'); if (c) navigator.clipboard.writeText(c.dataset.copy).then(() => toast('Kopiert.')); };
    } catch (err) { fail(err); }
  };
}

/* ---------- Notfall ---------- */
IC.cal = I('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>');
IC.pill = I('<rect x="2.8" y="8.2" width="18.4" height="7.6" rx="3.8" transform="rotate(-35 12 12)"/><path d="M9.6 8.6l4.8 6.8"/>');
async function sosDialog() {
  const ok = await ask('Hilfe rufen?', 'Alle Helfer bekommen sofort eine Nachricht aufs Handy.', 'Ja, Hilfe rufen', 'Nein, aus Versehen', true);
  if (!ok) return;
  const r = await rpc('emergency', { p_note: '' });
  location.hash = '#/notfall/' + r.id;
}
async function renderEmergency(id) {
  const r = id ? await q(sb.from('requests').select('*').eq('id', id).maybeSingle()) : null;
  if (!r || r.type !== 'notfall') { location.hash = '#/'; return; }
  const active = ['offen', 'uebernommen'].includes(r.status);
  const comments = await q(sb.from('comments').select('*').eq('request_id', id).order('created_at'));
  app().innerHTML = header('Notfall', '#/') + `<main class="wrap" style="max-width:720px"><div class="stack">
    <div class="card sosbox ${r.assignee ? 'ok' : ''}">
      <span class="big-ic">${r.assignee ? IC.tick : IC.bell}</span>
      <h1>${r.status === 'erledigt' ? 'Erledigt' : r.status === 'storniert' ? 'Abgebrochen' : r.assignee ? esc(name(r.assignee)) + ' kümmert sich' : 'Ihre Familie ist alarmiert'}</h1>
      <p>${!active ? '' : r.assignee ? 'Bleiben Sie ruhig, es ist jemand unterwegs oder ruft Sie an.' : 'Alle Helfer haben eine Nachricht bekommen. Bis sich jemand meldet, erinnert der Butler alle fünf Minuten erneut.'}</p>
    </div>
    ${comments.length ? `<div class="card stack"><h2>Nachrichten</h2>${comments.map(c => `<div class="cm"><small>${esc(name(c.author))} · ${ago(c.created_at)}</small><div style="white-space:pre-wrap">${esc(c.body)}</div></div>`).join('')}</div>` : ''}
    <a class="btn red wide call112" href="tel:112">${IC.phone} Notruf 112 anrufen</a>
    <p class="muted" style="text-align:center">Bei Lebensgefahr, Sturz mit Verletzung oder starken Schmerzen bitte immer zuerst die 112 anrufen. Der Butler ersetzt keinen Hausnotruf.</p>
    ${active ? `<form id="sf" class="row"><input class="in-f grow" id="st" maxlength="500" placeholder="Was ist passiert? (freiwillig)" aria-label="Nachricht"><button class="btn">Senden</button></form>
      <button class="btn ghost wide" data-act="stop">Entwarnung: Ich brauche keine Hilfe mehr</button>` : `<a class="btn sec wide" href="#/">Zur Startseite</a>`}
  </div></main>`;
  bindHeader();
  const f = $('#sf');
  if (f) f.onsubmit = async e => {
    e.preventDefault();
    const v = $('#st').value.trim(); if (!v) return;
    try { await q(sb.from('comments').insert({ request_id: id, body: v })); route(true); } catch (err) { fail(err); }
  };
  app().onclick = async e => {
    const b = e.target.closest('[data-act=stop]'); if (!b) return;
    if (!(await ask('Entwarnung geben?', 'Ihre Helfer bekommen Bescheid, dass alles in Ordnung ist.', 'Ja, alles gut', 'Zurück'))) return;
    try {
      await q(sb.from('comments').insert({ request_id: id, body: 'Entwarnung: Alles in Ordnung.' }));
      if (r.status === 'offen' || r.created_by === me.id || isParent()) await rpc('cancel_request', { p_id: id });
      toast('Entwarnung gegeben.'); location.hash = '#/';
    } catch (err) { fail(err); }
  };
}

/* ---------- Medikamente ---------- */
async function todaysMeds(pid) {
  const meds = await q(sb.from('medications').select('*').eq('profile_id', pid).eq('active', true));
  if (!meds.length) return [];
  const log = await q(sb.from('med_log').select('*').in('medication_id', meds.map(m => m.id)).eq('day', todayKey()));
  const now = new Date().toLocaleTimeString('de-DE', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  return meds.flatMap(m => m.times.map(t => {
    const l = log.find(x => x.medication_id === m.id && x.slot === t);
    return { ...m, slot: t, taken: !!l?.taken_at, takenBy: l?.taken_by, late: !l?.taken_at && t <= now };
  })).sort((a, b) => a.slot.localeCompare(b.slot) || a.name.localeCompare(b.name));
}
function medCard(meds) {
  if (!meds.length) return '';
  const done = meds.filter(m => m.taken).length;
  return `<div class="card medcard"><div class="row between"><h2>${IC.pill} Ihre Medikamente heute</h2><span class="pill ${done === meds.length ? 'ok' : ''}">${done} von ${meds.length}</span></div>
    <div class="list" style="margin-top:10px">${meds.map(m => `<button class="med ${m.taken ? 'done' : m.late ? 'late' : ''}" data-med="${m.id}" data-slot="${esc(m.slot)}" data-taken="${m.taken}">
      <span class="t">${esc(m.slot)}</span><span class="grow"><b>${esc(m.name)}</b>${m.dose ? `<br><small>${esc(m.dose)}</small>` : ''}</span>
      <span class="st">${m.taken ? `${IC.tick} Genommen` : 'Genommen?'}</span></button>`).join('')}</div></div>`;
}
async function toggleMed(b) {
  const taken = b.dataset.taken === 'true';
  if (taken && !(await ask('Doch nicht genommen?', 'Der Haken wird wieder entfernt.', 'Haken entfernen', 'Zurück'))) return;
  await rpc('take_med', { p_med: +b.dataset.med, p_slot: b.dataset.slot, p_taken: !taken });
  if (!taken) toast('Prima, ist notiert.');
  route(true);
}
async function adminMeds() {
  const parents = Object.values(cache.people).filter(p => p.role === 'eltern' && p.active);
  const all = await Promise.all(parents.map(p => todaysMeds(p.id)));
  const meds = await q(sb.from('medications').select('*').order('name'));
  app().innerHTML = header('Medikamente', '#/admin') + `<main class="wrap" style="max-width:820px"><div class="stack">
    <p class="muted">Zu jeder Uhrzeit kommt eine Erinnerung aufs Gerät. Ist nach einer Stunde nicht „Genommen“ getippt, bekommt der Admin Bescheid.</p>
    ${parents.length ? parents.map((p, i) => `<div class="card stack"><div class="row between"><h2>${esc(p.display_name)}</h2><button class="btn small" data-new="${p.id}">Medikament hinzufügen</button></div>
      ${meds.filter(m => m.profile_id === p.id).map(m => `<button class="card req" data-edit="${m.id}" style="text-align:left;width:100%;${m.active ? '' : 'opacity:.5'}">
        <span class="ic">${IC.pill}</span><div class="grow"><h3>${esc(m.name)}</h3><div class="meta">${esc(m.dose)}${m.dose ? ' · ' : ''}${m.times.map(esc).join(', ')} Uhr${m.active ? '' : ' · pausiert'}</div></div></button>`).join('') || '<p class="muted">Noch keine Medikamente.</p>'}
      ${all[i].length ? `<h3>Heute</h3><div class="row">${all[i].map(m => `<span class="pill ${m.taken ? 'ok' : m.late ? 'red' : ''}">${esc(m.slot)} ${esc(m.name)}: ${m.taken ? 'genommen' : m.late ? 'fehlt' : 'kommt noch'}</span>`).join('')}</div>` : ''}
    </div>`).join('') : '<div class="card empty">Noch keine Benutzer mit der Rolle Oma/Opa.</div>'}
  </div></main>` + tabs('admin');
  bindHeader();
  app().onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.new) medDialog({ profile_id: b.dataset.new, name: '', dose: '', times: ['08:00'], active: true }, true);
    if (b.dataset.edit) medDialog(meds.find(m => m.id === +b.dataset.edit), false);
  };
}
function medDialog(m, isNew) {
  const d = dialog(`<form method="dialog"><div class="db"><h2>${isNew ? 'Neues Medikament' : esc(m.name)}</h2>
    <p class="muted">Für ${esc(name(m.profile_id))}</p>
    <label class="f" for="mn">Name</label><input class="in-f" id="mn" required maxlength="80" value="${esc(m.name)}" placeholder="z. B. Ramipril">
    <label class="f" for="md">Menge (freiwillig)</label><input class="in-f" id="md" maxlength="80" value="${esc(m.dose)}" placeholder="z. B. 1 Tablette zum Frühstück">
    <label class="f">Uhrzeiten</label><div id="mt" class="stack">${m.times.map(t => `<div class="row"><input class="in-f grow" type="time" value="${esc(t)}" required><button type="button" class="btn ghost small" data-rm>Entfernen</button></div>`).join('')}</div>
    <button type="button" class="btn sec small" data-addt style="margin-top:10px">Weitere Uhrzeit</button>
    <label class="check"><input type="checkbox" id="ma" ${m.active ? 'checked' : ''}> Aktiv (Erinnerungen schicken)</label>
    ${isNew ? '' : `<button type="button" class="btn red small" data-del style="margin-top:12px">Löschen</button>`}
    </div><div class="df"><button class="btn ghost" value="0" formnovalidate>Abbrechen</button><button class="btn" value="1">Speichern</button></div></form>`);
  d.addEventListener('click', async e => {
    if (e.target.closest('[data-addt]')) {
      d.querySelector('#mt').insertAdjacentHTML('beforeend', `<div class="row"><input class="in-f grow" type="time" value="20:00" required><button type="button" class="btn ghost small" data-rm>Entfernen</button></div>`);
    }
    const rm = e.target.closest('[data-rm]');
    if (rm && d.querySelectorAll('#mt input').length > 1) rm.parentElement.remove();
    if (e.target.closest('[data-del]')) {
      if (!(await ask(m.name + ' löschen?', 'Die Erinnerungen hören dann auf.', 'Löschen', 'Abbrechen', true))) return;
      try { await q(sb.from('medications').delete().eq('id', m.id)); d.close(); toast('Gelöscht.'); route(true); } catch (err) { fail(err); }
    }
  });
  d.querySelector('form').addEventListener('submit', async e => {
    if (e.submitter?.value !== '1') return;
    e.preventDefault();
    const times = [...new Set([...d.querySelectorAll('#mt input')].map(i => i.value.slice(0, 5)).filter(v => /^\d\d:\d\d$/.test(v)))].sort();
    if (!times.length) return toast('Bitte mindestens eine Uhrzeit angeben.', true);
    const row = { name: d.querySelector('#mn').value.trim(), dose: d.querySelector('#md').value.trim(), times, active: d.querySelector('#ma').checked };
    try {
      if (isNew) await q(sb.from('medications').insert({ ...row, profile_id: m.profile_id }));
      else await q(sb.from('medications').update(row).eq('id', m.id));
      d.close(); toast('Gespeichert.'); route(true);
    } catch (err) { fail(err); }
  });
}

/* ---------- Termine ---------- */
async function upcomingAppointments(limit, days) {
  let qq = sb.from('appointments').select('*').is('canceled_at', null).gte('starts_at', new Date(Date.now() - 2 * 3600e3).toISOString()).order('starts_at').limit(limit || 100);
  if (days) qq = qq.lte('starts_at', new Date(Date.now() + days * 864e5).toISOString());
  const rows = await q(qq);
  const rIds = rows.map(a => a.request_id).filter(Boolean);
  const reqs = rIds.length ? await q(sb.from('requests').select('id,status,assignee').in('id', rIds)) : [];
  rows.forEach(a => a.ride = reqs.find(r => r.id === a.request_id));
  return rows;
}
function apptCard(a) {
  const ride = a.ride;
  const rideTxt = !a.request_id ? '' : !ride ? '' : ride.status === 'uebernommen' ? `<span class="pill ok">Fahrt: ${esc(name(ride.assignee))}</span>`
    : ride.status === 'offen' ? `<span class="pill warn">Fahrer gesucht</span>` : ride.status === 'storniert' ? '<span class="pill red">Fahrt abgesagt</span>' : '';
  return `<a class="card req" href="#/termine" style="color:inherit;text-decoration:none">
    <span class="ic">${IC.cal}</span><div class="grow"><h3>${esc(a.title)}</h3>
    <div class="meta">${esc(fmtDay(a.starts_at))}, ${fmtTime(a.starts_at)} Uhr${a.place ? ' · ' + esc(a.place) : ''}${!isParent() || a.person !== me.id ? ' · ' + esc(name(a.person)) : ''}</div>
    <div class="row" style="margin-top:6px;gap:8px">${a.depart_at ? `<span class="pill">Abfahrt ${fmtTime(a.depart_at)} Uhr</span>` : ''}${rideTxt}</div></div></a>`;
}
async function renderAppointments() {
  const rows = await upcomingAppointments();
  const byDay = {};
  rows.forEach(a => (byDay[dayKey(a.starts_at)] ||= []).push(a));
  const back = isParent() ? '#/' : isAdmin() ? '#/admin' : '#/';
  app().innerHTML = header('Termine', back) + `<main class="wrap" style="max-width:820px"><div class="stack">
    <div class="row between"><h1>Termine</h1><a class="btn" href="#/termin">Neuer Termin</a></div>
    ${rows.length ? Object.values(byDay).map(list => `<h2 style="margin-top:22px">${esc(fmtDay(list[0].starts_at))}</h2>
      ${list.map(a => `<div class="card stack">
        <div class="row between"><h3>${fmtTime(a.starts_at)} Uhr · ${esc(a.title)}</h3>${!isParent() || a.person !== me.id ? `<span class="pill">${esc(name(a.person))}</span>` : ''}</div>
        ${a.place ? `<p class="muted">${esc(a.place)}</p>` : ''}
        ${a.note ? `<p style="white-space:pre-wrap">${esc(a.note)}</p>` : ''}
        <div class="row">${a.depart_at ? `<span class="pill">Abfahrt ${fmtTime(a.depart_at)} Uhr</span>` : ''}
          ${a.ride ? (a.ride.status === 'uebernommen' ? `<span class="pill ok">Es fährt ${esc(name(a.ride.assignee))}</span>` : a.ride.status === 'offen' ? '<span class="pill warn">Fahrer wird gesucht</span>' : '') : ''}
          <span class="sp grow"></span>
          ${a.request_id ? `<a class="btn sec small" href="#/aufgabe/${a.request_id}">Fahrt ansehen</a>` : ''}
          <button class="btn red small" data-cancel="${a.id}">Absagen</button></div>
      </div>`).join('')}`).join('') : `<div class="card empty"><span class="fig">${BUTLER}</span>Keine Termine eingetragen.</div>`}
  </div></main>` + (isParent() ? '' : tabs(isAdmin() ? 'admin' : 'offen'));
  bindHeader();
  app().onclick = async e => {
    const b = e.target.closest('[data-cancel]'); if (!b) return;
    const a = rows.find(x => x.id === +b.dataset.cancel);
    if (!(await ask('Termin absagen?', a.request_id ? 'Die Fahrt wird dann auch abgesagt.' : 'Der Termin wird entfernt.', 'Ja, absagen', 'Nein', true))) return;
    try { await rpc('cancel_appointment', { p_id: a.id }); toast('Abgesagt.'); route(true); } catch (err) { fail(err); }
  };
}
async function renderNewAppointment() {
  const parents = Object.values(cache.people).filter(p => p.role === 'eltern' && p.active);
  const who = isParent() ? me.id : parents[0]?.id || me.id;
  const choices = isParent() ? parents : [...parents, ...(parents.some(p => p.id === me.id) ? [] : [me])];
  app().innerHTML = header('Neuer Termin', '#/termine') + `<main class="wrap" style="max-width:720px"><form class="card" id="af">
    <div class="row"><span class="tile" style="min-height:0;padding:0;border:0;box-shadow:none"><span class="ic">${IC.cal}</span></span><div><h1>Neuer Termin</h1><p class="muted">Arzt, Friseur oder anderes</p></div></div>
    ${choices.length > 1 ? `<label class="f">Für wen?</label><div class="chips" data-group="who">${choices.map(p => `<button type="button" class="chip" data-v="${p.id}" aria-pressed="${p.id === who}">${esc(p.display_name)}</button>`).join('')}</div>` : ''}
    <label class="f">Was für ein Termin?</label><div class="chips" data-group="kind">${APPT_KINDS.map(k => `<button type="button" class="chip" data-v="${esc(k)}" aria-pressed="false">${esc(k)}</button>`).join('')}</div>
    <label class="f" for="at">Genauer (freiwillig)</label><input class="in-f" id="at" maxlength="100" placeholder="z. B. Dr. Müller, Kontrolle">
    <label class="f" for="ap">Wo?</label><input class="in-f" id="ap" maxlength="140" placeholder="z. B. Hauptstraße 5, Borghorst">
    <label class="f" for="ad">Wann ist der Termin?</label><div class="row"><input class="in-f grow" type="date" id="ad" required min="${todayKey()}"><input class="in-f" style="width:140px" type="time" id="ah" required value="10:00"></div>
    <label class="check" style="margin-top:16px"><input type="checkbox" id="ar"> Fahrdienst nötig (jemand soll fahren)</label>
    <div id="rideBox" style="display:none"><label class="f" for="adep">Abfahrt um</label><input class="in-f" style="width:140px" type="time" id="adep" value="09:30">${targetField()}</div>
    <label class="f" for="an">Hinweise (freiwillig)</label><textarea class="in-f" id="an" maxlength="1000" placeholder="z. B. Versichertenkarte mitnehmen"></textarea>
    <button class="btn wide" style="margin-top:20px">Termin speichern</button></form></main>`;
  bindHeader();
  const f = $('#af'); bindChips(f);
  const ar = $('#ar'), ah = $('#ah'), adep = $('#adep');
  const suggest = () => { const [h, m] = ah.value.split(':').map(Number); if (isNaN(h)) return; const t = h * 60 + m - 30; adep.value = `${String(Math.floor((t + 1440) % 1440 / 60)).padStart(2, '0')}:${String((t + 1440) % 60).padStart(2, '0')}`; };
  ar.onchange = () => { $('#rideBox').style.display = ar.checked ? '' : 'none'; if (ar.checked) suggest(); };
  ah.onchange = () => { if (ar.checked) suggest(); };
  f.onsubmit = async e => {
    e.preventDefault();
    const kind = chipVal(f, 'kind'), extra = $('#at').value.trim();
    const title = [kind, extra].filter(Boolean).join(': ');
    if (!title) return toast('Bitte angeben, was für ein Termin es ist.', true);
    const start = new Date($('#ad').value + 'T' + ah.value);
    if (isNaN(start)) return toast('Bitte Datum und Uhrzeit wählen.', true);
    let depart = null;
    if (ar.checked) {
      depart = new Date($('#ad').value + 'T' + adep.value);
      if (isNaN(depart) || depart > start) return toast('Die Abfahrt muss vor dem Termin liegen.', true);
    }
    f.querySelector('button.btn').disabled = true;
    try {
      await rpc('create_appointment', { p_person: chipVal(f, 'who') || who, p_title: title.slice(0, 140), p_place: $('#ap').value.trim(), p_starts_at: start.toISOString(), p_depart_at: depart?.toISOString() || null, p_note: $('#an').value, p_needs_ride: ar.checked, ...(ar.checked ? targetArgs(f) : {}) });
      toast(ar.checked ? 'Gespeichert. Die Fahrer werden gefragt.' : 'Termin gespeichert.');
      location.hash = '#/termine';
    } catch (err) { fail(err); f.querySelector('button.btn').disabled = false; }
  };
}

/* ---------- Start ---------- */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('Service Worker:', e));
  navigator.serviceWorker.addEventListener('message', e => { if (e.data?.url) location.hash = e.data.url.replace(/^\.\//, '').replace(/^#?/, '#').replace(/^##/, '#'); });
}
route();
