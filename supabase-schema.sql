-- Bar des Voyageur — schéma Supabase (sécurisé : accès réservé au personnel connecté)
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
create table if not exists settings (
  key text primary key,
  value jsonb
);

-- Liste du personnel autorisé. Le PREMIER compte créé devient automatiquement autorisé.
create table if not exists staff (
  email text primary key,
  created_at timestamptz default now()
);

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where lower(email) = lower(coalesce(auth.jwt() ->> 'email','')));
$$;

create or replace function public.bootstrap_staff() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.staff) then
    insert into public.staff(email) values (lower(new.email));
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created_staff on auth.users;
create trigger on_auth_user_created_staff after insert on auth.users
  for each row execute function public.bootstrap_staff();

do $$ declare t text; begin
  foreach t in array array['products','movements','transactions','casier_log','invoices','settings','staff'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "staff_all" on %I', t);
    execute format('create policy "staff_all" on %I for all to authenticated using (public.is_staff()) with check (public.is_staff())', t);
  end loop;
end $$;
