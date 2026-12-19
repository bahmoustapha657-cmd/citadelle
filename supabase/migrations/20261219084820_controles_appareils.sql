-- 20261219084820_controles_appareils.sql
-- Pourquoi : le hors ligne n'avait jamais été essayé sur de vrais téléphones
-- (point 5 de l'audit). Chaque appareil se teste désormais lui-même
-- (src/controles-appareil.js) : EduGest rangé sur l'appareil pour s'ouvrir
-- sans réseau, données protégées contre l'effacement, place libre, iPhone
-- ajouté à l'écran d'accueil (sinon Safari efface les données après 7 jours
-- sans visite), notifications. Le résultat part avec le signal de synchro et
-- la Direction le lit dans Comptes & Postes → Appareils (et chaque chef de
-- section pour ses enseignants) : les téléphones à risque se voient avant
-- qu'on le découvre en classe.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.
--
-- Compatibilité : le front encore en ligne appelle synchro_signaler sans
-- p_controles (paramètre par défaut) ; la colonne garde alors sa valeur.

alter table public.synchro_appareils
  add column if not exists controles jsonb not null default '{}'::jsonb;

alter table public.synchro_appareils
  drop constraint if exists synchro_appareils_controles_objet;
alter table public.synchro_appareils
  add constraint synchro_appareils_controles_objet check (jsonb_typeof(controles) = 'object');

comment on column public.synchro_appareils.controles is
  'Dernier test de l''appareil (src/controles-appareil.js) : appli, stockage, notifications (ok|non|inconnu), libre_mo, iphone, installee. {} : pas encore testé.';

-- Un appareil qui vient de se connecter n'a pas fini de ranger EduGest : son
-- premier signal dit toujours « non ». La base date le premier « non » (horloge
-- du serveur) et l'efface au premier « ok » ; l'écran n'alerte que si ça dure.
alter table public.synchro_appareils
  add column if not exists appli_absente_depuis timestamptz;

comment on column public.synchro_appareils.appli_absente_depuis is
  'Premier signal où EduGest n''était pas rangé sur l''appareil (controles.appli = non), tant que ça dure. NULL : rangé, ou pas testé.';

-- Nouvelle signature (p_controles en plus) : l'ancienne est retirée pour
-- qu'un appel nommé ne trouve qu'une seule fonction.
drop function if exists public.synchro_signaler(text, text, boolean, text, integer, integer, integer, integer, text);

create or replace function public.synchro_signaler(
  p_appareil text,
  p_navigateur text default '',
  p_ancien boolean default false,
  p_version text default '',
  p_age_s integer default null,
  p_panne_s integer default null,
  p_attente_s integer default null,
  p_en_attente integer default 0,
  p_etat text default 'ok',
  p_controles jsonb default null
)
returns void
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  c comptes;
  plafond constant integer := 400 * 86400;
  v_controles jsonb := null;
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

  -- Seules les clés connues, aux valeurs connues, sont gardées.
  if jsonb_typeof(p_controles) = 'object' then
    v_controles := jsonb_strip_nulls(jsonb_build_object(
      'appli', case when p_controles->>'appli' in ('ok', 'non', 'inconnu') then p_controles->>'appli' end,
      'stockage', case when p_controles->>'stockage' in ('ok', 'non', 'inconnu') then p_controles->>'stockage' end,
      'notifications', case when p_controles->>'notifications' in ('ok', 'non', 'inconnu') then p_controles->>'notifications' end,
      'libre_mo', case when jsonb_typeof(p_controles->'libre_mo') = 'number'
                       then least(greatest(round((p_controles->>'libre_mo')::numeric), 0), 10000000)::integer end,
      'iphone', case when jsonb_typeof(p_controles->'iphone') = 'boolean' then (p_controles->>'iphone')::boolean end,
      'installee', case when jsonb_typeof(p_controles->'installee') = 'boolean' then (p_controles->>'installee')::boolean end
    ));
  end if;

  insert into synchro_appareils (
    ecole_id, compte_id, appareil, navigateur, navigateur_ancien, version,
    derniere_synchro, panne_depuis, attente_depuis, en_attente, etat, vu_le, controles,
    appli_absente_depuis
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
    now(),
    coalesce(v_controles, '{}'::jsonb),
    case when v_controles->>'appli' = 'non' then now() end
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
    vu_le = excluded.vu_le,
    -- Signal sans test (front plus ancien, test pas fini) : on garde le dernier.
    controles = case when v_controles is null then synchro_appareils.controles else excluded.controles end,
    -- « inconnu » ou pas de test : la date ne bouge pas.
    appli_absente_depuis = case v_controles->>'appli'
      when 'non' then coalesce(synchro_appareils.appli_absente_depuis, excluded.appli_absente_depuis)
      when 'ok' then null
      else synchro_appareils.appli_absente_depuis end;

  delete from synchro_appareils
  where id in (
    select id from synchro_appareils
    where compte_id = c.id
    order by vu_le desc
    offset 8
  );
end $$;

revoke all on function public.synchro_signaler(text, text, boolean, text, integer, integer, integer, integer, text, jsonb) from public, anon;
grant execute on function public.synchro_signaler(text, text, boolean, text, integer, integer, integer, integer, text, jsonb) to authenticated, service_role;

-- Chef de section : la même liste qu'avant, avec le test de chaque appareil.
-- Le type de retour change : la fonction est recréée.
drop function if exists public.synchro_appareils_enseignants(public.section_scolaire);

create function public.synchro_appareils_enseignants(p_section public.section_scolaire)
returns table (
  id uuid, compte_id uuid, nom text, libelle text, appareil text, navigateur text,
  navigateur_ancien boolean, version text, derniere_synchro timestamptz, panne_depuis timestamptz,
  attente_depuis timestamptz, en_attente integer, etat text, vu_le timestamptz, controles jsonb,
  appli_absente_depuis timestamptz
)
    language sql stable security definer
    set search_path to 'public'
    as $$
  select s.id, s.compte_id, coalesce(nullif(btrim(c.nom), ''), c.login), coalesce(c.label, ''),
         s.appareil, s.navigateur, s.navigateur_ancien, s.version, s.derniere_synchro, s.panne_depuis,
         s.attente_depuis, s.en_attente, s.etat, s.vu_le, s.controles,
         s.appli_absente_depuis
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
