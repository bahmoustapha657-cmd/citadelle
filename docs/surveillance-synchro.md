# Surveillance de la synchro hors ligne (PowerSync)

La base contrôle **toutes les 5 minutes** que PowerSync la lit bien et qu'il
répond aux appareils. Tant que tout va bien, rien ne se passe. Une panne vue à
deux contrôles de suite (donc en 5 à 10 minutes environ) envoie un **e-mail**,
rappelé toutes les 12 heures tant qu'elle dure, puis un autre quand tout est
rentré dans l'ordre.

Comment : `pg_cron` (tâche `surveillance-synchro`) appelle la fonction Edge
`surveillance-synchro`, qui écrit son dernier contrôle dans la table
`surveillance_synchro`. L'e-mail part de la boîte SMTP déjà utilisée pour les
mots de passe oubliés, vers l'adresse du secret `SURVEILLANCE_EMAIL` (à défaut,
cette même boîte). Les adresses sont posées par la CI à chaque déploiement :
une base d'essai ne surveille rien.

**Essayer l'e-mail :** Actions → « Surveillance synchro » → Run workflow, cocher
« Envoyer aussi un e-mail d'essai ». À refaire après tout changement de boîte.

**Second filet :** le workflow GitHub **Surveillance synchro** refait les mêmes
contrôles et vérifie que la base tourne toujours. Réglé toutes les 15 minutes,
il n'est lancé par GitHub que toutes les 3 à 7 heures, parfois plus d'un jour
après : il ne suffit pas seul. S'il échoue, GitHub vous envoie un e-mail.

À vérifier une fois : GitHub → Settings (de votre compte) → Notifications →
**Actions** → « Notify me for failed workflows only », par e-mail.

## Ce que signifie une alerte

| Message | Cause probable | Que faire |
|---|---|---|
| **PowerSync est DÉCONNECTÉ de la base** | mot de passe de la base changé, panne PowerSync | dashboard PowerSync → Issues ; corriger la connexion (ci-dessous) |
| **PowerSync prend du retard : N Mo** | PowerSync ralenti ou bloqué | dashboard PowerSync → Issues / Logs ; à 512 Mo le slot est perdu |
| **Slot en état « lost » / « unreserved »** | la base abandonne le slot | réparer la connexion PUIS redéployer les Sync Rules |
| **Aucun slot PowerSync** | règles jamais redéployées après une perte | redéployer les Sync Rules |
| **PowerSync ne répond plus aux appareils** | forfait gratuit dépassé, service éteint faute de connexions, panne | rien d'urgent : EduGest est en synchronisation de secours (ci-dessous) ; dashboard PowerSync → Plan Usage et état de l'instance |
| **La base ne contrôle plus PowerSync** (GitHub) | fonction Edge `surveillance-synchro` absente ou en échec | Supabase → Edge Functions → Logs ; la redéployer |
| **L'alerte par e-mail ne part pas** (GitHub) | mot de passe d'application Gmail changé (secret `SMTP_PASS`) | reposer les secrets `SMTP_USER` / `SMTP_PASS` ; « mot de passe oublié » est touché aussi |
| **Connexion à la base impossible** | le secret GitHub `SUPABASE_DB_URL` a un ancien mot de passe | mettre à jour le secret |

## Si PowerSync s'arrête : la synchronisation de secours

PowerSync est utilisé sur son forfait **gratuit** : 2 Go de données par mois,
50 appareils connectés à la fois, et un service éteint après plusieurs jours
sans aucune connexion (vacances). EduGest n'en dépend plus pour fonctionner.

Quand le service ne répond plus (3 minutes de panne, 1 minute sur un appareil
neuf), chaque appareil lit ses données **directement sur Supabase** et les range
dans sa copie locale :

- les écrans ouverts se mettent à jour chaque minute, le reste toutes les
  5 minutes ; seuls les changements voyagent, après une première lecture ;
- les saisies partent comme d'habitude, et tout reste utilisable sans réseau ;
- chaque compte reçoit exactement ce que livrent les règles de synchro
  (`powersync-sync-rules.yaml`), pas plus ;
- un bandeau bleu « Synchronisation de secours » le dit à l'écran.

Au retour de PowerSync, tout s'arrête de soi-même et il recontrôle les lignes
déposées. Pour rallumer un service éteint : dashboard → **Sync Streams** →
**Validate** → **Deploy** (règles inchangées). Attention : chaque appareil
re-télécharge alors tout ; forfait presque épuisé, mieux vaut attendre le début
du cycle suivant (le 5 du mois).

Limite : le secours remplace un service qui ne répond **plus**. Si PowerSync
répond mais ne lit plus la base, les appareils se croient à jour : c'est le
rôle des autres alertes ci-dessus.

Code : `src/mode-secours.js`, `src/backend/powersync/secours.js` et
`miroir-secours.js`. Le dépôt s'appuie sur des tables internes de PowerSync
(`ps_data__*`, `ps_crud`, `ps_updated_rows`, `ps_sync_state`) : après une
montée de version de `@powersync/web`, le test `e2e/tests/mode-secours.spec.js`
dit si elles ont changé.

## Réparer la connexion PowerSync

PowerSync Dashboard → instance → **Source Database Connection** (crayon) :

| Champ | Valeur |
|---|---|
| Host | `db.pfzanslrcowkjjipuzpa.supabase.co` (connexion **directe** — jamais le *pooler* `aws-…pooler.supabase.com` : la réplication ne passe pas par lui) |
| Port | `5432` |
| Database | `postgres` |
| Username | `powersync_role` |
| Password | le mot de passe **de powersync_role** (gestionnaire de mots de passe : « PowerSync – powersync_role »), **en clair**, collé |
| SSL | `verify-full` |

**Test Connection** → **Save Connection**. Si le slot a été perdu : éditeur
**Sync Rules** → **Validate** → **Deploy** (règles inchangées) : nouveau slot
et recopie des données en quelques minutes.

## Deux comptes, deux mots de passe

Depuis le 2026-10-08 (après l'incident du même jour), PowerSync a **son
propre compte** :

| Compte | Utilisé par | Changer son mot de passe |
|---|---|---|
| `powersync_role` (`LOGIN`, `REPLICATION`, `BYPASSRLS`, lecture seule des tables synchronisées) | PowerSync uniquement | SQL Editor : `alter role powersync_role with password '…';` puis le reporter dans PowerSync (ci-dessus). Supprimer la requête de l'historique de l'éditeur. |
| `postgres` (propriétaire du schéma) | secret GitHub `SUPABASE_DB_URL` (migrations, dump, diagnostics, cette surveillance) | Supabase → Settings → Database → Reset ; puis mettre à jour le secret (adresse *pooler*, mot de passe encodé s'il contient des caractères spéciaux). **Sans effet sur PowerSync.** |

Avant le 2026-10-08, PowerSync se connectait en `postgres` : réinitialiser ce
mot de passe l'a déconnecté sans prévenir, et le slot a été perdu un peu plus d'une
heure plus tard. Diagnostic détaillé : Actions → **Schéma production** →
action `diagnostic-synchro` (la colonne `usename` des connexions de
réplication doit afficher `powersync_role`).
