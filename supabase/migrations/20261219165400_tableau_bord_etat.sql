-- 20261219165400_tableau_bord_etat.sql
-- Pourquoi : les acteurs de l'État (ministère, IRE, DPE, DCE, DSEE) n'ont
-- aucune vue d'ensemble des écoles qui utilisent EduGest. Ils reçoivent un
-- tableau de bord de CHIFFRES (effectifs, résultats, enseignants, absences et
-- abandons), chacun limité à son territoire.
--
-- Ce que cette migration garantit :
--  - un agent de l'État n'a PAS de ligne dans `comptes` : toutes les règles
--    d'accès des écoles passent par elle, il ne lit donc aucune table d'école
--    (ni élève, ni note, ni argent) ;
--  - il ne lit que `etat_chiffres`, des totaux déjà calculés, et seulement
--    par la fonction etat_tableau, qui applique son territoire ;
--  - une école n'y figure que si EduGest a activé son partage.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.
--
-- Suppose pg_cron et pg_net, activés par 20261219115708_surveillance_synchro.

-- ── Territoires ─────────────────────────────────────────────────────────────
-- En table et non dans le code : le découpage du pays vient de changer
-- (décrets du 20 août 2026, arrêté du 14 décembre 2026) et changera encore.
-- EduGest (superadmin) l'ajuste depuis son panneau.
--   region     → inspection régionale (IRE), et Conakry (zone spéciale)
--   prefecture → direction préfectorale (DPE)
--   commune    → direction communale (DCE), à Conakry
--   secteur    → délégation scolaire (DSEE) : sous-préfecture, commune, quartier
create table if not exists public.etat_territoires (
    id uuid primary key default gen_random_uuid(),
    parent_id uuid references public.etat_territoires (id) on delete restrict,
    type text not null check (type in ('region', 'prefecture', 'commune', 'secteur')),
    nom text not null check (char_length(btrim(nom)) between 2 and 80),
    created_at timestamptz not null default now(),
    check ((type = 'region') = (parent_id is null))
);
create unique index if not exists etat_territoires_nom_idx on public.etat_territoires
  (coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(btrim(nom)));
create index if not exists etat_territoires_parent_idx on public.etat_territoires (parent_id);

-- Agents de l'État. Le compte de connexion (auth.users) est créé par la
-- fonction Edge `etat`, sur demande du superadmin uniquement.
create table if not exists public.etat_agents (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null unique references auth.users (id) on delete cascade,
    login text not null unique check (login ~ '^[a-z0-9][a-z0-9._-]{2,39}$'),
    nom text not null check (char_length(btrim(nom)) between 2 and 120),
    fonction text not null default '' check (char_length(fonction) <= 120),
    niveau text not null check (niveau in ('ministere', 'ire', 'dpe', 'dce', 'dsee')),
    territoire_id uuid references public.etat_territoires (id) on delete restrict,
    actif boolean not null default true,
    premiere_co boolean not null default true,
    vu_le timestamptz,
    created_at timestamptz not null default now(),
    -- Le ministère voit le pays ; tout autre agent a un territoire. Sans cette
    -- contrainte, un agent sans territoire pourrait passer pour le ministère.
    check ((niveau = 'ministere') = (territoire_id is null))
);

-- Écoles rattachées à un territoire. `partage` : rien n'est montré à l'État
-- tant qu'EduGest ne l'a pas activé, avec l'accord de l'école.
create table if not exists public.etat_ecoles (
    ecole_id uuid primary key references public.ecoles (id) on delete cascade,
    territoire_id uuid not null references public.etat_territoires (id) on delete restrict,
    partage boolean not null default false,
    partage_le timestamptz,
    updated_at timestamptz not null default now()
);
create index if not exists etat_ecoles_territoire_idx on public.etat_ecoles (territoire_id);

-- Totaux d'une école pour une année scolaire (src/etat-chiffres.js), écrits
-- par la fonction Edge `etat`. Jamais un nom, un matricule ou un montant.
create table if not exists public.etat_chiffres (
    ecole_id uuid not null references public.ecoles (id) on delete cascade,
    annee text not null check (annee ~ '^\d{4}-\d{4}$'),
    donnees jsonb not null check (jsonb_typeof(donnees) = 'object'),
    calcule_le timestamptz not null default now(),
    primary key (ecole_id, annee)
);

