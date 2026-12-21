# Documents signés (QR des bulletins, attestations, certificats et reçus)

Le contenu du QR est **signé par le serveur** au moment d'imprimer. Le scanner
d'EduGest vérifie la signature **sans connexion**, avec une clé publique
embarquée dans l'application.

## Ce que dit le scanner

| Réponse | Sens |
|---|---|
| ✅ **Document authentique** | un compte autorisé de l'école a émis ces informations à la date affichée ; elles n'ont pas changé depuis |
| ⚠️ **Non garanti** | pas de signature : document imprimé avant les documents signés, sans connexion, ou depuis un espace parent ou enseignant |
| ⛔ **QR non reconnu** | contenu modifié, autre école, ou QR sans rapport avec EduGest |

Le QR ne porte que l'essentiel (élève, classe, période, moyenne générale, total
payé…) : **toujours comparer l'écran et le papier**. Il ne dit rien de ce qui n'y
figure pas (note de chaque matière, photo), ni de l'exactitude de ce que l'école
a saisi.

## Qui signe

| Document | Droit demandé |
|---|---|
| Bulletin, attestation, certificat de niveau | écriture dans Primaire ou Secondaire (pas le surveillant) |
| Reçu | écriture dans Comptabilité |

Parents et enseignants impriment, mais leur copie n'est pas signée. L'impression
n'est jamais bloquée : sans réseau ou sans réponse du serveur en 8 secondes, le
document sort avec la mention « Copie non signée ». Il suffit de le réimprimer
une fois connecté.

Chaque signature est notée au registre `documents_signes` (qui, quoi, quand). La
Direction voit au scan, en ligne, le nom du compte qui a imprimé.

## Où est le code

- `src/reports/qr-signe.js` : rangement compact, vérification (jeton `EQR3`) ;
- `src/reports/qr-signature.js` : demande de signature, par lots de 100 ;
- `src/reports/qr-verification.js` : réponse du scanner ;
- `src/reports/qr-cles-publiques.js` : clés publiques ;
- `supabase/functions/signer-documents` : droits, signature, registre.

Le QR doit rester en version 9 au plus (53 modules), sinon les téléphones le
lisent mal une fois imprimé : `tests/qr-signe.test.js` le vérifie.

## Mettre en service

L'ordre compte : le serveur d'abord, l'application ensuite.

1. `npm run qr:cle` : ajoute la clé publique à `qr-cles-publiques.js` (à
   committer) et écrit la clé privée dans `supabase/qr-cle-privee.local`,
   ignoré par git.
2. `supabase secrets set --env-file supabase/qr-cle-privee.local`, puis supprimer
   ce fichier.
3. `supabase functions deploy signer-documents`.
4. Fusionner, puis déployer par la CI : la migration passe avant l'application.
5. Imprimer un bulletin et un reçu, les scanner : ✅ attendu.

Tant que la liste des clés publiques est vide, les documents s'impriment comme
avant et le scanner les annonce « non garantis ».

## Changer de clé

Refaire les étapes 1 à 4. L'application vérifie avec toutes les clés de la
liste : les documents déjà imprimés restent garantis. Entre le changement du
secret et la mise à jour des appareils, les documents sortent « non signés ».

Si une clé privée a pu être copiée, retirer aussi sa clé publique de la liste :
les documents signés avec elle ne seront plus reconnus, il faudra les réimprimer.
