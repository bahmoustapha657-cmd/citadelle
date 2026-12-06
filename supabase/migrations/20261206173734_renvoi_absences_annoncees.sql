-- 20261206173734_renvoi_absences_annoncees.sql
-- Pourquoi (demande du 2026-12-06) :
--
-- 1. Notes rangées sous une matière numérotée. Le profil d'un professeur peut
--    porter un numéro (« Physique 2 ») pour distinguer deux professeurs d'une
--    même matière. Le portail range ses notes sous la vraie matière depuis le
--    30/11, mais un téléphone resté sur une ancienne version envoie encore
--    « Physique 2 », que la règle d'écriture accepte : ces notes
--    n'apparaissaient sur aucun bulletin. La base les range désormais
--    elle-même sous la vraie matière (trigger sur notes).
--
-- 2. Renvoi temporaire sans effet. Le professeur renvoie un élève de SON cours
--    (heure du cours) ; la Direction ou le chef de section le renvoie pour
--    plusieurs jours : nouvelle colonne absences.date_fin (« du date au
--    date_fin »). Chaque renvoi est écrit au journal de l'école (cloche de la
--    Direction), quel que soit l'appareil qui l'envoie.
--
-- 3. Absences annoncées par les parents. Le parent signale depuis son portail
--    que son enfant est malade ou sera absent (du … au …, motif). La
--    Direction ou le chef de section accepte ou refuse : acceptée, les
--    absences de ces jours deviennent justifiées (celles déjà saisies et
--    celles saisies ensuite). Écriture par fonctions seulement ; lecture par
--    le personnel, les professeurs de l'élève et ses parents.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.

-- ── 1. Notes : matière numérotée → vraie matière ───────────────────────────
-- Seulement si la matière écrite n'existe pas telle quelle dans la section et
-- qu'une matière porte son nom sans le numéro final (même expression que
-- teacher_can_write_note). La règle d'écriture (RLS) est vérifiée APRÈS ce
-- trigger : elle juge la vraie matière.
create or replace function public.notes_matiere_reelle() returns trigger
  language plpgsql security definer set search_path = public as $$
declare
  reelle text;
begin
  if new.matiere is null or new.matiere !~ '\s+[0-9]+\s*$' then
    return new;
  end if;
  if exists (select 1 from matieres m
             where m.ecole_id = new.ecole_id and m.section = new.section
               and lower(btrim(m.nom)) = lower(btrim(new.matiere))) then
    return new;
  end if;
  select m.nom into reelle from matieres m
  where m.ecole_id = new.ecole_id and m.section = new.section
    and lower(btrim(m.nom)) = regexp_replace(lower(btrim(new.matiere)), '\s+[0-9]+$', '')
  order by m.created_at nulls last
  limit 1;
  if reelle is not null then
    new.matiere := reelle;
  end if;
  return new;
end $$;

revoke all on function public.notes_matiere_reelle() from public, anon, authenticated;

drop trigger if exists trg_notes_matiere_reelle on public.notes;
create trigger trg_notes_matiere_reelle
  before insert or update of matiere on public.notes
  for each row execute function public.notes_matiere_reelle();

-- ── 2. Renvoi de plusieurs jours ───────────────────────────────────────────
alter table public.absences add column if not exists date_fin text;

alter table public.absences drop constraint if exists absences_date_fin_check;
alter table public.absences add constraint absences_date_fin_check
  check (date_fin is null or date_fin = '' or date_fin ~ '^\d{4}-\d{2}-\d{2}$');

comment on column public.absences.date_fin is
  'Dernier jour (AAAA-MM-JJ, inclus) d''un renvoi de plusieurs jours prononcé par la Direction ; vide ou nul = le seul jour de « date ».';

-- Journal de l'école : un renvoi se voit dans la cloche de la Direction.
create or replace function public.absences_journal_renvoi() returns trigger
  language plpgsql security definer set search_path = public as $$
declare
  el eleves;
  auteur text;
