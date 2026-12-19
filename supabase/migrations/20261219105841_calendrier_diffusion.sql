-- 20261219105841_calendrier_diffusion.sql
-- Pourquoi : la Direction programme une évaluation, une composition ou des
-- congés dans le Calendrier, mais seuls les comptes qui ouvrent ce module les
-- voyaient. Les enseignants, les parents et le comptable n'y ont pas accès.
-- Chaque événement dit désormais à qui il s'adresse (extra.destinataires :
-- personnel, enseignants, parents) et un bandeau défilant l'affiche dans
-- leurs comptes et portails.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.
--
-- Les règles de lecture de `evenements` ne changent pas (module Calendrier) :
-- cette fonction ne rend à chacun que les événements qui lui sont adressés,
-- pas encore terminés, et seulement les champs à afficher.
--  - parent     : adressé aux parents, section d'un de ses enfants ;
--  - enseignant : adressé aux enseignants, section où il enseigne (toutes si
--                 aucune section ne lui est attribuée) ;
--  - personnel  : adressé au personnel ; un chef de section ne reçoit que ce
--                 qui touche ses sections, la comptabilité reçoit tout.
-- Un événement enregistré avant cette version n'a pas de destinataires : il
-- reste réservé à ceux qui lisent déjà le Calendrier.

create or replace function public.evenements_me_concernant()
returns table (id uuid, evenement jsonb)
    language sql stable security definer
    set search_path to 'public'
    as $$
  with moi as (
    select c.id, c.ecole_id, c.role, c.section, c.sections
    from comptes c
    where c.id = my_compte_id() and c.ecole_id = auth_ecole_id()
  ),
  droits as (
    select has_module_read('calendrier') as calendrier,
           has_module_read('primaire') as primaire,
           has_module_read('secondaire') as secondaire
  ),
  mes_sections as (
    select e.section::text as section
    from moi join eleves e on e.ecole_id = moi.ecole_id
    where moi.role = 'parent' and e.id in (select my_eleve_ids())
    union
    select ec.section::text
    from moi join enseignant_classes ec on ec.compte_id = moi.id and ec.ecole_id = moi.ecole_id
    where moi.role = 'enseignant'
    union
    select moi.section::text from moi where moi.role = 'enseignant' and moi.section is not null
    union
    select s::text from moi, unnest(moi.sections) s where moi.role = 'enseignant'
  ),
  -- Dates : AAAA-MM-JJ, ou JJ/MM/AAAA (ancienne valeur par défaut du
  -- formulaire). Comparées en texte : une date illisible n'arrête rien, elle
  -- écarte seulement son événement.
  evs as (
    select ev.id, ev.extra,
      case ev.extra->>'niveau'
        when 'Préscolaire' then 'prescolaire' when 'Primaire' then 'primaire'
        when 'Collège' then 'college' when 'Lycée' then 'lycee'
      end as section,
      regexp_replace(coalesce(ev.extra->>'date', ''), '^(\d{2})/(\d{2})/(\d{4})$', '\3-\2-\1') as debut,
      regexp_replace(coalesce(ev.extra->>'dateFin', ''), '^(\d{2})/(\d{2})/(\d{4})$', '\3-\2-\1') as fin,
      case when jsonb_typeof(ev.extra->'destinataires') = 'array' then ev.extra->'destinataires' end as destinataires
    from evenements ev
    join moi on ev.ecole_id = moi.ecole_id
  )
  select evs.id, jsonb_strip_nulls(jsonb_build_object(
    'titre', evs.extra->>'titre',
    'type', evs.extra->>'type',
    'niveau', evs.extra->>'niveau',
    'date', evs.debut,
    'dateFin', nullif(evs.fin, ''),
    'description', nullif(btrim(evs.extra->>'description'), ''),
    'joursAvant', evs.extra->'joursAvant'
  ))
  from evs cross join moi cross join droits
  where evs.debut ~ '^\d{4}-\d{2}-\d{2}$'
    and (evs.debut >= to_char(current_date, 'YYYY-MM-DD')
         or (evs.fin ~ '^\d{4}-\d{2}-\d{2}$' and evs.fin >= to_char(current_date, 'YYYY-MM-DD')))
    and case
      when moi.role = 'parent' then
        coalesce(evs.destinataires ? 'parents', false)
        and (evs.section is null or evs.section in (select s.section from mes_sections s))
      when moi.role = 'enseignant' then
        coalesce(evs.destinataires ? 'enseignants', false)
        and (evs.section is null or evs.section in (select s.section from mes_sections s)
             or not exists (select 1 from mes_sections))
      else
        coalesce(evs.destinataires ? 'personnel', droits.calendrier)
        and (evs.section is null
             or droits.primaire = droits.secondaire
             or (droits.primaire and evs.section in ('prescolaire', 'primaire'))
             or (droits.secondaire and evs.section in ('college', 'lycee')))
    end
  order by evs.debut, evs.id
  limit 100;
$$;

comment on function public.evenements_me_concernant() is
  'Événements du calendrier adressés au compte connecté (extra.destinataires, niveau), pas encore terminés. Lu par le bandeau défilant (src/components/calendrier/BandeauCalendrier.jsx).';

revoke all on function public.evenements_me_concernant() from public, anon;
grant execute on function public.evenements_me_concernant() to authenticated, service_role;
