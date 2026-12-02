-- 20261202102447_eleves_cree_par.sql
-- Pourquoi : la base ne gardait pas l'auteur d'une fiche élève. Une direction
-- qui demandait « quels élèves ce compte a-t-il inscrits ? » n'avait que
-- created_at (heure d'arrivée au serveur, pas celle de la saisie hors ligne)
-- et des recoupements. Chaque nouvelle fiche porte désormais le compte qui
-- l'a envoyée : `cree_par` = auth.uid() de la session (comptes.user_id).
--
-- L'application garde en plus, dans extra.creePar, le nom du compte et
-- l'heure du geste sur l'appareil, et écrit « Élève inscrit » au journal
-- (src/inscription-auteur.js). La colonne couvre ce que l'application ne
-- voit pas : une version pas encore à jour, l'accueil d'un élève transféré
-- (transfert_accepter, appelée avec la session de l'école d'accueil). Une
-- saisie hors ligne part avec la session de son auteur, même si un autre
-- compte s'est connecté entre-temps (saisies-de-cote.js) : cree_par est bien
-- celui qui a inscrit.
--
-- Fiches existantes : cree_par reste vide (colonne ajoutée SANS valeur par
-- défaut, posée ensuite) — rien n'est repris.
-- Ni lue ni écrite par l'application : absente du schéma local PowerSync
-- (src/backend/powersync/schema.js), comme created_at. Une écriture venue
-- de l'appareil ne la mentionne donc jamais ; la valeur par défaut et le
-- déclencheur la posent.
-- Déclencheur : à l'insertion, la session fait foi (une valeur envoyée par
-- l'appareil est ignorée) ; sans session (service_role : sauvegarde
-- remontée, maintenance), la valeur fournie est gardée. Ensuite, elle ne
-- change plus.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.

alter table public.eleves add column if not exists cree_par uuid;
alter table public.eleves alter column cree_par set default auth.uid();

comment on column public.eleves.cree_par is
  'Compte qui a créé la fiche (auth.uid() de la session, = comptes.user_id). Vide pour les fiches créées avant cette colonne (2026-12) ou par le service_role sans valeur.';

create or replace function public.eleves_cree_par() returns trigger
    language plpgsql
    set search_path to 'public'
    as $$
begin
  if tg_op = 'INSERT' then
    new.cree_par := coalesce(auth.uid(), new.cree_par);
  else
    new.cree_par := old.cree_par;
  end if;
  return new;
end; $$;

revoke all on function public.eleves_cree_par() from public, anon, authenticated;

drop trigger if exists trg_eleves_cree_par on public.eleves;
create trigger trg_eleves_cree_par
  before insert or update of cree_par on public.eleves
  for each row execute function public.eleves_cree_par();