-- Où appeler le calcul, et de quoi prouver que l'appel vient de la base.
create table if not exists public.etat_calcul (
    id boolean primary key default true check (id),
    adresse text,
    jeton uuid not null default gen_random_uuid()
);
insert into public.etat_calcul (id) values (true) on conflict (id) do nothing;

-- ── Cohérence ───────────────────────────────────────────────────────────────
-- Un territoire est rangé sous le bon niveau ; un type ne change pas une fois
-- posé (des agents et des écoles en dépendent).
create or replace function public.etat_territoire_verifier()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  parent text;
begin
  new.nom := regexp_replace(btrim(new.nom), '\s+', ' ', 'g');
  if tg_op = 'UPDATE' and new.type is distinct from old.type then
    raise exception 'Le type d''un territoire ne change pas : créez-en un autre.';
  end if;
  if new.type = 'region' then return new; end if;
  select t.type into parent from public.etat_territoires t where t.id = new.parent_id;
  if (new.type in ('prefecture', 'commune') and parent is distinct from 'region')
     or (new.type = 'secteur' and (parent is null or parent not in ('prefecture', 'commune'))) then
    raise exception 'Une préfecture ou une commune dépend d''une région ; un secteur, d''une préfecture ou d''une commune.';
  end if;
  return new;
end $$;

drop trigger if exists trg_etat_territoire_verifier on public.etat_territoires;
create trigger trg_etat_territoire_verifier before insert or update on public.etat_territoires
  for each row execute function public.etat_territoire_verifier();

-- Le niveau d'un agent correspond à son territoire : une DPE ne peut pas
-- recevoir une région entière par une erreur de saisie.
create or replace function public.etat_agent_verifier()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  attendu text := case new.niveau
    when 'ire' then 'region' when 'dpe' then 'prefecture'
    when 'dce' then 'commune' when 'dsee' then 'secteur' end;
  trouve text;
begin
  if new.niveau = 'ministere' then return new; end if;
  select t.type into trouve from public.etat_territoires t where t.id = new.territoire_id;
  if trouve is distinct from attendu then
    raise exception 'Ce territoire ne correspond pas au niveau de l''agent.';
  end if;
  return new;
end $$;

drop trigger if exists trg_etat_agent_verifier on public.etat_agents;
create trigger trg_etat_agent_verifier before insert or update of niveau, territoire_id on public.etat_agents
  for each row execute function public.etat_agent_verifier();

create or replace function public.etat_ecole_dater()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.partage and (tg_op = 'INSERT' or not old.partage) then new.partage_le := now(); end if;
  if not new.partage then new.partage_le := null; end if;
  return new;
end $$;

drop trigger if exists trg_etat_ecole_dater on public.etat_ecoles;
create trigger trg_etat_ecole_dater before insert or update on public.etat_ecoles
  for each row execute function public.etat_ecole_dater();

-- ── Accès ───────────────────────────────────────────────────────────────────
-- Tables : le superadmin seul. Un agent n'a AUCUNE règle sur ces tables, il
-- passe par les fonctions plus bas. Les agents et les chiffres ne s'écrivent
-- que par la fonction Edge (service_role).
alter table public.etat_territoires enable row level security;
alter table public.etat_agents enable row level security;
alter table public.etat_ecoles enable row level security;
alter table public.etat_chiffres enable row level security;
alter table public.etat_calcul enable row level security;

revoke all on table public.etat_territoires, public.etat_agents, public.etat_ecoles,
  public.etat_chiffres, public.etat_calcul from public, anon, authenticated;
grant select, insert, update, delete on table public.etat_territoires, public.etat_ecoles to authenticated;
grant select on table public.etat_agents, public.etat_chiffres to authenticated;
grant select, insert, update, delete on table public.etat_territoires, public.etat_agents,
  public.etat_ecoles, public.etat_chiffres to service_role;
grant select on table public.etat_calcul to service_role;

drop policy if exists etat_territoires_superadmin on public.etat_territoires;
create policy etat_territoires_superadmin on public.etat_territoires to authenticated
  using (public.is_superadmin()) with check (public.is_superadmin());
drop policy if exists etat_ecoles_superadmin on public.etat_ecoles;
create policy etat_ecoles_superadmin on public.etat_ecoles to authenticated
  using (public.is_superadmin()) with check (public.is_superadmin());
drop policy if exists etat_agents_superadmin on public.etat_agents;
create policy etat_agents_superadmin on public.etat_agents for select to authenticated
  using (public.is_superadmin());