begin
  if new.type is distinct from 'Renvoi temporaire' then
    return new;
  end if;
  select * into el from eleves where id = new.eleve_id;
  auteur := coalesce(nullif(btrim(new.signale_par_nom), ''),
                     (select coalesce(nullif(btrim(c.nom), ''), c.login) from comptes c where c.user_id = auth.uid() limit 1),
                     'EduGest');
  insert into historique (ecole_id, extra) values (new.ecole_id, jsonb_build_object(
    'action', 'Renvoi temporaire',
    'auteur', auteur,
    'date', floor(extract(epoch from clock_timestamp()) * 1000)::bigint,
    'details', format('%s %s (%s) — %s%s%s',
      coalesce(el.nom, ''), coalesce(el.prenom, ''), coalesce(el.classe, '?'),
      case when coalesce(new.date_fin, '') > left(coalesce(new.date, ''), 10)
           then format('du %s au %s', left(new.date, 10), new.date_fin)
           else format('le %s', left(coalesce(new.date, ''), 10)) end,
      case when coalesce(new.heure_debut, '') <> ''
           then format(', cours de %s %s–%s', coalesce(nullif(btrim(new.matiere), ''), '?'), new.heure_debut, coalesce(new.heure_fin, ''))
           else '' end,
      case when coalesce(btrim(new.motif), '') <> '' then ' : ' || btrim(new.motif) else '' end),
    'eleveId', new.eleve_id
  ));
  return new;
end $$;

revoke all on function public.absences_journal_renvoi() from public, anon, authenticated;

drop trigger if exists trg_absences_journal_renvoi on public.absences;
create trigger trg_absences_journal_renvoi
  after insert on public.absences
  for each row execute function public.absences_journal_renvoi();

-- ── 3. Absences annoncées par les parents ──────────────────────────────────
create table if not exists public.absences_annoncees (
    id uuid primary key default gen_random_uuid(),
    ecole_id uuid not null references public.ecoles(id) on delete cascade,
    section public.section_scolaire not null,
    eleve_id uuid not null references public.eleves(id) on delete cascade,
    -- Le parent peut disparaître (compte supprimé) : l'annonce reste, signée.
    compte_id uuid references public.comptes(id) on delete set null,
    parent_nom text not null default '',
    du text not null check (du ~ '^\d{4}-\d{2}-\d{2}$'),
    au text not null check (au ~ '^\d{4}-\d{2}-\d{2}$'),
    motif text not null check (motif in ('maladie', 'rdv', 'famille', 'voyage', 'autre')),
    precision text not null default '' check (char_length(precision) <= 500),
    statut text not null default 'en_attente'
        check (statut in ('en_attente', 'acceptee', 'refusee', 'annulee')),
    traite_par text,
    traite_le timestamptz,
    reponse text check (reponse is null or char_length(reponse) <= 500),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (au >= du)
);

create index if not exists absences_annoncees_ecole_idx on public.absences_annoncees (ecole_id, statut, du);
create index if not exists absences_annoncees_eleve_idx on public.absences_annoncees (eleve_id, du);

drop trigger if exists trg_updated_at on public.absences_annoncees;
create trigger trg_updated_at before update on public.absences_annoncees
  for each row execute function public.set_updated_at();

-- Lecture : le personnel de l'école, les professeurs de l'élève, ses parents.
-- Un motif de santé ne se lit pas dans toute l'école (contrairement aux
-- absences, lisibles par tout compte non parent).
-- Écriture : par les fonctions ci-dessous seulement.
alter table public.absences_annoncees enable row level security;
revoke all on table public.absences_annoncees from anon;

drop policy if exists absences_annoncees_select on public.absences_annoncees;
create policy absences_annoncees_select on public.absences_annoncees
  for select to authenticated
  using (ecole_id = public.auth_ecole_id() and (
    public.is_staff()
    or eleve_id in (select public.my_teacher_eleve_ids())
    or eleve_id in (select public.my_eleve_ids())));

drop policy if exists absences_annoncees_superadmin on public.absences_annoncees;
create policy absences_annoncees_superadmin on public.absences_annoncees
  to authenticated
  using (public.is_superadmin())
  with check (public.is_superadmin());

-- Motif écrit sur l'absence justifiée (les données restent en français,
-- comme les types d'absence).
create or replace function public.absence_annoncee_motif(a public.absences_annoncees) returns text
  language sql immutable set search_path = public as $$
  select left(format('%s%s (annoncée par le parent)',
    case a.motif
      when 'maladie' then 'Maladie'
      when 'rdv' then 'Rendez-vous médical'
      when 'famille' then 'Événement familial'
      when 'voyage' then 'Voyage'
      else 'Autre motif' end,
    case when btrim(a.precision) <> '' then ' : ' || btrim(a.precision) else '' end), 500);
