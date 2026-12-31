-- 20261231150249_echelons_etat.sql
-- Pourquoi : jusqu'ici, EduGest (superadmin) faisait tout seul : ranger chaque
-- école sous son territoire, recueillir son accord, créer chaque agent de
-- l'État. Deux changements :
--  1. la direction d'une école choisit elle-même son territoire (jusqu'à sa
--     DSEE) et donne, ou retire, l'accord de partage ; l'accord est daté et
--     signé du nom de la direction ;
--  2. chaque niveau de l'État gère les comptes du niveau juste en dessous,
--     dans son territoire : le ministère les IRE, une IRE ses DPE et DCE, une
--     DPE ou une DCE ses DSEE. Une DPE ou une DCE ajoute aussi ses DSEE au
--     découpage.
--
-- Ce qui ne change pas : un agent n'a toujours AUCUNE ligne dans `comptes` et
-- ne lit aucune table ; il passe par des fonctions qui appliquent son
-- territoire. Les comptes eux-mêmes ne se créent que par la fonction Edge
-- `etat`, qui demande ici à la base si l'agent a le droit (etat_droit_sur).
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.

-- ── Colonnes ────────────────────────────────────────────────────────────────
-- Accord de l'école : quand, et par qui (nom du compte de la direction).
-- Vides quand c'est EduGest qui a activé le partage, ou quand il est arrêté.
alter table public.etat_ecoles add column if not exists accord_le timestamptz;
alter table public.etat_ecoles add column if not exists accord_par text
  check (accord_par is null or char_length(accord_par) <= 160);

-- Partage arrêté, par l'école ou par EduGest : l'accord ne vaut plus.
create or replace function public.etat_ecole_dater()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.partage and (tg_op = 'INSERT' or not old.partage) then new.partage_le := now(); end if;
  if not new.partage then
    new.partage_le := null;
    new.accord_le := null;
    new.accord_par := null;
  end if;
  return new;
end $$;

-- Agent qui a créé ce compte ; vide : EduGest.
alter table public.etat_agents add column if not exists cree_par uuid
  references public.etat_agents (id) on delete set null;

-- ── Direction de l'école ────────────────────────────────────────────────────
-- L'école de la direction connectée, ou null : tout autre compte (enseignant,
-- comptable, parent, agent de l'État, superadmin) et l'espace d'un enseignant
-- seul, qui n'est pas une école.
create or replace function public.etat_ecole_de_la_direction()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select c.ecole_id
    from public.comptes c
    join public.ecoles e on e.id = c.ecole_id
   where c.user_id = auth.uid() and c.role = 'direction'
     and e.actif is not false and e.supprime is not true
     and e.type_espace is distinct from 'enseignant'
   limit 1;
$$;

-- Le découpage du pays (des noms de lieux, rien d'autre) et ce que l'école a
-- déclaré.
create or replace function public.etat_ecole_lire()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  ecole uuid := public.etat_ecole_de_la_direction();
begin
  if ecole is null then
    raise exception 'Réservé à la direction de l''école.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'territoires', (
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'parent', t.parent_id, 'type', t.type, 'nom', t.nom) order by t.nom), '[]')
        from public.etat_territoires t),
    'ecole', (
      select jsonb_build_object('territoire', r.territoire_id, 'partage', r.partage, 'partageLe', r.partage_le,
                                'accordLe', r.accord_le, 'accordPar', r.accord_par)
        from public.etat_ecoles r where r.ecole_id = ecole)
  );
end $$;

-- La direction range son école et donne (ou retire) l'accord de partage.
-- Un premier accord lance le calcul des chiffres de l'école tout de suite,
-- comme le fait EduGest, au lieu d'attendre la nuit.
create or replace function public.etat_ecole_declarer(p_territoire uuid, p_partage boolean)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  ecole uuid := public.etat_ecole_de_la_direction();
  avant boolean;
  qui text;
  calcul public.etat_calcul;
