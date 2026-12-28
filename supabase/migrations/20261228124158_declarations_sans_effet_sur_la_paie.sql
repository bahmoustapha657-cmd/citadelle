-- 20261228124158_declarations_sans_effet_sur_la_paie.sql
-- Pourquoi (demande du 2026-12-28) : une leçon déclarée « pas faite » par
-- l'enseignant ne doit JAMAIS toucher son salaire. Seul compte ce que le
-- responsable coche lui-même : le professeur absent ou en retard.
--
-- Le chef de section garde deux réponses : « justifié » et « à rattraper ».
-- « Compter comme non effectué », qui écrivait une ligne dans `enseignements`,
-- disparaît : aucune fonction des déclarations n'écrit plus dans ce cahier.
--
-- Les colonnes enseignement_id et a_verifier restent : le front encore en ligne
-- les lit. enseignement_id ne se remplit plus.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.

create or replace function public.declaration_lecon_decider(p_id uuid, p_declare_le timestamptz, p_decision text default null)
returns void
  language plpgsql security definer set search_path = public as $$
declare
  d declarations_lecons;
  v_qui text;
begin
  select * into d from declarations_lecons where id = p_id for update;
  if d.id is null or d.ecole_id is distinct from auth_ecole_id()
     or not has_module_write(section_module(d.section)) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if d.declare_le is distinct from p_declare_le then
    raise exception 'L''enseignant a changé sa réponse : actualisez la liste avant de décider.' using errcode = 'P0001';
  end if;
  -- Un écran pas encore mis à jour propose toujours ce choix.
  if p_decision = 'non_effectue' then
    raise exception 'Une leçon déclarée pas faite ne touche plus le salaire : rechargez la page.' using errcode = 'P0001';
  end if;
  if p_decision is not null and p_decision not in ('justifie', 'a_rattraper') then
    raise exception 'Décision inconnue.' using errcode = '22023';
  end if;
  if d.etat <> 'pas_faite' and p_decision is not null then
    raise exception 'Cette leçon n''est plus déclarée « pas faite » : actualisez la liste.' using errcode = 'P0001';
  end if;
  select coalesce(nullif(btrim(x.nom), ''), x.login) into v_qui from comptes x where x.id = my_compte_id();

  update declarations_lecons
     set decision = p_decision,
         decision_etat = case when p_decision is not null then d.etat end,
         decide_par = case when p_decision is not null then coalesce(v_qui, '') else '' end,
         decide_le = case when p_decision is not null then now() end
   where id = d.id;
end;
$$;

revoke all on function public.declaration_lecon_decider(uuid, timestamptz, text) from public, anon;
grant execute on function public.declaration_lecon_decider(uuid, timestamptz, text) to authenticated;

-- Décomptes déjà faits avec l'ancien écran : la ligne « Non effectué » qu'il a
-- écrite s'en va, et la leçon revient au chef. Une ligne changée depuis à la
-- main (« Absent »…) est la décision du responsable : elle reste.
delete from public.enseignements e
 using public.declarations_lecons d
 where e.id = d.enseignement_id and e.extra ->> 'statut' = 'Non effectué';

update public.declarations_lecons
   set decision = null, decision_etat = null, decide_par = '', decide_le = null, enseignement_id = null
 where decision = 'non_effectue' or enseignement_id is not null;

comment on column public.declarations_lecons.enseignement_id is
  'Plus rempli depuis le 2026-12-28 : une déclaration n''écrit jamais dans le cahier qui compte pour la paie.';
