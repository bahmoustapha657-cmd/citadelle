-- 20261219115708_surveillance_synchro.sql
-- Pourquoi : la surveillance de PowerSync tournait sur la tâche planifiée de
-- GitHub, réglée toutes les 15 minutes mais lancée en réalité toutes les 3 à
-- 7 heures, parfois plus d'un jour après (relevé le 2026-12-19). Le 2026-10-08,
-- le slot de réplication a été perdu un peu plus d'une heure après la
-- déconnexion : l'alerte serait arrivée trop tard. La base lance désormais
-- elle-même le contrôle toutes les 5 minutes (pg_cron), par la fonction Edge
-- surveillance-synchro ; GitHub reste en second filet.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.
--
-- SANS EFFET tant que les adresses ne sont pas renseignées : seule la CI les
-- pose, sur la production (job migrations-production). Une base d'essai ou un
-- serveur d'école ne surveille donc rien.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Une seule ligne : où appeler, et où en est la panne en cours.
create table if not exists public.surveillance_synchro (
    id boolean primary key default true check (id),
    -- Fonction Edge à appeler, et service PowerSync à sonder.
    adresse text,
    adresse_powersync text,
    -- Prouve à la fonction que l'appel vient de cette base. Tiré au hasard
    -- ici : aucun secret à recopier à la main.
    jeton uuid not null default gen_random_uuid(),
    dernier_controle timestamptz,
    -- Problèmes vus au dernier contrôle, et depuis quand.
    problemes text[] not null default '{}',
    depuis timestamptz,
    -- Problèmes déjà annoncés par e-mail (vide : rien à annoncer « rétabli »).
    alertes text[] not null default '{}',
    alerte_le timestamptz,
    -- Dernier envoi raté : repris au contrôle suivant, et vu par GitHub.
    erreur_envoi text
);
insert into public.surveillance_synchro (id) values (true) on conflict (id) do nothing;

-- Aucune policy : ni le personnel, ni les parents, ni un visiteur.
alter table public.surveillance_synchro enable row level security;
revoke all on table public.surveillance_synchro from public, anon, authenticated;
grant select, update on table public.surveillance_synchro to service_role;

-- État des slots de réplication de PowerSync, celui en service d'abord.
create or replace function public.surveillance_synchro_slots()
returns table (nom text, actif boolean, statut text, retard_mo bigint)
language sql volatile security definer set search_path = ''
as $$
  select s.slot_name::text, s.active, coalesce(s.wal_status, ''),
         coalesce(pg_catalog.pg_wal_lsn_diff(pg_catalog.pg_current_wal_lsn(), s.confirmed_flush_lsn), 0)::bigint / 1048576
    from pg_catalog.pg_replication_slots s
   where s.slot_name like 'powersync%'
   order by s.active desc, s.slot_name desc;
$$;

-- Lance un contrôle. La réponse n'est pas attendue : la fonction Edge écrit
-- elle-même le résultat dans surveillance_synchro. p_essai : envoie seulement
-- un e-mail d'essai (workflow GitHub « Surveillance synchro »).
create or replace function public.surveillance_synchro_appeler(p_essai boolean default false)
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  s public.surveillance_synchro;
begin
  select * into s from public.surveillance_synchro where id;
  if s.adresse is null or s.adresse_powersync is null then
    return null;
  end if;
  return net.http_post(
    url := s.adresse,
    body := jsonb_build_object('essai', p_essai),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-surveillance-jeton', s.jeton::text),
    timeout_milliseconds := 120000
  );
end;
$$;

-- Pose les adresses (null : surveillance éteinte). Appelée par la CI. Le délai
-- de 30 minutes laissé par GitHub au premier contrôle court à partir d'ici.
create or replace function public.surveillance_synchro_activer(p_fonction text, p_powersync text)
returns void
language sql volatile security definer set search_path = ''
as $$
  update public.surveillance_synchro
     set adresse = nullif(p_fonction, ''), adresse_powersync = nullif(p_powersync, ''),
         dernier_controle = coalesce(dernier_controle, now())
   where id;
$$;

revoke all on function public.surveillance_synchro_slots() from public, anon, authenticated;
revoke all on function public.surveillance_synchro_appeler(boolean) from public, anon, authenticated;
revoke all on function public.surveillance_synchro_activer(text, text) from public, anon, authenticated;
grant execute on function public.surveillance_synchro_slots() to service_role;
grant execute on function public.surveillance_synchro_appeler(boolean) to service_role;
grant execute on function public.surveillance_synchro_activer(text, text) to service_role;

-- Même nom = même tâche : rejouer ne la double pas.
select cron.schedule('surveillance-synchro', '*/5 * * * *', 'select public.surveillance_synchro_appeler()');
-- pg_cron garde une ligne par passage, sans jamais faire le ménage.
select cron.schedule('menage-cron', '17 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
