-- 20261228120000_declarations_lecons.sql
-- Pourquoi (demande du 2026-12-28) : l'enseignant déclare ses leçons « faites »
-- ou « pas faites » dans Pédagogue (Guinée Éducation), et son chef de section
-- doit le savoir sans le ressaisir, puis décider : justifié, à rattraper, ou
-- compté comme non effectué.
--
-- Les déclarations vivent À PART (table declarations_lecons), jamais dans
-- `enseignements` : ce cahier-là retire des heures de la paie (« Absent »,
-- « Non effectué ») et dit quelles classes un enseignant peut ouvrir
-- (perimetre-enseignant.js). Ce que le chef saisit n'est donc jamais remplacé,
-- et une déclaration seule ne change ni un salaire ni un accès.
--
-- Ce que la base garantit :
--  - une seule réponse par séance (enseignant, jour, classe, heure) ; la plus
--    récente l'emporte, même si un vieil envoi arrive après ;
--  - rien ne s'écrit depuis un navigateur : la fonction Edge
--    pedagogue-declarations (clé de service) enregistre, après avoir vérifié la
--    signature et l'emploi du temps ; le chef décide par la fonction
--    declaration_lecon_decider ;
--  - seule la décision « non effectué » écrit une ligne dans `enseignements`,
--    une seule fois, et la retire si le chef change d'avis ;
--  - si l'enseignant rattrape ou corrige une leçon déjà comptée, elle revient
--    « à vérifier » : une retenue ne reste jamais sans que le chef l'ait revue ;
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
    -- Nom, classe, matière et heure tels que l'emploi du temps les écrit : la
    -- paie retrouve l'enseignant et la durée du cours par ces textes.
    enseignant_nom text not null default '',
    classe text not null,
    matiere text not null,
    date date not null,
    heure_debut text not null,
    heure_fin text not null default '',
    heure_emploi text not null default '',
    titre text not null default '' check (char_length(titre) <= 300),
    -- « retiree » : l'enseignant a effacé sa réponse. La ligne reste, pour
    -- qu'un vieil envoi ne la fasse pas revenir.
    etat text not null check (etat in ('faite', 'pas_faite', 'rattrapee', 'retiree')),
    rattrapee_le date,
    declare_le timestamptz not null,
    -- Décision du chef de section, et la réponse qu'il avait sous les yeux.
    decision text check (decision in ('justifie', 'a_rattraper', 'non_effectue')),
    decision_etat text,
    decide_par text not null default '',
    decide_le timestamptz,
    -- Ligne du cahier écrite par « non effectué ». Supprimée à la main dans
    -- « Enseignements », elle remet la leçon « à vérifier ».
    enseignement_id uuid references public.enseignements(id) on delete set null,
    a_verifier boolean not null generated always as (case
      when enseignement_id is not null then decision_etat is distinct from etat
      else etat = 'pas_faite' and (decision is null or decision = 'non_effectue')
    end) stored,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (compte_id, date, classe, heure_debut)
);

create index if not exists declarations_lecons_ecole_idx
  on public.declarations_lecons (ecole_id, section, date desc);
create index if not exists declarations_lecons_a_verifier_idx
  on public.declarations_lecons (ecole_id, section, date desc) where a_verifier;
create index if not exists declarations_lecons_enseignement_idx
  on public.declarations_lecons (enseignement_id) where enseignement_id is not null;

drop trigger if exists trg_updated_at on public.declarations_lecons;
create trigger trg_updated_at before update on public.declarations_lecons
  for each row execute function public.set_updated_at();

-- École en lecture seule (abonnement expiré, hors service) : rien ne se décide.
drop trigger if exists trg_garde_ecriture_ecole on public.declarations_lecons;
create trigger trg_garde_ecriture_ecole before insert or delete or update on public.declarations_lecons
  for each statement execute function public.garde_ecriture_ecole();

-- Lecture : qui lit la section, et l'enseignant pour les siennes. Écriture :
-- personne, sauf les fonctions ci-dessous.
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

