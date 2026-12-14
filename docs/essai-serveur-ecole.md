# Essai du serveur d'école, sur ce PC

Ce PC joue le serveur de l'école pour deux ou trois téléphones du même Wi-Fi,
avec une **copie** des données. But : vérifier qu'EduGest marche *ensemble* sans
Internet, avant d'acheter quoi que ce soit.

- **Le vrai EduGest n'est pas touché.** Rien de ce qu'on saisit pendant l'essai
  n'y arrive. Un bandeau rouge « ESSAI » reste affiché en haut de chaque écran.
- **Ne pas faire de vrais encaissements** dans l'essai, et jeter les reçus
  imprimés.
- Choisir un Wi-Fi protégé par mot de passe, avec des téléphones de confiance :
  la copie contient les vraies données.

## 1. Préparer le PC (une seule fois)

1. Ouvrir **Docker Desktop**.
2. Roue dentée (**Settings**) → **Resources** → **Network** → **Port binding
   behavior** → **Localhost only** → **Apply**. Sans ce réglage, la base serait
   lisible par tout le Wi-Fi : le lanceur refuse alors de démarrer.

## 2. Ouvrir l'essai

Le PC et les téléphones sur le **même Wi-Fi**, puis :

```powershell
node scripts/essai-serveur-ecole.mjs
```

Compter 3 à 5 minutes. La fenêtre affiche deux adresses. La laisser ouverte, et
le PC branché sur le courant et réveillé.

## 3. Préparer chaque téléphone (une seule fois)

1. Dans Chrome (Safari sur iPhone), ouvrir la **première adresse**, en `http://`,
   et télécharger le certificat.
2. L'installer :
   - **Android** : Paramètres → chercher « certificat CA » → **Installer quand
     même** → choisir `edugest-essai.crt`. Android exige un code de
     verrouillage, et affiche un avertissement : c'est normal ici. La clé qui
     signe ce certificat est détruite dès sa création, il ne peut servir qu'à
     cet essai.
   - **iPhone** : Réglages → **Profil téléchargé** → **Installer**, puis Général
     → Informations → **Réglages des certificats** → activer « EduGest essai ».
3. Ouvrir la **deuxième adresse**, en `https://`. Le bandeau rouge doit être là.
   Se connecter avec le compte et le mot de passe **habituels**.

## 4. Couper Internet, et vérifier

Débrancher la **ligne Internet de la box** (le câble ou la fibre), **pas la box
elle-même** : le Wi-Fi doit rester allumé. Sur chaque téléphone, **couper les
données mobiles**. Si le téléphone demande « Wi-Fi sans Internet, rester
connecté ? », répondre **oui**.

| À vérifier, Internet coupé | Résultat |
|---|---|
| Se connecter avec un vrai compte | |
| Saisir un versement sur un appareil : il apparaît sur l'autre en quelques secondes, sans recharger | |
| Saisir une note sur un téléphone : elle apparaît chez la direction | |
| Imprimer un reçu depuis le PC | |
| Connecter un téléphone qui n'avait jamais ouvert l'essai (certificat déjà installé) | |
| Éteindre le Wi-Fi d'un téléphone, saisir une note, rallumer : la note arrive | |

**Si un seul point échoue sans solution, on n'achète pas de serveur.**

Ne marchent pas, et c'est attendu : appels, « écrit… » en direct dans la
messagerie, notifications, SMS, e-mails, IA, paiement en ligne. Les photos
d'élèves enregistrées dans le cloud peuvent manquer sans Internet.

## 5. Finir

- **Pause** : Ctrl+C dans la fenêtre, ou la fermer. Pour rouvrir avec les mêmes
  saisies :
  `node scripts/essai-serveur-ecole.mjs --reprendre`.
- **Fin** : `node scripts/essai-serveur-ecole.mjs --effacer` supprime du PC la
  copie, les clés et le certificat. Retirer ensuite le certificat « EduGest
  essai » de chaque téléphone, là où on l'a installé.

## Déjà vérifié sur le PC (2026-12-14)

Avec une école inventée (`--fictif`), Internet coupé pour la pile et pour trois
navigateurs : versement vu par la direction en 2 s sans recharger, une seule
ligne au journal de caisse, reçu A4 complet, connexion d'un nouvel appareil en
2 s. 23 tentatives d'accès frauduleux par le Wi-Fi refusées. Reste à prouver sur
de **vrais téléphones**, avec la vraie copie.

## Pour un informaticien

- **Une seule porte** (HTTPS, port 443) ouverte au Wi-Fi, plus la page du
  certificat (port 8088). Règles : `supabase/essai-ecole.mjs`.
- **Clés neuves à chaque essai** (`~/edugest-essai-serveur`) : celles de la pile
  de développement de Supabase sont publiques.
- **Une seule adresse** pour l'application, l'API et la synchro : Chrome
  n'applique pas son autorisation « réseau local » au même-origine. Contrepartie :
  le service worker rangerait les données en cache. La porte ajoute en tête de
  `sw.js` un écouteur qui les en exclut.
- Pas encore traité : nom de domaine et résolution dans l'école, tunnel, extraction
  d'une seule école (la copie contient toutes les écoles, chacune protégée par
  la RLS comme en production).
