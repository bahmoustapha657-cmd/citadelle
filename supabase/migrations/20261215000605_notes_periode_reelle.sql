-- 20261215000605_notes_periode_reelle.sql
-- Pourquoi (demande du 2026-12-15) :
--
-- Le portail enseignant enregistrait parfois une note en « T1 » dans une
-- école réglée en semestres : rouvert avant l'arrivée des réglages de
-- l'école, il gardait les trimestres provisoires. Le sélecteur montrait
-- « S1 », la note partait en « T1 », donc hors de tous les bulletins
-- (412 notes au collège de La Citadelle, constaté le 2026-12-14).
--
-- Le portail est corrigé (même PR), mais un téléphone resté hors ligne sur
-- l'ancienne version, ou dont la file d'envoi est déjà remplie, enverra
-- encore des notes en « T1 » après la correction. La base les range donc
-- elle-même, comme elle range déjà les matières numérotées
-- (notes_matiere_reelle, migration 20261206192308) :
--   • note d'un ENSEIGNANT (le portail), en T1 ou T3 ;
--   • de l'année officielle de l'école ;
--   • dans une section que l'école évalue en semestres ;
--   → T1 devient S1, T3 devient S2 (T1 = mois 1 à 3, inclus dans S1 = mois
--     1 à 5 ; T3 = mois 7 à 9, inclus dans S2 = mois 5 à 9).
--
-- Rien n'est rangé quand le doute existe : T2 (à cheval sur les deux
-- semestres), un mois saisi hors du semestre visé, ou une note de la même
-- évaluation déjà présente dans le semestre (pas de doublon). Ces notes
-- restent visibles dans l'outil de rangement de la Direction (Paramètres →
-- vérifier les notes). Les notes de la Direction et des chefs de section ne
-- sont jamais touchées : leur outil de rangement change les périodes lui-même
-- quand l'école change de périodicité.
--
-- La périodicité est lue comme l'application la lit
-- (getSchoolPeriodiciteForSection, src/period-utils.ts) : réglage de la
-- section, puis (maternelle) celui du primaire, puis le réglage commun,
-- trimestre par défaut.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.

create or replace function public.notes_periode_reelle() returns trigger
  language plpgsql security definer set search_path = public as $$
declare
  -- Mêmes listes que TOUS_MOIS_COURTS / TOUS_MOIS_LONGS (src/constants.js).
  mois_courts constant text[] := array['Sep', 'Oct', 'Nov', 'Déc', 'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû'];
  mois_longs constant text[] := array['Septembre', 'Octobre', 'Novembre', 'Décembre', 'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août'];
  periodicites constant text[] := array['trimestre', 'semestre', 'mensuel'];
  reglages jsonb;
  officielle text;
  groupe text;
  periodicite text;
  cible text;
  debut int;
  mois_annee text[];
begin
  if new.periode is null or new.periode not in ('T1', 'T3') then
    return new;
  end if;
  -- Notes du portail enseignant seulement (service_role : pas de compte).
  if public.auth_role() is distinct from 'enseignant'::public.role_compte then
    return new;
  end if;

  select e.extra into reglages from ecoles e where e.id = new.ecole_id;
  if reglages is null then
    return new;
  end if;
  -- Année officielle seulement : une année close a ses propres réglages.
  officielle := nullif(btrim(reglages->>'anneeScolaire'), '');
  if officielle is not null and new.annee is distinct from officielle then
    return new;
  end if;
  if officielle is null and coalesce(reglages->'reglagesAnnees', '{}'::jsonb) ? new.annee then
    return new;
  end if;

  groupe := case new.section::text
    when 'prescolaire' then 'Prescolaire'
    when 'primaire' then 'Primaire'
    else 'Secondaire'
  end;
  periodicite := reglages->>('periodicite' || groupe);
  if periodicite is null or not (periodicite = any (periodicites)) then
    if groupe = 'Prescolaire' and (reglages->>'periodicitePrimaire') = any (periodicites) then
      periodicite := reglages->>'periodicitePrimaire';
    else
      periodicite := reglages->>'periodicite';
    end if;
  end if;
  if periodicite is distinct from 'semestre' then
    return new;
  end if;

  cible := case new.periode when 'T1' then 'S1' else 'S2' end;

  -- Note d'un mois précis : ce mois doit appartenir au semestre visé
  -- (S1 = mois 1 à 5, S2 = mois 5 à 9 de l'année, cf. moisDePeriode).
  if coalesce(btrim(new.mois), '') <> '' then
    debut := coalesce(array_position(mois_longs, reglages->>'moisDebut'), 2);
    mois_annee := array(select mois_courts[((debut - 1 + o) % 12) + 1] from generate_series(0, 8) as o);
    if not (btrim(new.mois) = any (case cible when 'S1' then mois_annee[1:5] else mois_annee[5:9] end)) then
      return new;
    end if;
  end if;

  -- Même évaluation déjà notée dans le semestre : pas de doublon.
  if exists (
    select 1 from notes n
    where n.eleve_id = new.eleve_id
      and n.id <> new.id
      and n.ecole_id = new.ecole_id
      and n.annee = new.annee
      and n.periode = cible
      and lower(btrim(n.matiere)) = lower(btrim(new.matiere))
      and lower(btrim(n.type)) = lower(btrim(new.type))
      and coalesce(btrim(n.mois), '') = coalesce(btrim(new.mois), '')
  ) then
    return new;
  end if;

  new.periode := cible;
  return new;
end $$;

revoke all on function public.notes_periode_reelle() from public, anon, authenticated;

-- Après trg_notes_matiere_reelle (ordre alphabétique des déclencheurs) : la
-- matière est déjà la vraie quand on cherche un doublon.
drop trigger if exists trg_notes_periode_reelle on public.notes;
create trigger trg_notes_periode_reelle
  before insert or update of periode on public.notes
  for each row execute function public.notes_periode_reelle();

comment on function public.notes_periode_reelle() is
  'Note d''enseignant en T1/T3 dans une section en semestres (année officielle) : rangée en S1/S2, sauf doublon ou mois hors du semestre.';