-- ── L'enseignant répond (fonction Edge, clé de service) ────────────────────
create or replace function public.enregistrer_declarations_lecons(p_compte uuid, p_section public.section_scolaire, p_lignes jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ecole uuid;
begin
  select c.ecole_id into v_ecole from public.comptes c where c.id = p_compte;
  if v_ecole is null then raise exception 'Compte introuvable.'; end if;

  insert into public.declarations_lecons as d
    (ecole_id, section, compte_id, enseignant_nom, classe, matiere, date, heure_debut, heure_fin, heure_emploi, titre, etat, rattrapee_le, declare_le)
  select v_ecole, p_section, p_compte, l.enseignant, l.classe, l.matiere, l.date, l.heure_debut, coalesce(l.heure_fin, ''),
         coalesce(nullif(l.heure_emploi, ''), l.heure_debut), coalesce(l.titre, ''), l.etat, l.rattrapee_le, least(l.declare_le, now())
    from jsonb_to_recordset(p_lignes) as l
      (enseignant text, classe text, matiere text, date date, heure_debut text, heure_fin text, heure_emploi text,
       titre text, etat text, rattrapee_le date, declare_le timestamptz)
  on conflict (compte_id, date, classe, heure_debut) do update
    set section = excluded.section, enseignant_nom = excluded.enseignant_nom, matiere = excluded.matiere,
        heure_fin = excluded.heure_fin, heure_emploi = excluded.heure_emploi, titre = excluded.titre,
        etat = excluded.etat, rattrapee_le = excluded.rattrapee_le, declare_le = excluded.declare_le
    -- Un téléphone resté hors ligne n'efface pas une réponse plus récente.
    where excluded.declare_le > d.declare_le;
end;
$$;

revoke all on function public.enregistrer_declarations_lecons(uuid, public.section_scolaire, jsonb) from public, anon, authenticated;
grant execute on function public.enregistrer_declarations_lecons(uuid, public.section_scolaire, jsonb) to service_role;

-- ── Le chef de section décide ──────────────────────────────────────────────
-- `p_decision` : justifie, a_rattraper, non_effectue, ou vide pour reprendre sa
-- décision. `p_declare_le` : la réponse qu'il a lue ; si l'enseignant en a
-- donné une autre entre-temps, rien n'est écrit.
create or replace function public.declaration_lecon_decider(p_id uuid, p_declare_le timestamptz, p_decision text default null)
returns void
  language plpgsql security definer set search_path = public as $$
declare
  d declarations_lecons;
  v_qui text;
  v_ligne uuid;
begin
  select * into d from declarations_lecons where id = p_id for update;
  if d.id is null or d.ecole_id is distinct from auth_ecole_id()
     or not has_module_write(section_module(d.section)) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if d.declare_le is distinct from p_declare_le then
    raise exception 'L''enseignant a changé sa réponse : actualisez la liste avant de décider.' using errcode = 'P0001';
  end if;
  if p_decision is not null and p_decision not in ('justifie', 'a_rattraper', 'non_effectue') then
    raise exception 'Décision inconnue.' using errcode = '22023';
  end if;
  -- Une leçon faite ou rattrapée ne se compte pas ici ; un décompte déjà écrit peut seulement être gardé ou retiré.
  if d.etat <> 'pas_faite' and p_decision is not null
     and not (p_decision = 'non_effectue' and d.enseignement_id is not null) then
    raise exception 'Cette leçon n''est plus déclarée « pas faite » : actualisez la liste.' using errcode = 'P0001';
  end if;
  select coalesce(nullif(btrim(x.nom), ''), x.login) into v_qui from comptes x where x.id = my_compte_id();

  v_ligne := d.enseignement_id;
  if p_decision = 'non_effectue' and v_ligne is null then
    -- Le chef l'a déjà noté à la main : ne pas retirer deux fois la même heure.
    if exists (select 1 from enseignements e
               where e.ecole_id = d.ecole_id and e.section = d.section
                 and nom_paie_normalise(e.enseignant_nom) = nom_paie_normalise(d.enseignant_nom)
                 and eleve_cle_texte(e.classe) = eleve_cle_texte(d.classe)
                 and e.extra ->> 'date' = d.date::text
                 and coalesce(e.extra ->> 'heure', '') in ('', d.heure_debut, d.heure_emploi)) then
      raise exception 'Cette séance est déjà notée dans « Enseignements ».' using errcode = 'P0001';
    end if;
    insert into enseignements (ecole_id, section, classe, matiere, enseignant_nom, extra)
    values (d.ecole_id, d.section, d.classe, d.matiere, d.enseignant_nom, jsonb_build_object(
      'date', d.date::text, 'heure', d.heure_emploi, 'type', 'Cours', 'statut', 'Non effectué',
      'observation', left('Déclaré pas fait par l''enseignant' || coalesce(' : ' || nullif(d.titre, ''), ''), 300)))
    returning id into v_ligne;
    perform edt_journal(d.ecole_id, 'Leçon comptée non effectuée', v_qui,
      format('%s — %s, %s à %s', d.enseignant_nom, d.classe, to_char(d.date, 'DD/MM/YYYY'), d.heure_debut));
  elsif p_decision is distinct from 'non_effectue' and v_ligne is not null then
    -- L'état ne change pas ici : le lien tombe avec la ligne (on delete set null).
    delete from enseignements where id = v_ligne and ecole_id = d.ecole_id;
    v_ligne := null;
    perform edt_journal(d.ecole_id, 'Leçon non effectuée : décompte annulé', v_qui,
      format('%s — %s, %s à %s', d.enseignant_nom, d.classe, to_char(d.date, 'DD/MM/YYYY'), d.heure_debut));
  end if;

  update declarations_lecons
     set decision = p_decision, enseignement_id = v_ligne,
         decision_etat = case when p_decision is not null then d.etat end,
         decide_par = case when p_decision is not null then coalesce(v_qui, '') else '' end,
         decide_le = case when p_decision is not null then now() end
   where id = d.id;
end;
$$;

revoke all on function public.declaration_lecon_decider(uuid, timestamptz, text) from public, anon;
grant execute on function public.declaration_lecon_decider(uuid, timestamptz, text) to authenticated;

-- Depuis quel jour chaque enseignant de la section déclare : ceux qui
-- n'utilisent pas Pédagogue ne sont jamais « en retard de déclaration ».
create or replace function public.declarations_lecons_debuts(p_section text)
returns table (enseignant_nom text, depuis date)
  language sql stable security invoker set search_path = public as $$
  select d.enseignant_nom, min(d.date) from declarations_lecons d
  where d.section::text = p_section and d.ecole_id = auth_ecole_id()
  group by d.enseignant_nom;
$$;

revoke all on function public.declarations_lecons_debuts(text) from public, anon;
grant execute on function public.declarations_lecons_debuts(text) to authenticated;
