# Sauvegarde hors du PC (Google Drive, chiffrée)

La sauvegarde quotidienne vit sur ce PC et sur le disque externe : un vol, un
incendie ou une inondation peuvent emporter les deux. Chaque nuit, GitHub fait
donc une **copie complète** de la production, la **chiffre**, puis la range dans
**Google Drive**. Le jour où le PC n'est plus là, on récupère la copie dans Drive
depuis n'importe quel ordinateur et on remonte l'école
([remontage.md](remontage.md)).

```
Supabase (production) ── base + fichiers ──▶ GitHub (machine jetable, 01 h 41)
                                               │ chiffre avec la clé PUBLIQUE
                                               ▼
                                Google Drive : EduGest-sauvegardes/
                                  sauvegardes/backup-<date>/   (90 jours)
                                  fichiers/…                   (miroir, gardé)
```

- **Chiffrée avant de partir.** Google, GitHub, ou quelqu'un qui entrerait dans
  le compte Drive ne voient que du bruit. Seule une **clé privée** ouvre les
  copies, et elle ne se trouve que chez ses détenteurs.
- **Rien ne reste sur GitHub** : ni artefact, ni cache. Le dépôt est public,
  donc son journal aussi ; on n'y écrit que des tailles et des nombres de
  fichiers.
- **Complète** : données, comptes **avec leurs mots de passe**, vocaux et pièces
  jointes de la messagerie. C'est la même copie que `base/donnees.sql`.
- La copie locale (PC et disque externe) continue comme avant, sans lien avec
  celle de Drive.

## Mise en place (une seule fois)

### 1. La clé

```bash
node scripts/cle-sauvegarde.mjs
```

La commande crée `C:\Users\ADMIN\edugest-cle-sauvegardes\CLE-PRIVEE-SAUVEGARDES.txt`
et ajoute la clé publique à `supabase/cles-sauvegarde.txt`. La clé privée n'est
jamais affichée, et une clé existante n'est jamais écrasée. La « clé
principale » a été créée le 2026-11-17.

**Ranger la clé privée à trois endroits :**

1. **gestionnaire de mots de passe** : y coller tout le contenu du fichier ;
2. **papier** : recopier les 4 lignes du bas du fichier et les ranger en lieu
   sûr (coffre, enveloppe scellée) ;
3. **disque externe** : y copier le fichier.

Après chaque recopie retapée, vérifier qu'elle est juste :

```bash
node scripts/cle-sauvegarde.mjs --verifier <fichier de la recopie>
```

**Jamais** par WhatsApp ou par e-mail, jamais dans Drive ni sur GitHub, jamais en
photo dans un téléphone synchronisé.

- Clé **perdue** : les copies de Drive sont illisibles pour toujours. Google
  lui-même ne peut pas les ouvrir.
- Clé **volée** : quelqu'un qui aurait aussi accès au Drive pourrait lire les
  copies. Dans ce cas, créer une nouvelle clé, retirer la ligne de l'ancienne
  dans `supabase/cles-sauvegarde.txt`, puis supprimer de Drive les copies faites
  avec l'ancienne.

### 2. Un identifiant Google à soi

La tâche de la nuit écrit dans Drive avec l'outil rclone. L'identifiant Google
que rclone partageait entre tous ses utilisateurs est **retiré en 2026** : il
faut créer le sien. C'est gratuit et sans carte bancaire.

Sur https://console.cloud.google.com, avec le **compte Google qui gardera les
copies** :

1. en haut à gauche, sélecteur de projet → **Nouveau projet**, nom
   `EduGest sauvegardes` → **Créer**, puis le sélectionner ;
2. chercher **Google Drive API** dans la barre du haut → **Activer** ;
3. menu **API et services → Écran de consentement OAuth** → **Commencer** :
   nom `EduGest sauvegardes`, son adresse e-mail, audience **Externe**, de
   nouveau son adresse, accepter, **Créer** ;
4. menu **Audience** → **Publier l'application** → confirmer. **Étape
   indispensable** : une application laissée « en test » perd son accès au bout
   de 7 jours. Si le bouton est grisé, remplir d'abord la page d'accueil et les
   règles de confidentialité dans **Branding** ;
5. menu **Clients** → **Créer un client** → type **Application de bureau** →
   **Créer**, puis **Télécharger le fichier JSON** tout de suite : Google ne
   remontre plus le secret ensuite.

Aucune portée n'est à ajouter. L'accès demandé (`drive.file`) est limité : la
sauvegarde ne voit et ne touche que ce qu'elle a créé, jamais le reste du Drive.

### 3. La connexion, en une commande

Dans PowerShell, depuis `C:\Users\ADMIN\citadelle` :

```powershell
node scripts/connecter-drive.mjs
```

Elle prend le fichier `client_secret_….json` du dossier Téléchargements et ouvre
la page de Google. Choisir le compte, puis accepter. Si Google affiche
« application non validée », c'est la vôtre : **Paramètres avancés → Accéder**.

La commande vérifie que l'accès est durable et que Drive répond. Elle range
ensuite dans GitHub (environnement **production**) les quatre secrets, sans en
afficher aucun :

| Nom | Contenu |
|---|---|
| `RCLONE_DRIVE_CLIENT_ID`, `RCLONE_DRIVE_CLIENT_SECRET` | l'identifiant de l'étape 2 |
| `RCLONE_DRIVE_TOKEN` | l'autorisation donnée dans le navigateur |
| `SUPABASE_SERVICE_ROLE` | la clé `serviceRole` de `supabase/config.local.mjs` |

