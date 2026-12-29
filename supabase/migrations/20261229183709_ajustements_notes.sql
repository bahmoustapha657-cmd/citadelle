-- 20261229183709_ajustements_notes.sql
-- Pourquoi (demande du 2026-12-29) : après la saisie des enseignants, le chef
-- de section veut revoir les notes d'une classe d'un seul coup (+1 ou −1 pour
-- tous) ou repêcher quelques élèves proches de la moyenne. Il ne pouvait le
-- faire que note par note, et chaque changement écrasait la note de
-- l'enseignant sans aucune trace.
--
-- La note ajustée reste dans `notes.note` : bulletins, rangs, portails et
-- statistiques la lisent sans rien changer. La note de l'enseignant est gardée
-- à côté (`note_origine`), avec l'ajustement qui l'a changée.
--
-- Ce que la base garantit :
--  - seul qui écrit la section ajuste (chef de section, Direction) ;
--  - toute la classe change, ou rien : une note modifiée depuis l'aperçu fait
--    tout refuser ;
--  - motif obligatoire, auteur et date gardés, trace au journal de l'école ;
--  - jamais hors du barème, ni plus loin de la note de l'enseignant que le
--    plafond de la Direction (ecoles.extra.ajustementNotes), même en ajustant
--    plusieurs fois ;
--  - l'enseignant ne peut ni écraser ni supprimer une note ajustée, mais sa
--    correction n'est pas perdue (voir notes_garde_ajustement) ;
--  - annuler remet les notes d'avant, le plus récent ajustement d'abord.
--
-- PowerSync : les règles de synchro lisent `notes.*`, rien à y changer. Les
-- deux nouvelles tables se lisent sur le serveur : ajuster demande du réseau.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.

create table if not exists public.ajustements_notes (
    id uuid primary key default gen_random_uuid(),
    ecole_id uuid not null references public.ecoles(id) on delete cascade,
    section public.section_scolaire not null,
    classe text not null,
    annee text not null,
    periode text not null,
    genre text not null check (genre in ('classe', 'repechage')),
    -- « classe » : points ajoutés (ou retirés) à chaque note.
    points numeric,
    -- « repechage » : moyenne visée.
    cible numeric,
    -- Vides = toutes les matières, toutes les évaluations.
    matiere text,
    type_note text,
    motif text not null check (char_length(motif) between 3 and 300),
    -- Le compte peut disparaître (départ) : l'ajustement reste, signé.
    compte_id uuid references public.comptes(id) on delete set null,
    auteur_nom text not null default '',
    nb_notes integer not null default 0,
    nb_eleves integer not null default 0,
    -- Moyennes avant et après, telles que l'aperçu les a montrées.
    resume jsonb not null default '{}'::jsonb check (jsonb_typeof(resume) = 'object'),
    annule_le timestamptz,
    annule_par text,
    created_at timestamptz not null default clock_timestamp()
);
create index if not exists ajustements_notes_ecole_idx
  on public.ajustements_notes (ecole_id, section, annee, created_at desc);

-- Une ligne par note touchée : de quoi tout remettre comme avant.
create table if not exists public.ajustements_notes_lignes (
    ajustement_id uuid not null references public.ajustements_notes(id) on delete cascade,
    note_id uuid not null references public.notes(id) on delete cascade,
    avant numeric not null,
    apres numeric not null,
    -- Ajustement qui portait déjà la note, s'il y en avait un.
    precedent uuid,
    primary key (ajustement_id, note_id)
);
create index if not exists ajustements_notes_lignes_note_idx on public.ajustements_notes_lignes (note_id);

alter table public.notes add column if not exists note_origine numeric;
alter table public.notes add column if not exists ajustement_id uuid
  references public.ajustements_notes(id) on delete set null;
create index if not exists notes_ajustement_idx on public.notes (ajustement_id) where ajustement_id is not null;

comment on column public.notes.note_origine is
  'Note de l''enseignant avant ajustement par le chef de section. Vide = note non ajustée.';
comment on column public.notes.ajustement_id is
  'Dernier ajustement appliqué à la note (ajustements_notes). Écrit par ajuster_notes et annuler_ajustement_notes seulement.';

-- École en lecture seule (abonnement expiré, hors service) : rien ne s'écrit.
drop trigger if exists trg_garde_ecriture_ecole on public.ajustements_notes;
create trigger trg_garde_ecriture_ecole before insert or delete or update on public.ajustements_notes
  for each statement execute function public.garde_ecriture_ecole();