drop policy if exists etat_chiffres_superadmin on public.etat_chiffres;
create policy etat_chiffres_superadmin on public.etat_chiffres for select to authenticated
  using (public.is_superadmin());

-- ── Ce que l'agent connecté peut appeler ────────────────────────────────────
-- Son identité et son territoire ; aucune ligne pour tout autre compte, et
-- pour un agent désactivé.
create or replace function public.etat_mon_acces()
returns table (id uuid, login text, nom text, fonction text, niveau text,
               territoire_id uuid, territoire text, premiere_co boolean)
language sql stable security definer set search_path = ''
as $$
  select a.id, a.login, a.nom, a.fonction, a.niveau, a.territoire_id, t.nom, a.premiere_co
    from public.etat_agents a
    left join public.etat_territoires t on t.id = a.territoire_id
   where a.user_id = auth.uid() and a.actif;
$$;

-- Le mot de passe temporaire a été remplacé.
create or replace function public.etat_mot_de_passe_change()
returns void
language sql volatile security definer set search_path = ''
as $$
  update public.etat_agents set premiere_co = false where user_id = auth.uid() and actif;
$$;

-- Le tableau de bord : les territoires de l'agent (et ceux qui les
-- contiennent, pour les nommer), ses écoles et leurs chiffres d'une année.
-- `p_annee` vide : celle du plus grand nombre d'écoles (à la rentrée, la
-- première école passée à la nouvelle année ne vide pas le tableau). Le code de l'école n'est jamais renvoyé :
-- il protège les QR de ses documents (src/reports/qr-crypto.js).
create or replace function public.etat_tableau(p_annee text default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  agent public.etat_agents;
  portee uuid[];
  visibles uuid[];
  les_annees text[];
  retenue text;
begin
  select * into agent from public.etat_agents a where a.user_id = auth.uid() and a.actif;
  if agent.id is null then
    raise exception 'Accès réservé aux agents de l''État.' using errcode = '42501';
  end if;

  with recursive sous as (
    select t.id from public.etat_territoires t
     where case when agent.niveau = 'ministere' then t.parent_id is null else t.id = agent.territoire_id end
    union all
    select t.id from public.etat_territoires t join sous s on t.parent_id = s.id
  )
  select coalesce(array_agg(s.id), '{}') into portee from sous s;

  select coalesce(array_agg(e.id), '{}') into visibles
    from public.etat_ecoles r
    join public.ecoles e on e.id = r.ecole_id
   where r.partage and r.territoire_id = any (portee)
     and e.actif is not false and e.supprime is not true;

  select coalesce(array_agg(distinct c.annee order by c.annee desc), '{}') into les_annees
    from public.etat_chiffres c where c.ecole_id = any (visibles);
  if p_annee = any (les_annees) then
    retenue := p_annee;
  else
    select c.annee into retenue from public.etat_chiffres c where c.ecole_id = any (visibles)
     group by c.annee order by count(*) desc, c.annee desc limit 1;
  end if;

  -- Dernière visite, au plus une écriture par heure.
  update public.etat_agents a set vu_le = now()
   where a.id = agent.id and (a.vu_le is null or a.vu_le < now() - interval '1 hour');

  return jsonb_build_object(
    'annee', retenue,
    'annees', to_jsonb(les_annees),
    'territoires', (
      with recursive vus as (
        select t.id, t.parent_id, t.type, t.nom from public.etat_territoires t where t.id = any (portee)
        union
        select t.id, t.parent_id, t.type, t.nom from public.etat_territoires t join vus v on t.id = v.parent_id
      )
      select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'parent', v.parent_id, 'type', v.type, 'nom', v.nom) order by v.nom), '[]')
        from vus v),
    'ecoles', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', e.id, 'nom', e.nom, 'territoire', r.territoire_id,
               'statut', case when e.extra ->> 'statutEtablissement' = 'public' then 'public' else 'prive' end,
               'chiffres', c.donnees, 'calculeLe', c.calcule_le) order by e.nom), '[]')
        from public.ecoles e
        join public.etat_ecoles r on r.ecole_id = e.id
        left join public.etat_chiffres c on c.ecole_id = e.id and c.annee = retenue
       where e.id = any (visibles))
  );
end $$;

