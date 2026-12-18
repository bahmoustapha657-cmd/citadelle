-- 20261218181622_synchro_appareils.sql
-- Pourquoi : la Direction ne voyait pas les appareils restés à l'écart de la
-- synchronisation hors ligne. Un téléphone de comptable qui garde des
-- encaissements jamais envoyés, une synchro en panne depuis des jours, un
-- vieux Chrome bloqué à 99 % : rien ne remontait, on le découvrait quand les
-- chiffres ne collaient pas. Chaque appareil signale désormais, quand il a du
-- réseau (au plus toutes les 15 minutes, et à chaque changement d'état),
-- l'âge de ses données, ses saisies pas encore envoyées et l'état de sa
-- synchro ; la Direction le lit dans Comptes & Postes → Appareils, et chaque
-- chef de section, plus proche de ses enseignants, voit ceux de SA section
-- dans le module École (onglet « 📶 Appareils des enseignants »).
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.
--
-- Table HORS de la publication powersync : ces signaux passent par l'API
-- (PostgREST) et ne coûtent rien sur le forfait de synchronisation.

create table if not exists public.synchro_appareils (
    id uuid primary key default gen_random_uuid(),
    ecole_id uuid not null references public.ecoles(id) on delete cascade,
    compte_id uuid not null references public.comptes(id) on delete cascade,
    -- Identifiant tiré au hasard par le navigateur (gardé sur l'appareil) :
    -- un téléphone partagé par deux comptes donne deux lignes.
    appareil text not null check (appareil ~ '^[A-Za-z0-9-]{8,64}$'),
    -- « Chrome 120 · Android » : de quoi reconnaître l'appareil.
    navigateur text not null default '' check (char_length(navigateur) <= 80),
    navigateur_ancien boolean not null default false,
    version text not null default '' check (char_length(version) <= 40),
    -- Instants calculés PAR LA BASE à partir de durées mesurées sur
    -- l'appareil : l'horloge d'un téléphone peut être fausse de plusieurs
    -- jours, une durée qu'il mesure reste juste.
    --   derniere_synchro : dernières données reçues (null : jamais) ;
    --   panne_depuis     : réseau présent mais synchro coupée depuis ;
    --   attente_depuis   : des saisies attendent leur envoi depuis (appli
    --                      ouverte : un envoi bloqué se voit même en ligne).
    derniere_synchro timestamptz,
    panne_depuis timestamptz,
    attente_depuis timestamptz,
    -- Saisies faites sur l'appareil, pas encore arrivées au serveur.
    en_attente integer not null default 0 check (en_attente between 0 and 1000000),
    etat text not null default 'ok' check (etat in ('ok', 'panne', 'hors_ligne')),
    -- Dernier signal reçu de l'appareil.
    vu_le timestamptz not null default now(),
    unique (compte_id, appareil)
);

create index if not exists synchro_appareils_ecole_idx on public.synchro_appareils (ecole_id, vu_le desc);

comment on table public.synchro_appareils is
  'Dernier état de synchro signalé par chaque appareil (synchro_signaler). Lu par la Direction : Comptes & Postes → Appareils.';

-- Lecture : les comptes qui ouvrent Comptes & Postes (module admin_panel,
-- Direction comprise) voient les appareils de leur école ; chacun voit les
-- siens ; EduGest (superadmin) voit tout. Helpers évalués une fois par
-- requête, pas par ligne (cf. 20261207135911_notes_lecture_rapide.sql).
-- Écriture : par synchro_signaler seulement (aucune policy d'écriture).
alter table public.synchro_appareils enable row level security;
revoke all on table public.synchro_appareils from anon;
revoke insert, update, delete, truncate on table public.synchro_appareils from authenticated;

drop policy if exists synchro_appareils_select on public.synchro_appareils;
create policy synchro_appareils_select on public.synchro_appareils
  for select to authenticated
  using (
    (
      ecole_id = (select public.auth_ecole_id())
      and ((select public.has_module_read('admin_panel')) or compte_id = (select public.my_compte_id()))
    )
    or (select public.is_superadmin())
  );

-- Signal d'un appareil du compte connecté. Le compte et l'école viennent de
-- la base, jamais du navigateur. Les durées (secondes) sont bornées à 400
-- jours ; un état inconnu vaut 'ok'. Au plus 8 appareils gardés par compte.
create or replace function public.synchro_signaler(
  p_appareil text,
  p_navigateur text default '',
  p_ancien boolean default false,
  p_version text default '',
  p_age_s integer default null,
  p_panne_s integer default null,
  p_attente_s integer default null,
  p_en_attente integer default 0,
  p_etat text default 'ok'
)
returns void
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  c comptes;
  plafond constant integer := 400 * 86400;
begin
  select * into c from comptes where id = my_compte_id();
  -- Les parents n'ont pas de synchro hors ligne : rien à signaler.
  if c.id is null or c.ecole_id is null or c.ecole_id is distinct from auth_ecole_id()
     or c.role = 'parent' then
    raise exception 'Compte introuvable.' using errcode = '42501';
  end if;
  if p_appareil is null or p_appareil !~ '^[A-Za-z0-9-]{8,64}$' then
    raise exception 'Appareil inconnu.' using errcode = '22023';
  end if;

  insert into synchro_appareils (
    ecole_id, compte_id, appareil, navigateur, navigateur_ancien, version,
    derniere_synchro, panne_depuis, attente_depuis, en_attente, etat, vu_le
  ) values (
    c.ecole_id, c.id, p_appareil,
    left(btrim(coalesce(p_navigateur, '')), 80),
    coalesce(p_ancien, false),
    left(btrim(coalesce(p_version, '')), 40),
    case when p_age_s is null then null
         else now() - make_interval(secs => least(greatest(p_age_s, 0), plafond)) end,
    case when p_panne_s is null then null
         else now() - make_interval(secs => least(greatest(p_panne_s, 0), plafond)) end,
    case when p_attente_s is null then null
         else now() - make_interval(secs => least(greatest(p_attente_s, 0), plafond)) end,
    least(greatest(coalesce(p_en_attente, 0), 0), 1000000),
    case when p_etat in ('ok', 'panne', 'hors_ligne') then p_etat else 'ok' end,
    now()
  )
  on conflict (compte_id, appareil) do update set
    navigateur = excluded.navigateur,
    navigateur_ancien = excluded.navigateur_ancien,
    version = excluded.version,
    derniere_synchro = excluded.derniere_synchro,
    panne_depuis = excluded.panne_depuis,
    attente_depuis = excluded.attente_depuis,
    en_attente = excluded.en_attente,
    etat = excluded.etat,
    vu_le = excluded.vu_le;

  delete from synchro_appareils
  where id in (
    select id from synchro_appareils
    where compte_id = c.id
    order by vu_le desc
    offset 8
  );
end $$;

revoke all on function public.synchro_signaler(text, text, boolean, text, integer, integer, integer, integer, text) from public, anon;
grant execute on function public.synchro_signaler(text, text, boolean, text, integer, integer, integer, integer, text) to authenticated, service_role;

-- Chef de section : les appareils des enseignants de SA section (classes
-- attribuées dans enseignant_classes), pour relancer celui qui garde des
-- saisies ou dont la synchro est en panne. Ouvert à qui ÉCRIT la section
-- (chef de section, Direction) : le même droit que l'onglet École qui
-- l'affiche. Lecture seule ; la table garde sa règle (Comptes & Postes, ou
-- ses propres appareils) : un chef ne voit ni le personnel, ni les
-- enseignants d'une autre section.
create or replace function public.synchro_appareils_enseignants(p_section public.section_scolaire)
returns table (
  id uuid, compte_id uuid, nom text, libelle text, appareil text, navigateur text,
  navigateur_ancien boolean, version text, derniere_synchro timestamptz, panne_depuis timestamptz,
  attente_depuis timestamptz, en_attente integer, etat text, vu_le timestamptz
)
    language sql stable security definer
    set search_path to 'public'
    as $$
  select s.id, s.compte_id, coalesce(nullif(btrim(c.nom), ''), c.login), coalesce(c.label, ''),
         s.appareil, s.navigateur, s.navigateur_ancien, s.version, s.derniere_synchro, s.panne_depuis,
         s.attente_depuis, s.en_attente, s.etat, s.vu_le
  from synchro_appareils s
  join comptes c on c.id = s.compte_id
  where s.ecole_id = (select auth_ecole_id())
    and (select has_module_write(section_module(p_section)))
    and exists (
      select 1 from enseignant_classes ec
      where ec.compte_id = s.compte_id and ec.ecole_id = s.ecole_id and ec.section = p_section
    )
  order by s.vu_le desc, s.id;
$$;

revoke all on function public.synchro_appareils_enseignants(public.section_scolaire) from public, anon;
grant execute on function public.synchro_appareils_enseignants(public.section_scolaire) to authenticated, service_role;
