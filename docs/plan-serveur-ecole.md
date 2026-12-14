# Plan : un serveur EduGest dans l'école (pilote à La Citadelle)

État au 14 décembre 2026. Rien n'est acheté ni commencé.

## L'essentiel

- **But** : que les gens présents à l'école continuent à travailler *ensemble*
  quand Internet est coupé, ou quand Supabase ou PowerSync sont en panne.
- **Coût** : prévoir **5 à 8 millions GNF** de matériel, puis environ
  100 000 GNF par an. À confirmer par des devis à Conakry.
- **Conseil** : **ne rien acheter maintenant.** D'abord mesurer les coupures
  pendant un mois, et faire un essai gratuit sur le PC actuel. On n'achète que
  si les deux le justifient.

## 1. Ce que le serveur change, et ce qu'il ne change pas

Aujourd'hui, chaque appareil continue déjà seul sans Internet et envoie ses
saisies au retour du réseau. Le serveur ajoute une chose : **le partage**.

| Panne | Aujourd'hui | Avec le serveur dans l'école |
|---|---|---|
| Internet coupé à l'école | Chacun travaille seul ; la caisse, la direction et les enseignants ne voient pas les saisies des autres ; un nouvel appareil ne peut pas se connecter | **À l'école, tout marche ensemble.** Les personnes à l'extérieur travaillent seules jusqu'au retour |
| Supabase ou PowerSync en panne | Même situation, pour tout le monde | **Aucun effet pour La Citadelle** |
| Longue coupure de courant à l'école | Les téléphones continuent par la 4G | ⚠️ **Moins bien** : batterie vide, plus de partage, même pour les personnes à l'extérieur |
| Serveur volé ou cassé | Sans objet | ⚠️ École à remonter depuis la dernière copie |

Le serveur ne supprime donc pas la dépendance : il la **déplace** de Supabase
vers le courant et le matériel de l'école. C'est un bon échange si Internet
coupe plus souvent que le courant, ou si la batterie tient. Voilà pourquoi il
faut mesurer d'abord.

Sans Internet, ces services restent arrêtés dans tous les cas : notifications
sur téléphone, SMS et WhatsApp, e-mails, Mobile Money, IA, appels vers
l'extérieur.

## 2. Comment ça marcherait

```
 À l'école (Wi-Fi) ──────────────▶  SERVEUR DE L'ÉCOLE  ◀── tunnel Cloudflare ── Parents, enseignants
 direction, caisse, enseignants     (petit PC + batterie)    (si Internet marche)   à la maison
                                            │
                                            ├─ chaque heure ▶ disque externe
                                            └─ chaque nuit ─▶ Google Drive, chiffré
```

1. **Le serveur de l'école fait foi.** Les données de La Citadelle ne sont
   modifiées qu'à un seul endroit. Deux serveurs qui écrivent chacun de leur
   côté finiraient par se contredire, sur la caisse ou sur les notes.
2. **Une seule adresse partout** (par exemple `citadelle.<domaine>.com`). À
   l'école elle mène directement au serveur ; dehors, elle passe par un tunnel.
   L'application et ses données doivent partager cette adresse, sinon Chrome
   demande une autorisation « réseau local » sur chaque appareil.
3. **Les autres écoles restent dans le cloud**, sans aucun changement.
4. **Les copies** réutilisent ce qui marche déjà (Drive chiffré).

Les enseignants devront être sur le **Wi-Fi de l'école** pour profiter du
serveur pendant une coupure. En 4G, ils sont « à l'extérieur ».

**Charge** : quelques centaines d'élèves et quelques dizaines de comptes. C'est
peu : un petit PC suffit largement.

## 3. Matériel et coût