revoke all on function public.etat_territoire_verifier() from public, anon, authenticated;
revoke all on function public.etat_agent_verifier() from public, anon, authenticated;
revoke all on function public.etat_ecole_dater() from public, anon, authenticated;
revoke all on function public.etat_mon_acces() from public, anon;
revoke all on function public.etat_mot_de_passe_change() from public, anon;
revoke all on function public.etat_tableau(text) from public, anon;
grant execute on function public.etat_mon_acces() to authenticated, service_role;
grant execute on function public.etat_mot_de_passe_change() to authenticated, service_role;
grant execute on function public.etat_tableau(text) to authenticated, service_role;

-- ── Calcul de la nuit ───────────────────────────────────────────────────────
-- Un appel PAR ÉCOLE : le temps de calcul d'une fonction Edge est compté, une
-- grande école ne doit pas priver les suivantes de leurs chiffres.
-- SANS EFFET tant que l'adresse n'est pas posée : seule la CI la pose, sur la
-- production.
create or replace function public.etat_calcul_appeler()
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r public.etat_calcul;
  ecole uuid;
  n integer := 0;
begin
  select * into r from public.etat_calcul where id;
  if r.adresse is null then return 0; end if;
  for ecole in
    select x.ecole_id from public.etat_ecoles x join public.ecoles e on e.id = x.ecole_id
     where x.partage and e.actif is not false and e.supprime is not true
  loop
    perform net.http_post(
      url := r.adresse,
      body := jsonb_build_object('action', 'calculer', 'ecoleId', ecole),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-etat-jeton', r.jeton::text),
      timeout_milliseconds := 120000
    );
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.etat_calcul_activer(p_fonction text)
returns void
language sql volatile security definer set search_path = ''
as $$
  update public.etat_calcul set adresse = nullif(p_fonction, '') where id;
$$;

revoke all on function public.etat_calcul_appeler() from public, anon, authenticated;
revoke all on function public.etat_calcul_activer(text) from public, anon, authenticated;
grant execute on function public.etat_calcul_appeler() to service_role;
grant execute on function public.etat_calcul_activer(text) to service_role;

-- 2 h UTC = 2 h à Conakry.
select cron.schedule('etat-chiffres', '0 2 * * *', 'select public.etat_calcul_appeler()');

-- ── Découpage du pays ───────────────────────────────────────────────────────
-- Relevé le 2026-12-19 : 9 régions, 44 préfectures et les 13 communes de
-- Conakry (Guinéenews des 21/08, 14/12 et 15/12/2026 ; recensement 2025 pour
-- Conakry). À vérifier sur le texte de l'arrêté : Dialakoro, donnée à la
-- région de Kankan en août puis à celle de Siguiri en décembre.
do $$
declare
  decoupage constant jsonb := '{
    "Beyla": ["Beyla", "Karala", "Kouankan", "Sinko"],
    "Boké": ["Boffa", "Boké", "Fria", "Gaoual", "Kamsar", "Koundara"],
    "Conakry": ["Dixinn", "Gbessia", "Kagbélen", "Kaloum", "Kassa", "Lambanyi", "Manéah", "Matam", "Matoto", "Ratoma", "Sanoyah", "Sonfonia", "Tombolia"],
    "Faranah": ["Dabola", "Dinguiraye", "Faranah", "Kissidougou"],
    "Kankan": ["Kankan", "Kérouané", "Kouroussa", "Mandiana", "Sabadou-Baranama", "Tokounou"],
    "Kindia": ["Coyah", "Dubréka", "Forécariah", "Kindia", "Télimélé"],
    "Labé": ["Koubia", "Labé", "Lélouma", "Mali", "Tougué"],
    "Mamou": ["Dalaba", "Mamou", "Pita", "Timbo"],
    "N''Zérékoré": ["Guéckédou", "Lola", "Macenta", "N''Zérékoré", "Yomou"],
    "Siguiri": ["Dialakoro", "Doko", "Kintinian", "Siguiri", "Siguirini"]
  }';
  r record;
  region uuid;
begin
  if exists (select 1 from public.etat_territoires) then return; end if;
  for r in select key, value from jsonb_each(decoupage) loop
    insert into public.etat_territoires (type, nom) values ('region', r.key) returning id into region;
    insert into public.etat_territoires (parent_id, type, nom)
      select region, case when r.key = 'Conakry' then 'commune' else 'prefecture' end, v
        from jsonb_array_elements_text(r.value) v;
  end loop;
end $$;
