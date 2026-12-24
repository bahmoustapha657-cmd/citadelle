-- 20261221213852_documents_signes.sql
-- Pourquoi : le QR des bulletins, attestations, certificats et reçus est
-- désormais signé par le serveur (fonction Edge signer-documents). Il faut
-- savoir qui a le droit de signer quoi (droits_signature) et garder la trace
-- de chaque signature (documents_signes). Voir docs/documents-signes.md.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.
--
-- Table HORS de la publication powersync : le registre se consulte en ligne et
-- ne coûte rien sur le forfait de synchronisation.

create table if not exists public.documents_signes (
    id uuid primary key default gen_random_uuid(),
    ecole_id uuid not null references public.ecoles(id) on delete cascade,
    -- Compte supprimé : la trace reste, avec le nom du signataire ce jour-là.
    compte_id uuid references public.comptes(id) on delete set null,
    signataire text not null default '',
    -- Comme dans le QR : B bulletin, A attestation, C certificat, R reçu.
    type text not null check (type in ('B', 'A', 'C', 'R')),
    -- Ce que dit le QR, tel que signé.
    contenu text not null check (char_length(contenu) <= 1500),
    -- Début de la signature : retrouve la ligne d'un document scanné.
    empreinte text not null check (empreinte ~ '^[0-9a-f]{32}$'),
    signe_le timestamptz not null default now()
);

-- PAS unique : le même document réimprimé le même jour porte la même signature.
-- Chaque impression garde sa ligne.
create index if not exists documents_signes_empreinte_idx on public.documents_signes (ecole_id, empreinte);
create index if not exists documents_signes_date_idx on public.documents_signes (ecole_id, signe_le desc);
create index if not exists documents_signes_compte_idx on public.documents_signes (compte_id);

comment on table public.documents_signes is
  'Registre des documents signés (fonction Edge signer-documents) : qui, quoi, quand.';

-- Lecture : les comptes qui ouvrent l'Historique (Direction comprise), pour
-- leur école ; EduGest (superadmin). Écriture : la fonction Edge seulement
-- (service_role) — aucune policy d'écriture, et le registre ne se retouche pas.
alter table public.documents_signes enable row level security;
revoke all on table public.documents_signes from public, anon, authenticated;
grant select on table public.documents_signes to authenticated;
grant select, insert on table public.documents_signes to service_role;

drop policy if exists documents_signes_select on public.documents_signes;
create policy documents_signes_select on public.documents_signes
  for select to authenticated
  using (
    (ecole_id = (select public.auth_ecole_id()) and (select public.has_module_read('historique')))
    or (select public.is_superadmin())
  );

-- Ce que le compte connecté peut signer, dans son école en service. Aucune
-- ligne : rien. Parents et enseignants n'ont aucun module, donc aucun droit ;
-- le surveillant a les modules des sections, mais ni bulletins ni attestations.
create or replace function public.droits_signature()
returns table (ecole_id uuid, code text, compte_id uuid, nom text, pedagogie boolean, caisse boolean)
    language sql stable security definer
    set search_path to 'public'
    as $$
  select e.id, e.code, c.id, coalesce(nullif(btrim(c.nom), ''), c.login),
         my_poste_cle() is distinct from 'surveillant'
           and (has_module_write('primaire') or has_module_write('secondaire')),
         has_module_write('compta')
  from comptes c
  join ecoles e on e.id = c.ecole_id
  where c.id = my_compte_id()
    and (c.statut is null or c.statut = 'Actif');
$$;

revoke all on function public.droits_signature() from public, anon;
grant execute on function public.droits_signature() to authenticated, service_role;