begin
  if ecole is null then
    raise exception 'Réservé à la direction de l''école.' using errcode = '42501';
  end if;
  if p_partage is null or p_territoire is null
     or not exists (select 1 from public.etat_territoires t where t.id = p_territoire) then
    raise exception 'Choisissez le territoire de l''école.' using errcode = '22023';
  end if;

  select r.partage into avant from public.etat_ecoles r where r.ecole_id = ecole;
  select left(coalesce(nullif(btrim(c.nom), ''), c.login), 160) into qui
    from public.comptes c where c.user_id = auth.uid() and c.ecole_id = ecole limit 1;

  insert into public.etat_ecoles as r (ecole_id, territoire_id, partage, accord_le, accord_par)
  values (ecole, p_territoire, p_partage, case when p_partage then now() end, case when p_partage then qui end)
  on conflict (ecole_id) do update set
    territoire_id = excluded.territoire_id,
    partage = excluded.partage,
    -- Déjà partagée avec l'accord de la direction : l'accord d'origine reste.
    accord_le = case when not excluded.partage then null
                     when r.partage and r.accord_le is not null then r.accord_le else now() end,
    accord_par = case when not excluded.partage then null
                      when r.partage and r.accord_le is not null then r.accord_par else qui end;

  if p_partage and avant is not true then
    select * into calcul from public.etat_calcul where id;
    if calcul.adresse is not null then
      perform net.http_post(
        url := calcul.adresse,
        body := jsonb_build_object('action', 'calculer', 'ecoleId', ecole),
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-etat-jeton', calcul.jeton::text),
        timeout_milliseconds := 120000
      );
    end if;
  end if;

  return (select jsonb_build_object('territoire', r.territoire_id, 'partage', r.partage, 'partageLe', r.partage_le,
                                    'accordLe', r.accord_le, 'accordPar', r.accord_par)
            from public.etat_ecoles r where r.ecole_id = ecole);
end $$;

-- ── Chaque niveau gère celui d'en dessous ───────────────────────────────────
-- Le gestionnaire (un agent actif, qui a déjà remplacé son mot de passe
-- temporaire) peut-il gérer un agent de ce niveau, sur ce territoire ?
--   ministère      → IRE  (une région)
--   IRE            → DPE  (une préfecture de sa région), DCE (une commune de sa région)
--   DPE ou DCE     → DSEE (un secteur de sa préfecture ou de sa commune)
-- Repris dans src/session-etat.js (NIVEAUX_GERES ; garde : tests/etat-regles.test.js).
create or replace function public.etat_droit_sur(p_gestionnaire uuid, p_niveau text, p_territoire uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case g.niveau
             when 'ministere' then p_niveau = 'ire' and t.parent_id is null
             when 'ire' then p_niveau in ('dpe', 'dce') and t.parent_id = g.territoire_id
             when 'dpe' then p_niveau = 'dsee' and t.parent_id = g.territoire_id
             when 'dce' then p_niveau = 'dsee' and t.parent_id = g.territoire_id
             else false end
           and t.type = case p_niveau when 'ire' then 'region' when 'dpe' then 'prefecture'
                                      when 'dce' then 'commune' when 'dsee' then 'secteur' end
      from public.etat_agents g
      join public.etat_territoires t on t.id = p_territoire
     where g.id = p_gestionnaire and g.actif and not g.premiere_co
  ), false);
$$;

-- L'agent connecté, actif ; erreur sinon.
create or replace function public.etat_agent_connecte()
returns public.etat_agents
language plpgsql stable security definer set search_path = ''
as $$
declare
  moi public.etat_agents;
begin
  select * into moi from public.etat_agents a where a.user_id = auth.uid() and a.actif;
  if moi.id is null then
    raise exception 'Accès réservé aux agents de l''État.' using errcode = '42501';
  end if;
  return moi;
end $$;

