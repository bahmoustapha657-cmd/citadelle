-- 20261219121230_rappel_reinscriptions_cron.sql
-- Pourquoi : le rappel quotidien des non réinscrits partait de la tâche
-- planifiée de GitHub, réglée à 8 h mais lancée avec des heures de retard
-- (entre 14 h 28 et 4 h 08 du matin, relevé le 2026-12-19) : des comptables
-- étaient notifiés en pleine nuit. La base appelle désormais elle-même la
-- fonction Edge rappel-reinscriptions à 8 h (pg_cron), et retient le jour du
-- dernier rappel de chaque école : jamais deux le même jour.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.
--
-- Suppose pg_cron et pg_net, activés par 20261219115708_surveillance_synchro.
--
-- SANS EFFET tant que l'adresse n'est pas renseignée : seule la CI la pose,
-- sur la production (job migrations-production). Une base d'essai ou un
-- serveur d'école ne notifie donc personne.

-- Une seule ligne : où appeler, et de quoi prouver que l'appel vient d'ici.
create table if not exists public.rappel_reinscriptions (
    id boolean primary key default true check (id),
    adresse text,
    -- Tiré au hasard ici : aucun secret à recopier à la main.
    jeton uuid not null default gen_random_uuid()
);
insert into public.rappel_reinscriptions (id) values (true) on conflict (id) do nothing;

-- Jour du dernier rappel envoyé à chaque école.
create table if not exists public.rappel_reinscriptions_envois (
    ecole_id uuid primary key references public.ecoles (id) on delete cascade,
    jour date not null
);

-- Aucune policy : ni le personnel, ni les parents, ni un visiteur.
alter table public.rappel_reinscriptions enable row level security;
alter table public.rappel_reinscriptions_envois enable row level security;
revoke all on table public.rappel_reinscriptions from public, anon, authenticated;
revoke all on table public.rappel_reinscriptions_envois from public, anon, authenticated;
grant select on table public.rappel_reinscriptions to service_role;
grant select on table public.rappel_reinscriptions_envois to service_role;

-- Réserve le rappel du jour pour une école : vrai une seule fois par jour,
-- même pour deux appels simultanés (le second attend, puis relit la ligne).
-- Conakry est à l'heure UTC toute l'année.
create or replace function public.rappel_reinscriptions_reserver(p_ecole uuid)
returns boolean
language sql volatile security definer set search_path = ''
as $$
  with reserve as (
    insert into public.rappel_reinscriptions_envois as e (ecole_id, jour)
    values (p_ecole, (now() at time zone 'utc')::date)
    on conflict (ecole_id) do update set jour = excluded.jour
      where e.jour < excluded.jour
    returning 1
  )
  select exists (select 1 from reserve);
$$;

-- Lance le rappel. La réponse n'est pas attendue ; pg_net la garde quelques
-- heures (net._http_response). p_essai : compte et cible sans rien envoyer.
create or replace function public.rappel_reinscriptions_appeler(p_essai boolean default false)
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r public.rappel_reinscriptions;
begin
  select * into r from public.rappel_reinscriptions where id;
  if r.adresse is null then
    return null;
  end if;
  return net.http_post(
    url := r.adresse,
    body := jsonb_build_object('essai', p_essai),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-rappel-jeton', r.jeton::text),
    timeout_milliseconds := 120000
  );
end;
$$;

-- Pose l'adresse (null : rappel éteint). Appelée par la CI.
create or replace function public.rappel_reinscriptions_activer(p_fonction text)
returns void
language sql volatile security definer set search_path = ''
as $$
  update public.rappel_reinscriptions set adresse = nullif(p_fonction, '') where id;
$$;

revoke all on function public.rappel_reinscriptions_reserver(uuid) from public, anon, authenticated;
revoke all on function public.rappel_reinscriptions_appeler(boolean) from public, anon, authenticated;
revoke all on function public.rappel_reinscriptions_activer(text) from public, anon, authenticated;
grant execute on function public.rappel_reinscriptions_reserver(uuid) to service_role;
grant execute on function public.rappel_reinscriptions_appeler(boolean) to service_role;
grant execute on function public.rappel_reinscriptions_activer(text) to service_role;

-- 8 h UTC = 8 h à Conakry. Même nom = même tâche : rejouer ne la double pas.
select cron.schedule('rappel-reinscriptions', '0 8 * * *', 'select public.rappel_reinscriptions_appeler()');
