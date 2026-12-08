/* ============ CAISSE, NOTES, ÉQUIPE, CLÔTURE, RAPPORTS ============
   Chargé avant le script principal : tout ce qui est utilisé ici (S, db, uid, eur, esc, today, toast…)
   est lu au moment de l'appel, donc défini à ce moment-là par index.html. */

const ROLES = { patron: 'Patron', caissier: 'Caissier', serveur: 'Serveur' };
const ACCESS = {
  patron: ['caisse', 'notes', 'dashboard', 'stock', 'inventaire', 'ventes', 'sorties', 'rapports', 'cloture', 'dettes', 'casiers', 'factures', 'compta', 'equipe', 'reglages'],
  caissier: ['caisse', 'notes', 'dashboard', 'ventes', 'sorties', 'cloture', 'dettes', 'casiers'],
  serveur: ['caisse', 'notes']
};
const DEFAULT_METHODS = ['Cash', 'MTN MoMo', 'Orange Money', 'À crédit'];
const methods = () => (Array.isArray(S.settings.methods) && S.settings.methods.length ? S.settings.methods : DEFAULT_METHODS);
const isCredit = m => /cr[ée]dit/i.test(m);
const canView = k => !!S.user && (ACCESS[S.user.role] || []).includes(k);
const nowIso = () => new Date().toISOString();
const hhmm = iso => iso ? new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Douala' }) : '';

/* ---------- PIN ---------- */
async function pinHash(pin) {
  const txt = 'bdv:' + pin;
  if (window.crypto && crypto.subtle) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  let h = 5381; for (const c of txt) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return 'x' + h.toString(16);
}
async function patronApproves() {
  if (S.user && S.user.role === 'patron') return true;
  const pin = prompt('Cette action demande l’accord du patron. Entre son PIN :');
  if (!pin) return false;
  const h = await pinHash(pin.trim());
  const ok = S.staff.some(s => s.role === 'patron' && s.active && s.pin_hash === h);
  if (!ok) alert('PIN du patron incorrect.');
  return ok;
}
async function logAct(action, detail) {
  const r = { id: uid(), at: nowIso(), who: S.user ? S.user.name : '', action, detail: detail || '' };
  S.activity_log.unshift(r);
  try { await db.insert('activity_log', r); } catch (e) { /* le journal ne doit jamais bloquer une vente */ }
}

/* ---------- Connexion ---------- */
function vLogin() {
  const active = S.staff.filter(s => s.active);
  if (!S.staff.length) {
    return `<div class="card" style="max-width:420px;margin:30px auto"><h2>Bienvenue</h2>
    <p>Crée le compte du patron. Chaque employé aura ensuite son propre PIN.</p>
    <form id="setupf"><label>Ton nom<input name="name" required autocomplete="off"></label>
    <label>PIN à 4 chiffres ou plus<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" required autocomplete="off"></label>
    <button class="b">Créer et entrer</button></form></div>`;
  }
  const sel = active.find(s => s.id === S.loginSel);
  return `<div class="card" style="max-width:460px;margin:30px auto"><h2>Qui travaille ?</h2>
  <div class="chips">${active.map(s => `<button type="button" class="chip${sel && sel.id === s.id ? ' on' : ''}" data-pos="sel" data-id="${s.id}">${esc(s.name)}<small>${ROLES[s.role] || s.role}</small></button>`).join('')}</div>
  ${sel ? `<form id="pinf" style="margin-top:16px"><label>PIN de ${esc(sel.name)}<input name="pin" type="password" inputmode="numeric" maxlength="8" required autocomplete="off" autofocus></label><div id="pinmsg" class="low" role="alert"></div><button class="b">Entrer</button></form>` : '<p class="sub">Touche ton nom pour entrer ton PIN.</p>'}</div>`;
}

/* ---------- Notes (commandes) ---------- */
const nextNumber = () => S.orders.reduce((a, o) => Math.max(a, +o.number || 0), 0) + 1;
function newOrder(label = '') {
  return { id: uid(), number: nextNumber(), label, status: 'open', items: [], total: 0, payments: [], opened_by: S.user.name, closed_by: null, note: '', date: today(), opened_at: nowIso(), closed_at: null };
}
const orderTotal = o => o.items.reduce((a, i) => a + i.qty * i.price, 0);
const paidSum = o => o.payments.reduce((a, p) => a + +p.amount, 0);
const openOrders = () => S.orders.filter(o => o.status === 'open').sort((a, b) => a.number - b.number);
let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveCur, 500);
}
async function saveCur() {
  const o = S.cur; if (!o || o.status !== 'open') return;
  if (!o.items.length && !o.label && !o.payments.length) return;
  o.total = orderTotal(o);
  if (!S.orders.includes(o)) S.orders.push(o);
  try { await db.upsert('orders', o); } catch (e) { toast('Note non enregistrée : ' + e.message); }
}
function addItem(p, n = 1) {
  const o = S.cur;
  const it = o.items.find(i => i.product_id === p.id);
  if (it) it.qty += n; else o.items.push({ product_id: p.id, name: p.name, qty: n, price: +p.sell_price_unit });
  o.total = orderTotal(o); scheduleSave();
}