-- Ce que l'agent connecté gère : les niveaux qu'il peut créer, les
-- territoires juste sous le sien, et les agents qu'il gère.
create or replace function public.etat_mes_agents()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  moi public.etat_agents := public.etat_agent_connecte();
begin
  return jsonb_build_object(
    'niveaux', to_jsonb(case moi.niveau when 'ministere' then array['ire']
                                        when 'ire' then array['dpe', 'dce']
                                        when 'dpe' then array['dsee']
                                        when 'dce' then array['dsee']
                                        else array[]::text[] end),
    'territoires', (
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'parent', t.parent_id, 'type', t.type, 'nom', t.nom) order by t.nom), '[]')
        from public.etat_territoires t
       where moi.niveau <> 'dsee'
         and case when moi.niveau = 'ministere' then t.parent_id is null else t.parent_id = moi.territoire_id end),
    'agents', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', a.id, 'login', a.login, 'nom', a.nom, 'fonction', a.fonction, 'niveau', a.niveau,
               'territoireId', a.territoire_id, 'actif', a.actif, 'premiereCo', a.premiere_co, 'vuLe', a.vu_le)
             order by a.nom), '[]')
        from public.etat_agents a
       where a.id <> moi.id and public.etat_droit_sur(moi.id, a.niveau, a.territoire_id))
  );
end $$;

-- Une DPE ou une DCE ajoute, renomme ou retire les DSEE (secteurs) de son
-- territoire. Un secteur qui a encore des écoles ou des agents ne se retire
-- pas (clé étrangère, 23503).
create or replace function public.etat_mon_territoire_de_secteurs()
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  moi public.etat_agents := public.etat_agent_connecte();
begin
  if moi.niveau not in ('dpe', 'dce') or moi.premiere_co then
    raise exception 'Seule une DPE ou une DCE gère ses DSEE.' using errcode = '42501';
  end if;
  return moi.territoire_id;
end $$;

create or replace function public.etat_secteur_ajouter(p_nom text)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  parent uuid := public.etat_mon_territoire_de_secteurs();
  nouveau uuid;
begin
  insert into public.etat_territoires (parent_id, type, nom) values (parent, 'secteur', p_nom) returning id into nouveau;
  return nouveau;
end $$;

create or replace function public.etat_secteur_renommer(p_id uuid, p_nom text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  parent uuid := public.etat_mon_territoire_de_secteurs();
begin
  update public.etat_territoires set nom = p_nom where id = p_id and type = 'secteur' and parent_id = parent;
  if not found then raise exception 'DSEE introuvable dans votre territoire.' using errcode = '42501'; end if;
end $$;

create or replace function public.etat_secteur_supprimer(p_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  parent uuid := public.etat_mon_territoire_de_secteurs();
begin
  delete from public.etat_territoires where id = p_id and type = 'secteur' and parent_id = parent;
  if not found then raise exception 'DSEE introuvable dans votre territoire.' using errcode = '42501'; end if;
end $$;

-- ── Droits d'appel ──────────────────────────────────────────────────────────
revoke all on function public.etat_ecole_dater() from public, anon, authenticated;
revoke all on function public.etat_ecole_de_la_direction() from public, anon, authenticated;
revoke all on function public.etat_ecole_lire() from public, anon;
revoke all on function public.etat_ecole_declarer(uuid, boolean) from public, anon;
revoke all on function public.etat_droit_sur(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.etat_agent_connecte() from public, anon, authenticated;
revoke all on function public.etat_mes_agents() from public, anon;
revoke all on function public.etat_mon_territoire_de_secteurs() from public, anon, authenticated;
revoke all on function public.etat_secteur_ajouter(text) from public, anon;
revoke all on function public.etat_secteur_renommer(uuid, text) from public, anon;
revoke all on function public.etat_secteur_supprimer(uuid) from public, anon;

grant execute on function public.etat_ecole_lire() to authenticated;
grant execute on function public.etat_ecole_declarer(uuid, boolean) to authenticated;
-- La fonction Edge `etat` (service_role) demande à la base si un agent a le droit.
grant execute on function public.etat_droit_sur(uuid, text, uuid) to service_role;
grant execute on function public.etat_mes_agents() to authenticated;
grant execute on function public.etat_secteur_ajouter(text) to authenticated;
grant execute on function public.etat_secteur_renommer(uuid, text) to authenticated;
grant execute on function public.etat_secteur_supprimer(uuid) to authenticated;
