-- Bar des Voyageur — schéma Supabase (accès ouvert, sans connexion)
create table if not exists products (
  id text primary key,
  code text,
  pack text default 'C12',
  name text not null,
  category text default 'Bière',
  units_per_casier int not null default 12,
  buy_price_casier numeric not null default 0,
  sell_price_unit numeric not null default 0,
  stock int not null default 0,          -- en unités (bouteilles/canettes)
  min_casiers numeric not null default 2,
  created_at timestamptz default now()
);
create table if not exists movements (
  id text primary key,
  date date not null,
  product_id text,
  product_name text,
  type text not null,                    -- entree | vente | perte | inventaire
  qty int not null,                      -- delta en unités (+/-)
  note text,
  created_at timestamptz default now()
);
create table if not exists transactions (
  id text primary key,
  date date not null,
  kind text not null,                    -- recette | depense
  category text,
  label text,
  amount numeric not null,
  created_at timestamptz default now()
);
create table if not exists casier_log (
  id text primary key,
  date date not null,
  field text not null,                   -- vides | fournisseur | perdus | total
  delta int not null,
  note text,
  created_at timestamptz default now()
);
create table if not exists invoices (
  id text primary key,
  number text unique,
  date date not null,
  vendor text,
  seller text,
  lines jsonb,                           -- [[code, qté, conditionnement, total TTC]]
  liquide_ttc numeric,
  frais numeric,
  net numeric,
  consigne_casiers int,
  ristourne numeric,
  payment text,
  created_at timestamptz default now()
);
create table if not exists debts (
  id text primary key,
  date date not null,
  name text not null,
  label text,
  amount numeric not null default 0,
  paid boolean not null default false,
  paid_date date,
  created_at timestamptz default now()
);
create table if not exists settings (
  key text primary key,
  value jsonb
);

-- Accès sans connexion : la clé publique donne accès à toutes les données.
-- (Outil interne. Pour restreindre plus tard : Supabase Auth + policies "to authenticated".)
do $$ declare t text; begin
  foreach t in array array['products','movements','transactions','casier_log','invoices','debts','settings'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "open_all" on %I', t);
    execute format('create policy "open_all" on %I for all to anon, authenticated using (true) with check (true)', t);
  end loop;
end $$;