-- Lecture : qui lit la section. Écriture : par les fonctions ci-dessous seulement.
alter table public.ajustements_notes enable row level security;
alter table public.ajustements_notes_lignes enable row level security;
revoke all on table public.ajustements_notes from anon;
revoke all on table public.ajustements_notes_lignes from anon;
revoke insert, update, delete, truncate on table public.ajustements_notes from authenticated;
revoke insert, update, delete, truncate on table public.ajustements_notes_lignes from authenticated;

drop policy if exists ajustements_notes_select on public.ajustements_notes;
create policy ajustements_notes_select on public.ajustements_notes
  for select to authenticated
  using (ecole_id = (select public.auth_ecole_id()) and public.has_module_read(public.section_module(section)));
drop policy if exists ajustements_notes_superadmin on public.ajustements_notes;
create policy ajustements_notes_superadmin on public.ajustements_notes
  to authenticated
  using (public.is_superadmin()) with check (public.is_superadmin());

drop policy if exists ajustements_notes_lignes_select on public.ajustements_notes_lignes;
create policy ajustements_notes_lignes_select on public.ajustements_notes_lignes
  for select to authenticated
  using (exists (select 1 from public.ajustements_notes a where a.id = ajustement_id));

-- ── Garde de la note ajustée ───────────────────────────────────────────────
-- SECURITY INVOKER exprès : une écriture de l'application arrive avec le rôle
-- `authenticated` ; celles des fonctions ci-dessous (propriétaire), des scripts
-- et des suppressions en cascade ne sont pas concernées.
--
-- Écriture de l'application sur une note ajustée :
--  - par qui écrit la section : il corrige la note lui-même. Sa valeur fait
--    foi, la note sort de l'ajustement ;
--  - par l'enseignant, dont l'application verrouille ces notes : c'est un
--    téléphone pas encore à jour, ou une saisie faite hors ligne avant
--    l'ajustement. La note d'origine renvoyée telle quelle ne change rien ; une
--    vraie correction devient la note d'origine, et l'écart de l'ajustement s'y
--    ajoute. Refuser aurait perdu sa saisie.
create or replace function public.notes_garde_ajustement() returns trigger
  language plpgsql set search_path = public as $$
declare
  bareme numeric;
begin
  if current_user not in ('authenticated', 'anon') then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'INSERT' then
    new.note_origine := null;
    new.ajustement_id := null;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.ajustement_id is not null and not has_module_write(section_module(old.section)) then
      raise exception 'Note ajustée par le chef de section : lui seul peut la supprimer.' using errcode = '42501';
    end if;
    return old;
  end if;

  new.note_origine := old.note_origine;
  new.ajustement_id := old.ajustement_id;
  if old.note_origine is null or new.note is not distinct from old.note then
    return new;
  end if;
  if has_module_write(section_module(old.section)) then
    new.note_origine := null;
    new.ajustement_id := null;
  elsif new.note = old.note_origine then
    new.note := old.note;
  else
    bareme := case when section_module(old.section) = 'primaire' then 10 else 20 end;
    new.note_origine := new.note;
    new.note := least(bareme, greatest(0, new.note + old.note - old.note_origine));
  end if;
  return new;
end $$;
revoke all on function public.notes_garde_ajustement() from public, anon, authenticated;

drop trigger if exists trg_notes_garde_ajustement on public.notes;
create trigger trg_notes_garde_ajustement before insert or update or delete on public.notes
  for each row execute function public.notes_garde_ajustement();

-- ── Plafond de la Direction ────────────────────────────────────────────────
-- Écart permis avec la note de l'enseignant : 2 points sur 20 au secondaire,
-- 1 sur 10 en maternelle et au primaire, sauf réglage de l'école. 0 = outil
-- fermé. Même lecture que plafondAjustement (src/ajustement-notes.js).
create or replace function public.ajustement_notes_plafond(p_ecole uuid, p_section public.section_scolaire)
returns numeric
  language sql stable security definer set search_path = public as $$
  select case
    when v.regle ~ '^\d{1,2}(\.\d{1,2})?$' then least(v.regle::numeric, case when v.module = 'primaire' then 5 else 10 end)
    when v.module = 'primaire' then 1 else 2 end
  from (select section_module(p_section) as module,
               (select e.extra -> 'ajustementNotes' ->> section_module(p_section) from ecoles e where e.id = p_ecole) as regle) v;
