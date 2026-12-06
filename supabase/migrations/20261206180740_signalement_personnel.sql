-- 20261206180740_signalement_personnel.sql
-- Pourquoi : un chef de section ne pouvait pas signaler l'absence, le retard
-- ou le cours non assuré d'un enseignant de sa section. Le registre des
-- présences du personnel (`presences`, Comptabilité → 🕘 Présences) est
-- réservé au module Comptabilité, que le chef de section n'a pas. Il peut
-- désormais y AJOUTER un signalement « en attente » pour un enseignant de
-- sa section ; la Direction ou la comptabilité décide ensuite (justifié :
-- payé ; injustifié : retenue), comme pour toute ligne du registre.
--
-- Ce que la base garantit au chef de section (la comptabilité garde tous ses
-- droits par la policy presences_write) :
--  - il n'ajoute qu'un signalement (`extra.origine` = 'chef_section') SANS
--    décision : « en attente » (absence, retard, cours non assuré) ou « pour
--    information » (autre) ;
--  - pour un enseignant de SA section (fiche `enseignants` de son école, dont
--    il écrit la section), sous le nom et la section de paie de cette fiche
--    (maternelle et primaire → « Primaire » ; collège et lycée →
--    « Secondaire ») : il ne peut viser ni le personnel, ni une autre section ;
--  - à son propre nom (`extra.signaleParCompte` = son compte) ;
--  - il relit les signalements de sa section, pas le reste du registre ;
--  - il retire le sien tant que personne n'a tranché.
--
-- Pas de changement des règles PowerSync : le registre reste dans le flux de
-- la comptabilité ; l'écran du chef de section lit et écrit sur le serveur.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.

-- Section de paie d'une section scolaire (src/signalement-personnel.js →
-- sectionPaieDe) : la maternelle est payée avec le primaire.
create or replace function public.section_paie(p_section public.section_scolaire) returns text
  language sql immutable set search_path = public as $$
  select case section_module(p_section) when 'primaire' then 'Primaire' else 'Secondaire' end;
$$;

-- Le compte connecté écrit-il la section de paie `p_section` ('Primaire',
-- 'Secondaire') ? Le personnel ('Personnel') n'est d'aucune section.
create or replace function public.ecrit_section_paie(p_section text) returns boolean
  language sql stable security definer set search_path = public as $$
  select case p_section
    when 'Primaire' then has_module_write('primaire')
    when 'Secondaire' then has_module_write('secondaire')
    else false
  end;
$$;

-- Un signalement que le compte connecté peut AJOUTER (extra d'une ligne de
-- `presences`, forme de src/signalement-personnel.js).
create or replace function public.presence_signalement_valide(p_extra jsonb) returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce(
    p_extra ->> 'origine' = 'chef_section'
    and p_extra ->> 'type' in ('absence', 'retard', 'cours_non_assure', 'autre')
    -- Aucune décision : c'est à la Direction ou à la comptabilité de trancher.
    and p_extra ->> 'statut' = case p_extra ->> 'type' when 'autre' then 'information' else 'en_attente' end
    and p_extra ->> 'decidePar' is null
    and coalesce(p_extra ->> 'duree', 'journee') in ('journee', 'demi')
    and p_extra ->> 'signaleParCompte' = my_compte_id()::text
    and exists (
      select 1 from enseignants e
      where e.id = case when p_extra ->> 'enseignantId'
                          ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                        then (p_extra ->> 'enseignantId')::uuid end
        and e.ecole_id = auth_ecole_id()
        and has_module_write(section_module(e.section))
        and p_extra ->> 'section' = section_paie(e.section)
        -- Le nom de la fiche, celui que la paie rapproche (buildTeacherFullName).
        and lower(btrim(regexp_replace(coalesce(e.prenom, '') || ' ' || coalesce(e.nom, ''), '\s+', ' ', 'g')))
          = lower(btrim(regexp_replace(coalesce(p_extra ->> 'agentNom', ''), '\s+', ' ', 'g')))
    ), false);
$$;

-- Un signalement que le compte connecté peut LIRE : ceux de sa section.
create or replace function public.presence_signalement_lisible(p_extra jsonb) returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce(p_extra ->> 'origine' = 'chef_section' and ecrit_section_paie(p_extra ->> 'section'), false);
$$;

-- Un signalement que le compte connecté peut RETIRER : le sien, tant que
-- personne n'a tranché.
create or replace function public.presence_signalement_retirable(p_extra jsonb) returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce(
    presence_signalement_lisible(p_extra)
    and p_extra ->> 'signaleParCompte' = my_compte_id()::text
    and p_extra ->> 'statut' in ('en_attente', 'information'), false);
$$;

drop policy if exists presences_signalement_select on public.presences;
create policy presences_signalement_select on public.presences for select to authenticated
  using (ecole_id = public.auth_ecole_id() and public.presence_signalement_lisible(extra));

drop policy if exists presences_signalement_insert on public.presences;
create policy presences_signalement_insert on public.presences for insert to authenticated
  with check (ecole_id = public.auth_ecole_id()
    and "date" ~ '^\d{4}-\d{2}-\d{2}$'
    and public.presence_signalement_valide(extra));

drop policy if exists presences_signalement_delete on public.presences;
create policy presences_signalement_delete on public.presences for delete to authenticated
  using (ecole_id = public.auth_ecole_id() and public.presence_signalement_retirable(extra));

-- Fonctions des policies : exécutées avec les droits de l'appelant
-- (authenticated). Jamais à PUBLIC (cf. piège EXECUTE des SECURITY DEFINER).
revoke all on function public.section_paie(public.section_scolaire) from public, anon;
revoke all on function public.ecrit_section_paie(text) from public, anon;
revoke all on function public.presence_signalement_valide(jsonb) from public, anon;
revoke all on function public.presence_signalement_lisible(jsonb) from public, anon;
revoke all on function public.presence_signalement_retirable(jsonb) from public, anon;
grant execute on function public.section_paie(public.section_scolaire) to authenticated, service_role;
grant execute on function public.ecrit_section_paie(text) to authenticated, service_role;
grant execute on function public.presence_signalement_valide(jsonb) to authenticated, service_role;
grant execute on function public.presence_signalement_lisible(jsonb) to authenticated, service_role;
grant execute on function public.presence_signalement_retirable(jsonb) to authenticated, service_role;
