-- 20261229135510_services_balayage_partages.sql
-- Pourquoi (demande du 2026-12-29) : les documents de classe s'impriment le
-- plus souvent dans le bureau du chef de section. La liste nominative et le
-- tableau des âges se calculent partout pareil ; les équipes de balayage, elles,
-- n'étaient gardées que sur le téléphone de l'enseignant. Elles vivent
-- désormais ici : le maître et le bureau voient et impriment les mêmes.
-- Au collège et au lycée, trop de professeurs passent dans une même classe :
-- ces documents y sont réservés au bureau du chef de section.
--
-- Ce que la base garantit :
--  - lecture : qui lit la section et, à la maternelle et au primaire, les
--    enseignants de la classe. Ni les parents, ni les professeurs du
--    secondaire, ni les enseignants des autres classes : on y lit qui est
--    dispensé de balayage ;
--  - écriture : qui écrit la section, et ces mêmes enseignants, par la
--    fonction ci-dessous seulement ;
--  - seuls des identifiants d'élèves sont gardés, jamais de noms ;
--  - un appareil resté hors ligne n'écrase pas des équipes plus récentes
--    (numéro de version).
--
-- Pas de changement des règles PowerSync : l'appareil garde sa propre copie
-- pour travailler sans réseau, et la partage quand il revient.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.

create table if not exists public.services_balayage (
    id uuid primary key default gen_random_uuid(),
    ecole_id uuid not null references public.ecoles(id) on delete cascade,
    section public.section_scolaire not null,
    classe text not null check (btrim(classe) <> '' and char_length(classe) <= 120),
    annee text not null default '' check (char_length(annee) <= 20),
    -- Les équipes 0, 1, 2… suivent les jours de classe, semaine après semaine.
    semaines smallint not null default 1 check (semaines between 1 and 4),
    jours jsonb not null default '[]'::jsonb check (jsonb_typeof(jours) = 'array'),
    -- { "<id de l'élève>": n° d'équipe, ou "dispense" }
    affectations jsonb not null default '{}'::jsonb check (jsonb_typeof(affectations) = 'object'),
    version integer not null default 1,
    modifie_par text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (ecole_id, section, classe, annee)
);

drop trigger if exists trg_updated_at on public.services_balayage;
create trigger trg_updated_at before update on public.services_balayage
  for each row execute function public.set_updated_at();

-- École en lecture seule (abonnement expiré, hors service) : rien ne s'écrit.
drop trigger if exists trg_garde_ecriture_ecole on public.services_balayage;
create trigger trg_garde_ecriture_ecole before insert or delete or update on public.services_balayage
  for each statement execute function public.garde_ecriture_ecole();

-- Le compte connecté tient-il cette classe de maternelle ou de primaire ? Faux
-- au secondaire, même pour un professeur de la classe.
create or replace function public.maitre_de_classe(p_section public.section_scolaire, p_classe text) returns boolean
  language sql stable security definer set search_path = public as $$
  select p_section::text in ('prescolaire', 'primaire') and exists (
    select 1 from enseignant_classes ec
    where ec.compte_id = my_compte_id() and ec.ecole_id = auth_ecole_id()
      and ec.section = p_section and ec.classe = p_classe
  );
$$;

alter table public.services_balayage enable row level security;
revoke all on table public.services_balayage from anon;
revoke insert, update, delete, truncate on table public.services_balayage from authenticated;

drop policy if exists services_balayage_select on public.services_balayage;
create policy services_balayage_select on public.services_balayage
  for select to authenticated
  using (ecole_id = public.auth_ecole_id()
    and (public.has_module_read(public.section_module(section)) or public.maitre_de_classe(section, classe)));

drop policy if exists services_balayage_superadmin on public.services_balayage;
create policy services_balayage_superadmin on public.services_balayage
  for select to authenticated
  using (public.is_superadmin());

-- Enregistre les équipes d'une classe. `p_version` : celle que l'appareil
-- connaît (0 : aucune). Si une autre a été enregistrée entre-temps, rien n'est
-- écrit et la dernière est rendue, avec "conflit": true.
create or replace function public.service_balayage_enregistrer(
    p_section public.section_scolaire, p_classe text, p_annee text, p_semaines integer,
    p_jours jsonb, p_affectations jsonb, p_version integer default 0)
returns jsonb
  language plpgsql security definer set search_path = public as $$
declare
  v_ecole uuid := auth_ecole_id();
  v_qui text;
  s services_balayage;
  v_conflit boolean := false;
begin
  if v_ecole is null or not (has_module_write(section_module(p_section)) or maitre_de_classe(p_section, p_classe)) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_jours) is distinct from 'array' or jsonb_array_length(p_jours) not between 1 and 7
     or exists (select 1 from jsonb_array_elements(p_jours) j
                where j #>> '{}' is null or j #>> '{}' not in ('Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche')) then
    raise exception 'Jours de classe invalides.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_affectations) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_affectations)) > 600
     or exists (select 1 from jsonb_each_text(p_affectations) a
                where a.key !~ '^[0-9a-fA-F-]{36}$' or a.value is null or a.value !~ '^(dispense|\d{1,2})$') then
    raise exception 'Équipes de balayage invalides.' using errcode = '22023';
  end if;
  select coalesce(nullif(btrim(c.enseignant_nom), ''), nullif(btrim(c.nom), ''), c.login) into v_qui
  from comptes c where c.id = my_compte_id();

  insert into services_balayage as b (ecole_id, section, classe, annee, semaines, jours, affectations, modifie_par)
  values (v_ecole, p_section, p_classe, coalesce(p_annee, ''), p_semaines, p_jours, p_affectations, coalesce(v_qui, ''))
  on conflict (ecole_id, section, classe, annee) do update
    set semaines = excluded.semaines, jours = excluded.jours, affectations = excluded.affectations,
        modifie_par = excluded.modifie_par, version = b.version + 1
    where b.version = p_version
  returning * into s;
  if s.id is null then
    v_conflit := true;
    select * into s from services_balayage b
    where b.ecole_id = v_ecole and b.section = p_section and b.classe = p_classe and b.annee = coalesce(p_annee, '');
  end if;
  return jsonb_build_object('conflit', v_conflit, 'semaines', s.semaines, 'jours', s.jours, 'affectations', s.affectations,
    'version', s.version, 'modifie_par', s.modifie_par, 'updated_at', s.updated_at);
end $$;

-- Jamais à PUBLIC (piège EXECUTE des SECURITY DEFINER).
revoke all on function public.maitre_de_classe(public.section_scolaire, text) from public, anon;
revoke all on function public.service_balayage_enregistrer(public.section_scolaire, text, text, integer, jsonb, jsonb, integer) from public, anon;
grant execute on function public.maitre_de_classe(public.section_scolaire, text) to authenticated, service_role;
grant execute on function public.service_balayage_enregistrer(public.section_scolaire, text, text, integer, jsonb, jsonb, integer) to authenticated, service_role;
