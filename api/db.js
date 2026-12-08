// Mini API MongoDB pour Bar des Voyageur (fonction serverless Vercel).
// Variables d'environnement à définir sur Vercel (jamais dans le navigateur) :
//   MONGODB_URI  → chaîne de connexion Atlas  (mongodb+srv://...)
//   APP_TOKEN    → mot de passe long que l'appli envoie pour être autorisée
//   MONGODB_DB   → (optionnel) nom de la base, défaut "bar_des_voyageur"
import { MongoClient } from 'mongodb';

const TABLES = new Set(['products', 'movements', 'transactions', 'casier_log', 'invoices', 'debts', 'settings']);
const KEYS = new Set(['id', 'key']);
let client;
async function db() {
  if (!client) client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  return client.db(process.env.MONGODB_DB || 'bar_des_voyageur');
}
const clean = (o) => { const { _id, ...r } = o || {}; return r; };

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!process.env.APP_TOKEN || req.headers.authorization !== 'Bearer ' + process.env.APP_TOKEN)
    return res.status(401).json({ error: 'Token invalide' });

  const { op, table, id, pk = 'id', row, patch } = req.body || {};
  if (!TABLES.has(table) || !KEYS.has(pk)) return res.status(400).json({ error: 'Requête invalide' });
  try {
    const col = (await db()).collection(table);
    if (op === 'list') return res.json(await col.find({}, { projection: { _id: 0 } }).toArray());
    if (op === 'insert') { await col.insertOne(clean(row)); return res.json({ ok: true }); }
    if (op === 'update') { await col.updateOne({ [pk]: id }, { $set: clean(patch) }); return res.json({ ok: true }); }
    if (op === 'upsert') { await col.updateOne({ [pk]: row[pk] }, { $set: clean(row) }, { upsert: true }); return res.json({ ok: true }); }
    if (op === 'remove') { await col.deleteOne({ [pk]: id }); return res.json({ ok: true }); }
    return res.status(400).json({ error: 'op inconnue' });
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e) });
  }
}