| Élément | Prix relevé | En GNF (environ) |
|---|---|---|
| Mini PC Intel N150, 16 Go de mémoire, SSD 500 Go | 350 à 440 $ (en ligne, novembre 2026) | 3,1 à 3,9 M |
| Onduleur 1000 VA | 65 000 à 75 000 FCFA (Côte d'Ivoire, Sénégal, Cameroun) | 1,0 à 1,2 M |
| Disque externe | celui que vous avez déjà | 0 |
| Wi-Fi : 1 ou 2 bornes, si la couverture manque | *estimation*, 50 à 100 $ pièce | 0 à 1,8 M |
| Imprévus, transport, douane | *estimation*, 15 % | 0,6 à 1,0 M |
| **Total** | | **environ 5 à 8 M** |
| Nom de domaine | 11,17 $ par an | 100 000 par an |

- Calcul fait à 8 800 GNF pour un dollar. **Je n'ai trouvé aucun prix affiché à
  Conakry** : demander deux devis avant de décider.
- Les prix des mini PC ont beaucoup monté en 2026 à cause de la mémoire. Un PC
  de bureau d'occasion convient aussi : 16 Go de mémoire, SSD, 4 cœurs. Il
  consomme plus, donc la batterie tient moins longtemps.
- Supabase recommande 8 Go de mémoire et 80 Go de SSD. PowerSync s'y ajoute,
  d'où les 16 Go.
- L'onduleur doit alimenter **le serveur, la box et les bornes Wi-Fi**. Son
  autonomie se mesure sur place. Si l'école a un groupe ou des panneaux
  solaires, l'y brancher.
- Les logiciels sont gratuits. La licence de PowerSync interdit seulement d'en
  faire un produit concurrent.

## 4. Les étapes

Chaque étape se termine par une décision. On peut s'arrêter à chacune.

### Étape 1 : mesurer et parer au plus simple (un mois, presque gratuit)

- Un **cahier des coupures** à l'école : date, heure de début, heure de fin,
  *Internet* ou *courant*.
- Un **Internet de secours** : le partage de connexion d'un téléphone sur un
  **autre opérateur** que la box de l'école. Ou une box 4G : Orange affiche
  490 000 GNF l'appareil et 490 000 GNF par mois en illimité, seulement de
  Kaloum à Sonfonia (à confirmer en agence).
- Une **batterie pour la box** et le poste de la caisse.

**Décision** : si l'Internet de secours règle presque toutes les coupures, le
serveur n'est pas nécessaire. On garde l'argent.

### Étape 2 : essai sur le PC actuel (gratuit)

Le PC joue le rôle du serveur, avec une copie des données, pour deux ou trois
téléphones sur le même Wi-Fi. EduGest y a déjà été remonté en moins de
3 minutes, mais ne répondait qu'au PC lui-même.

À prouver, **Internet débranché** : connexion avec un vrai compte, saisie sur
un téléphone visible sur l'autre, reçu imprimé, installation sur un nouveau
téléphone.

**Décision** : si un seul de ces points échoue sans solution, on n'achète rien.

### Étape 3 : achat et serveur témoin (quatre semaines)

Le serveur est installé à l'école avec une **copie**. L'école continue à
travailler normalement dans le cloud. On vérifie la tenue : coupures de courant,
chaleur, copies, mises à jour, redémarrage tout seul.

**Décision** : quatre semaines sans intervention de votre part.

### Étape 4 : bascule, pendant des vacances

1. Vider les saisies en attente sur chaque appareil.
2. Fermer La Citadelle dans le cloud, pour que personne n'y écrive plus.
3. Copier les données et contrôler chaque table, ligne par ligne.
4. Changer l'adresse sur chaque appareil. Les mots de passe ne changent pas.

**Retour en arrière** : prêt et essayé *avant* la bascule.
**Moment conseillé** : les grandes vacances 2027. Des vacances plus courtes
seulement si le témoin a été irréprochable.

### Étape 5 : la vie courante

- Un **référent dans l'école** : il sait vérifier le voyant et redémarrer.
- Le serveur dans un local **fermé à clé**, disque chiffré.
- Un exercice de remontage **chaque trimestre**.

## 5. Ce que je dois construire

| Travail | Étape |
|---|---|
| Pile de production : mêmes logiciels, clés propres au serveur, redémarrage automatique | 2 |
| Application, données et synchro sous une seule adresse ; certificat HTTPS et nom résolu dans l'école | 2 |
| Extraire une seule école de la base commune | 2 |
| Tunnel pour l'extérieur ; copies chaque heure et chaque nuit | 3 |
| Mises à jour automatiques du serveur, avec copie avant chacune | 3 |
| Alerte si le serveur ne répond plus ou si une copie manque | 3 |
| Fermeture d'une école dans le cloud, et retour en arrière | 4 |
| Application Android et notifications : elles sont liées à l'adresse actuelle | 4 |

Mon estimation, à affiner après l'étape 2 : une à deux semaines de travail pour
l'étape 2, deux à trois pour l'étape 3, une à deux pour l'étape 4.

## 6. Les risques

| Risque | Parade |
|---|---|
| Vous êtes seul à savoir réparer | Référent formé, redémarrage automatique, procédure écrite. **C'est le risque principal** |
| Serveur volé ou en panne | Copie chaque heure : une heure de saisies perdue au plus si le disque survit, une journée s'il disparaît aussi |
| Certificat HTTPS expiré après une longue coupure d'Internet | Il dure 64 jours à partir de février 2027, 45 en 2028. Renouvelé aux deux tiers, il supporte environ trois semaines sans Internet, puis deux |
| Fonctions communes à plusieurs écoles : transferts d'élèves, parents ayant des enfants dans deux écoles, messages de l'administration EduGest | À traiter une par une avant l'étape 4 |
| Téléphones qui contournent le réseau de l'école (« DNS privé ») | À vérifier à l'étape 2 |

## Sources

- Besoins : [Supabase](https://supabase.com/docs/guides/self-hosting/docker),
  [PowerSync](https://docs.powersync.com/self-hosting/lifecycle-maintenance),
  [licence PowerSync](https://www.powersync.com/legal/overview)
- Prix : [mini PC N150](https://www.starryhope.com/minipcs/processor/intel-processor-n150/),
  [onduleur, Côte d'Ivoire](https://www.jumia.ci/apc-onduleur-apc-1000va-bv1000i-4-trous-prise-francaise-avr-25950785.html),
  [onduleur, Sénégal](https://tourecomputer.com/categorie-produit/onduleurs/),
  [onduleur, Cameroun](https://nowtechcenter.com/produit/onduleur-apc-1000va/),
  [Flybox 4G, Orange Guinée](https://www.orange-guinee.com/fr/1/40/flybox-4g-illimax-5278.html),
  [domaine .com](https://cfdomainpricing.com/),
  [cours du dollar](https://guineenews.org/2026/12/14/politique-monetaire-dr-karamo-kaba-alerte-sur-les-risques-inflationnistes-et-les-defis-du-budget-2027/)
- Technique : [réseau local dans Chrome](https://wicg.github.io/local-network-access/),
  [durée des certificats](https://letsencrypt.org/2026/10/07/64-day-certs.html),
  [tunnel Cloudflare](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/)
- Relevés internes : sauvegarde du 14 décembre 2026, [remontage.md](remontage.md)
