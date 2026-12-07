-- 20261207135911_notes_lecture_rapide.sql
-- Pourquoi (constat du 2026-12-07) : lire au SERVEUR les notes d'une année
-- close dépassait le temps limite des requêtes. Les 6 706 notes d'un
-- primaire, en 7 pages de 1 000 : 4,6 s la première page, ~8,4 s les
-- suivantes, puis « canceling statement due to statement timeout ».
-- L'onglet Certificats recevait alors zéro note et imprimait des certificats
-- sans moyenne. Depuis que seules les notes de l'année en cours vont sur les
-- appareils (20261203, règles PowerSync), ces lectures passent par le
-- serveur : archives, attestations, rangement des périodes.
--
-- Cause : les règles d'accès (RLS) de `notes` appelaient leurs fonctions
-- SECURITY DEFINER (auth_ecole_id, auth_role, is_superadmin,
-- has_module_write) pour CHAQUE LIGNE. Une telle fonction n'est jamais
-- « inlinée » : chaque appel refait sa requête sur comptes / ecoles / postes.
-- Et la règle d'écriture notes_write, déclarée FOR ALL, s'appliquait aussi à
-- la lecture : elle était évaluée sur chaque note lue, en plus de
-- notes_select.
--
-- Correctif, À ACCÈS IDENTIQUE :
--  - les fonctions qui ne dépendent pas de la ligne sont appelées sous
--    `(select …)` : Postgres les évalue UNE fois par requête (InitPlan) ;
--  - has_module_write(section_module(section)) s'écrit module par module
--    (section_module ne renvoie que 'primaire' ou 'secondaire', `section`
--    est NOT NULL) : même résultat, chaque module évalué une fois ;
--  - notes_write (FOR ALL) est remplacée par trois règles INSERT / UPDATE /
--    DELETE, aux mêmes conditions. La lecture n'en dépend plus : ce qu'elle
--    ouvrait en lecture, notes_select l'ouvrait déjà (même école, compte non
--    parent ; un compte parent n'a ni droit d'écriture de module ni classe
--    d'enseignant, et un utilisateur n'a qu'un compte : comptes_user_id_key).
--    Une écriture qui relit sa ligne (RETURNING, upsert) la relit par
--    notes_select, ouverte à tout compte non parent de l'école.
-- teacher_can_write_note dépend de la ligne (élève, matière, section) : elle
-- reste appelée telle quelle, à l'écriture seulement.
--
-- ⚠️ Ne pas recréer notes_write : les vieux scripts de supabase/historique/
-- (rls.sql, teacher-security.sql, postes.sql, restaurer-gardes.sql) la
-- déclarent encore FOR ALL ; la rejouer remettrait l'évaluation par ligne à
-- chaque lecture.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.
--
-- Toute la migration tient dans une transaction : aucun instant sans règle.

-- ── Lecture ─────────────────────────────────────────────────────────────────
drop policy if exists notes_select on public.notes;
create policy notes_select on public.notes
  for select to authenticated
  using (
    ecole_id = (select public.auth_ecole_id())
    and (
      (select public.auth_role()) <> 'parent'::public.role_compte
      or eleve_id in (select public.my_eleve_ids())
    )
  );

-- ── Super-administrateur (lecture et écriture) ─────────────────────────────
drop policy if exists notes_superadmin on public.notes;
create policy notes_superadmin on public.notes
  for all to authenticated
  using ((select public.is_superadmin()))
  with check ((select public.is_superadmin()));

-- ── Écriture : mêmes conditions que l'ancienne notes_write ─────────────────
-- Condition d'écriture sur une note :
--   même école
--   ET ( droit d'écriture du module de sa section
--        OU professeur de cet élève pour cette matière ).
drop policy if exists notes_write on public.notes;

drop policy if exists notes_insert on public.notes;
create policy notes_insert on public.notes
  for insert to authenticated
  with check (
    ecole_id = (select public.auth_ecole_id())
    and (
      (public.section_module(section) = 'primaire' and (select public.has_module_write('primaire')))
      or (public.section_module(section) = 'secondaire' and (select public.has_module_write('secondaire')))
      or public.teacher_can_write_note(eleve_id, matiere, section)
    )
  );

drop policy if exists notes_update on public.notes;
create policy notes_update on public.notes
  for update to authenticated
  using (
    ecole_id = (select public.auth_ecole_id())
    and (
      (public.section_module(section) = 'primaire' and (select public.has_module_write('primaire')))
      or (public.section_module(section) = 'secondaire' and (select public.has_module_write('secondaire')))
      or public.teacher_can_write_note(eleve_id, matiere, section)
    )
  )
  with check (
    ecole_id = (select public.auth_ecole_id())
    and (
      (public.section_module(section) = 'primaire' and (select public.has_module_write('primaire')))
      or (public.section_module(section) = 'secondaire' and (select public.has_module_write('secondaire')))
      or public.teacher_can_write_note(eleve_id, matiere, section)
    )
  );

drop policy if exists notes_delete on public.notes;
create policy notes_delete on public.notes
  for delete to authenticated
  using (
    ecole_id = (select public.auth_ecole_id())
    and (
      (public.section_module(section) = 'primaire' and (select public.has_module_write('primaire')))
      or (public.section_module(section) = 'secondaire' and (select public.has_module_write('secondaire')))
      or public.teacher_can_write_note(eleve_id, matiere, section)
    )
  );
