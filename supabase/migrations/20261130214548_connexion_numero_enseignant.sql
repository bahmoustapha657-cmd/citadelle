-- 20261130214548_connexion_numero_enseignant.sql
-- Pourquoi : les enseignants dont le compte date d'avant les identifiants par
-- numéro (« prenom.nom ») oublient cet identifiant inventé. Ils pourront
-- taper le numéro de téléphone de leur fiche à la place. L'ancien
-- identifiant continue de marcher : rien ne change pour qui s'en souvient.
--
-- 1. numero_national_guinee(text) : le numéro à 9 chiffres d'une saisie
--    (« +224 622 12 34 56 », « 00224… », « 622… / 664… » → 622123456), ou
--    null. Miroir EXACT de numeroNational (src/comptes-parents.js, via
--    shared/phone.js) : tests/connexion-numero-enseignant.test.js le vérifie.
--    Usage interne seulement.
--
-- 2. login_pour_telephone(code, numero) : l'identifiant du compte enseignant
--    ACTIF de cette école dont la FICHE porte ce numéro (extra.telephone,
--    sinon contact), quand il n'y en a qu'UN. Sinon null : deux fiches au
--    même numéro ne mènent à personne. Le compte dont l'identifiant EST ce
--    numéro est écarté : la connexion l'a déjà essayé avant d'appeler cette
--    fonction (src/backend/auth-supabase.js, ecoleLogin). Même exposition que
--    login_pour_email (publique, nécessaire avant la connexion) : elle ne
--    renvoie qu'un identifiant, jamais un mot de passe ni une donnée de fiche.
--
-- Règles (docs/migrations-sql.md) :
--  - appliquée UNE fois, dans l'ordre, par la CI au déploiement — jamais à
--    la main dans l'éditeur SQL ;
--  - compatible avec le front encore en ligne (ajouter avant de retirer) ;
--  - ne jamais modifier une migration déjà fusionnée : en écrire une autre.

create or replace function public.numero_national_guinee(p_brut text)
returns text
    language sql immutable
    set search_path to 'public'
    as $$
  -- Premier numéro (séparés par / , ; ou « ou »), chiffres et « + » seuls,
  -- sans « + » de tête, ni préfixe 00, ni 224 ; valable si 9 chiffres
  -- commençant par 6. Même ordre que normaliserTelGuinee (shared/phone.js).
  select case when d ~ '^6[0-9]{8}$' then d end
  from (
    select regexp_replace(regexp_replace(regexp_replace(regexp_replace(
             regexp_replace(coalesce(p_brut, ''), '([/,;]| ou ).*$', '', 'i'),
             '[^0-9+]', '', 'g'),
           '^\+', ''),
         '^00', ''),
       '^224', '') as d
  ) x;
$$;

revoke all on function public.numero_national_guinee(text) from public, anon, authenticated;
grant execute on function public.numero_national_guinee(text) to service_role;

create or replace function public.login_pour_telephone(p_code text, p_numero text)
returns text
    language sql stable security definer
    set search_path to 'public'
    as $$
  with candidats as (
    select c.login
    from comptes c
    join enseignants e on e.id = c.enseignant_id and e.ecole_id = c.ecole_id
    where c.ecole_id = public.ecole_id_par_code(p_code)
      and c.role = 'enseignant'
      and coalesce(c.statut, 'Actif') = 'Actif'
      and btrim(coalesce(p_numero, '')) ~ '^6[0-9]{8}$'
      and c.login <> btrim(p_numero)
      and coalesce(public.numero_national_guinee(e.extra ->> 'telephone'),
                   public.numero_national_guinee(e.contact)) = btrim(p_numero)
  )
  select min(login) from candidats having count(*) = 1;
$$;

revoke all on function public.login_pour_telephone(text, text) from public, anon, authenticated;
grant execute on function public.login_pour_telephone(text, text) to anon, authenticated, service_role;
