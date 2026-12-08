# Bar des Voyageur — stock & compta

Application web en un seul fichier (`index.html`). Trois modes de stockage, au choix dans **Réglages** :

| Mode | Usage |
|---|---|
| Local (défaut) | Données dans le navigateur — démo / test |
| Supabase | Exécuter `supabase-schema.sql`, puis coller URL + clé anon |
| MongoDB | Via la mini-API `api/db.js` (ci-dessous) |

## Brancher MongoDB (Atlas + Vercel)

1. **Atlas** : créer un cluster gratuit → *Database Access* (utilisateur + mot de passe) → *Network Access* (autoriser `0.0.0.0/0` pour Vercel) → *Connect → Drivers* : copier la chaîne `mongodb+srv://...`.
2. **Vercel** : importer ce dépôt comme projet. Dans *Settings → Environment Variables* :
   - `MONGODB_URI` = la chaîne Atlas
   - `APP_TOKEN` = un mot de passe long et aléatoire
   - (optionnel) `MONGODB_DB` = `bar_des_voyageur`
3. Déployer. L'appli est alors à `https://<projet>.vercel.app`.
4. Ouvrir l'appli → **Réglages → MongoDB** : URL du projet + `APP_TOKEN` → *Connecter*.
5. **Réglages → Migration** : envoie les données locales vers MongoDB. Les 61 factures OMB'S se réimportent aussi via l'onglet *Factures*.

La chaîne de connexion reste côté serveur : elle n'est jamais dans le navigateur ni dans le dépôt.