`SUPABASE_DB_URL` s'y trouve déjà. Déplacer ensuite le fichier JSON à côté de la
clé privée : il resservira s'il faut refaire l'accès. **Ne pas créer un autre
identifiant** pour cela, sinon les copies déjà rangées deviennent invisibles
pour la sauvegarde (elles restent dans Drive, lisibles par vous).

### 4. Ne pas créer le dossier dans Drive

Le workflow crée lui-même le dossier `EduGest-sauvegardes`. Avec la portée
`drive.file`, il ne verrait pas un dossier créé à la main.

### 5. Premier lancement

Sur GitHub : **Actions → « Sauvegarde hors du PC » → Run workflow** (ou
`gh workflow run sauvegarde-hors-pc.yml --ref master`). Une coche
verte signifie que la copie est arrivée dans Drive et qu'elle a été relue
(mêmes empreintes MD5). Le premier lancement envoie tous les fichiers de la
messagerie (environ 65 Mo) ; les suivants n'envoient que les nouveaux.

## Au quotidien

- La copie est demandée **chaque nuit à 01 h 41** (heure de Conakry). GitHub la
  lance quand il a de la place : en décembre 2026, plutôt entre 10 h et 17 h.
  Elle reste quotidienne. En cas d'échec, GitHub envoie un e-mail.
- **Place occupée** : environ 2 Mo par jour pour la base, plus les nouveaux
  fichiers. Les copies sont gardées 90 jours, puis passent par la corbeille de
  Drive (30 jours). Cela fait moins de 1 Go aujourd'hui, et les 15 Go gratuits
  de Google suffisent.
- **Disque externe** : la tâche planifiée du PC (`lancer-sauvegarde.cmd`)
  recopie `C:\Users\ADMIN\edugest-backups` sur `H:\edugest-backups` dès que le
  disque est branché. Sinon, elle le note dans son journal et continue. Le
  laisser branché, sous la lettre **H:**.

### Ce qui peut l'arrêter

| Cause | Signe | Remède |
|---|---|---|
| Accès rclone retiré du compte Google | e-mail d'échec ; étape « Inventaire de Drive » en rouge | refaire l'étape 3 avec le **même** fichier JSON : `node scripts/connecter-drive.mjs <fichier>` |
| Mot de passe de la base changé | étape « Copie chiffrée » en rouge | mettre à jour `SUPABASE_DB_URL` |
| Clé *service_role* changée | « fichier(s) déposé(s) illisible(s) » | mettre à jour `supabase/config.local.mjs`, puis refaire l'étape 3 |
| 60 jours sans activité dans le dépôt | GitHub suspend les tâches planifiées (avec un e-mail avant) | Actions → « Sauvegarde hors du PC » → **Enable workflow** |
| Drive plein | étape « Envoi dans Google Drive » en rouge | libérer de la place |

## Rouvrir une copie (le jour où le PC n'est plus là)

1. Sur n'importe quel ordinateur : installer Node 22, récupérer ce dépôt
   (`git clone`) et installer Docker Desktop (voir [remontage.md](remontage.md)).
2. Dans Google Drive, faire clic droit sur `EduGest-sauvegardes` →
   **Télécharger**, puis extraire le `.zip`. Si Drive découpe le
   téléchargement en plusieurs `.zip`, les extraire tous au même endroit.
3. Mettre la clé privée dans un fichier texte (retapée depuis le papier si
   besoin) et la vérifier :
   `node scripts/cle-sauvegarde.mjs --verifier cle.txt`
4. Rouvrir la copie :

   ```bash
   node scripts/dechiffrer-sauvegarde.mjs <dossier extrait> --cle cle.txt
   ```

   La commande prend la copie la plus récente. Pour une plus ancienne, ajouter
   `--sauvegarde backup-<date>`. Le script contrôle le nombre de lignes de
   chaque table, puis affiche la commande de remontage.
5. Lancer `node scripts/remonter-edugest.mjs --sauvegarde <…>`, puis suivre
   [remontage.md](remontage.md).

## Un suppléant

```bash
node scripts/cle-sauvegarde.mjs --libelle "suppléant" --dossier <dossier de sa clé>
```

Ensuite : PR, fusion, puis remettre le fichier au suppléant. Il peut ouvrir les
copies faites **à partir de ce moment**. Chacun garde sa propre clé, et aucune
n'a besoin de l'autre.

## Exercice

Chaque trimestre, avec l'exercice de remontage : télécharger la dernière copie
de Drive, la rouvrir, la remonter, puis noter le résultat ici.

| Date | Copie | Résultat |
|---|---|---|
| 2026-11-17 | essai local, sans Drive, clé jetable | Copie chiffrée en 364 s sur la connexion du PC (base 1,6 Mo, 662 fichiers, 65 Mo), rouverte en 2 s. Une autre clé est refusée. Remontage en **110 s** : 87 tables identiques, 183 comptes, 662 fichiers sur 662, identiques octet par octet au miroir local. |

## Pour un informaticien

- Chiffrement : X25519, HKDF-SHA256 et AES-256-GCM (`node:crypto`, aucune
  dépendance). Le format est décrit en tête de `supabase/chiffrage-sauvegarde.mjs`.
- Chaque fichier reçoit une clé de données aléatoire, enveloppée pour chaque
  détenteur. Un fichier altéré ou tronqué est refusé.
- Ce que Google voit : les tailles, les dates et les noms des fichiers de la
  messagerie (des identifiants), jamais le contenu.
- La tâche GitHub n'installe aucun paquet npm : à côté des secrets de la
  production ne tourne que le code du dépôt.
