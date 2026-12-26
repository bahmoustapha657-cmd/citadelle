-- 20261226134916_propositions_emploi_du_temps.sql
-- Pourquoi (demande du 2026-12-26) : à la maternelle et au primaire, le
-- directeur saisit seul l'emploi du temps de toutes les classes. Désormais le
-- titulaire PROPOSE celui de sa classe depuis son portail, et le directeur
-- valide, corrige ou renvoie. Le collège et le lycée en sont exclus : la paie
-- y dépend de l'emploi du temps.
--
-- Une proposition vit À PART (table emplois_propositions). Le maître n'écrit
-- jamais dans `emplois` : cette table dit aussi quelles classes un enseignant
-- peut ouvrir (perimetre-enseignant.js → enseignant_classes) et ce que lisent
-- les parents. Rien ne change donc avant la validation.
--
-- Ce que la base garantit :
--  - seul le titulaire de la classe propose (fiche désignée sur la classe,
--    sinon « Classe titulaire » de sa fiche, sinon « Enseignant principal »
--    saisi en texte : mêmes règles que ficheDuTitulaire, edt-titulaire.js) ;
--  - maternelle et primaire seulement ;
--  - une proposition ne nomme aucun enseignant et ne se chevauche pas ;
--  - une seule proposition en attente par classe : un nouvel envoi la remplace
--    (sa version augmente, et une validation faite sur l'ancienne est refusée) ;
--  - valider remplace les créneaux d'un seul bloc : tout passe, ou rien.
--
-- Pas de changement des règles PowerSync : les propositions se lisent et
-- s'écrivent sur le serveur (il faut du réseau pour envoyer et pour valider).
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.

create table if not exists public.emplois_propositions (
    id uuid primary key default gen_random_uuid(),
    ecole_id uuid not null references public.ecoles(id) on delete cascade,
    section public.section_scolaire not null check (section::text in ('prescolaire', 'primaire')),
    classe text not null,
    annee text not null default '',
    -- Le compte peut disparaître (départ) : la proposition reste, signée.
    compte_id uuid references public.comptes(id) on delete set null,
    auteur_nom text not null default '',
    -- [{ jour, heureDebut, heureFin, type, matiere, salle }]
    creneaux jsonb not null default '[]'::jsonb check (jsonb_typeof(creneaux) = 'array'),
    message text not null default '' check (char_length(message) <= 500),
    version integer not null default 1,
    statut text not null default 'envoyee'
        check (statut in ('envoyee', 'validee', 'renvoyee', 'retiree')),
    -- Validée avec des changements du directeur : le maître en est averti.
    corrigee boolean not null default false,
    motif text check (motif is null or char_length(motif) <= 500),
    decide_par text,
    decide_le timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create unique index if not exists emplois_propositions_une_en_attente
  on public.emplois_propositions (ecole_id, section, classe) where statut = 'envoyee';
create index if not exists emplois_propositions_ecole_idx
  on public.emplois_propositions (ecole_id, section, created_at desc);
create index if not exists emplois_propositions_compte_idx
  on public.emplois_propositions (compte_id, created_at desc);

drop trigger if exists trg_updated_at on public.emplois_propositions;
create trigger trg_updated_at before update on public.emplois_propositions
  for each row execute function public.set_updated_at();

-- École en lecture seule (abonnement expiré, hors service) : rien ne s'écrit.
drop trigger if exists trg_garde_ecriture_ecole on public.emplois_propositions;
create trigger trg_garde_ecriture_ecole before insert or delete or update on public.emplois_propositions
  for each statement execute function public.garde_ecriture_ecole();

-- Lecture : qui lit la section, et l'auteur. Écriture : par les fonctions
-- ci-dessous seulement.
alter table public.emplois_propositions enable row level security;
revoke all on table public.emplois_propositions from anon;
revoke insert, update, delete, truncate on table public.emplois_propositions from authenticated;

drop policy if exists emplois_propositions_select on public.emplois_propositions;
create policy emplois_propositions_select on public.emplois_propositions
  for select to authenticated
  using (ecole_id = public.auth_ecole_id()
    and (public.has_module_read(public.section_module(section)) or compte_id = public.my_compte_id()));

drop policy if exists emplois_propositions_superadmin on public.emplois_propositions;
create policy emplois_propositions_superadmin on public.emplois_propositions
  to authenticated
  using (public.is_superadmin())
  with check (public.is_superadmin());

-- ── Qui tient quelle classe ────────────────────────────────────────────────
-- Comptes enseignants actifs qui tiennent une classe de maternelle ou de
-- primaire. Interne : appelée par les fonctions ci-dessous seulement.
create or replace function public.edt_comptes_titulaires(p_ecole uuid)
returns table (section public.section_scolaire, classe text, compte_id uuid)
  language sql stable security definer set search_path = public as $$
  with fiches as (
    select e.id, e.section, nom_paie_normalise(concat_ws(' ', e.prenom, e.nom)) as nom,
           eleve_cle_texte(coalesce(nullif(btrim(e.extra ->> 'classeTitle'), ''), e.classe_title)) as titre
    from enseignants e where e.ecole_id = p_ecole
  ),
  cl as (
    select c.section, c.nom as classe, eleve_cle_texte(c.nom) as cle, f.id as designee,
           nom_paie_normalise(c.enseignant) as principal
    from classes c left join fiches f on f.id = c.enseignant_id
    where c.ecole_id = p_ecole and c.section::text in ('prescolaire', 'primaire')
  ),
  tenants as (
    -- Désignée sur la classe : c'est elle, et elle seule.
    select cl.section, cl.classe, f.id as fiche, f.nom from cl join fiches f on f.id = cl.designee
    union all
    select cl.section, cl.classe, f.id, f.nom
    from cl join fiches f on f.section = cl.section and f.titre = cl.cle
    where cl.designee is null and cl.cle <> ''
    union all
    select cl.section, cl.classe, null, cl.principal from cl
    where cl.designee is null and cl.principal <> ''
      and not exists (select 1 from fiches f where f.section = cl.section and f.titre = cl.cle)
  )
  select distinct t.section, t.classe, c.id
  from tenants t
  join comptes c on c.ecole_id = p_ecole and c.role = 'enseignant' and coalesce(c.statut, 'Actif') = 'Actif'
   and (c.enseignant_id = t.fiche
        -- Compte sans fiche (ou dont la fiche n'existe plus) : par son nom.
        or (t.nom <> '' and t.nom in (nom_paie_normalise(c.enseignant_nom), nom_paie_normalise(c.nom))
            and (t.fiche is null or not exists (select 1 from fiches f where f.id = c.enseignant_id))));
$$;

-- Classes de la section dont le titulaire a un compte : les autres restent à
-- la main du directeur. Pour qui lit la section.
create or replace function public.edt_classes_avec_compte(p_section text) returns setof text
  language sql stable security definer set search_path = public as $$
  select distinct t.classe from edt_comptes_titulaires(auth_ecole_id()) t
  where t.section::text = p_section and has_module_read(section_module(t.section));
$$;

-- ── Créneaux : forme vérifiée ──────────────────────────────────────────────
-- Rend les créneaux avec les seuls champs connus, triés ; refuse un jour, un
-- horaire ou une matière illisible, et deux créneaux qui se chevauchent.
create or replace function public.edt_creneaux_verifies(p_creneaux jsonb) returns jsonb
  language plpgsql immutable set search_path = public as $$
declare
  jours constant text[] := array['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  c jsonb;
  avant jsonb;
  propres jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_creneaux) is distinct from 'array' or jsonb_array_length(p_creneaux) = 0 then
    raise exception 'L''emploi du temps est vide.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_creneaux) > 150 then
    raise exception 'Trop de créneaux.' using errcode = '22023';
  end if;
  for c in select x from jsonb_array_elements(p_creneaux) x
           order by array_position(jours, x ->> 'jour'), x ->> 'heureDebut' loop
    if array_position(jours, c ->> 'jour') is null
       or coalesce(c ->> 'heureDebut', '') !~ '^([01]\d|2[0-3]):[0-5]\d$'
       or coalesce(c ->> 'heureFin', '') !~ '^([01]\d|2[0-3]):[0-5]\d$'
       or c ->> 'heureFin' <= c ->> 'heureDebut' then
      raise exception 'Jour ou horaire invalide (% % – %).', coalesce(c ->> 'jour', '?'),
        coalesce(c ->> 'heureDebut', '?'), coalesce(c ->> 'heureFin', '?') using errcode = '22023';
    end if;
    if coalesce(c ->> 'type', 'cours') not in ('cours', 'revision', 'recreation')
       or btrim(coalesce(c ->> 'matiere', '')) = '' or char_length(c ->> 'matiere') > 120
       or char_length(coalesce(c ->> 'salle', '')) > 60 or char_length(coalesce(c ->> 'enseignant', '')) > 160 then
      raise exception 'Matière à préciser le % à %.', c ->> 'jour', c ->> 'heureDebut' using errcode = '22023';
    end if;
    if avant ->> 'jour' = c ->> 'jour' and c ->> 'heureDebut' < avant ->> 'heureFin' then
      raise exception 'Deux créneaux se chevauchent le % à %.', c ->> 'jour', c ->> 'heureDebut' using errcode = '22023';
    end if;
    avant := c;
    propres := propres || jsonb_build_array(jsonb_build_object(
      'jour', c ->> 'jour', 'heureDebut', c ->> 'heureDebut', 'heureFin', c ->> 'heureFin',
      'type', coalesce(c ->> 'type', 'cours'), 'matiere', btrim(c ->> 'matiere'),
      'salle', btrim(coalesce(c ->> 'salle', '')), 'enseignant', btrim(coalesce(c ->> 'enseignant', ''))));
  end loop;
  return propres;
end $$;

create or replace function public.edt_creneaux_sans_enseignant(p_creneaux jsonb) returns jsonb
  language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(x.c - 'enseignant' order by x.n), '[]'::jsonb)
  from jsonb_array_elements(p_creneaux) with ordinality as x(c, n);
$$;

create or replace function public.edt_journal(p_ecole uuid, p_action text, p_auteur text, p_details text) returns void
  language sql security definer set search_path = public as $$
  insert into historique (ecole_id, extra) values (p_ecole, jsonb_build_object(
    'action', p_action, 'auteur', p_auteur, 'details', p_details,
    'date', floor(extract(epoch from clock_timestamp()) * 1000)::bigint));
$$;

-- ── Le maître ──────────────────────────────────────────────────────────────
create or replace function public.edt_proposition_envoyer(
    p_section text, p_classe text, p_creneaux jsonb, p_message text default '')
returns uuid
  language plpgsql security definer set search_path = public as $$
declare
  c comptes;
  v_classe classes;
  v_creneaux jsonb;
  v_auteur text;
  v_annee text;
  v_id uuid;
begin
  select * into c from comptes where id = my_compte_id();
  select cl.* into v_classe from classes cl
  join edt_comptes_titulaires(c.ecole_id) t on t.section = cl.section and t.classe = cl.nom
  where cl.ecole_id = c.ecole_id and t.compte_id = c.id
    and cl.section::text = p_section and cl.nom = p_classe
  limit 1;
  if v_classe.id is null or c.ecole_id is distinct from auth_ecole_id() then
    raise exception 'Seul le titulaire de la classe peut proposer son emploi du temps.' using errcode = '42501';
  end if;
  v_creneaux := edt_creneaux_sans_enseignant(edt_creneaux_verifies(p_creneaux));
  if (select count(*) from emplois_propositions
      where compte_id = c.id and created_at > now() - interval '24 hours') >= 30 then
    raise exception 'Trop d''envois aujourd''hui : réessayez demain.' using errcode = 'P0001';
  end if;
  v_auteur := coalesce(nullif(btrim(c.enseignant_nom), ''), nullif(btrim(c.nom), ''), c.login);
  select coalesce(e.extra ->> 'anneeScolaire', '') into v_annee from ecoles e where e.id = c.ecole_id;
  insert into emplois_propositions (ecole_id, section, classe, annee, compte_id, auteur_nom, creneaux, message)
  values (c.ecole_id, v_classe.section, v_classe.nom, v_annee, c.id, v_auteur, v_creneaux,
          left(btrim(coalesce(p_message, '')), 500))
  on conflict (ecole_id, section, classe) where statut = 'envoyee'
  do update set creneaux = excluded.creneaux, message = excluded.message, compte_id = excluded.compte_id,
                auteur_nom = excluded.auteur_nom, annee = excluded.annee,
                version = emplois_propositions.version + 1
  returning id into v_id;
  perform edt_journal(c.ecole_id, 'Emploi du temps proposé', v_auteur,
    format('%s — %s créneaux, à valider', v_classe.nom, jsonb_array_length(v_creneaux)));
  return v_id;
end $$;

-- Le maître reprend son envoi tant que le directeur n'a pas décidé.
create or replace function public.edt_proposition_retirer(p_id uuid) returns void
  language plpgsql security definer set search_path = public as $$
begin
  update emplois_propositions set statut = 'retiree'
  where id = p_id and compte_id = my_compte_id() and ecole_id = auth_ecole_id() and statut = 'envoyee';
  if not found then
    raise exception 'Proposition introuvable ou déjà traitée.' using errcode = 'P0002';
  end if;
end $$;

-- ── Le directeur ───────────────────────────────────────────────────────────
-- Proposition en attente que le compte connecté peut trancher (même droit que
-- la saisie de l'emploi du temps, policy emplois_write), verrouillée.
create or replace function public.edt_proposition_a_trancher(p_id uuid, p_version integer)
returns public.emplois_propositions
  language plpgsql security definer set search_path = public as $$
declare
  p emplois_propositions;
begin
  select * into p from emplois_propositions where id = p_id for update;
  if p.id is null or p.ecole_id is distinct from auth_ecole_id()
     or not has_module_write(section_module(p.section)) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if p.statut <> 'envoyee' then
    raise exception 'Proposition déjà traitée ou retirée : actualisez la liste.' using errcode = 'P0001';
  end if;
  if p.version is distinct from p_version then
    raise exception 'L''enseignant a envoyé une nouvelle version : actualisez la liste avant de décider.' using errcode = 'P0001';
  end if;
  return p;
end $$;

-- Valide : les créneaux `p_remplacer` de la classe (ceux que tenait le
-- titulaire, récréations comprises) cèdent la place à `p_creneaux` (la
-- proposition, corrigée ou non par le directeur). Les heures des intervenants
-- restent ; si un créneau en recouvre une, rien n'est écrit.
create or replace function public.edt_proposition_valider(
    p_id uuid, p_version integer, p_creneaux jsonb, p_remplacer uuid[] default '{}')
returns void
  language plpgsql security definer set search_path = public as $$
declare
  p emplois_propositions;
  v_creneaux jsonb;
  v_conflit text;
  v_corrigee boolean;
  v_qui text;
begin
  p := edt_proposition_a_trancher(p_id, p_version);
  v_creneaux := edt_creneaux_verifies(p_creneaux);
  delete from emplois
  where id = any (coalesce(p_remplacer, '{}')) and ecole_id = p.ecole_id
    and section = p.section and classe = p.classe;
  select format('%s à %s (%s)', e.jour, left(e.heure_debut, 5), coalesce(e.matiere, '?')) into v_conflit
  from emplois e
  join jsonb_array_elements(v_creneaux) c on c ->> 'jour' = e.jour
   and c ->> 'heureDebut' < left(e.heure_fin, 5) and left(e.heure_debut, 5) < c ->> 'heureFin'
  where e.ecole_id = p.ecole_id and e.section = p.section and e.classe = p.classe
  order by e.jour, e.heure_debut
  limit 1;
  if v_conflit is not null then
    raise exception 'Un créneau recouvre une heure déjà placée : %.', v_conflit using errcode = 'P0001';
  end if;
  insert into emplois (ecole_id, section, classe, jour, heure_debut, heure_fin, matiere, enseignant, salle, extra)
  select p.ecole_id, p.section, p.classe, c ->> 'jour', c ->> 'heureDebut', c ->> 'heureFin', c ->> 'matiere',
         case when c ->> 'type' = 'recreation' then '' else c ->> 'enseignant' end, c ->> 'salle',
         jsonb_build_object('type', c ->> 'type')
  from jsonb_array_elements(v_creneaux) c;
  v_corrigee := edt_creneaux_sans_enseignant(v_creneaux) is distinct from p.creneaux;
  select coalesce(nullif(btrim(x.nom), ''), x.login) into v_qui from comptes x where x.id = my_compte_id();
  update emplois_propositions
     set statut = 'validee', corrigee = v_corrigee, decide_par = v_qui, decide_le = now()
   where id = p.id;
  perform edt_journal(p.ecole_id, 'Emploi du temps validé', v_qui,
    format('%s — proposé par %s%s', p.classe, p.auteur_nom, case when v_corrigee then ', corrigé' else '' end));
end $$;

create or replace function public.edt_proposition_renvoyer(p_id uuid, p_version integer, p_motif text) returns void
  language plpgsql security definer set search_path = public as $$
declare
  p emplois_propositions;
  v_motif text := left(btrim(coalesce(p_motif, '')), 500);
  v_qui text;
begin
  p := edt_proposition_a_trancher(p_id, p_version);
  if v_motif = '' then
    raise exception 'Dites à l''enseignant ce qu''il doit revoir.' using errcode = '22023';
  end if;
  select coalesce(nullif(btrim(x.nom), ''), x.login) into v_qui from comptes x where x.id = my_compte_id();
  update emplois_propositions
     set statut = 'renvoyee', motif = v_motif, decide_par = v_qui, decide_le = now()
   where id = p.id;
  perform edt_journal(p.ecole_id, 'Emploi du temps renvoyé', v_qui,
    format('%s — %s : %s', p.classe, p.auteur_nom, v_motif));
end $$;

-- ── Notifications ──────────────────────────────────────────────────────────
-- À l'envoi (l'auteur appelle) : qui tient la section, chef de section ou
-- poste qui l'écrit ; à défaut, l'administration et la Direction. À la
-- décision (le directeur appelle) : l'auteur. Comptes actifs, sauf l'appelant.
create or replace function public.edt_proposition_destinataires(p_id uuid) returns setof uuid
  language sql stable security definer set search_path = public as $$
  with p as (
    select x.* from emplois_propositions x where x.id = p_id and x.ecole_id = auth_ecole_id()
  ),
  actifs as (
    select c.id, c.user_id, c.role::text as role, c.poste_id, po.actif, po.permissions, p.section
    from p join comptes c on c.ecole_id = p.ecole_id
    left join postes po on po.id = c.poste_id
    where c.user_id is not null and coalesce(c.statut, 'Actif') = 'Actif' and c.user_id is distinct from auth.uid()
  ),
  chefs as (
    select a.user_id from actifs a
    where (a.poste_id is null and a.role = 'primaire')
       or (a.poste_id is not null and a.actif and a.role not in ('direction', 'admin', 'enseignant', 'parent')
           and a.permissions ->> section_module(a.section) = 'ecriture')
  )
  select user_id from chefs where exists (select 1 from p where p.compte_id = my_compte_id())
  union
  select a.user_id from actifs a
  where a.role in ('direction', 'admin') and not exists (select 1 from chefs)
    and exists (select 1 from p where p.compte_id = my_compte_id())
  union
  select a.user_id from actifs a join p on p.compte_id = a.id
  where has_module_write(section_module(p.section));
$$;

-- Jamais à PUBLIC (piège EXECUTE des SECURITY DEFINER). Les fonctions
-- internes ne s'appellent pas depuis l'application.
revoke all on function public.edt_comptes_titulaires(uuid) from public, anon, authenticated;
revoke all on function public.edt_creneaux_verifies(jsonb) from public, anon, authenticated;
revoke all on function public.edt_creneaux_sans_enseignant(jsonb) from public, anon, authenticated;
revoke all on function public.edt_journal(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.edt_proposition_a_trancher(uuid, integer) from public, anon, authenticated;
revoke all on function public.edt_classes_avec_compte(text) from public, anon;
revoke all on function public.edt_proposition_envoyer(text, text, jsonb, text) from public, anon;
revoke all on function public.edt_proposition_retirer(uuid) from public, anon;
revoke all on function public.edt_proposition_valider(uuid, integer, jsonb, uuid[]) from public, anon;
revoke all on function public.edt_proposition_renvoyer(uuid, integer, text) from public, anon;
revoke all on function public.edt_proposition_destinataires(uuid) from public, anon;
grant execute on function public.edt_classes_avec_compte(text) to authenticated, service_role;
grant execute on function public.edt_proposition_envoyer(text, text, jsonb, text) to authenticated, service_role;
grant execute on function public.edt_proposition_retirer(uuid) to authenticated, service_role;
grant execute on function public.edt_proposition_valider(uuid, integer, jsonb, uuid[]) to authenticated, service_role;
grant execute on function public.edt_proposition_renvoyer(uuid, integer, text) to authenticated, service_role;
grant execute on function public.edt_proposition_destinataires(uuid) to authenticated, service_role;