$$;

create or replace function public.ajustement_notes_journal(p_ecole uuid, p_action text, p_auteur text, p_details text)
returns void
  language sql security definer set search_path = public as $$
  insert into historique (ecole_id, extra) values (p_ecole, jsonb_build_object(
    'action', p_action, 'auteur', p_auteur, 'details', p_details,
    'date', floor(extract(epoch from clock_timestamp()) * 1000)::bigint));
$$;

-- « 1 », « 0,5 » : sans zéros inutiles, virgule française (journal).
create or replace function public.ajustement_notes_nombre(p numeric) returns text
  language sql immutable set search_path = public as $$
  select replace(trim_scale(p)::text, '.', ',');
$$;

-- ── Ajuster ────────────────────────────────────────────────────────────────
-- `p_lignes` : [{ id, avant, apres }], les notes telles que l'aperçu les a
-- montrées. Tout passe, ou rien.
create or replace function public.ajuster_notes(
    p_section text, p_classe text, p_annee text, p_periode text, p_genre text,
    p_lignes jsonb, p_motif text, p_points numeric default null, p_cible numeric default null,
    p_matiere text default null, p_type text default null, p_resume jsonb default '{}'::jsonb)
returns uuid
  language plpgsql security definer set search_path = public as $$
declare
  v_ecole uuid := auth_ecole_id();
  v_section section_scolaire;
  v_module text;
  v_bareme numeric;
  v_plafond numeric;
  v_officielle text;
  v_motif text := left(btrim(coalesce(p_motif, '')), 300);
  v_matiere text := nullif(btrim(coalesce(p_matiere, '')), '');
  v_type text := nullif(btrim(coalesce(p_type, '')), '');
  v_qui text;
  v_nb integer;
  v_ok integer;
  v_eleves integer;
  v_id uuid := gen_random_uuid();
