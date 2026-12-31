-- 20261231160930_dsee_inscrit_ecole.sql
-- Pourquoi : une école s'inscrit elle-même, ce qui est long quand un délégué
-- en accompagne vingt. Un agent de DSEE inscrit maintenant une école depuis
-- son compte : elle naît rangée sous sa DSEE, avec le compte de sa direction.
-- L'agent ne donne JAMAIS l'accord de partage : l'école naît non partagée, et
-- seule sa direction peut dire oui (etat_ecole_declarer).
--
-- L'école et le compte se créent dans la fonction Edge `etat` (action
-- inscrire_ecole). Ici : qui l'a inscrite, et la liste de ces écoles.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.

-- Agent qui a inscrit l'école ; vide : elle s'est inscrite seule, ou EduGest
-- l'a créée.
alter table public.etat_ecoles add column if not exists inscrite_par uuid
  references public.etat_agents (id) on delete set null;

-- Les écoles inscrites par la DSEE de l'agent connecté (par lui ou par un
-- collègue : elles restent suivies quand le délégué change). Seulement ce
-- que la DSEE a elle-même saisi, et où en est l'école : direction jamais
-- connectée, accord en attente, chiffres partagés. Une école du secteur qui
-- s'est inscrite seule sans donner son accord n'y figure pas.
create or replace function public.etat_ecoles_inscrites()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  moi public.etat_agents := public.etat_agent_connecte();
begin
  if moi.niveau <> 'dsee' then
    raise exception 'Seule une DSEE inscrit des écoles.' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', e.id, 'nom', e.nom, 'code', e.code, 'ville', e.extra ->> 'ville', 'inscriteLe', e.created_at,
             'partage', r.partage, 'premiereCo', coalesce(d.premiere_co, false)) order by e.created_at desc, e.id), '[]')
      from public.etat_ecoles r
      join public.ecoles e on e.id = r.ecole_id
      left join lateral (
        select c.premiere_co from public.comptes c
         where c.ecole_id = e.id and c.role = 'direction'
         order by c.created_at, c.id limit 1) d on true
     where r.territoire_id = moi.territoire_id and r.inscrite_par is not null
       and e.actif is not false and e.supprime is not true);
end $$;

revoke all on function public.etat_ecoles_inscrites() from public, anon;
grant execute on function public.etat_ecoles_inscrites() to authenticated;
