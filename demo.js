/* ============ MODE DÉMONSTRATION ============
   Ouvert avec  ?demo=1  : les données sont FICTIVES, générées dans le navigateur, jamais envoyées à la base.
   Recharger la page remet la démo à zéro. Les vraies données ne sont ni lues ni modifiées. */
// La démonstration s'ouvre PAR DÉFAUT. ?live=1 affiche les vraies données (et s'en souvient sur cet appareil), ?demo=1 revient à la démonstration.
let DEMO = true;
try {
  const q = new URLSearchParams(location.search);
  if (q.has('live')) localStorage.setItem('bdv_live', '1');
  if (q.has('demo')) localStorage.removeItem('bdv_live');
  DEMO = localStorage.getItem('bdv_live') !== '1';
} catch (e) { DEMO = true; }

const DEMO_PRODUCTS = [
  // nom, catégorie, bouteilles/casier, achat du casier, vente bouteille, popularité, code
  ['33 Export 65cl', 'Bière', 12, 7055, 750, 16, 'EXP65C'], ['Castel 65cl', 'Bière', 12, 7055, 750, 15, 'CAS65C'],
  ['Mützig 65cl', 'Bière', 12, 7055, 750, 12, 'MUT65C'], ['Doppel 65cl', 'Bière', 12, 7055, 750, 9, 'DOP65C'],
  ['Beaufort Light 50cl', 'Bière', 12, 6394, 750, 7, 'BFL50C'], ['Beaufort ordinaire 50cl', 'Bière', 12, 6394, 750, 6, 'BFT50C'],
  ['Chill 50cl', 'Bière', 12, 6394, 750, 4, 'CHC50C'], ['Isenbeck 65cl', 'Bière', 12, 8133, 900, 7, 'ISE65C'],
  ['Manyan 65cl', 'Bière', 12, 5291, 600, 8, 'MNY65C'], ['Heineken bouteille 33cl', 'Bière', 24, 19696, 1000, 3, 'HEI33V'],
  ['Booster Whisky Cola 50cl', 'Booster', 12, 6859, 750, 6, 'BWC50C'], ['Booster Gin Tonic 50cl', 'Booster', 12, 6859, 750, 5, 'BGT50C'],
  ['TOP Orange', 'Soda', 6, 2548, 500, 4, 'TPO10P'], ['TOP Ananas', 'Soda', 6, 2548, 500, 3, 'TPA10P'],
  ['TOP Grenadine', 'Soda', 6, 2548, 500, 3, 'TPG10P'], ['TOP Pamplemousse', 'Soda', 6, 2548, 500, 3, 'TPP10P'],
  ['World Cola', 'Soda', 6, 3150, 600, 3, 'WCO10P'], ['Djino Cocktail', 'Soda', 6, 3445, 700, 2, 'DJC10P'],
  ['Orangina', 'Soda', 6, 4032, 800, 2, 'ORG10P'], ['Vitale 1,5 L', 'Eau', 6, 1176, 300, 3, 'VIT15P'], ['Tangui 1,5 L', 'Eau', 6, 1421, 400, 2, 'TGI15P']
];
const DEMO_NAMES = ['Paul', 'Nadège', 'Joël', 'Estelle', 'Brice', 'Carine', 'Hervé', 'Ornella'];
const DEMO_BASE = [120000, 55000, 60000, 80000, 105000, 195000, 235000]; // dimanche … samedi