/* ---------- Écran Caisse ---------- */
const sellable = () => S.products.filter(p => p.sell_price_unit > 0).sort((a, b) => a.name.localeCompare(b.name));
function tilesHTML() {
  const q = (S.q || '').toLowerCase(), cat = S.cat || 'Tous';
  return sellable().filter(p => (cat === 'Tous' || p.category === cat) && p.name.toLowerCase().includes(q)).map(p => {
    const it = S.cur.items.find(i => i.product_id === p.id);
    return `<div class="tile${p.stock <= 0 ? ' out' : ''}"><button type="button" class="tbtn" data-pos="add" data-id="${p.id}"><b>${esc(p.name)}</b><span>${eur(p.sell_price_unit)}</span><em class="${p.stock <= 0 ? 'low' : ''}">${stockFmt(p)}</em></button><button type="button" class="tcase" data-pos="addcase" data-id="${p.id}" aria-label="Ajouter un casier de ${p.units_per_casier} ${esc(p.name)}">+ casier de ${p.units_per_casier}</button>${it ? `<i class="qb">${it.qty}</i>` : ''}</div>`;
  }).join('') || '<p class="sub">Aucun produit. Applique la carte des prix dans Réglages.</p>';
}
function vCaisse() {
  if (!S.cur || S.cur.status !== 'open') S.cur = newOrder();
  const cats = ['Tous', ...new Set(sellable().map(p => p.category))];
  return `<div class="pos"><div class="posL">
    <input id="psearch" class="noprint" placeholder="Chercher une boisson…" aria-label="Chercher une boisson" value="${esc(S.q || '')}">
    <div class="chips noprint">${cats.map(c => `<button class="chip${(S.cat || 'Tous') === c ? ' on' : ''}" data-pos="cat" data-v="${esc(c)}" type="button">${esc(c)}</button>`).join('')}</div>
    <div class="tiles" id="tiles">${tilesHTML()}</div></div>
    <aside class="posR" id="orderpanel">${orderPanelHTML()}</aside></div>
    <div class="obar noprint" id="obar">${obarHTML()}</div>`;
}
function obarHTML() {
  const o = S.cur, n = o.items.reduce((a, i) => a + i.qty, 0);
  return `<span>${n} article${n > 1 ? 's' : ''}</span><b>${eur(orderTotal(o))}</b><button class="b sm" type="button" data-pos="goto">Voir la note</button>`;
}
const lineCases = i => { const pr = S.products.find(x => x.id === i.product_id), u = pr ? +pr.units_per_casier || 12 : 12; return i.qty >= u ? ' · ' + unitsFmt(i.qty, u) : ''; };
function orderPanelHTML() {
  const o = S.cur;
  if (S.paying) return payPanelHTML();
  const open = openOrders();
  return `<div class="card">
   <label>Note ouverte<select id="osw"><option value="">Nouvelle note (n°${S.cur.id && !S.orders.includes(S.cur) ? S.cur.number : nextNumber()})</option>${open.map(x => `<option value="${x.id}"${x.id === o.id ? ' selected' : ''}>n°${x.number} ${esc(x.label || 'sans nom')} — ${eur(x.total)}</option>`).join('')}</select></label>
   <label>Table ou client<input id="olabel" value="${esc(o.label)}" placeholder="Ex. Table 3, Armel" autocomplete="off"></label>
   <table class="lines">${o.items.map(i => `<tr><td>${esc(i.name)}<div class="sub">${eur(i.price)} la bouteille${lineCases(i)}</div></td><td class="r"><button class="g btn sm" type="button" data-pos="dec" data-id="${i.product_id}" aria-label="Moins">−</button><span class="qn">${i.qty}</span><button class="g btn sm" type="button" data-pos="inc" data-id="${i.product_id}" aria-label="Plus">+</button></td><td class="r"><b>${eur(i.qty * i.price)}</b></td></tr>`).join('') || '<tr><td class="sub">Touche une boisson pour l’ajouter à la note.</td></tr>'}</table>
   <div class="otot"><span>Total</span><b>${eur(orderTotal(o))}</b></div>
   <div class="row" style="margin-top:12px"><button class="b" type="button" data-pos="pay"${o.items.length ? '' : ' disabled'}>Encaisser</button><button class="g btn" type="button" data-pos="hold"${o.items.length ? '' : ' disabled'}>Garder ouverte</button>${S.orders.includes(o) ? '<button class="d" type="button" data-pos="void">Annuler la note</button>' : ''}</div></div>`;
}
function payPanelHTML() {
  const o = S.cur, total = orderTotal(o), rest = Math.max(0, total - paidSum(o));
  const m = S.method || methods()[0];
  return `<div class="card"><div class="row sp"><b>Encaisser la note n°${o.number}</b><button class="g btn sm" type="button" data-pos="back">Retour</button></div>
   <div class="otot"><span>Reste à payer</span><b>${eur(rest)}</b></div>
   ${o.payments.length ? `<table class="lines">${o.payments.map((p, i) => `<tr><td>${esc(p.method)}${p.name ? ' <span class="sub">(' + esc(p.name) + ')</span>' : ''}</td><td class="r"><b>${eur(p.amount)}</b></td><td class="r"><button class="d" type="button" data-pos="rmpay" data-i="${i}">Retirer</button></td></tr>`).join('')}</table>` : ''}
   ${rest > 0 ? `<div class="chips">${methods().map(x => `<button type="button" class="chip${x === m ? ' on' : ''}" data-pos="method" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>
   <label>Montant (${esc(m)})<input id="pamt" type="number" inputmode="numeric" min="1" value="${rest}"></label>
   ${/cash|esp/i.test(m) ? `<label>Reçu du client (facultatif)<input id="precu" type="number" inputmode="numeric" min="0"></label><div id="rendu" class="sub" aria-live="polite"></div>` : ''}
   ${isCredit(m) ? `<label>Nom de la personne<input id="pname" value="${esc(o.label)}" autocomplete="off"></label>` : ''}
   <div class="row"><button class="b" type="button" data-pos="addpay">Ajouter ce paiement</button><label style="margin:0;flex:0 0 auto">Partager en<input id="psplit" type="number" min="2" max="20" value="2" style="width:70px"></label><button class="g btn sm" type="button" data-pos="split">Calculer</button></div>`
   : `<div class="row" style="margin-top:10px"><button class="b" type="button" data-pos="finish">Terminer la vente</button><button class="g btn" type="button" data-pos="finishprint">Terminer et imprimer le ticket</button></div>`}</div>`;
}
function refreshOrder() {
  const p = $('#orderpanel'); if (p) p.innerHTML = orderPanelHTML();
  const b = $('#obar'); if (b) b.innerHTML = obarHTML();
  const t = $('#tiles'); if (t) t.innerHTML = tilesHTML();
}

async function closeOrder(printAfter) {
  const o = S.cur;
  o.status = 'paid'; o.closed_at = nowIso(); o.closed_by = S.user.name; o.date = today(); o.total = orderTotal(o);
  const moves = [], touched = new Set(); const vm = {};
  for (const it of o.items) {
    const p = S.products.find(x => x.id === it.product_id); if (!p) continue;
    addV(vm, p, p.stock, p.stock - it.qty);
    p.stock -= it.qty; touched.add(p);
    moves.push({ id: uid(), date: o.date, product_id: p.id, product_name: p.name, type: 'vente', qty: -it.qty, note: 'Note n°' + o.number });
  }
  if (!S.orders.includes(o)) S.orders.push(o);
  await db.upsert('orders', o);
  await bulk('movements', moves); S.movements.push(...moves);
  for (const p of touched) await db.update('products', p.id, { stock: p.stock });
  const vides = sumV(vm); await adjVidesMap(vm, 'Note n°' + o.number);
  await addTx({ date: o.date, kind: 'recette', category: 'Ventes', label: 'Note n°' + o.number + (o.label ? ' (' + o.label + ')' : ''), amount: o.total });
  for (const p of o.payments.filter(x => isCredit(x.method))) {
    const d = { id: uid(), date: o.date, name: (p.name || o.label || 'Sans nom').trim(), label: 'Note n°' + o.number, amount: +p.amount, paid: false, paid_date: null };
    S.debts.push(d); await db.insert('debts', d);
  }
  await logAct('vente', 'Note n°' + o.number + ' · ' + eur(o.total) + ' · ' + o.payments.map(p => p.method).join('+'));
  S.paying = false; S.method = null;
  if (printAfter) printTicket(o);
  S.cur = null;
  toast('Vente enregistrée : ' + eur(o.total) + (vides ? ' · +' + vides + ' casier vide' + (vides > 1 ? 's' : '') : ''));
  render();
}
function printTicket(o) {
  const rows = o.items.map(i => `<tr><td>${esc(i.name)}</td><td style="text-align:right">${i.qty} × ${i.price}</td><td style="text-align:right">${i.qty * i.price}</td></tr>`).join('');
  const pays = o.payments.map(p => `<div>${esc(p.method)} : ${p.amount} FCFA</div>`).join('');
  const html = `<html><head><meta charset="utf-8"><title>Ticket n°${o.number}</title><style>body{font:12px monospace;width:72mm;margin:4mm}h3,p{margin:2px 0;text-align:center}table{width:100%;border-collapse:collapse}td{padding:2px 0}hr{border:0;border-top:1px dashed #000}.t{font-size:15px;font-weight:bold;display:flex;justify-content:space-between}</style></head><body>
  <h3>Bar des Voyageurs</h3><p>Nkolmesseng, Yaoundé</p><hr><p>Note n°${o.number} ${esc(o.label || '')}</p><p>${new Date(o.closed_at || Date.now()).toLocaleString('fr-FR', { timeZone: 'Africa/Douala' })}</p><p>Servi par ${esc(o.opened_by || '')}</p><hr>
  <table>${rows}</table><hr><div class="t"><span>TOTAL</span><span>${o.total} FCFA</span></div><hr>${pays}<hr><p>Merci et à bientôt !</p></body></html>`;
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  document.body.append(f); f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
  setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { /* impression bloquée */ } setTimeout(() => f.remove(), 2000); }, 250);
}
async function voidOrder(o) {
  if (!(await patronApproves())) return;
  if (!confirm('Annuler la note n°' + o.number + ' ?')) return;
  o.status = 'void'; o.note = 'Annulée par ' + S.user.name; o.closed_at = nowIso(); o.closed_by = S.user.name;
  await db.upsert('orders', o); await logAct('annulation', 'Note n°' + o.number + ' · ' + eur(o.total));
  if (S.cur === o) S.cur = null;
  render(); toast('Note annulée');
}

/* ---------- Notes ouvertes ---------- */
function vNotes() {
  const open = openOrders();
  const done = S.orders.filter(o => o.status === 'paid' && o.date === today()).sort((a, b) => (b.closed_at || '').localeCompare(a.closed_at || '')).slice(0, 25);
  return `<div class="row sp"><h2>Notes ouvertes</h2><button class="b" type="button" data-pos="newnote">Nouvelle note</button></div>
  <div class="notes">${open.map(o => `<div class="card note"><div class="row sp"><b>n°${o.number} ${esc(o.label || 'sans nom')}</b><span class="sub">${hhmm(o.opened_at)} · ${esc(o.opened_by)}</span></div>
   <div class="sub">${o.items.map(i => i.qty + ' × ' + esc(i.name)).join(', ') || 'vide'}</div>
   <div class="v">${eur(o.total)}</div>
   <div class="row noprint"><button class="b sm" type="button" data-pos="open" data-id="${o.id}">Ouvrir</button><button class="g btn sm" type="button" data-pos="rename" data-id="${o.id}">Changer de table</button><button class="d" type="button" data-pos="voidn" data-id="${o.id}">Annuler</button></div></div>`).join('') || '<p class="sub">Aucune note ouverte. Prends une commande depuis la Caisse.</p>'}</div>
  <h2>Ventes terminées aujourd’hui</h2>
  <div class="card tw"><table><tr><th>Heure</th><th>Note</th><th>Paiement</th><th class="r">Total</th><th></th></tr>${done.map(o => `<tr><td>${hhmm(o.closed_at)}</td><td>n°${o.number} ${esc(o.label || '')}</td><td class="sub">${o.payments.map(p => esc(p.method)).join(' + ')}</td><td class="r"><b>${eur(o.total)}</b></td><td class="r noprint"><button class="g btn sm" type="button" data-pos="reprint" data-id="${o.id}">Ticket</button></td></tr>`).join('') || '<tr><td class="sub">Aucune vente terminée pour l’instant.</td></tr>'}</table></div>`;
}

/* ---------- Clôture de journée ---------- */
const ordersOn = d => S.orders.filter(o => o.status === 'paid' && o.date === d);
function vCloture() {
  const d = S.clDate || today(), O = ordersOn(d);
  const by = {}; O.forEach(o => o.payments.forEach(p => by[p.method] = (by[p.method] || 0) + +p.amount));
  const total = O.reduce((a, o) => a + +o.total, 0);
  const cashM = Object.keys(by).filter(k => /cash|esp/i.test(k)).reduce((a, k) => a + by[k], 0);
  const credit = Object.keys(by).filter(isCredit).reduce((a, k) => a + by[k], 0);
  const openN = openOrders().length;
  const prev = S.day_closings.filter(c => c.date === d).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))[0];
  return `<h2>Clôture de journée</h2>
  <label style="max-width:220px">Jour<input type="date" id="cldate" value="${d}"></label>
  ${openN ? `<div class="warn">${openN} note${openN > 1 ? 's' : ''} encore ouverte${openN > 1 ? 's' : ''}. Encaisse-les ou annule-les avant de clôturer.</div>` : ''}
  ${prev ? `<p class="sub">Déjà clôturée par ${esc(prev.by)} : caisse comptée ${eur(prev.cash_counted)}, écart ${eur(prev.gap)}.</p>` : ''}
  <div class="facts"><div><div class="k">Ventes du jour</div><div class="v">${eur(total)}</div><div class="sub">${O.length} vente${O.length > 1 ? 's' : ''}</div></div>
  <div><div class="k">Encaissé en cash</div><div class="v">${eur(cashM)}</div></div>
  <div><div class="k">Vendu à crédit</div><div class="v ${credit ? 'bad' : ''}">${eur(credit)}</div></div></div>
  <h2>Par moyen de paiement</h2><div class="card tw"><table>${Object.entries(by).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r"><b>${eur(v)}</b></td></tr>`).join('') || '<tr><td class="sub">Aucune vente ce jour.</td></tr>'}</table></div>
  <h2>Compter la caisse</h2>
  <form id="clf" class="card noprint"><div class="form"><label>Fond de caisse au départ<input type="number" name="float" value="0" min="0" inputmode="numeric"></label>
  <label>Cash compté dans le tiroir<input type="number" name="counted" min="0" inputmode="numeric" required></label>
  <label>Remarque<input name="note" autocomplete="off"></label></div>
  <div id="clgap" class="v" aria-live="polite"></div><p class="sub">Attendu = fond de caisse + cash encaissé (${eur(cashM)}).</p>
  <button class="b"${openN ? ' disabled' : ''}>Clôturer la journée</button></form>
  <h2>Dernières clôtures</h2><div class="card tw"><table><tr><th>Jour</th><th>Par</th><th class="r">Attendu</th><th class="r">Compté</th><th class="r">Écart</th></tr>${S.day_closings.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15).map(c => `<tr><td>${c.date}</td><td>${esc(c.by)}</td><td class="r">${eur(c.cash_expected)}</td><td class="r">${eur(c.cash_counted)}</td><td class="r ${+c.gap ? 'low' : ''}">${eur(c.gap)}</td></tr>`).join('') || '<tr><td class="sub">Aucune clôture.</td></tr>'}</table></div>`;
}


/* ---------- Sorties par jour ---------- */
function vSorties() {
  const O = S.orders.filter(o => o.status === 'paid' && inPeriod(o.date));
  const cat = S.scat || 'Tous';
  const prodOf = n => S.products.find(x => x.name === n);
  const rows = {}, days = {}, mat = {};
  O.forEach(o => o.items.forEach(i => {
    const pr = prodOf(i.name), c = pr ? pr.category : 'Autres';
    if (cat !== 'Tous' && c !== cat) return;
    const r = rows[i.name] = rows[i.name] || { q: 0, ca: 0, u: pr ? +pr.units_per_casier || 12 : 12 };
    r.q += i.qty; r.ca += i.qty * i.price;
    const d = days[o.date] = days[o.date] || { q: 0, ca: 0 }; d.q += i.qty; d.ca += i.qty * i.price;
    (mat[i.name] = mat[i.name] || {})[o.date] = ((mat[i.name] || {})[o.date] || 0) + i.qty;
  }));
  const dayKeys = Object.keys(days).sort().reverse();
  const best = dayKeys.slice().sort((a, b) => days[b].ca - days[a].ca)[0];
  const cols = dayKeys.slice(0, 14).reverse();
  const cats = ['Tous', ...new Set(S.products.map(p => p.category))];
  const totQ = dayKeys.reduce((a, d) => a + days[d].q, 0), totCA = dayKeys.reduce((a, d) => a + days[d].ca, 0);
  const prodRows = Object.entries(rows).sort((a, b) => b[1].q - a[1].q);
  return `<h2>Sorties par jour</h2>${periodBar()}
  <div class="chips noprint">${cats.map(c => `<button type="button" class="chip${cat === c ? ' on' : ''}" data-pos="scat" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>
  <div class="facts"><div><div class="k">Bouteilles sorties</div><div class="v">${totQ}</div><div class="sub">${unitsFmt(totQ, 12)} en casiers de 12</div></div>
  <div><div class="k">Montant des sorties</div><div class="v">${eur(totCA)}</div><div class="sub">${periodLabel()}</div></div>
  <div><div class="k">Meilleur jour</div><div class="v ok">${best ? eur(days[best].ca) : '—'}</div><div class="sub">${best ? best + ', ' + days[best].q + ' bouteilles' : 'aucune vente'}</div></div></div>
  <h2>Jour par jour</h2>
  <div class="card tw"><table><tr><th>Jour</th><th class="r">Bouteilles</th><th class="r">Casiers (de 12)</th><th class="r">Montant</th></tr>${dayKeys.map(d => `<tr><td>${d}${d === best ? ' <span class="tag in">record</span>' : ''}</td><td class="r">${days[d].q}</td><td class="r">${unitsFmt(days[d].q, 12)}</td><td class="r"><b>${eur(days[d].ca)}</b></td></tr>`).join('') || '<tr><td colspan=4 class="sub">Aucune sortie sur cette période. Les ventes de la Caisse et de la fiche rapide apparaissent ici.</td></tr>'}</table></div>
  ${prodRows.length ? `<h2>Chaque produit, chaque jour</h2><p class="sub">Bouteilles sorties, ${cols.length} dernier${cols.length > 1 ? 's' : ''} jour${cols.length > 1 ? 's' : ''} de la période.</p>
  <div class="card tw mat"><table><tr><th>Produit</th>${cols.map(d => `<th class="r">${d.slice(5)}</th>`).join('')}<th class="r">Total</th></tr>${prodRows.map(([n, r]) => `<tr><td>${esc(n)}</td>${cols.map(d => `<td class="r">${mat[n][d] || '<span class="sub">·</span>'}</td>`).join('')}<td class="r"><b>${r.q}</b></td></tr>`).join('')}</table></div>
  <h2>Par produit</h2><div class="card tw"><table><tr><th>Produit</th><th class="r">Bouteilles</th><th class="r">En casiers</th><th class="r">Montant</th><th class="r">Meilleur jour</th></tr>${prodRows.map(([n, r]) => { const m = mat[n], bd = Object.keys(m).sort((a, b) => m[b] - m[a])[0]; return `<tr><td>${esc(n)}</td><td class="r">${r.q}</td><td class="r">${unitsFmt(r.q, r.u)}</td><td class="r">${eur(r.ca)}</td><td class="r">${m[bd]} le ${bd.slice(5)}</td></tr>`; }).join('')}</table></div>` : ''}
  <div class="row noprint" style="margin-top:12px"><button class="g btn" id="csvSorties" type="button">Exporter les sorties (CSV)</button></div>`;
}

/* ---------- Rapports ---------- */
const weekStart = d => { const x = new Date(d + 'T00:00:00Z'); const k = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - k); return x.toISOString().slice(0, 10); };
function vRapports() {
  const O = S.orders.filter(o => o.status === 'paid' && inPeriod(o.date));
  const grp = S.grp || 'jour';
  const key = d => grp === 'mois' ? d.slice(0, 7) : grp === 'semaine' ? 'sem. du ' + weekStart(d) : d;
  const total = O.reduce((a, o) => a + +o.total, 0);
  const unit = p => p ? p.buy_price_casier / p.units_per_casier : 0;
  const prod = {}, meth = {}, staff = {}, days = {}; let cost = 0;
  O.forEach(o => {
    days[key(o.date)] = (days[key(o.date)] || 0) + +o.total;
    staff[o.opened_by || '—'] = (staff[o.opened_by || '—'] || 0) + +o.total;
    o.payments.forEach(p => meth[p.method] = (meth[p.method] || 0) + +p.amount);
    o.items.forEach(i => { const p = S.products.find(x => x.id === i.product_id); const c = unit(p) * i.qty; cost += c;
      const r = prod[i.name] = prod[i.name] || { q: 0, ca: 0, m: 0 }; r.q += i.qty; r.ca += i.qty * i.price; r.m += i.qty * i.price - c; });
  });
  const tbl = (obj, head) => `<div class="card tw"><table><tr><th>${head}</th><th class="r">Montant</th></tr>${Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r"><b>${eur(v)}</b></td></tr>`).join('') || '<tr><td class="sub">Rien sur cette période.</td></tr>'}</table></div>`;
  return `<h2>Rapports</h2>${periodBar()}
  <div class="row noprint" style="margin-bottom:12px">${['jour', 'semaine', 'mois'].map(g => `<button type="button" class="chip${grp === g ? ' on' : ''}" data-pos="grp" data-v="${g}">Par ${g}</button>`).join('')}</div>
  <div class="facts"><div><div class="k">Ventes</div><div class="v">${eur(total)}</div><div class="sub">${periodLabel()}</div></div>
  <div><div class="k">Nombre de ventes</div><div class="v">${O.length}</div><div class="sub">panier moyen ${eur(O.length ? total / O.length : 0)}</div></div>
  <div><div class="k">Marge estimée</div><div class="v ok">${eur(total - cost)}</div><div class="sub">prix de vente moins coût d’achat</div></div></div>
  <h2>Par ${grp}</h2>${tbl(days, grp[0].toUpperCase() + grp.slice(1))}
  <h2>Par moyen de paiement</h2>${tbl(meth, 'Moyen')}
  <h2>Par employé</h2>${tbl(staff, 'Employé')}
  <h2>Par produit</h2><div class="card tw"><table><tr><th>Produit</th><th class="r">Vendus</th><th class="r">Montant</th><th class="r">Marge</th></tr>${Object.entries(prod).sort((a, b) => b[1].ca - a[1].ca).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${v.q}</td><td class="r">${eur(v.ca)}</td><td class="r">${eur(v.m)}</td></tr>`).join('') || '<tr><td colspan=4 class="sub">Rien sur cette période.</td></tr>'}</table></div>`;
}

/* ---------- Équipe ---------- */
function vEquipe() {
  return `<h2>Équipe</h2>
  <div class="card tw"><table>${S.staff.map(s => `<tr><td>${esc(s.name)}<div class="sub">${ROLES[s.role] || s.role}${s.active ? '' : ' · désactivé'}</div></td><td class="r noprint"><button class="g btn sm" type="button" data-pos="setpin" data-id="${s.id}">Changer le PIN</button> <button class="g btn sm" type="button" data-pos="toggle" data-id="${s.id}">${s.active ? 'Désactiver' : 'Réactiver'}</button> <button class="d" type="button" data-pos="delstaff" data-id="${s.id}">Supprimer</button></td></tr>`).join('')}</table></div>
  <h2>Ajouter une personne</h2>
  <form id="stf" class="card noprint"><div class="form"><label>Nom<input name="name" required autocomplete="off"></label>
  <label>Rôle<select name="role"><option value="serveur">Serveur : prend les commandes</option><option value="caissier">Caissier : encaisse, clôture</option><option value="patron">Patron : tout</option></select></label>
  <label>PIN (4 à 8 chiffres)<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" required autocomplete="off"></label></div><button class="b">Ajouter</button></form>
  <h2>Moyens de paiement</h2>
  <form id="mtf" class="card noprint"><label>Séparés par une virgule. « À crédit » crée une dette.<input name="m" value="${esc(methods().join(', '))}"></label><button class="b">Enregistrer</button></form>
  <h2>Journal des actions</h2>
  <div class="card tw"><table><tr><th>Quand</th><th>Qui</th><th>Action</th><th>Détail</th></tr>${S.activity_log.slice().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 80).map(l => `<tr><td class="sub">${l.at.slice(0, 10)} ${hhmm(l.at)}</td><td>${esc(l.who)}</td><td>${esc(l.action)}</td><td class="sub">${esc(l.detail)}</td></tr>`).join('') || '<tr><td class="sub">Rien pour l’instant.</td></tr>'}</table></div>`;
}

/* ---------- Événements ---------- */
async function posClick(e) {
  const t = e.target.closest('[data-pos]'); if (!t) return;
  const a = t.dataset.pos, id = t.dataset.id, o = S.cur;
  const prod = () => S.products.find(p => p.id === id);
  if (a === 'sel') { S.loginSel = id; render(); return; }
  if (a === 'cat') { S.cat = t.dataset.v; render(); return; }
  if (a === 'add') { addItem(prod()); refreshOrder(); return; }
  if (a === 'addcase') { const pr = prod(); addItem(pr, +pr.units_per_casier || 12); refreshOrder(); return; }
  if (a === 'inc' || a === 'dec') { const it = o.items.find(i => i.product_id === id); it.qty += a === 'inc' ? 1 : -1; if (it.qty <= 0) o.items = o.items.filter(i => i !== it); o.total = orderTotal(o); scheduleSave(); refreshOrder(); return; }
  if (a === 'goto') { const p = $('#orderpanel'); if (p) p.scrollIntoView({ behavior: 'smooth' }); return; }
  if (a === 'pay') { await saveCur(); S.paying = true; S.method = methods()[0]; refreshOrder(); return; }
  if (a === 'back') { S.paying = false; refreshOrder(); return; }
  if (a === 'hold') { await saveCur(); logAct('note ouverte', 'Note n°' + o.number + ' · ' + eur(orderTotal(o))); S.cur = null; toast('Note gardée ouverte'); render(); return; }
  if (a === 'void') { await voidOrder(o); return; }
  if (a === 'method') { S.method = t.dataset.v; refreshOrder(); return; }
  if (a === 'rmpay') { o.payments.splice(+t.dataset.i, 1); scheduleSave(); refreshOrder(); return; }
  if (a === 'split') { const n = Math.max(2, +$('#psplit').value || 2), rest = Math.max(0, orderTotal(o) - paidSum(o)); $('#pamt').value = Math.ceil(rest / n); return; }
  if (a === 'addpay') {
    const m = S.method || methods()[0], amt = Math.round(+$('#pamt').value), rest = Math.max(0, orderTotal(o) - paidSum(o));
    if (!(amt > 0)) return alert('Entre un montant.');
    if (amt > rest) return alert('Le montant dépasse le reste à payer (' + eur(rest) + ').');
    const pay = { method: m, amount: amt, at: nowIso() };
    if (isCredit(m)) { const n = ($('#pname').value || '').trim(); if (!n) return alert('Entre le nom de la personne qui prend à crédit.'); pay.name = n; }
    o.payments.push(pay); await saveCur(); refreshOrder(); return;
  }
  if (a === 'finish' || a === 'finishprint') { t.disabled = true; await closeOrder(a === 'finishprint'); return; }
  if (a === 'newnote') { S.cur = newOrder(); view = 'caisse'; render(); return; }
  if (a === 'open') { S.cur = S.orders.find(x => x.id === id); S.paying = false; view = 'caisse'; render(); return; }
  if (a === 'rename') { const x = S.orders.find(y => y.id === id); const n = prompt('Nouvelle table ou nom pour la note n°' + x.number, x.label || ''); if (n === null) return; x.label = n.trim(); await db.update('orders', x.id, { label: x.label }); logAct('changement de table', 'Note n°' + x.number + ' → ' + x.label); render(); return; }
  if (a === 'voidn') { await voidOrder(S.orders.find(x => x.id === id)); return; }
  if (a === 'reprint') { printTicket(S.orders.find(x => x.id === id)); return; }
  if (a === 'scat') { S.scat = t.dataset.v; render(); return; }
  if (a === 'grp') { S.grp = t.dataset.v; render(); return; }
  if (a === 'setpin') { const s = S.staff.find(x => x.id === id); const p = prompt('Nouveau PIN pour ' + s.name + ' (4 à 8 chiffres)'); if (!p) return; if (!/^\d{4,8}$/.test(p.trim())) return alert('Le PIN doit avoir 4 à 8 chiffres.'); s.pin_hash = await pinHash(p.trim()); await db.update('staff', s.id, { pin_hash: s.pin_hash }); logAct('PIN modifié', s.name); toast('PIN modifié'); return; }
  if (a === 'toggle') { const s = S.staff.find(x => x.id === id); if (s.active && s.role === 'patron' && S.staff.filter(x => x.role === 'patron' && x.active).length < 2) return alert('Il faut garder au moins un patron actif.'); s.active = !s.active; await db.update('staff', s.id, { active: s.active }); logAct(s.active ? 'compte réactivé' : 'compte désactivé', s.name); render(); return; }
  if (a === 'delstaff') { const s = S.staff.find(x => x.id === id); if (s.id === S.user.id) return alert('Tu ne peux pas te supprimer toi-même.'); if (s.role === 'patron' && S.staff.filter(x => x.role === 'patron').length < 2) return alert('Il faut garder au moins un patron.'); if (!confirm('Supprimer ' + s.name + ' ?')) return; await db.remove('staff', s.id); S.staff = S.staff.filter(x => x.id !== s.id); logAct('compte supprimé', s.name); render(); return; }
}
function posInput(e) {
  const t = e.target;
  if (t.id === 'psearch') { S.q = t.value; const g = $('#tiles'); if (g) g.innerHTML = tilesHTML(); }
  else if (t.id === 'olabel') { S.cur.label = t.value; scheduleSave(); }
  else if (t.id === 'precu') { const amt = +($('#pamt') || {}).value || 0, r = +t.value || 0; $('#rendu').textContent = r >= amt && r > 0 ? 'À rendre : ' + eur(r - amt) : ''; }
  else if (t.name === 'counted' && t.form && t.form.id === 'clf') {
    const O = ordersOn(S.clDate || today()), cash = O.reduce((a, o) => a + o.payments.filter(p => /cash|esp/i.test(p.method)).reduce((b, p) => b + +p.amount, 0), 0);
    const g = (+t.value || 0) - (+t.form.float.value || 0) - cash; const el = $('#clgap'); el.textContent = t.value === '' ? '' : (g === 0 ? 'Caisse juste' : 'Écart : ' + (g > 0 ? '+' : '') + eur(g)); el.className = 'v ' + (g === 0 ? 'ok' : 'bad');
  }
}
async function posChange(e) {
  const t = e.target;
  if (t.id === 'osw') { await saveCur(); const x = S.orders.find(o => o.id === t.value); S.cur = x || newOrder(); S.paying = false; refreshOrder(); }
  else if (t.id === 'cldate') { S.clDate = t.value; render(); }
}
async function posSubmit(e) {
  const f = e.target; if (!['setupf', 'pinf', 'stf', 'mtf', 'clf'].includes(f.id)) return;
  e.preventDefault(); const d = Object.fromEntries(new FormData(f));
  if (f.id === 'setupf') {
    if (!/^\d{4,8}$/.test(d.pin)) return alert('Le PIN doit avoir 4 à 8 chiffres.');
    const s = { id: uid(), name: d.name.trim(), role: 'patron', pin_hash: await pinHash(d.pin), active: true };
    S.staff.push(s); await db.insert('staff', s); localStorage.setItem('bdv_user', s.id); S.user = s; view = 'dashboard'; await logAct('compte patron créé', s.name); render();
  } else if (f.id === 'pinf') {
    const s = S.staff.find(x => x.id === S.loginSel); const h = await pinHash(d.pin.trim());
    if (h !== s.pin_hash) { $('#pinmsg').textContent = 'PIN incorrect. Réessaie.'; f.pin.value = ''; return; }
    localStorage.setItem('bdv_user', s.id); S.user = s; S.loginSel = null; view = s.role === 'patron' ? 'dashboard' : 'caisse'; await logAct('connexion', s.name); render();
  } else if (f.id === 'stf') {
    if (!/^\d{4,8}$/.test(d.pin)) return alert('Le PIN doit avoir 4 à 8 chiffres.');
    const s = { id: uid(), name: d.name.trim(), role: d.role, pin_hash: await pinHash(d.pin), active: true };
    S.staff.push(s); await db.insert('staff', s); logAct('compte créé', s.name + ' (' + ROLES[s.role] + ')'); render(); toast(s.name + ' ajouté');
  } else if (f.id === 'mtf') {
    const list = d.m.split(',').map(x => x.trim()).filter(Boolean); if (!list.length) return;
    await setSetting('methods', list); logAct('moyens de paiement', list.join(', ')); render(); toast('Enregistré');
  } else if (f.id === 'clf') {
    const day = S.clDate || today(), O = ordersOn(day), by = {};
    O.forEach(o => o.payments.forEach(p => by[p.method] = (by[p.method] || 0) + +p.amount));
    const cash = Object.keys(by).filter(k => /cash|esp/i.test(k)).reduce((a, k) => a + by[k], 0);
    const expected = (+d.float || 0) + cash, counted = +d.counted;
    const c = { id: uid(), date: day, by: S.user.name, cash_expected: expected, cash_counted: counted, gap: counted - expected, totals: { total: O.reduce((a, o) => a + +o.total, 0), methods: by, ventes: O.length }, note: d.note || '' };
    S.day_closings.push(c); await db.insert('day_closings', c); await logAct('clôture', day + ' · écart ' + eur(c.gap)); render(); toast('Journée clôturée');
  }
}
function logout() { localStorage.removeItem('bdv_user'); S.user = null; S.cur = null; S.paying = false; S.loginSel = null; render(); }
function bindPos() {
  const cs = $('#csvSorties'); if (cs) cs.onclick = () => { const O = S.orders.filter(o => o.status === 'paid' && inPeriod(o.date)); const rows = ['date;produit;bouteilles;montant']; O.forEach(o => o.items.forEach(i => rows.push([o.date, i.name, i.qty, i.qty * i.price].join(';')))); dlf('sorties-par-jour.csv', rows.join('\n'), 'text/csv'); };
  const app = $('#app'); app.onclick = posClick; app.oninput = posInput; app.onchange = posChange; app.onsubmit = posSubmit;
  const who = $('#who'); if (who) who.onclick = logout;
}