begin
  if v_ecole is null or p_section is null or p_section not in ('prescolaire', 'primaire', 'college', 'lycee') then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  v_section := p_section::section_scolaire;
  v_module := section_module(v_section);
  if not has_module_write(v_module) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if char_length(v_motif) < 3 then
    raise exception 'Écrivez le motif de l''ajustement.' using errcode = '22023';
  end if;
  if p_genre is null or p_genre not in ('classe', 'repechage')
     or (p_genre = 'classe' and coalesce(p_points, 0) = 0) then
    raise exception 'Ajustement invalide.' using errcode = '22023';
  end if;
  -- Une année close ne se retouche pas.
  select nullif(btrim(e.extra ->> 'anneeScolaire'), '') into v_officielle from ecoles e where e.id = v_ecole;
  if v_officielle is not null and v_officielle is distinct from p_annee then
    raise exception 'L''année % n''est pas l''année en cours : ses notes ne s''ajustent plus.', p_annee using errcode = '22023';
  end if;
  v_bareme := case when v_module = 'primaire' then 10 else 20 end;
  v_plafond := ajustement_notes_plafond(v_ecole, v_section);
  if v_plafond <= 0 then
    raise exception 'La Direction a fermé l''ajustement des notes.' using errcode = '42501';
  end if;
  if p_genre = 'classe' and abs(p_points) > v_plafond then
    raise exception 'La Direction limite l''ajustement à % point(s).', ajustement_notes_nombre(v_plafond) using errcode = '22023';
  end if;
  if jsonb_typeof(p_lignes) is distinct from 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Aucune note à ajuster.' using errcode = '22023';
  end if;
  v_nb := jsonb_array_length(p_lignes);
  if v_nb > 8000 then
    raise exception 'Trop de notes en une fois : choisissez une matière.' using errcode = '22023';
  end if;
  if pg_column_size(coalesce(p_resume, '{}'::jsonb)) > 100000 then
    raise exception 'Ajustement invalide.' using errcode = '22023';
  end if;

  perform 1 from notes n
   where n.id in (select l.id from jsonb_to_recordset(p_lignes) as l(id uuid))
   order by n.id for update;

  -- Chaque note est bien de cette classe, de cette période, et de l'école.
  select count(distinct n.id), count(distinct n.eleve_id) into v_ok, v_eleves
  from jsonb_to_recordset(p_lignes) as l(id uuid)
  join notes n on n.id = l.id
  join eleves e on e.id = n.eleve_id
  where n.ecole_id = v_ecole and n.section = v_section and n.annee = p_annee and n.periode = p_periode
    and e.ecole_id = v_ecole and e.classe = p_classe
    and (v_matiere is null or n.matiere = v_matiere);
  if v_ok <> v_nb then
    raise exception 'Des notes ont été supprimées ou déplacées depuis l''aperçu : refaites l''aperçu.' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_lignes) as l(id uuid, avant numeric, apres numeric)
             join notes n on n.id = l.id where n.note is distinct from l.avant) then
    raise exception 'Des notes ont changé depuis l''aperçu : refaites l''aperçu.' using errcode = 'P0001';
  end if;

  -- Barème et plafond, comptés depuis la note de l'enseignant.
  if exists (select 1 from jsonb_to_recordset(p_lignes) as l(id uuid, avant numeric, apres numeric)
             join notes n on n.id = l.id
             where l.apres is null or l.apres = l.avant or l.apres < 0 or l.apres > v_bareme
                or abs(l.apres - coalesce(n.note_origine, n.note)) > v_plafond + 0.005) then
    raise exception 'Une note sortirait du barème, ou s''éloignerait de plus de % point(s) de celle de l''enseignant.',
      ajustement_notes_nombre(v_plafond) using errcode = '22023';
  end if;
  -- Toute la classe : la même règle pour chaque note, aucune exception glissée.
  if p_genre = 'classe' and exists (
    select 1 from jsonb_to_recordset(p_lignes) as l(id uuid, avant numeric, apres numeric)
    join notes n on n.id = l.id
    where abs(l.apres - least(v_bareme, coalesce(n.note_origine, n.note) + v_plafond,
                              greatest(0, coalesce(n.note_origine, n.note) - v_plafond, l.avant + p_points))) > 0.0101) then
    raise exception 'Ajustement invalide : refaites l''aperçu.' using errcode = '22023';
  end if;
  -- Repêcher, c'est monter.
  if p_genre = 'repechage' and exists (
    select 1 from jsonb_to_recordset(p_lignes) as l(id uuid, avant numeric, apres numeric) where l.apres < l.avant) then
    raise exception 'Un repêchage ne baisse aucune note.' using errcode = '22023';
  end if;

  select coalesce(nullif(btrim(c.nom), ''), c.login) into v_qui from comptes c where c.id = my_compte_id();
  insert into ajustements_notes (id, ecole_id, section, classe, annee, periode, genre, points, cible, matiere, type_note,
                                 motif, compte_id, auteur_nom, nb_notes, nb_eleves, resume)
  values (v_id, v_ecole, v_section, p_classe, p_annee, p_periode, p_genre,
          case when p_genre = 'classe' then p_points end, case when p_genre = 'repechage' then p_cible end,
          v_matiere, v_type, v_motif, my_compte_id(), coalesce(v_qui, ''), v_nb, v_eleves, coalesce(p_resume, '{}'::jsonb));

  insert into ajustements_notes_lignes (ajustement_id, note_id, avant, apres, precedent)
  select v_id, n.id, n.note, round(l.apres, 2), n.ajustement_id
  from jsonb_to_recordset(p_lignes) as l(id uuid, apres numeric) join notes n on n.id = l.id;

  update notes n
     set note_origine = coalesce(n.note_origine, n.note), note = l.apres, ajustement_id = v_id
    from ajustements_notes_lignes l
   where l.ajustement_id = v_id and l.note_id = n.id;

  perform ajustement_notes_journal(v_ecole,
    case when p_genre = 'classe' then 'Notes d''une classe ajustées' else 'Élèves repêchés' end, coalesce(v_qui, ''),
    format('%s — %s — %s%s — %s élève(s), %s note(s). Motif : %s', p_classe, p_periode,
      case when p_genre = 'classe'
        then format('%s%s point(s)', case when p_points > 0 then '+' else '' end, ajustement_notes_nombre(p_points))
        else format('moyenne visée %s', coalesce(ajustement_notes_nombre(p_cible), '?')) end,
      case when p_genre = 'repechage' then '' else
        ', ' || coalesce(v_matiere, 'toutes les matières') || coalesce(' (' || v_type || ')', '') end,
      v_eleves, v_nb, v_motif));
  return v_id;