$$;

-- Le parent annonce une absence de SON enfant. L'école, la section, le nom du
-- parent viennent de la base, jamais du navigateur. Au plus 10 annonces par
-- compte et par 24 heures ; de 15 jours en arrière à 60 jours en avant ;
-- 31 jours au plus.
create or replace function public.absence_annoncer(
    p_eleve uuid, p_du text, p_au text, p_motif text, p_precision text default '')
returns uuid
  language plpgsql security definer set search_path = public as $$
declare
  c comptes;
  el eleves;
  v_du date;
  v_au date;
  nouveau absences_annoncees;
begin
  select * into c from comptes where id = my_compte_id();
  if c.id is null or c.role <> 'parent' or c.ecole_id is distinct from auth_ecole_id()
     or not exists (select 1 from my_eleve_ids() m where m = p_eleve) then
    raise exception 'Seul un parent de l''élève peut annoncer son absence.' using errcode = '42501';
  end if;
  select * into el from eleves where id = p_eleve and ecole_id = c.ecole_id;
  if el.id is null then
    raise exception 'Élève introuvable.' using errcode = '42501';
  end if;
  if coalesce(p_du, '') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(p_au, '') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'Dates invalides.' using errcode = '22007';
  end if;
  v_du := p_du::date;
  v_au := p_au::date;
  if v_au < v_du then
    raise exception 'La date de fin précède la date de début.' using errcode = '22007';
  end if;
  if v_au - v_du > 30 or v_du < current_date - 15 or v_au > current_date + 60 then
    raise exception 'Période trop longue ou trop éloignée.' using errcode = '22007';
  end if;
  if (select count(*) from absences_annoncees
      where compte_id = c.id and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'Trop d''annonces envoyées aujourd''hui : réessayez demain.' using errcode = 'P0001';
  end if;
  insert into absences_annoncees (ecole_id, section, eleve_id, compte_id, parent_nom, du, au, motif, precision)
  values (el.ecole_id, el.section, el.id, c.id, coalesce(nullif(btrim(c.nom), ''), c.login),
          p_du, p_au, p_motif, left(btrim(coalesce(p_precision, '')), 500))
  returning * into nouveau;
  insert into historique (ecole_id, extra) values (el.ecole_id, jsonb_build_object(
    'action', 'Absence annoncée par un parent',
    'auteur', nouveau.parent_nom,
    'date', floor(extract(epoch from clock_timestamp()) * 1000)::bigint,
    'details', format('%s %s (%s) — %s, %s',
      coalesce(el.nom, ''), coalesce(el.prenom, ''), coalesce(el.classe, '?'),
      case when p_au > p_du then format('du %s au %s', p_du, p_au) else format('le %s', p_du) end,
      absence_annoncee_motif(nouveau)),
    'eleveId', el.id
  ));
  return nouveau.id;
end $$;

-- Le parent retire son annonce tant qu'elle n'a pas été traitée.
create or replace function public.absence_annonce_annuler(p_id uuid) returns void
  language plpgsql security definer set search_path = public as $$
begin
  update absences_annoncees set statut = 'annulee'
  where id = p_id and compte_id = my_compte_id() and statut = 'en_attente';
  if not found then
    raise exception 'Annonce introuvable ou déjà traitée.' using errcode = 'P0002';
  end if;
end $$;

-- La Direction ou le chef de section (droit d'écriture sur les absences de la
-- section) accepte ou refuse. Acceptée : les absences déjà saisies sur la
-- période deviennent justifiées. Renvoie leur nombre.
create or replace function public.absence_annonce_traiter(p_id uuid, p_acceptee boolean, p_reponse text default '')
returns integer
  language plpgsql security definer set search_path = public as $$
declare
  a absences_annoncees;
  qui text;
  justifiees integer := 0;
begin
  select * into a from absences_annoncees where id = p_id;
  if a.id is null or a.ecole_id is distinct from auth_ecole_id()
     or not (has_module_write(section_module(a.section)) or has_module_write('discipline')) then
    raise exception 'Accès refusé.' using errcode = '42501';
  end if;
  if a.statut <> 'en_attente' then
    raise exception 'Annonce déjà traitée.' using errcode = 'P0001';
  end if;
  select coalesce(nullif(btrim(c.nom), ''), c.login) into qui from comptes c where c.id = my_compte_id();
  update absences_annoncees
     set statut = case when p_acceptee then 'acceptee' else 'refusee' end,
         traite_par = qui, traite_le = now(),
         reponse = nullif(left(btrim(coalesce(p_reponse, '')), 500), '')
   where id = a.id;
  if p_acceptee then
    update absences
       set justifie = 'Oui',
           motif = case when coalesce(btrim(motif), '') = '' then absence_annoncee_motif(a) else motif end
     where eleve_id = a.eleve_id and type = 'Absence'
       and left(coalesce(date, ''), 10) between a.du and a.au
       and justifie is distinct from 'Oui';
    get diagnostics justifiees = row_count;
  end if;
  return justifiees;
end $$;

-- Absence saisie APRÈS l'acceptation (appel du jour, saisie hors ligne
-- envoyée plus tard, retard devenu absence) : justifiée d'office.
create or replace function public.absences_justifier_annoncee() returns trigger
  language plpgsql security definer set search_path = public as $$