async function demoGenerate() {
  let seed = 20261208;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pickW = list => { let t = list.reduce((a, x) => a + x.w, 0), r = rnd() * t; for (const x of list) { r -= x.w; if (r <= 0) return x; } return list[0]; };
  const T = { products: [], movements: [], transactions: [], casier_log: [], invoices: [], debts: [], staff: [], orders: [], day_closings: [], activity_log: [], recurring: [], settings: [] };
  const staff = [
    { id: 'demo-patron', name: 'Patron', role: 'patron', pin_hash: await pinHash('1234'), active: true },
    { id: 'demo-armel', name: 'Armel', role: 'serveur', pin_hash: await pinHash('1111'), active: true },
    { id: 'demo-maeva', name: 'Maeva', role: 'caissier', pin_hash: await pinHash('2222'), active: true }
  ];
  T.staff = staff;
  const prods = DEMO_PRODUCTS.map((p, i) => ({ id: 'dp' + i, code: p[6], supplier: 'OMB', pack: p[2] === 12 ? 'C12' : 'P0' + p[2], name: p[0], category: p[1], units_per_casier: p[2], buy_price_casier: p[3], sell_price_unit: p[4], stock: 0, min_casiers: 3, w: p[5] }));
  const end = today(), DAYS = 95;
  const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const wd = d => new Date(d + 'T12:00:00Z').getUTCDay();
  let num = 0; const dayTotals = {}, soldByDay = {}, cashByDay = {};
  for (let k = DAYS - 1; k >= 0; k--) {
    const d = addDays(end, -k), w = wd(d);
    let target = DEMO_BASE[w] * (0.78 + rnd() * 0.42);
    if (rnd() < 0.07) target *= 1.28;
    target = Math.min(270000, Math.round(target / 50) * 50);
    if (k === 0) target = Math.round(target * 0.55 / 50) * 50; // aujourd'hui : la soirée est en cours
    let sum = 0; const day = {};
    while (sum < target) {
      const group = 1 + Math.floor(rnd() * 4), items = {};
      for (let g = 0; g < group; g++) {
        const p = pickW(prods), big = p.category === 'Bière' || p.category === 'Booster';
        items[p.id] = (items[p.id] || 0) + (big ? 1 + Math.floor(rnd() * (rnd() < 0.2 ? 12 : 5)) : 1 + Math.floor(rnd() * 3));
      }
      const lines = Object.entries(items).map(([id, q]) => { const p = prods.find(x => x.id === id); return { product_id: id, name: p.name, qty: q, price: p.sell_price_unit }; });
      const total = lines.reduce((a, l) => a + l.qty * l.price, 0);
      if (sum + total > 270000) break;
      sum += total; num++;
      const hour = 17 + Math.floor(rnd() * 9), min = Math.floor(rnd() * 60), at = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), hour - 1, min)).toISOString();
      const r = rnd(), method = r < 0.62 ? 'Cash' : r < 0.84 ? 'MTN MoMo' : r < 0.95 ? 'Orange Money' : 'À crédit';
      const pay = { method, amount: total, at }; let who = '';
      if (method === 'À crédit') { who = DEMO_NAMES[Math.floor(rnd() * DEMO_NAMES.length)]; pay.name = who; }
      const by = pickW([{ n: 'Armel', w: 5 }, { n: 'Maeva', w: 3 }, { n: 'Patron', w: 1 }]).n;
      T.orders.push({ id: 'do' + num, number: num, label: rnd() < 0.7 ? 'Table ' + (1 + Math.floor(rnd() * 12)) : who || 'Comptoir', status: 'paid', items: lines, total, payments: [pay], opened_by: by, closed_by: by, note: '', date: d, opened_at: at, closed_at: at });
      if (method === 'À crédit') {
        const old = k > 12;
        T.debts.push({ id: 'dd' + num, date: d, name: who, label: 'Note n°' + num, amount: total, paid: old, paid_date: old ? addDays(d, 1 + Math.floor(rnd() * 6)) : null });
      }
      lines.forEach(l => { day[l.product_id] = (day[l.product_id] || 0) + l.qty; });
    }
    dayTotals[d] = sum; soldByDay[d] = day;
    cashByDay[d] = T.orders.filter(o => o.date === d).reduce((a, o) => a + o.payments.filter(p => p.method === 'Cash').reduce((b, p) => b + p.amount, 0), 0);
    Object.entries(day).forEach(([pid, q]) => { const p = prods.find(x => x.id === pid); T.movements.push({ id: 'dm' + d + pid, date: d, product_id: pid, product_name: p.name, type: 'vente', qty: -q, note: 'Ventes du jour' }); });
    T.transactions.push({ id: 'dt-v' + d, date: d, kind: 'recette', category: 'Ventes', label: 'Ventes du ' + d, amount: sum });
    // clôture de caisse de la veille et des jours précédents
    if (k >= 1 && k <= 14) { const exp = 20000 + cashByDay[d], gap = [0, 0, 0, -500, 1000, 0, -1500][Math.floor(rnd() * 7)]; T.day_closings.push({ id: 'dc' + d, date: d, by: w % 2 ? 'Maeva' : 'Patron', cash_expected: exp, cash_counted: exp + gap, gap, totals: { total: sum }, note: '' }); }
  }
  // achats hebdomadaires (chaque lundi) selon les ventes de la semaine précédente
  let inv = 0;
  for (let k = DAYS - 1; k >= 0; k--) {
    const d = addDays(end, -k); if (wd(d) !== 1 || k < 6) continue;
    const need = {}; for (let j = 1; j <= 7; j++) { const s = soldByDay[addDays(d, -j)]; if (s) Object.entries(s).forEach(([pid, q]) => need[pid] = (need[pid] || 0) + q); }
    const lines = []; let ttc = 0;
    Object.entries(need).forEach(([pid, q]) => { const p = prods.find(x => x.id === pid), cs = Math.max(1, Math.ceil(q * 1.05 / p.units_per_casier)); const pt = cs * p.buy_price_casier; ttc += pt; lines.push([p.code, cs, p.pack, pt]); });
    if (!lines.length) continue; inv++;
    const cases = lines.reduce((a, l) => a + l[1], 0), frais = Math.round(cases * 600 / 100) * 100, num2 = 'DEMO-' + String(inv).padStart(3, '0');
    T.invoices.push({ id: 'di' + inv, number: num2, date: d, vendor: 'Distributeur (démo)', seller: 'Démo', lines, liquide_ttc: ttc, frais, net: ttc + frais, consigne_casiers: cases, ristourne: Math.round(ttc * 0.035), payment: inv % 3 ? 'Orange Money' : 'Mobile Money' });
    T.transactions.push({ id: 'dt-a' + inv, date: d, kind: 'depense', category: 'Achats stock', label: 'Facture ' + num2, amount: ttc }, { id: 'dt-f' + inv, date: d, kind: 'depense', category: "Frais d'enlèvement", label: 'Facture ' + num2, amount: frais });
  }
  // charges fixes : mêmes montants que dans la vraie base, ajoutées chaque mois par l'appli
  const sm = addDays(end, -DAYS).slice(0, 7);
  T.recurring = [
    { id: 'rec-michelle', label: 'Salaire Michelle', category: 'Salaires', amount: 50000, day: 28, active: true, start_month: sm },
    { id: 'rec-loyer', label: 'Loyer', category: 'Loyer', amount: 70000, day: 7, active: true, start_month: sm },
    { id: 'rec-lumiere', label: 'Lumière (électricité)', category: 'Électricité', amount: 8000, day: 10, active: true, start_month: sm },
    { id: 'rec-canal', label: 'Canal+', category: 'Abonnements', amount: 7000, day: 15, active: true, start_month: sm }
  ];
  // stock actuel : plein de casiers pour la démo
  prods.forEach(p => { const big = p.category === 'Bière' || p.category === 'Booster'; const cs = big ? 5 + Math.floor(rnd() * 6) : 3 + Math.floor(rnd() * 6); p.stock = cs * p.units_per_casier + (rnd() < 0.5 ? Math.floor(rnd() * p.units_per_casier) : 0); });
  prods.sort((a, b) => b.w - a.w).forEach(p => { delete p.w; T.products.push(p); });
  const pleins = T.products.filter(p => p.pack === 'C12').reduce((a, p) => a + Math.ceil(p.stock / p.units_per_casier), 0);
  const fourn = Math.max(0, 120 - pleins - 20 - 2 - 3);
  T.settings = [{ key: 'casiers_total', value: 180 }, { key: 'parc', value: { OMB: 120, KADJI: 0, GUINNESS: 0 } }, { key: 'vides', value: 20 }, { key: 'fournisseur', value: fourn }, { key: 'perdus', value: 2 }, { key: 'consigne', value: 3600 }];
  T.casier_log = [{ id: 'dl1', date: addDays(end, -3), field: 'vides', delta: 12, note: 'Casiers vidés ce week-end' }, { id: 'dl2', date: addDays(end, -2), field: 'fournisseur', delta: 10, note: 'Retour au fournisseur' }];
  T.activity_log = [
    { id: 'da1', at: new Date().toISOString(), who: 'Patron', action: 'connexion', detail: 'Patron' },
    { id: 'da2', at: new Date(Date.now() - 36e5).toISOString(), who: 'Armel', action: 'vente', detail: 'Note n°' + (num - 1) },
    { id: 'da3', at: new Date(Date.now() - 864e5).toISOString(), who: 'Maeva', action: 'clôture', detail: addDays(end, -1) + ' · écart 0 FCFA' }
  ];
  return T;
}

let demoStore = null, demoPromise = null;
const demoReady = () => demoPromise || (demoPromise = demoGenerate().then(s => { demoStore = s; }));
const demoDb = {
  async list(t) { await demoReady(); return JSON.parse(JSON.stringify(demoStore[t] || [])); },
  async insert(t, r) { await demoReady(); demoStore[t].push(JSON.parse(JSON.stringify(r))); return r; },
  async insertMany(t, rows) { await demoReady(); demoStore[t].push(...JSON.parse(JSON.stringify(rows))); },
  async update(t, id, p, pk = 'id') { await demoReady(); const x = demoStore[t].find(r => r[pk] === id); if (x) Object.assign(x, JSON.parse(JSON.stringify(p))); },
  async upsert(t, r, pk = 'id') { await demoReady(); const i = demoStore[t].findIndex(x => x[pk] === r[pk]); const c = JSON.parse(JSON.stringify(r)); if (i >= 0) demoStore[t][i] = c; else demoStore[t].push(c); },
  async remove(t, id, pk = 'id') { await demoReady(); demoStore[t] = demoStore[t].filter(r => r[pk] !== id); }
};