end $$;

-- ── Annuler ────────────────────────────────────────────────────────────────
-- Remet les notes d'avant l'ajustement. Une note corrigée à la main depuis est
-- sortie de l'ajustement : elle reste telle quelle, et l'appelant le sait.
create or replace function public.annuler_ajustement_notes(p_id uuid) returns jsonb
  language plpgsql security definer set search_path = public as $$
declare
  a ajustements_notes;
  v_officielle text;
  v_bareme numeric;
  v_qui text;
  v_remises integer;
  v_lignes integer;
begin
  select * into a from ajustements_notes where id = p_id for update;
  if a.id is null or a.ecole_id is distinct from auth_ecole_id()
     or not has_module_write(section_module(a.section)) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if a.annule_le is not null then
    raise exception 'Cet ajustement est déjà annulé.' using errcode = 'P0001';
  end if;
  select nullif(btrim(e.extra ->> 'anneeScolaire'), '') into v_officielle from ecoles e where e.id = a.ecole_id;
  if v_officielle is not null and v_officielle is distinct from a.annee then
    raise exception 'L''année % n''est pas l''année en cours : ses notes ne s''ajustent plus.', a.annee using errcode = '22023';
  end if;

  perform 1 from notes n
   where n.id in (select l.note_id from ajustements_notes_lignes l where l.ajustement_id = a.id)
   order by n.id for update;
  if exists (select 1 from ajustements_notes_lignes l
             join notes n on n.id = l.note_id
             join ajustements_notes x on x.id = n.ajustement_id
             where l.ajustement_id = a.id and x.id <> a.id and x.created_at > a.created_at) then
    raise exception 'Un ajustement plus récent touche ces notes : annulez-le d''abord.' using errcode = 'P0001';
  end if;

  v_bareme := case when section_module(a.section) = 'primaire' then 10 else 20 end;
  update notes n
     set note = case
           -- Premier ajustement de la note : retour à celle de l'enseignant.
           when l.precedent is null then n.note_origine
           when n.note = l.apres then l.avant
           -- L'enseignant l'a corrigée entre-temps : on retire l'écart.
           else least(v_bareme, greatest(0, n.note - (l.apres - l.avant))) end,
         note_origine = case when l.precedent is null then null else n.note_origine end,
         ajustement_id = l.precedent
    from ajustements_notes_lignes l
   where l.ajustement_id = a.id and l.note_id = n.id and n.ajustement_id = a.id;
  get diagnostics v_remises = row_count;
  select count(*) into v_lignes from ajustements_notes_lignes l where l.ajustement_id = a.id;

  select coalesce(nullif(btrim(c.nom), ''), c.login) into v_qui from comptes c where c.id = my_compte_id();
  update ajustements_notes set annule_le = clock_timestamp(), annule_par = coalesce(v_qui, '') where id = a.id;
  perform ajustement_notes_journal(a.ecole_id, 'Ajustement de notes annulé', coalesce(v_qui, ''),
    format('%s — %s — ajustement de %s du %s : %s note(s) remise(s) comme avant%s', a.classe, a.periode, a.auteur_nom,
      to_char(a.created_at, 'DD/MM/YYYY'), v_remises,
      case when v_lignes > v_remises then format(', %s corrigée(s) à la main depuis laissée(s) telle(s) quelle(s)', v_lignes - v_remises) else '' end));
  return jsonb_build_object('remises', v_remises, 'laissees', v_lignes - v_remises);
end $$;

-- Jamais à PUBLIC (piège EXECUTE des SECURITY DEFINER). Les fonctions
-- internes ne s'appellent pas depuis l'application.
revoke all on function public.ajustement_notes_plafond(uuid, public.section_scolaire) from public, anon, authenticated;
revoke all on function public.ajustement_notes_journal(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.ajustement_notes_nombre(numeric) from public, anon, authenticated;
revoke all on function public.ajuster_notes(text, text, text, text, text, jsonb, text, numeric, numeric, text, text, jsonb) from public, anon;
revoke all on function public.annuler_ajustement_notes(uuid) from public, anon;
grant execute on function public.ajuster_notes(text, text, text, text, text, jsonb, text, numeric, numeric, text, text, jsonb) to authenticated, service_role;
grant execute on function public.annuler_ajustement_notes(uuid) to authenticated, service_role;
