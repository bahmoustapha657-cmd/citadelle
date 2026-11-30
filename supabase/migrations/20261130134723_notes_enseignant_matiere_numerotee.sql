-- 20261130134723_notes_enseignant_matiere_numerotee.sql
-- Pourquoi : des notes saisies au portail enseignant disparaissaient de
-- l'écran. La base les refusait, et le refus ne laissait aucune trace.
--
-- 1. Matière numérotée. Pour distinguer deux professeurs d'une même matière,
--    l'école numérote la matière de leur profil (« Mathématiques 1 »,
--    « Physique 2 »). Aucune matière ne porte ce nom, et la règle refusait
--    toute note de ces comptes au secondaire. Le numéro final est désormais
--    ôté avant la comparaison : « Mathématiques 1 » note en Mathématiques et
--    dans les matières qui y sont rattachées. Le front applique la même
--    règle (src/matiere-nature.js : sansNumero). Le reste de la fonction est
--    inchangé : périmètre de classes (enseignant_classes), maternelle et
--    primaire sans filtre matière, rattachement (extra.rattachement).
--
-- 2. Journal des refus. Quand le serveur refuse une saisie faite hors ligne,
--    l'application écrit une ligne au journal de l'école (refus-ecriture.js,
--    champ extra.refus) pour que la direction la voie. La policy n'acceptait
--    que le personnel : le refus d'une note d'enseignant était lui-même
--    refusé, sans trace. Un enseignant peut désormais AJOUTER une ligne de
--    refus au journal de SON école, et rien d'autre. Il ne lit, ne modifie ni
--    ne supprime le journal (policies historique_select, _update et _delete
--    inchangées).
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.

create or replace function public.teacher_can_write_note(
    p_eleve uuid, p_matiere text, p_section section_scolaire) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from comptes c
    join enseignant_classes ec on ec.compte_id = c.id
    join eleves e on e.ecole_id = ec.ecole_id
                 and e.section = ec.section and e.classe = ec.classe
    where c.user_id = auth.uid()
      and e.id = p_eleve
      and e.section = p_section
      and (ec.section::text in ('primaire', 'prescolaire')
           or (coalesce(btrim(c.matiere), '') <> ''
               and (lower(btrim(p_matiere)) in (
                      lower(btrim(c.matiere)),
                      regexp_replace(lower(btrim(c.matiere)), '\s+[0-9]+$', ''))
                    or exists (
                      select 1 from matieres m
                      where m.ecole_id = e.ecole_id
                        and m.section = e.section
                        and lower(btrim(m.nom)) = lower(btrim(p_matiere))
                        and lower(btrim(coalesce(m.extra->>'rattachement', ''))) in (
                              lower(btrim(c.matiere)),
                              regexp_replace(lower(btrim(c.matiere)), '\s+[0-9]+$', ''))))))
  );
$$;
-- `create or replace` garde les droits d'exécution existants (baseline).

drop policy if exists historique_insert on public.historique;
create policy historique_insert on public.historique
  for insert to authenticated
  with check (
    ecole_id = public.auth_ecole_id()
    and (
      public.is_staff()
      or (public.auth_role() = 'enseignant'
          and jsonb_typeof(extra -> 'refus') = 'object'
          and octet_length(extra::text) <= 20000)
    )
  );