declare
  a absences_annoncees;
begin
  if new.type is distinct from 'Absence' or new.justifie = 'Oui' then
    return new;
  end if;
  select * into a from absences_annoncees x
  where x.eleve_id = new.eleve_id and x.statut = 'acceptee'
    and left(coalesce(new.date, ''), 10) between x.du and x.au
  order by x.created_at desc
  limit 1;
  if a.id is not null then
    new.justifie := 'Oui';
    if coalesce(btrim(new.motif), '') = '' then
      new.motif := absence_annoncee_motif(a);
    end if;
  end if;
  return new;
end $$;

revoke all on function public.absences_justifier_annoncee() from public, anon, authenticated;

drop trigger if exists trg_absences_justifier_annoncee on public.absences;
create trigger trg_absences_justifier_annoncee
  before insert or update of type, date on public.absences
  for each row execute function public.absences_justifier_annoncee();

-- Destinataires des notifications au sujet d'un élève : la Direction et ceux
-- qui tiennent sa section (chef de section, discipline), plus ses professeurs
-- si `p_enseignants`. Comptes actifs, l'appelant excepté. Réservé au
-- personnel, aux professeurs de l'élève et à ses parents.
create or replace function public.vie_scolaire_destinataires(p_eleve uuid, p_enseignants boolean default false)
returns setof uuid
  language sql stable security definer set search_path = public as $$
  with el as (
    select e.* from eleves e
    where e.id = p_eleve and e.ecole_id = auth_ecole_id()
      and (is_staff() or e.id in (select my_teacher_eleve_ids()) or e.id in (select my_eleve_ids()))
  )
  select distinct c.user_id
  from el
  join comptes c on c.ecole_id = el.ecole_id
  left join postes p on p.id = c.poste_id
  where c.user_id is not null
    and c.user_id is distinct from auth.uid()
    and coalesce(c.statut, 'Actif') = 'Actif'
    and (
      c.role = 'direction'
      or (c.poste_id is null and (c.role::text in ('admin', 'surveillant')
          or c.role::text = case section_module(el.section) when 'primaire' then 'primaire' else 'college' end))
      or (c.poste_id is not null and p.actif
          and (p.permissions ->> section_module(el.section) = 'ecriture' or p.permissions ->> 'discipline' = 'ecriture'))
      or (p_enseignants and c.role = 'enseignant' and exists (
            select 1 from enseignant_classes ec
            where ec.compte_id = c.id and ec.section = el.section and ec.classe = el.classe))
    );
$$;

revoke all on function public.absence_annoncee_motif(public.absences_annoncees) from public, anon;
revoke all on function public.absence_annoncer(uuid, text, text, text, text) from public, anon;
revoke all on function public.absence_annonce_annuler(uuid) from public, anon;
revoke all on function public.absence_annonce_traiter(uuid, boolean, text) from public, anon;
revoke all on function public.vie_scolaire_destinataires(uuid, boolean) from public, anon;
grant execute on function public.absence_annoncee_motif(public.absences_annoncees) to authenticated, service_role;
grant execute on function public.absence_annoncer(uuid, text, text, text, text) to authenticated, service_role;
grant execute on function public.absence_annonce_annuler(uuid) to authenticated, service_role;
grant execute on function public.absence_annonce_traiter(uuid, boolean, text) to authenticated, service_role;
grant execute on function public.vie_scolaire_destinataires(uuid, boolean) to authenticated, service_role;
