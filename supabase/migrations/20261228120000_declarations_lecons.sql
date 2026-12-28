-- 20261228120000_declarations_lecons.sql
-- Pourquoi (demande du 2026-12-28) : l'enseignant déclare ses leçons « faites »
-- ou « pas faites » dans Pédagogue (Guinée Éducation), et son chef de section
-- doit le savoir sans le ressaisir.
--
-- Les déclarations vivent À PART (table declarations_lecons), jamais dans
-- `enseignements` : ce cahier-là retire des heures de la paie (« Absent »,
-- « Non effectué ») et dit quelles classes un enseignant peut ouvrir
-- (perimetre-enseignant.js). Ce que le chef saisit n'est donc jamais remplacé,
-- et une déclaration ne change ni un salaire ni un accès.
--
-- Ce que la base garantit :
--  - une seule réponse par séance (enseignant, jour, classe, heure) ; la plus
--    récente l'emporte, même si un vieil envoi arrive après ;
--  - rien ne s'écrit depuis un navigateur : seule la fonction Edge
--    pedagogue-declarations (clé de service) enregistre, après avoir vérifié la
--    signature et l'emploi du temps ;
--  - l'école vient du compte, jamais de l'envoi.
--
-- Pas de changement des règles PowerSync : les déclarations se lisent en ligne.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.

create table if not exists public.declarations_lecons (
    id uuid primary key default gen_random_uuid(),
    ecole_id uuid not null references public.ecoles(id) on delete cascade,
    section public.section_scolaire not null,
    -- Le compte peut disparaître (départ) : la déclaration reste, signée.
    compte_id uuid references public.comptes(id) on delete set null,
    enseignant_nom text not null default '',
    classe text not null,
    matiere text not null,
    date date not null,
    heure_debut text not null,
    heure_fin text not null default '',
    titre text not null default '' check (char_length(titre) <= 300),
    -- « retiree » : l'enseignant a effacé sa réponse. La ligne reste, pour
    -- qu'un vieil envoi ne la fasse pas revenir.
    etat text not null check (etat in ('faite', 'pas_faite', 'rattrapee', 'retiree')),
    rattrapee_le date,
    declare_le timestamptz not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (compte_id, date, classe, heure_debut)
);

create index if not exists declarations_lecons_ecole_idx
  on public.declarations_lecons (ecole_id, section, date desc);

drop trigger if exists trg_updated_at on public.declarations_lecons;
create trigger trg_updated_at before update on public.declarations_lecons
  for each row execute function public.set_updated_at();

-- Lecture : qui lit la section, et l'enseignant pour les siennes. Écriture :
-- personne, sauf la fonction ci-dessous.
alter table public.declarations_lecons enable row level security;
revoke all on table public.declarations_lecons from anon;
revoke insert, update, delete, truncate on table public.declarations_lecons from authenticated;

drop policy if exists declarations_lecons_select on public.declarations_lecons;
create policy declarations_lecons_select on public.declarations_lecons
  for select to authenticated
  using (ecole_id = public.auth_ecole_id()
    and (public.has_module_read(public.section_module(section)) or compte_id = public.my_compte_id()));

drop policy if exists declarations_lecons_superadmin on public.declarations_lecons;
create policy declarations_lecons_superadmin on public.declarations_lecons
  for select to authenticated
  using (public.is_superadmin());

create or replace function public.enregistrer_declarations_lecons(p_compte uuid, p_section public.section_scolaire, p_lignes jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ecole uuid;
  v_nom text;
begin
  select c.ecole_id, coalesce(nullif(trim(c.enseignant_nom), ''), nullif(trim(c.nom), ''), 'Enseignant')
    into v_ecole, v_nom from public.comptes c where c.id = p_compte;
  if v_ecole is null then raise exception 'Compte introuvable.'; end if;

  insert into public.declarations_lecons as d
    (ecole_id, section, compte_id, enseignant_nom, classe, matiere, date, heure_debut, heure_fin, titre, etat, rattrapee_le, declare_le)
  select v_ecole, p_section, p_compte, v_nom, l.classe, l.matiere, l.date, l.heure_debut, coalesce(l.heure_fin, ''),
         coalesce(l.titre, ''), l.etat, l.rattrapee_le, least(l.declare_le, now())
    from jsonb_to_recordset(p_lignes) as l
      (classe text, matiere text, date date, heure_debut text, heure_fin text, titre text, etat text, rattrapee_le date, declare_le timestamptz)
  on conflict (compte_id, date, classe, heure_debut) do update
    set section = excluded.section, enseignant_nom = excluded.enseignant_nom, matiere = excluded.matiere,
        heure_fin = excluded.heure_fin, titre = excluded.titre, etat = excluded.etat,
        rattrapee_le = excluded.rattrapee_le, declare_le = excluded.declare_le
    -- Un téléphone resté hors ligne n'efface pas une réponse plus récente.
    where excluded.declare_le > d.declare_le;
end;
$$;

revoke all on function public.enregistrer_declarations_lecons(uuid, public.section_scolaire, jsonb) from public, anon, authenticated;
grant execute on function public.enregistrer_declarations_lecons(uuid, public.section_scolaire, jsonb) to service_role;
