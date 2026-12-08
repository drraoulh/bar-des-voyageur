// Connexion par défaut à Supabase (clé "publishable" : publique par conception).
// La sécurité vient des règles RLS : seules les personnes connectées ET listées dans la table `staff` accèdent aux données.
window.BDV_DEFAULT = {
  type: 'supabase',
  url: 'https://cngbysdgpduiwdrjjlro.supabase.co',
  key: 'sb_publishable_huYeOoQVObkB3jPp4X60Ng_bzZNY2Cv'
};
