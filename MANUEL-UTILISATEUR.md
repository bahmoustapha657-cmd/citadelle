# Manuel d'utilisation — EduGest

Guide complet pour les écoles utilisant **EduGest** (toutes versions de plan). Couvre tous les rôles, écran par écran.

> Pour les questions d'installation, de facturation ou de migration de données, contactez votre Super-Admin.

---

## Table des matières

1. [Présentation & concepts](#1-présentation--concepts)
2. [Connexion & première mise en route](#2-connexion--première-mise-en-route)
3. [Interface générale](#3-interface-générale)
4. [Tableau de bord (Accueil)](#4-tableau-de-bord-accueil)
5. [Paramètres de l'école](#5-paramètres-de-lécole)
6. [Section Primaire / Secondaire](#6-section-primaire--secondaire)
7. [Module Comptabilité](#7-module-comptabilité)
8. [Fondation](#8-fondation)
9. [Calendrier](#9-calendrier)
10. [Gestion des examens](#10-gestion-des-examens)
11. [Messagerie](#11-messagerie)
12. [Panneau Admin (mots de passe, promotion)](#12-panneau-admin-mots-de-passe-promotion)
13. [Historique des actions](#13-historique-des-actions)
14. [Portail Enseignant](#14-portail-enseignant)
15. [Portail Parent](#15-portail-parent)
16. [Recherche globale & raccourcis](#16-recherche-globale--raccourcis)
17. [Conformité légale & archives](#17-conformité-légale--archives)
18. [FAQ & dépannage](#18-faq--dépannage)

---

## 1. Présentation & concepts

### 1.1 Qu'est-ce qu'EduGest ?

EduGest est une plateforme SaaS multi-tenant de gestion d'établissement scolaire. Chaque école a son propre espace isolé (`/ecoles/{schoolId}`), avec ses utilisateurs, élèves, notes, paiements et paramètres. Une école peut gérer simultanément Primaire, Collège, Lycée, ainsi qu'une Fondation associée.

### 1.2 Les rôles

| Rôle | Qui ? | Ce qu'il peut faire |
|---|---|---|
| **Direction (DG)** | Le directeur général | Accès total à tous les modules. Pilote, paramètre, ferme l'école. |
| **Admin** | Bras droit du DG | Accès délégué par le DG, **module par module**, en lecture seule ou écriture. |
| **Comptable** | Personne en charge des finances | Module Comptabilité (recettes, dépenses, salaires, élèves, mensualités). Peut créer des comptes parents. |
| **Primaire / Collège / Lycée** | Personnel de section | Accès à leur section uniquement (élèves, notes, bulletins). |
| **Enseignant** | Professeur titulaire | Portail dédié : notes, EDT, absences, salaire. |
| **Parent** | Parent d'élève | Portail dédié : notes de ses enfants, absences, bulletins, paiements, messagerie. |
| **Super-Admin** | Éditeur EduGest | Gestion des écoles clientes (hors scope école). |

Chaque rôle a un mot de passe individuel ; un même utilisateur peut être lié à plusieurs élèves (parent) ou à plusieurs sections (admin polyvalent).

### 1.3 Les plans

EduGest propose plusieurs plans (visibles dans `Paramètres → Officiel`) :

| Plan | Prix | Élèves | Inclus |
|---|---|---|---|
| **Gratuit** | 0 GNF / mois | jusqu'à 50 | Notes et bulletins, une section active, support de base |
| **Starter** | 100 000 GNF / mois | jusqu'à 200 | Primaire et collège, comptabilité de base, portail enseignant |
| **Standard** ★ | 200 000 GNF / mois | jusqu'à 500 | Toutes les sections, comptabilité complète, portails parent et enseignant |
| **Premium** | 500 000 GNF / mois | illimités | Toutes les fonctions, personnalisation avancée, support prioritaire |

- Si vous atteignez un quota (ex. nombre d'élèves), une **modale de mise à niveau** s'ouvre avec les contacts de l'éditeur ; la demande de renouvellement se fait depuis le **tableau de bord**.
- À l'expiration d'un plan payant, une **période de grâce de 3 jours** s'applique ; au-delà, l'établissement passe en **lecture seule** (aucune donnée perdue, tout revient au renouvellement). Le plan Gratuit n'expire jamais.

### 1.4 Périodicité scolaire

L'école choisit dans `Paramètres → Évaluations` la périodicité :
- **Trimestrielle** (3 trimestres) — réglage par défaut, primaire le plus souvent
- **Semestrielle** (2 semestres) — collège/lycée fréquemment
- **Mensuelle** — écoles spécifiques

La périodicité peut différer entre Primaire et Secondaire dans la même école.

### 1.5 Archive multi-années

Toutes les données métier (élèves, notes, paiements, salaires, etc.) sont datées de l'année scolaire. Le sélecteur **« Année consultée »** présent dans Comptabilité et la section École permet de revenir sur n'importe quelle année passée en lecture seule. L'année active (saisie) est définie dans `Panneau Admin → Année scolaire`.

### 1.6 Langues

EduGest est disponible en **Français / Anglais / Arabe** (avec support RTL automatique). Changement via le menu profil → 🌐.

---

## 2. Connexion & première mise en route

### 2.1 Première connexion

```text
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                   [Logo EduGest]                                │
│                                                                 │
│                   Connexion à votre école                       │
│                                                                 │
│   École     [ École Citadelle                              ▾ ]  │
│                                                                 │
│   Rôle      [ Direction ▾ ]                                     │
│             ( ) Direction                                       │
│             ( ) Admin                                           │
│             ( ) Comptable                                       │
│             ( ) Primaire                                        │
│             ( ) Collège / Lycée                                 │
│             ( ) Enseignant                                      │
│             ( ) Parent                                          │
│                                                                 │
│   Identifiant  [ direction                                   ]  │
│   Mot de passe [ ••••••••••                                  ]  │
│                                                                 │
│                  [ Se connecter ]                               │
│                                                                 │
│              🌐 FR · EN · AR                                    │
└─────────────────────────────────────────────────────────────────┘
```

1. Le Super-Admin a créé votre école avec un compte **Direction** initial.
2. Rendez-vous sur l'URL EduGest fournie (ex : `https://edugest-gn.pages.dev`).
3. Sélectionnez votre **école** (si plusieurs hébergées), choisissez le **rôle** (Direction au début), entrez **identifiant + mot de passe**.
4. À la première connexion, EduGest vous demande de **changer votre mot de passe** (modale automatique).

**Code court.** Une école au nom long peut avoir, en plus de son code d'origine (`groupe-scolaire-…`), un **code court** : un seul mot de son nom, attribué par EduGest. Les deux codes marchent partout où un code école est demandé (connexion, mot de passe oublié, rattachement d'un enseignant), sans tenir compte des majuscules ni des accents. Le code court s'affiche sous le nom de l'école à la connexion et en bas des Paramètres.

### 2.2 Guide de démarrage (DG/Admin)

Une fois connecté en tant que DG ou Admin, un bouton flottant **🚀** apparaît en bas à gauche. Il ouvre un guide en 6 étapes :

1. Configurer l'identité de l'école (nom, logo, couleurs, coordonnées)
2. Créer les classes (Primaire / Secondaire)
3. Ajouter les enseignants (profil, matière, prime horaire)
4. Enrôler les élèves (via Comptabilité → Élèves)
5. Configurer les emplois du temps
6. Générer les états de salaires

Chaque étape est cliquable et vous amène directement à l'écran concerné.

### 2.3 Création des comptes utilisateurs

Le DG et l'Admin créent les autres comptes depuis `Panneau Admin`. Le Comptable peut, depuis sa propre interface, **créer les comptes parents** (utile pour onboarder rapidement les familles).

**Un foyer = un compte parent.** Un parent a un seul compte pour tous ses enfants, dans toutes les sections. À la création d'un compte parent (fiche élève ou saisie rapide), EduGest cherche d'abord le compte de ce parent : même nom **et** même téléphone — ou, faute de téléphone, même filiation. S'il existe, l'élève y est ajouté et le mot de passe ne change pas. Un numéro seul ne suffit pas (il peut être partagé, par exemple celui de l'école pour des internes) : si le nom du tuteur est écrit différemment d'une fiche à l'autre, harmonisez-le avant de créer le compte.

- **Identifiant = numéro de téléphone** : pour un nouveau compte, EduGest propose le numéro du parent (ex. `622123456`), facile à retenir. Le parent peut le taper à sa façon à la connexion (`622 12 34 56`, `+224 622…`). Les identifiants existants ne changent pas.
- **Père et mère** peuvent avoir chacun leur compte pour les mêmes enfants.
- **Fiche élève → 👨‍👩‍👧 Compte** : liste des comptes parents de l'élève (avec le lien : père, mère, tuteur), **Rattacher à un compte existant** (recherche par numéro, nom ou identifiant — utile pour un frère ou une sœur d'une autre section), **Détacher**, et **Créer un compte** (ou un autre, pour le second parent).

---

## 3. Interface générale

### 3.1 Vue d'ensemble de l'écran

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ [Logo École]      🔍 Rechercher (Ctrl+K)   [2025-2026 ▾]  🔔  [👤 Nom ▾] │
├──────────────┬──────────────────────────────────────────────────────────┤
│              │                                                          │
│ 🏠 Accueil   │                                                          │
│ 📚 Primaire  │              ZONE PRINCIPALE                             │
│ 🎓 Collège   │           (contenu de la page)                           │
│ 🎓 Lycée     │                                                          │
│ 💰 Compta.   │     • Onglets (selon page)                               │
│ 🏛 Fondation │     • Filtres                                            │
│ 📅 Calendr.  │     • Tableau ou formulaire                              │
│ 📝 Examens   │     • Actions (boutons)                                  │
│ 💬 Messages  │                                                          │
│ 🛡 Admin     │                                                          │
│ 🗂 Histo.    │                                                          │
│              │                                                          │
│ [🚀 Guide]   │                                                          │
└──────────────┴──────────────────────────────────────────────────────────┘
```

### 3.2 Sidebar (menu principal)

À gauche de l'écran, le menu liste les pages accessibles selon votre rôle. Les libellés varient selon les renommages effectués dans `Paramètres → Affichage` :

| Icône | Libellé | Visible pour |
|---|---|---|
| 🏠 | Accueil | Tous les rôles |
| 📚 | Primaire | DG, Admin, Comptable, Primaire |
| 🎓 | Collège / Lycée | DG, Admin, Comptable, sections secondaire |
| 💰 | Comptabilité | DG, Admin, Comptable |
| 🏛 | Fondation | DG, Admin (si fondation activée) |
| 📅 | Calendrier | Tous les rôles |
| 📝 | Examens | DG, Admin, sections |
| 💬 | Messages parents | DG, Admin, Comptable |
| 🛡 | Panneau Admin | DG, Admin |
| 🗂 | Historique | DG, Admin |
| ⚙️ | Paramètres | DG, Admin, Comptable, Super-Admin (via menu profil) |

Sur mobile (< 768 px), la sidebar se replie derrière un hamburger ☰.

### 3.3 Header (barre du haut)

```text
┌──────────────────────────────────────────────────────────────────────────┐
│                                                                          │
│ ☰  [🔍 Rechercher Ctrl+K          ]   [2025-2026 ▾]   🔔(3)   [DM ▾]    │
│                                                          ↑     ↑    ↑    │
│                                                       Année  Notif Profil│
└──────────────────────────────────────────────────────────────────────────┘
```

- **🔍 Recherche globale** (`Ctrl + K`) — trouve un élève, un enseignant, un parent, ou navigue vers un module
- **Année scolaire active** — chip indiquant l'année en cours de saisie
- **🔔 Notifications** — 10 dernières actions ; pastille verte si action < 5 min
- **Avatar + menu profil** — accès à Paramètres, Raccourcis, Langue, Déconnexion

**Menu profil déroulé :**

```text
┌──────────────────────────────┐
│ Diallo Mamadou               │
│ Direction · École Citadelle  │
├──────────────────────────────┤
│ 🏫 Paramètres école          │
│ ⌨️  Raccourcis clavier   [?] │
│ 🌐 Langue            FR/EN/AR│
├──────────────────────────────┤
│ ⬅ Se déconnecter            │
└──────────────────────────────┘
```

### 3.4 Indicateurs visuels (badges & bandeaux)

| Élément | Apparence | Signification |
|---|---|---|
| Badge rôle bleu | `[ Direction ]` | DG / direction |
| Badge rôle mauve | `[ Admin ]` | Administrateur |
| Badge rôle sarcelle | `[ Comptable ]` | Comptable |
| Bandeau orange | « 🔒 Année 2023-2024 consultée — lecture seule » | Année consultée ≠ année active |
| Bandeau rouge | « ⚠ Action requise : conformité incomplète » | Donnée légale manquante ou paiement à valider |
| Bandeau vert | « ✓ Salaires de mai générés » | Confirmation d'action |

---

## 4. Tableau de bord (Accueil)

L'écran d'accueil affiche des **statistiques temps réel** liées au sélecteur d'année.

### 4.1 Maquette de l'écran

```text
╔═══════════════════════════════════════════════════════════════════════════╗
║                         Tableau de bord                                   ║
╠═══════════════════════════════════════════════════════════════════════════╣
║                                                                           ║
║  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐     ║
║  │  ÉLÈVES     │  │ ENSEIGNANTS │  │ RECETTES    │  │ DÉPENSES    │     ║
║  │             │  │             │  │   du mois   │  │   du mois   │     ║
║  │   1 247     │  │     86      │  │ 12 850 000  │  │  8 420 000  │     ║
║  │  +23 ▲      │  │   = stable  │  │   +12% ▲    │  │   -3%  ▼    │     ║
║  └─────────────┘  └─────────────┘  └─────────────┘  └─────────────┘     ║
║                                                                           ║
║  ┌─ Évolution recettes / dépenses (12 derniers mois) ─────────────────┐ ║
║  │                                                                     │ ║
║  │  15M ┤        ●─●                                                  │ ║
║  │      │      ●     ●─●                                              │ ║
║  │  10M ┤    ●         ●─●                                            │ ║
║  │      │  ●─●           ●─●─●                                        │ ║
║  │   5M ┤●                   ●─●                                      │ ║
║  │      └─────────────────────────────────────────────────────        │ ║
║  │       Jun Jul Aoû Sep Oct Nov Déc Jan Fév Mar Avr Mai             │ ║
║  │       ● Recettes   ● Dépenses                                     │ ║
║  └────────────────────────────────────────────────────────────────────┘ ║
║                                                                           ║
║  ┌─ Top 5 classes ────────────────────────┐  ┌─ Conformité ──────────┐ ║
║  │ Classe       Effectif   Moyenne        │  │ ⏳ Agrément expire    │ ║
║  │ 6ème A        38         13.4/20       │  │    dans 47 jours      │ ║
║  │ 5ème B        36         12.8/20       │  │ [Mettre à jour →]     │ ║
║  │ 4ème A        34         12.1/20       │  └───────────────────────┘ ║
║  │ CM2 A         33         8.2/10        │                            ║
║  │ Terminale C   30         11.9/20       │  ⚠ 18 mensualités impayées║
║  └────────────────────────────────────────┘    ce mois [Voir →]        ║
║                                                                           ║
╚═══════════════════════════════════════════════════════════════════════════╝
```

### 4.2 Composants

- **Cartes KPI** (4 en haut) : élèves actifs, enseignants, recettes mois, dépenses mois — avec tendance vs mois précédent
- **Graphique 12 mois** : courbes recettes vs dépenses (recharts)
- **Top 5 classes** : effectif + moyenne générale, cliquable pour ouvrir la classe
- **Widget Conformité** : compte à rebours d'expiration de l'agrément. S'affiche en orange à < 90 j, rouge à < 30 j. Le bouton ouvre `Paramètres → Officiel`
- **Alertes** :
  - Conformité légale incomplète → ouvre `Paramètres → Officiel`
  - Mensualités impayées du mois > seuil → ouvre `Comptabilité → Mensualités`
  - Plan expirant dans < 7 jours → ouvre la modale de mise à niveau

> **[CAPTURE_REELLE]** Un PNG du vrai tableau de bord avec les données de l'école sera inséré ici.

---

## 5. Paramètres de l'école

Accès : menu profil → **🏫 Paramètres école**. Réservé à Direction / Admin / Comptable / Super-Admin.

### 5.1 Onglet « Identité »

```text
┌─ Paramètres école ─────────────────────────────────────────────────┐
│ [Identité] [Accueil] [Officiel] [Évaluations] [Matricules] ...     │
├────────────────────────────────────────────────────────────────────┤
│                                                                    │
│   Nom de l'école *      [ École Citadelle                       ]  │
│   Slogan                [ L'excellence au quotidien             ]  │
│                                                                    │
│   Logo                  ┌──────────┐  [Téléverser]                 │
│                         │  [logo]  │  PNG/JPG, 512×512 max         │
│                         └──────────┘                               │
│                                                                    │
│   Couleur principale    [ #0A1628 ] [▣]                            │
│   Couleur secondaire    [ #00C48C ] [▣]                            │
│                                                                    │
│   Adresse               [ Quartier Almamya, Conakry             ]  │
│   Téléphone             [ +224 622 00 00 00                     ]  │
│   Email                 [ contact@citadelle.gn                  ]  │
│   Site web              [ https://www.citadelle.gn              ]  │
│                                                                    │
│   Sections actives :                                               │
│     [✓] Primaire    [✓] Collège    [✓] Lycée    [ ] Fondation     │
│                                                                    │
│   [ Annuler ]                              [ Enregistrer ]         │
└────────────────────────────────────────────────────────────────────┘
```

- **Nom de l'école**, **slogan**, **logo** (upload PNG/JPG, 512×512 max)
- **Couleur principale** + **couleur secondaire** (sélecteur HEX) — appliqué automatiquement à toute l'interface et aux PDF générés
- **Coordonnées** : adresse, téléphone, email, site web
- **Sections actives** : cocher *Primaire*, *Collège*, *Lycée*, *Fondation* (active/désactive les menus correspondants — les données restent sauvegardées même si la section est désactivée)

### 5.2 Onglet « Page publique » (anciennement « Accueil »)

- **Photo de couverture** du portail public
- **Message de bienvenue** (visible sur la page d'accueil du portail externe)
- **Activation du portail public** (sans connexion) : on/off

> Les onglets des Paramètres sont regroupés par thème : **École** (Identité, Officiel), **Pédagogie** (Évaluations, Matricules), **Présentation** (Page publique, Affichage), **Avancé** (Zone dangereuse).
>
> **Annonces** : une annonce publiée dans `Messages Parents` est **réservée aux familles par défaut**. Pour qu'elle apparaisse sur la page publique, cochez « Afficher aussi sur la page publique de l'école 🌍 » à la publication (badge 🌍 *Site public* / 🔒 *Parents* dans la liste).

### 5.3 Onglet « Officiel » — Conformité légale

Données stockées dans `/ecoles/{id}/config/legal`. Apparaissent dans le **footer des bulletins, attestations et PDF officiels**.

```text
┌─ Conformité légale ────────────────────────────────────────────────┐
│                                                                    │
│  ▼ Promoteur                                                       │
│    Nom complet           [ M. Camara Sékou                       ] │
│    Année de naissance    [ 1965                                  ] │
│    Lieu de naissance     [ Kankan                                ] │
│                                                                    │
│  ▼ Autorisation de création                                        │
│    N° de l'arrêté        [ A/2008/MEPU/CAB/0142                  ] │
│    Date                  [ 12/09/2008                            ] │
│    Autorité émettrice    [ Ministère de l'Éducation              ] │
│                                                                    │
│  ▼ Agrément officiel                                               │
│    Numéro                [ AGR/2023/0089                         ] │
│    Date d'obtention      [ 03/02/2023                            ] │
│    Date d'expiration     [ 02/02/2028 ]  ⏳ Expire dans 1287 j    │
│                                                                    │
│  ▼ Codes statistiques                                              │
│    Code MEN              [ 224-CKY-0156                          ] │
│    Code commune          [ KAL-001                               ] │
│    Code circonscription  [ DCE-CONAKRY-3                         ] │
│                                                                    │
│  ▼ Cycles enseignés      [✓] Maternelle [✓] Primaire [✓] Second.  │
│                                                                    │
│  ▼ Personnes ressources                                            │
│    Directeur(trice)      [ Diallo Mamadou                        ] │
│    Fondateur(trice)      [ Camara Sékou                          ] │
│    Secrétariat           [ Bah Aminata                           ] │
│                                                                    │
│  [ Enregistrer le profil légal ]                                   │
└────────────────────────────────────────────────────────────────────┘
```

- **Promoteur** : nom, année et lieu de naissance
- **Autorisation de création** : numéro d'arrêté, date, autorité émettrice
- **Agrément** : numéro, date, **date d'expiration** (déclenche le compte à rebours sur le tableau de bord)
- **Codes statistiques** : code MEN, code commune, code circonscription
- **Cycles enseignés** (maternelle, primaire, secondaire)
- **Personnes ressources** : directeur, fondateur, secrétariat

### 5.4 Onglet « Évaluations »

- **Modèle de bulletin** : Classique (1 par page), **Compact (2 par feuille A4** — économie papier**)** ou Moderne (bandeau aux couleurs de l'école). Moyennes, rangs et appréciations identiques dans les trois.
- **Signature scannée du directeur** : déposée ici (PNG/JPG, max 300 Ko), elle est apposée automatiquement dans le bloc « Directeur » des bulletins.
- **Notation de la maternelle** : notes chiffrées sur 10, ou appréciations (Acquis, En cours d'acquisition, À renforcer). Avec les appréciations, la saisie, les portails et le bulletin ne montrent ni note, ni moyenne, ni rang. On peut changer d'avis sans perdre de saisie ; les années clôturées ne changent pas.
- **Types d'évaluation** : Devoir, Composition, Interrogation, etc. — renommer, activer/désactiver
- **Périodicité** : voir Identité (trimestre / semestre, réglable par section)
- **Note maximale** : 20 (secondaire), 10 (primaire)

> Les documents imprimés (bulletins, reçus, états de salaires, attestations, ordres de mutation, fiches de paie) portent une mention discrète « Édité avec EduGest » en pied de page. Elle est **retirée automatiquement pour le plan Premium**.

### 5.5 Onglet « Matricules »

- **Format** : préfixe + numéro (ex: `EDU-2025-0001`)
- **Compteur courant** : redémarrer si nécessaire
- **Largeur du numéro** : padding sur N chiffres
- **Application automatique** : nouveau matricule à chaque enrôlement

### 5.6 Onglet « Affichage »

- **Labels personnalisés** : renommer « Direction » en « DG », « Comptable » en « Caissier », etc. — utile pour adapter au vocabulaire local
- **Devise** : FCFA, EUR, USD, MAD, etc. (impacte tous les affichages monétaires et PDF)

### 5.7 Onglet « ⚠ Danger » (DG uniquement)

- **Fermer l'école** (cycle de vie) : passe en mode archive lecture seule
- **Réinitialiser une année** : supprime toutes les données d'une année scolaire (irréversible, double confirmation)
- **Supprimer définitivement l'école** : action finale, requiert le mot de passe DG + une phrase de confirmation

---

## 6. Section Primaire / Secondaire

Page accessible depuis la sidebar (`📚 Primaire`, `🎓 Collège`, `🎓 Lycée`). Chaque section a la même structure, avec 12 onglets.

### 6.1 Onglet « Aperçu »

Vue d'ensemble de la section :
- Nombre de classes, élèves, enseignants
- Moyenne générale, taux de réussite
- Top élèves de la période
- Liens rapides vers les autres onglets

### 6.2 Onglet « Classes »

- **Créer une classe** : nom (CP, CE1, 6ème A…), niveau, capacité, salle, titulaire
- **Éditer / supprimer** : double clic ou icône ✏️
- **Couleur** : assigner une couleur d'affichage à la classe
- **Réordonner** : drag-and-drop dans la liste

### 6.3 Onglet « Élèves »

```text
┌─ Élèves — Primaire ────────────────────────────────────────────────────────┐
│ [Aperçu] [Classes] [ÉLÈVES] [Ens] [Notes] [Discipline] [Bulletins] ...     │
├────────────────────────────────────────────────────────────────────────────┤
│  🔍 [Rechercher nom/matricule]   Classe [Toutes ▾]  Statut [Actif ▾]      │
│                                                  [+ Ajouter] [⬆ Importer] │
├────────┬─────────────┬────────────┬─────┬──────────┬──────────┬───────────┤
│ Matr.  │ Nom Prénom  │ Classe     │ Sex │ Date nais│ Statut   │ Actions   │
├────────┼─────────────┼────────────┼─────┼──────────┼──────────┼───────────┤
│ EDU001 │ Diallo M.   │ CM2 A      │  M  │ 15/03/14 │ ● Actif  │ 👁 ✏ 🗑   │
│ EDU002 │ Bah Aïssata │ CM2 A      │  F  │ 22/07/14 │ ● Actif  │ 👁 ✏ 🗑   │
│ EDU003 │ Camara S.   │ CM1 B      │  M  │ 08/11/15 │ ● Actif  │ 👁 ✏ 🗑   │
│ EDU004 │ Sow Fatou   │ CE2 A      │  F  │ 30/05/16 │ ◌ Transf │ 👁 ✏ 🗑   │
│ EDU005 │ Touré I.    │ CM2 A      │  M  │ 12/02/14 │ ● Actif  │ 👁 ✏ 🗑   │
│ ...    │             │            │     │          │          │           │
├────────┴─────────────┴────────────┴─────┴──────────┴──────────┴───────────┤
│ 384 élèves affichés · 1 247 au total                  [< 1 2 3 ... 24 >]  │
└────────────────────────────────────────────────────────────────────────────┘
```

- **Tableau sticky** (en-tête fixe au scroll, 2 colonnes gauches figées) : matricule, nom, classe, sexe, date naissance, statut, actions
- **Recherche/filtres** : par classe, statut (actif, transféré, sorti), genre
- **Ajouter un élève** : modale en 4 étapes
  1. Informations civiles (matricule auto, nom, prénom, date/lieu de naissance, genre, nationalité)
  2. Affectation classe
  3. Parents (lier comptes existants ou créer un nouveau compte parent)
  4. Photo (optionnel)
- **Actions par ligne** : 👁 voir détail, ✏ modifier, 🗑 supprimer, transférer de classe, marquer sorti
- **Imports/exports** : CSV ou Excel (selon plan)

### 6.4 Onglet « Enseignants » (Ens)

- **Liste** : nom, matière, classes assignées, prime horaire, mobile, statut
- **Ajouter** :
  - Identité, matière(s), photo
  - **Prime horaire** (utilisée par la paie)
  - **Classes assignées**
  - Création automatique d'un **compte enseignant** + envoi des identifiants
- **Disponibilité** : créneaux non disponibles (pour l'EDT)

### 6.5 Onglet « Notes »

```text
┌─ Notes ─────── [👥 Par classe] [☰ Liste] [⊞ Saisie] ───────────────────────┐
│ [7ème A (11) ▾]  [T1 ▾]  [Toutes les matières ▾]   11 élève(s) · 86 note(s)│
│ ⚠ Pas encore de note en T1 : EPS                                           │
├──────────────┬─────────┬──────────────┬──────────────┬─────────────────────┤
│ Élève        │ Moyenne │ Français     │ Maths        │ Anglais             │
├──────────────┼─────────┼──────────────┼──────────────┼─────────────────────┤
│ ALPHA Essai  │  12.40  │ 13           │ 11.5         │ 12.75               │
│              │         │ 12 · 14 · 13 │ 10 · 11 · 12 │ 12 · 13 · 13        │
│ BETA Essai   │   9.10  │ —            │ 14           │ 13.25               │
└──────────────┴─────────┴──────────────┴──────────────┴─────────────────────┘
```

- **Par classe** (vue d'ouverture) : choisir la classe, la période et, au besoin, une matière. Chaque élève a sa moyenne dans chaque matière, avec ses notes en dessous
- **Détail d'une matière** : toucher son nom en haut du tableau (ou la choisir dans la liste) ; chaque évaluation a alors sa colonne, avec son mois
- **Détail d'un élève** : toucher son nom ; toutes ses notes s'affichent, avec la personne qui les a saisies et la date, et les matières où il n'a pas de note
- **Moyennes** : calculées comme sur le bulletin. Une matière déjà notée dans la classe compte 0 pour l'élève qui n'y a pas de note
- **Période affichée** : celle du jour si elle a des notes, sinon la dernière qui en a
- **Liste** : toutes les notes de la section à la suite, avec la classe de l'élève ; c'est là qu'une note se supprime
- **Saisie** : grille classe × élèves, remplir toute la classe en une page
- **Période du jour** : la saisie (grille, « + Ajouter », import) s'ouvre sur la période qui contient la date du jour. Pour finir la précédente, choisissez-la dans la liste. Les bulletins, eux, s'ouvrent sur la première période
- **Validation** : si la note dépasse la note max (10 primaire / 20 secondaire), encadré rouge

### 6.6 Onglet « Enseignements » (cours effectués)

- **Calendrier des séances** : classe, matière, enseignant, date, statut (Effectué / Absent / Non effectué)
- **Saisie comptable** : utile pour la paie au taux horaire. Au collège et au lycée, seul « Absent » retire des heures ; « Non effectué » et « Retard » notés ici ne touchent pas la paie. Pour qu'un retard compte, passez par « 🙋 Signaler un prof ».
- **Motif** : champ libre si absence

**Leçons déclarées par les enseignants.** Quand un enseignant répond « fait » ou « pas fait » dans Guinée Éducation, sa réponse arrive ici toute seule, si le cours est dans l'emploi du temps d'EduGest.

- **Alerte** : le nombre de leçons pas faites à vérifier s'affiche dès l'ouverture, dans l'Aperçu et sur l'onglet (« Enseignements ⚠️ 2 »).
- **Votre réponse**, pour la journée ou cours par cours : **Justifié** ou **À rattraper**.
- **La paie** : une leçon déclarée « pas faite » ne touche jamais le salaire, quelle que soit votre réponse. Si le professeur était absent ou en retard, cochez-le dans « 🙋 Signaler un prof » : c'est cela qui compte.
- **L'enseignant rattrape après coup** : la leçon passe à « Rattrapé », vous n'avez rien à faire.
- **Pas encore déclaré** : cours des deux dernières semaines restés sans réponse après 2 jours. Seuls les enseignants qui déclarent déjà sont suivis, et seulement les jours où au moins un enseignant a répondu (congés et fêtes ne comptent donc pas).
- **Ce que vous avez saisi à la main passe toujours avant** la déclaration de l'enseignant.
- La raison donnée par l'enseignant (maladie, réunion…) n'est pas transmise : demandez-la-lui avant de répondre.

### 6.7 Onglet « Discipline »

- **Incidents** : absence, retard, indiscipline, avertissement, sanction, renvoi temporaire
- **Saisie** : élève, date, type, justifié (oui/non), motif
- **Filtres** : par classe, type, période
- **Imprimer** : convocation parents, registre disciplinaire

### 6.8 Onglet « Bulletins »

Aperçu structurel d'un bulletin imprimé (PDF) :

```text
╔═════════════════════════════════════════════════════════════════════╗
║   [Logo]              ÉCOLE CITADELLE                               ║
║                    « L'excellence au quotidien »                    ║
║              Quartier Almamya, Conakry · +224 622 00 00 00          ║
║─────────────────────────────────────────────────────────────────────║
║                                                                     ║
║                BULLETIN DE NOTES — TRIMESTRE 1                      ║
║                       Année 2025-2026                               ║
║                                                                     ║
║   Élève     : Bah Aïssata                Matricule : EDU002         ║
║   Classe    : 6ème A                     Effectif  : 38             ║
║   Né(e) le  : 22/07/2014 à Conakry                                  ║
║─────────────────────────────────────────────────────────────────────║
║                                                                     ║
║   Matière         Coef    Note    Moy.Cl   Rang    Appréciation     ║
║   ─────────       ────    ────    ──────   ────    ────────────     ║
║   Mathématiques     4    15.33    13.45     5/38    Très bien       ║
║   Français          4    14.00    12.10     8/38    Bien            ║
║   Anglais           3    12.50    11.80    12/38    Assez bien      ║
║   Hist-Géo          2    16.00    13.20     2/38    Excellent       ║
║   Sciences          3    13.50    12.50     9/38    Bien            ║
║   Éducation Phys.   1    15.00    14.00     7/38    Bien            ║
║   ─────────────────────────────────────────────────                 ║
║   TOTAL             17   239.0                                      ║
║                                                                     ║
║   MOYENNE GÉNÉRALE : 14.06 / 20    RANG : 6 / 38                    ║
║   MENTION         : Bien                                            ║
║   DÉCISION        : Admis(e) à passer au Trimestre 2                ║
║                                                                     ║
║   Observations Conseil de classe :                                  ║
║   ─────────────────────────────────────────────────────────         ║
║   Bon trimestre. Continue ainsi !                                   ║
║                                                                     ║
║                                                                     ║
║   Le Professeur principal           Le Directeur                    ║
║                                                                     ║
║─────────────────────────────────────────────────────────────────────║
║ École Citadelle · Agrément AGR/2023/0089 du 03/02/2023              ║
║ Promoteur : M. Camara Sékou · Code MEN : 224-CKY-0156               ║
╚═════════════════════════════════════════════════════════════════════╝
```

- **Génération** : choisir classe → période → bouton `Générer tous les bulletins`
- **Aperçu** : prévisualisation avant impression
- **Personnalisation** (plan Pro+) : modèle, ordre des matières, appréciations automatiques (selon seuils de moyenne)
- **Téléchargement** : individuel ou ZIP de toute la classe
- **Footer légal** : intègre automatiquement les données de `Paramètres → Officiel` (agrément, promoteur, code MEN)

> **[CAPTURE_REELLE]** Un PDF de bulletin réel (anonymisé) sera capturé ici.

### 6.9 Onglet « Livrets » (livret scolaire annuel)

- Récapitulatif des notes sur l'année entière (toutes périodes)
- Décisions de conseil de classe : passage, redoublement, exclusion
- Imprimable en fin d'année

### 6.10 Onglet « Matières »

**École qui commence (primaire et maternelle)** : les matières sont déjà prêtes. Un seul bouton, **Créer ces matières**, les crée toutes, chacune dans les bonnes classes. Pour en écarter une avant, toucher **Voir la liste, ou en enlever**. Il faut avoir créé ses classes d'abord : sinon l'écran y conduit.

**École du primaire qui a déjà ses matières** : la carte **Le nouveau programme a d'autres matières** montre seulement ce qui manque. Rien n'est renommé ni supprimé, les notes ne bougent pas.

**Ajouter une matière** pose trois questions :

1. Comment s'appelle la matière ? (écrire le nom, ou toucher un nom proposé)
2. Est-ce qu'on y donne des notes ? Oui : elle sera sur le bulletin. Non : elle est seulement à l'emploi du temps.
3. Dans quelles classes ? Toutes, ou seulement certaines.

Au collège et au lycée, une quatrième question demande si elle compte plus que les autres (coefficient). Au primaire, ce choix est rangé dans **Autres choix**, avec les matières qui n'ont pas d'heure à l'emploi du temps (Dictée et questions, Rédaction).

**Changer** et **Enlever** sont à côté de chaque matière. Si des notes existent déjà, EduGest prévient avant de changer le nom ou d'enlever la matière : les notes sont rangées sous ce nom et ne seraient plus sur les bulletins.

### 6.11 Onglet « Emploi du temps » (EDT)

*(Section avec enseignants uniquement)*

```text
┌─ Emploi du temps — Classe 6ème A ──────────────────────────────────────────────┐
│ Classe [6ème A ▾]    Semaine type [Standard ▾]    [🖨 Imprimer EDT]            │
├──────┬───────────┬───────────┬───────────┬───────────┬───────────┬─────────────┤
│ Heur │  Lundi    │  Mardi    │ Mercredi  │  Jeudi    │ Vendredi  │  Samedi     │
├──────┼───────────┼───────────┼───────────┼───────────┼───────────┼─────────────┤
│ 8h00 │ MATHS     │ FRANÇAIS  │ MATHS     │ ANGLAIS   │ HIST-GÉO  │ SCIENCES    │
│ 9h00 │ M. Bah    │ Mme Diallo│ M. Bah    │ M. Touré  │ Mme Sow   │ M. Camara   │
├──────┼───────────┼───────────┼───────────┼───────────┼───────────┼─────────────┤
│ 9h00 │ FRANÇAIS  │ MATHS     │ ANGLAIS   │ FRANÇAIS  │ SCIENCES  │  RÉCRÉ      │
│10h00 │ Mme Diallo│ M. Bah    │ M. Touré  │ Mme Diallo│ M. Camara │             │
├──────┼───────────┼───────────┼───────────┼───────────┼───────────┼─────────────┤
│10h00 │  RÉCRÉ    │  RÉCRÉ    │  RÉCRÉ    │  RÉCRÉ    │  RÉCRÉ    │ ÉDU. CIV.   │
│10h15 │           │           │           │           │           │ Mme Bah     │
├──────┼───────────┼───────────┼───────────┼───────────┼───────────┼─────────────┤
│10h15 │ HIST-GÉO  │ SCIENCES  │ FRANÇAIS  │ MATHS     │ ANGLAIS   │   ―         │
│11h15 │ Mme Sow   │ M. Camara │ Mme Diallo│ M. Bah    │ M. Touré  │             │
├──────┼───────────┼───────────┼───────────┼───────────┼───────────┼─────────────┤
│ ...  │           │           │           │           │           │             │
└──────┴───────────┴───────────┴───────────┴───────────┴───────────┴─────────────┘

[Glisser une matière depuis le panneau de droite vers un créneau libre]
```

- **Grille hebdomadaire** : lundi → samedi/dimanche, créneaux horaires personnalisables
- **Glisser-déposer** : placer une matière dans un créneau (enseignant proposé selon affectations)
- **Conflit détecté** : enseignant déjà occupé sur ce créneau dans une autre classe → alerte rouge avec le détail du conflit
- **Récréations / pauses** : créneaux protégés (non remplaçables par drag)
- **Impression** : EDT classe (PDF avec en-tête école) ou EDT enseignant
- **Emplois du temps prêts (primaire)** : le bouton 📘 propose une semaine complète pour la classe, de la 1ère à la 6ème année, selon l'organisation de l'école : matin seulement (8 h – 13 h), matin et soir, ou groupe du soir (14 h – 17 h). L'aperçu s'affiche avant tout changement, puis chaque case reste modifiable
- **Modèle de semaine** : possibilité de définir des « semaines types » (semaine A / B / examens)

> **[CAPTURE_REELLE]** L'EDT complet de l'école sera capturé ici.

### 6.12 Onglet « Attestations »

- Génération : attestation de scolarité, attestation de fréquentation, certificat de transfert
- Choix de l'élève → période → impression PDF avec en-tête et footer légal

### 6.13 Onglet « 🗂️ Documents de classe »

Pour le chef de section et la Direction : choisir la classe, puis imprimer. Trois feuilles A4 au nom de l'école, avec la place des signatures (titulaire de la classe et chef de section).

- **Liste nominative des élèves** : numéro, matricule, nom, sexe, date et lieu de naissance, observations. La case **Ajouter la filiation, le tuteur et son contact** donne une version à garder dans le dossier : elle porte des numéros de téléphone, ne pas l'afficher au mur.
- **Tableau des âges** : garçons et filles comptés par âge (âge atteint au 31 décembre de l'année de la rentrée). Les élèves dont la date de naissance manque ou est impossible sont comptés à part et nommés à l'écran, pour faire corriger leur fiche.
- **Service de balayage** : une équipe par jour de classe, garçons et filles mélangés. Une classe nombreuse peut tourner sur 2, 3 ou 4 semaines. On change le jour d'un élève, on le dispense (jamais écrit sur la feuille) ou on refait les équipes. Un nouvel élève s'ajoute sans changer les autres.

Au primaire et à la maternelle, le maître a les mêmes feuilles dans son portail (14.7), et les équipes de balayage sont communes : ce qu'il prépare s'imprime tel quel au bureau, et ce que le bureau change apparaît chez lui. L'écran dit qui a fait le dernier changement. Au collège et au lycée, seul le bureau du chef de section a ces documents.

---

## 7. Module Comptabilité

Accès : sidebar `💰 Comptabilité`. 10 onglets.

### 7.1 Onglet « Bilan »

- **KPI mensuels** : recettes, dépenses, solde, taux de recouvrement
- **Graphique 12 mois** : courbes recettes/dépenses
- **Top postes de dépenses**
- **Alertes** : déficit, paiements en retard

### 7.2 Onglet « Recettes »

- **Saisie d'une recette** : date, montant, libellé, catégorie, mode (espèces / virement / mobile money), bénéficiaire (école / fondation)
- **Lien à un élève** : pour les paiements de mensualités, frais annexes, inscription
- **Reçu** : génération PDF automatique avec numéro de reçu unique
- **Filtres** : période, catégorie, mode, élève
- **Export Excel** (selon plan)

### 7.3 Onglet « Dépenses »

- Mêmes mécanismes que les recettes, côté sortie
- **Catégories typiques** : Fournitures, Énergie, Eau, Loyer, Salaires (transitent par l'onglet Salaires), Maintenance, Transports
- **Justificatif** : champ upload (PDF/image)

### 7.4 Onglet « Salaires »

L'onglet le plus dense de la compta. Trois sections : **Primaire**, **Secondaire**, **Personnel**.

```text
┌─ Salaires — Secondaire ────────────────────────────────────────────────────────────┐
│ Mois [Mai 2026 ▾]    [Auto-générer]  [+ Bon/Avance]  [🖨 Toutes fiches]  Total: 28M │
├──────────────────────┬─────────┬──────────┬──────────┬──────────┬─────────┬────────┤
│                      │  Heures │ Prime/h  │ Salaire  │ + Annexes│ - Bons  │  NET   │
│ Enseignant           │   eff.  │ (FCFA)   │  brut    │          │         │ à payer│
├──────────────────────┼─────────┼──────────┼──────────┼──────────┼─────────┼────────┤
│ Bah Mamadou (Maths)  │   76    │  4 000   │ 304 000  │  +15 000 │ -20 000 │ 299 000│
│ Diallo F. (Français) │   80    │  4 000   │ 320 000  │  +10 000 │   0     │ 330 000│
│ Touré I. (Anglais)   │   60    │  4 500   │ 270 000  │  +5 000  │ -10 000 │ 265 000│
│ Sow A. (Hist-Géo)    │   54    │  4 000   │ 216 000  │   0      │   0     │ 216 000│
│ Camara S. (Sciences) │   72    │  4 500   │ 324 000  │  +20 000 │ -50 000 │ 294 000│
│ ...                  │         │          │          │          │         │        │
├──────────────────────┴─────────┴──────────┴──────────┴──────────┴─────────┴────────┤
│   ●Payé   ◌En attente                              Status: 12 payés / 18 attente   │
└────────────────────────────────────────────────────────────────────────────────────┘

[ Bons octroyés ce mois ]
┌────────────┬──────────────────┬──────────┬────────────────────┐
│ Date       │ Bénéficiaire     │ Montant  │ Motif              │
├────────────┼──────────────────┼──────────┼────────────────────┤
│ 12/05/2026 │ Bah Mamadou      │ 20 000   │ Avance santé       │
│ 18/05/2026 │ Touré Ibrahima   │ 10 000   │ Transport          │
│ 20/05/2026 │ Camara Sékou     │ 50 000   │ Avance loyer       │
└────────────┴──────────────────┴──────────┴────────────────────┘
```

- **Auto-générer** : calcule, pour chaque enseignant, salaire = (heures effectuées × prime horaire) + frais annexes − bons
- **Frais annexes** : prime de déplacement, soir, examens, etc. — toggle par enseignant
- **Bons** : avances ou retenues sur salaire — le sélecteur de bénéficiaire **n'affiche que les enseignants actifs** (les renommés/supprimés sont filtrés depuis 2026-05-21)
- **Marquer payé** : un clic sur la pastille `◌` → enregistre la dépense automatiquement dans Dépenses
- **Imprimer fiches de paie** : individuelles ou batch (ZIP de tous les PDF du mois)

### 7.5 Onglet « Enseignants » (vue comptable)

Vue comptable des enseignants :
- Historique mensuel des salaires
- Bons accordés (avances) et soldes
- Cumul annuel

### 7.6 Onglet « Personnel » (non-enseignant)

- Personnel administratif, gardien, cuisine, chauffeur, etc.
- Gestion analogue aux enseignants mais salaire **forfaitaire** (et non par heure)

### 7.7 Onglet « Fondation »

Compta dédiée à la fondation (si activée) :
- Recettes (dons, subventions)
- Dépenses (projets, bourses)
- Cloisonnée de la compta école

### 7.8 Onglet « Enrôlement »

- **Vue d'ensemble** des élèves de l'année : statut d'inscription, frais d'inscription payés, dossier complet
- **Suivi** des dossiers incomplets (papiers manquants)
- **Bouton** : marquer un dossier complet, encaisser frais d'inscription
- **⚡ Saisie rapide (fratrie / même tuteur)** : le tuteur, le contact et le domicile sont saisis une fois et conservés d'un élève au suivant. Chaque enfant est inscrit dans **sa section** (Primaire, Collège, Lycée…) : les classes proposées et le matricule suivent la section choisie. Un récapitulatif liste les élèves déjà inscrits pendant la saisie.
  - **Compte parent de la fratrie** : en cliquant **✅ Terminer**, la saisie propose d'ouvrir **un seul compte parent pour tous les enfants inscrits**, quelle que soit leur section (facultatif : **Plus tard**). Identifiant proposé `parent.<nom>`, mot de passe généré : notez-les et remettez-les au tuteur. Si ce tuteur a déjà un compte (un aîné inscrit plus tôt), les enfants y sont simplement ajoutés et son mot de passe ne change pas.
- **📸 Photo guidée** : la caméra s'ouvre à la meilleure définition de l'appareil (webcam, caméra avant ou arrière ; la caméra choisie est mémorisée). Un ovale et des consignes (« Approchez-vous », « Centrez le visage », « Redressez la tête »…) guident la prise. Quand le visage est bien cadré, la photo se prend seule (option désactivable), est recadrée au format portrait 3:4 centré sur le visage, puis affichée pour vérification avant d'être gardée.

### 7.9 Onglet « Mensualités »

L'onglet le plus consulté par le comptable.

```text
┌─ Mensualités — Comptabilité ─────────────────────────────────────────────────────────┐
│ Classe [6ème A ▾]  Statut [Tous ▾]    [🖨 Relances]  Mois écolier : Oct 2025 → Jun 2026│
├────────┬──────────────┬─────┬─────┬─────┬─────┬─────┬─────┬─────┬─────┬─────┬────────┤
│ Matr.  │ Élève        │ Oct │ Nov │ Déc │ Jan │ Fév │ Mar │ Avr │ Mai │ Jun │ Total  │
├────────┼──────────────┼─────┼─────┼─────┼─────┼─────┼─────┼─────┼─────┼─────┼────────┤
│ EDU001 │ Diallo M.    │  ●  │  ●  │  ●  │  ●  │  ●  │  ●  │  ●  │  ◯  │  ◯  │ 280k/360k│
│ EDU002 │ Bah Aïssata  │  ●  │  ●  │  ●  │  ●  │  ●  │  ●  │  ●  │  ●  │  ◯  │ 320k/360k│
│ EDU003 │ Camara Sou.  │  ●  │  ●  │  ●  │  ●  │  ●  │  ●  │  ◯  │  ◯  │  ◯  │ 240k/360k│
│ EDU004 │ Sow Fatou    │  ●  │  ●  │  ●  │  ●  │  ⚠  │  ⚠  │  ⚠  │  ⚠  │  ◯  │ 160k/360k│
│ EDU005 │ Touré Ibra.  │  ●  │  ●  │  ●  │  ●  │  ●  │  ●  │  ●  │  ●  │  ●  │ 360k/360k│
├────────┴──────────────┴─────┴─────┴─────┴─────┴─────┴─────┴─────┴─────┴─────┴────────┤
│ Légende :  ● Payé   ⚠ En retard   ◯ À venir   ─ Non dû                               │
│ Effectif classe : 38 · À jour : 25 · En retard : 8 · À venir : 5                     │
└──────────────────────────────────────────────────────────────────────────────────────┘

[Clic sur une cellule] :
   ┌─ Paiement mensualité ─────────────────┐
   │ Élève     : Diallo Mamadou            │
   │ Mois      : Mai 2026                  │
   │ Montant   : [ 40 000           ] FCFA │
   │ Date      : [ 22/05/2026       ]      │
   │ Mode      : ( ) Espèces               │
   │             (●) Mobile Money          │
   │             ( ) Virement              │
   │ Reçu n°   : auto (R-2026-0142)        │
   │                                       │
   │ [ Annuler ]      [ Encaisser & Reçu ] │
   └───────────────────────────────────────┘
```

- **Tableau sticky** (en-tête fixe, 2 colonnes gauches fixes) : élève × mois de l'année
- **Pastilles colorées** :
  - `●` vert : payé
  - `⚠` rouge : impayé (mois échu)
  - `◯` gris clair : à venir
  - `─` gris foncé : non dû (élève pas encore inscrit / sorti)
- **Cliquer une cellule** : modale d'encaissement (montant, date, mode, reçu automatique)
- **Cliquer l'en-tête de mois** : encaisser tout le mois pour la classe en bloc
- **Filtres** : classe, statut (à jour / en retard / à venir), genre
- **Bouton « Relances »** : génère un PDF des élèves en retard à imprimer

**Impression du reçu — A4 ou ticket thermique**

Le bouton 🖨️ de la colonne « Reçu » imprime dans le format retenu sur le poste ; le petit ▾ à côté permet d'en changer :

| Format | Usage | Contenu |
|---|---|---|
| **A4 — 2 exemplaires** | imprimante bureau | exemplaire comptable + exemplaire payant, tous les mois (payés et impayés) |
| **Ticket 58 mm** | terminal POS Android à imprimante intégrée | mois réglés seulement, solde restant en une ligne |
| **Ticket 80 mm** | imprimante de caisse large | idem, sur rouleau large |

Le choix est mémorisé **par appareil** (la caisse imprime en ticket, le bureau garde l'A4). Les deux formats portent le **même QR de vérification** : un ticket se contrôle avec le scanner EduGest comme un reçu A4.

*Mise en route d'un terminal POS Android* : ouvrir EduGest dans Chrome → imprimer → choisir l'imprimante intégrée. Si elle n'est pas proposée, installer le service d'impression du fabricant (Play Store) puis l'activer dans Paramètres → Impression. Dans la fenêtre d'impression, régler le format de papier sur 58 mm (ou 80 mm) et les marges sur « Aucune ».

> **[CAPTURE_REELLE]** Le vrai tableau de mensualités de l'école sera inséré ici (anonymisé si compte de prod).

### 7.10 Onglet « Transferts »

- Transferts inter-écoles (si le groupe a plusieurs entités)
- Mouvements de fonds école ↔ fondation
- Lien rapide vers Enrôlement quand un élève est reçu en transfert

---

## 8. Fondation

*(Si activée dans Paramètres → Identité)*

Page autonome dédiée à la gestion d'une fondation associée à l'école : projets, bénévoles, donateurs, bourses, dépenses propres. Indépendante de la comptabilité école.

---

## 9. Calendrier

Vue calendrier des événements scolaires :
- **Vacances scolaires** (saisie par la direction)
- **Examens** (depuis Gestion des examens)
- **Conseils de classe**
- **Événements** : rentrée, kermesse, sortie, réunion parents
- **Multi-vues** : mois, semaine, jour, agenda
- **Ajouter** : titre, date(s), type, niveau, à qui l'annoncer, et combien de jours avant

### 9.1 Saisir le calendrier de l'année (une fois par an)

Réservé à la direction et aux comptes qui peuvent modifier le calendrier. Les autres comptes, marqués « 👁️ Lecture seule » en haut de l'écran, voient les dates sans aucun bouton. La direction peut leur donner ce droit : **Comptes & Postes → 🧩 Postes & droits**, bouton **✏️ Droits & nom** du poste, puis **Calendrier** sur **✏️ Écriture**.

1. Ouvrir **Calendrier**, puis toucher **📅 Saisir le calendrier de l'année**.
2. Le calendrier officiel 2026-2027 est déjà rempli : rentrée, congés et jours fériés, compositions, examens, fin des cours. Corriger les dates de l'école, ajouter une ligne ou retirer celles qui ne la concernent pas (**✕**). **Pour** choisit les niveaux concernés.
3. Toucher **Enregistrer les … dates** : tout part d'un coup. Il faut une rentrée et une fin des cours pour chaque niveau.

Ensuite, **Modifier le calendrier de l'année** rouvre le même écran. Une année dont le calendrier officiel n'est pas encore connu s'ouvre avec les mêmes lignes, sans date : les lignes laissées sans date ne sont pas enregistrées.

**Annonce défilante.** Chaque date s'annonce en haut de l'écran du personnel, des enseignants et des parents, 15 jours avant. Elle ne se ferme pas : elle part toute seule quand l'événement est passé. La toucher ouvre la liste et les consignes. Le délai et les personnes prévenues se changent date par date avec le crayon **✏️**.

**Guinée Éducation.** Les enseignants n'ont rien à recopier : ces dates les suivent quand ils ouvrent Guinée Éducation depuis EduGest. Leurs leçons et leur plan de progression suivent la rentrée, les congés, les compositions et la fin des cours de l'école, et l'annonce défile aussi en haut de leur écran, même sans réseau.

---

## 10. Gestion des examens

Module dédié aux examens majeurs (composition de fin de trimestre, BAC blanc, etc.) :
- **Créer un examen** : nom, période, classes concernées, matières, dates
- **Salles** : affectation salles + surveillants
- **Convocations** : génération PDF par élève avec son numéro de table
- **Saisie résultats** : tableau de saisie groupée

---

## 11. Messagerie

### 11.1 Messages parents (côté école)

- **Inbox** des messages envoyés par les parents
- **Filtres** : non lus, par parent, par classe de l'enfant
- **Réponse** : un parent = un fil
- **Notification push** envoyée au parent quand l'école répond

### 11.2 Diffusion (envoi école → parents)

- Sélection d'un public (toute l'école / une section / une classe / parents d'un élève précis)
- Message court, optionnellement avec pièce jointe
- Apparaît dans le Portail Parent et en notification push

---

## 12. Panneau Admin (mots de passe, promotion)

Accès : sidebar `🛡 Panneau Admin`. Réservé à Direction / Admin.

### 12.1 Année scolaire

- **Sélecteur année active** : c'est l'année en cours de saisie (ne pas confondre avec « Année consultée »)
- **Changer d'année active** : à utiliser au moment de la rentrée pour basculer toute la saisie sur la nouvelle année
- La modification est **réservée à la Direction Générale** ; l'année est **partagée entre tous les appareils et utilisateurs de l'école** (stockée sur la fiche école, pas seulement dans le navigateur)

### 12.2 Verrous de saisie

- **Verrou primaire** / **secondaire** / **comptable** : permet au DG de figer une section en lecture seule pour tout le monde (typiquement après clôture de la période)
- **Verrou ouvert / fermé** : toggle simple

### 12.3 Gestion des comptes

- **Tableau** : compte, rôle, dernier login, statut
- **Réinitialiser mot de passe** : génère un nouveau MDP, l'utilisateur devra le changer à la prochaine connexion
- **Voir les identifiants temporaires** : tableau des MDP initiaux non encore changés (utile à l'onboarding)
- **Suspendre/réactiver un compte**
- **👪 Doublons parents** (Direction) : un parent qui a plusieurs comptes (un par enfant, créés avant le regroupement par foyer) se réunit ici en un seul.
  1. **🔍 Rechercher les doublons** : EduGest regroupe les comptes parents qui ont le même numéro de téléphone, ou le même nom et la même filiation. Chaque groupe montre les comptes, leurs enfants, et si le parent s'en est déjà servi.
  2. Badge **Même parent probable** (vert) ou **À vérifier : noms différents** (orange) : un même numéro peut servir à plusieurs familles, par exemple celui de l'école pour des internes. Dans le doute, **Pas le même parent — masquer**.
  3. Choisissez le **compte à conserver** (EduGest propose celui que le parent utilise déjà), puis **Fusionner** : tous les enfants passent sur ce compte, qui garde son identifiant et son mot de passe ; les autres comptes sont désactivés et ne permettent plus de se connecter.
  4. Si le parent ne connaît pas le mot de passe du compte conservé : **Réinitialiser le mot de passe**, puis remettez-lui le nouveau (il le changera à sa connexion).

  Chaque fusion est inscrite au journal. Les numéros des comptes créés avant l'ajout du téléphone se remplissent avec `node supabase/telephones-parents.mjs --executer` (à lancer une fois, avant la recherche de doublons).

### 12.4 Configuration des rôles (DG uniquement)

- **Personnaliser les libellés** des rôles non-système
- **Définir l'accès** module par module pour chaque rôle Admin (lecture/écriture/aucun)
- Les modules système (compta, admin_panel, parametres, fondation, historique) restent **bloqués en écriture** sauf pour le DG.

### 12.5 Promotion de fin d'année (Direction uniquement)

```text
┌─ ⚙️ Configuration de la promotion ───────────────────────────────────┐
│                                                                      │
│  Seuil de passage :                                                  │
│    • Collège / Lycée (sur 20) [ 10.0 ]                               │
│    • Primaire (sur 10)        [ 5.0 ]                                │
│                                                                      │
│  Élèves sans notes (aucun devoir saisi) :                            │
│    (●) ✅ Promouvoir automatiquement                                  │
│    ( ) 🔁 Faire redoubler automatiquement                             │
│                                                                      │
│  ⚠ L'application est IRRÉVERSIBLE — commencez par la simulation :    │
│    elle montre le résultat complet sans rien modifier.               │
│                                                                      │
│  [ Annuler ]  [ 🔍 Simuler (aucune modification) ]  [ 🎓 Lancer ]    │
└──────────────────────────────────────────────────────────────────────┘
```

Fonctionnement :
1. **Seuils** : moyenne annuelle minimale primaire (5/10), collège/lycée (10/20). La moyenne est calculée avec **les mêmes matières et coefficients que les bulletins**.
2. **Classe suivante automatique** : `Maternelle → 1ère Année → … → 6ème Année → 7ème Année (collège) → … → 10ème → 11ème (lycée) → 12ème → Terminale → fin de cycle`. La division est conservée (8ème Année C → 9ème Année C), quel que soit le suffixe.
3. **🔍 Simuler d'abord** (recommandé) : affiche promus / redoublants / fins de cycle / sans notes et le détail par élève, **sans rien écrire**. Un bouton « ✅ Appliquer cette promotion » exécute ensuite pour de vrai.
4. **Classes non reconnues** : si un nom de classe ne suit pas le format « Nème Année … », ses élèves ne sont pas touchés et la liste des classes concernées est affichée pour correction.

> L'application est **irréversible** : utilisez toujours la simulation avant de lancer.

---

## 13. Historique des actions

Toutes les actions sensibles sont journalisées :
- Création/modification/suppression d'élèves, classes, notes
- Saisies comptables (recettes, dépenses, paie)
- Changements de paramètres
- Connexions/déconnexions des comptes

Filtres : par utilisateur, type d'action, période. Utile pour les audits et investigations.

---

## 14. Portail Enseignant

Accès : un enseignant se connecte avec son login. Le menu de gauche ouvre chaque page.

### 14.1 Dashboard

```text
┌─ Portail Enseignant — M. Bah Mamadou (Mathématiques) ─────────────────┐
│                                                                       │
│ ┌───────────────┐  ┌───────────────┐  ┌───────────────┐               │
│ │ MES CLASSES   │  │ HEURES SEMAINE│  │ NOTES         │               │
│ │      4        │  │      18 h     │  │ en attente    │               │
│ │ 6ème A/B,     │  │ Lun-Sam       │  │      23       │               │
│ │ 5ème A,4ème C │  │               │  │ [Saisir →]    │               │
│ └───────────────┘  └───────────────┘  └───────────────┘               │
│                                                                       │
│ ┌─ Mes prochaines séances ──────────────────────────────────────────┐│
│ │  Demain (mardi)                                                   ││
│ │   08:00 - 09:00   6ème A   Mathématiques   Salle 12               ││
│ │   09:00 - 10:00   6ème B   Mathématiques   Salle 12               ││
│ │   11:15 - 12:15   4ème C   Mathématiques   Salle 8                ││
│ │                                                                   ││
│ │  Mercredi                                                         ││
│ │   08:00 - 09:00   6ème A   Mathématiques   Salle 12               ││
│ │   ... [Voir EDT complet →]                                        ││
│ └───────────────────────────────────────────────────────────────────┘│
│                                                                       │
│ ┌─ Mes signalements récents ────────────────────────────────────────┐│
│ │  18/05  Sow Fatou (5ème A)     Absence non justifiée              ││
│ │  15/05  Camara M. (6ème A)     Retard                             ││
│ │  10/05  Bah Ousmane (4ème C)   Indiscipline en cours              ││
│ └───────────────────────────────────────────────────────────────────┘│
│                                                                       │
└───────────────────────────────────────────────────────────────────────┘
```

- Cartes : mes classes, mes heures cette semaine, mes notes en attente
- Mes prochaines séances (extrait EDT — 2 jours à venir)
- Mes signalements récents (5 derniers)

> **[CAPTURE_REELLE]** Le vrai dashboard enseignant sera capturé ici.

### 14.2 EDT (Emploi du temps)

- Grille hebdo des cours de l'enseignant (lecture seule — l'EDT est composé par la direction)
- Bouton **Imprimer mon EDT**

### 14.3 Notes

```text
┌─ Saisie en grille — Mathématiques ──────────────────────────────────┐
│ Classe [6ème A ▾]   Type [Devoir 1 ▾]   Période [Trim. 1 ▾]         │
│                                                                     │
│ 15 note(s) saisie(s) sur 38 élève(s).                               │
│ Les notes existantes sont préremplies — modifier/effacer pour MAJ.  │
├─────┬──────────────────────────────────┬──────────────────────────┬─┤
│  #  │ Élève                            │      Note / 20           │ │
├─────┼──────────────────────────────────┼──────────────────────────┼─┤
│  1  │ Bah Aïssata           EDU002     │      [ 14.5 ]            │ │
│  2  │ Camara Sou.           EDU003     │      [ 10.5 ]            │ │
│  3  │ Diallo Mam.           EDU001     │      [ 13.5 ]            │ │
│  4  │ Sow Fatou             EDU004     │      [  8.0 ]            │ │
│  5  │ Touré Ibra.           EDU005     │      [ 17.5 ]            │ │
│  6  │ Bangoura Awa          EDU006     │      [  —  ]             │ │
│  7  │ Camara Hadja          EDU007     │      [ 12.0 ]            │ │
│  ... │ ...                              │                          │ │
├─────┴──────────────────────────────────┴──────────────────────────┴─┤
│                          [ Fermer ]    [ 💾 Enregistrer la grille ] │
└─────────────────────────────────────────────────────────────────────┘
```

- Sélectionner **classe** + **type d'évaluation** + **période**
- La période du jour est proposée d'office ; pour finir de saisir la précédente, choisissez-la dans la liste
- Mode **liste** : ajouter une note unique par élève (bouton « Nouvelle note »)
- Mode **saisie en grille** (recommandé) : tableau de toute la classe avec un input par élève — saisir toutes les notes en une page, valider d'un clic
- **Notes existantes préremplies** : modifier la valeur ou laisser vide pour ne pas écraser
- Modifier / supprimer une note précédemment saisie via le bouton ✏ ou 🗑 en mode liste

### 14.4 Élèves

- Liste de tous les élèves des classes enseignées
- Voir la fiche élève (notes, infos parents)
- **Signaler un incident** : absence, retard, indiscipline — apparaît immédiatement chez la direction et le parent concerné

### 14.5 Absences

Deux sections :
- **Mes signalements** : les incidents que j'ai créés (modifiable/supprimable par moi)
- **Mes événements d'enseignement** : les cours faits/non faits saisis par la comptabilité (lecture seule)

### 14.6 Salaire

- Historique mensuel de mes paies
- Détail d'une fiche de paie (heures, prime, frais annexes, bons, net)
- Bouton **Imprimer mes fiches de paie** (mois courant ou cumul année)

### 14.7 Documents de classe

Au primaire et à la maternelle, le maître imprime depuis son portail les trois feuilles décrites en 6.13, pour sa classe. Elles s'impriment aussi sans réseau.

Au collège et au lycée, ces documents sont tenus par le bureau du chef de section seulement : l'onglet n'apparaît pas chez les professeurs.

---

## 15. Portail Parent

Accès : un parent se connecte avec son identifiant — son numéro de téléphone pour les comptes récents. 6 onglets. Un seul compte suffit pour tous ses enfants, quelle que soit leur section (maternelle, primaire, collège, lycée) : le sélecteur d'enfant passe de l'un à l'autre, et périodes, notes et bulletins suivent la section de l'enfant affiché.

### 15.1 Dashboard

```text
┌─ Mon espace parent ────────────────────────────────────────────────────┐
│                                                                        │
│ Bonjour Mme Bah Aminata 👋                                             │
│                                                                        │
│ ┌─ Mes enfants ──────────────────────────────────────────────────────┐│
│ │                                                                    ││
│ │  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐         ││
│ │  │ [Photo]      │    │ [Photo]      │    │ [Photo]      │         ││
│ │  │ Bah Aïssata  │    │ Bah Mariam   │    │ Bah Souleman │         ││
│ │  │ 6ème A       │    │ CE2 B        │    │ Terminale C  │         ││
│ │  │              │    │              │    │              │         ││
│ │  │ Moy: 13.4/20 │    │ Moy: 7.5/10  │    │ Moy: 11.8/20 │         ││
│ │  │ 📈 +0.6      │    │ 📉 -0.2      │    │ 📈 +0.3      │         ││
│ │  │              │    │              │    │              │         ││
│ │  │ [Voir →]     │    │ [Voir →]     │    │ [Voir →]     │         ││
│ │  └──────────────┘    └──────────────┘    └──────────────┘         ││
│ └────────────────────────────────────────────────────────────────────┘│
│                                                                        │
│ ┌─ Alertes ──────────────────────────────────────────────────────────┐│
│ │  ⚠ 2 mensualités impayées pour Bah Souleman (Avr, Mai)             ││
│ │  💬 Nouveau message du Comptable                                    ││
│ │  📋 Bulletin Trim. 2 disponible pour Bah Aïssata                   ││
│ └────────────────────────────────────────────────────────────────────┘│
│                                                                        │
└────────────────────────────────────────────────────────────────────────┘
```

- **👪 Ma famille** (compte qui suit plusieurs enfants, toutes sections confondues) : en tête de l'Aperçu, une ligne par enfant — classe, absences, messages non lus, **reste à payer** — et le **total à payer pour la famille**. Le reste à payer d'un enfant est celui de son onglet Paiements (mensualités, inscription et frais de l'année, dispenses déduites). Un clic sur un enfant l'affiche ; **Paiements →** ouvre directement son détail. Un enfant dont les notes sont bloquées pour impayés est signalé 🔒.
- **Mes enfants** : carte par enfant avec photo, classe, moyenne courante + tendance (📈 / 📉)
- **Alertes** : mensualités impayées, messages non lus, bulletins publiés
- **Bandeau blocage paiement** (si applicable) : si l'école active le blocage paiement, le parent voit un bandeau orange l'invitant à régulariser avant d'accéder aux notes/bulletins

> **[CAPTURE_REELLE]** Le vrai dashboard parent sera capturé ici (avec données anonymisées).

### 15.2 Notes

- Onglet par enfant
- Tableau sticky des notes : matière, type, période, note, appréciation
- Moyenne périodique et annuelle calculées
- Tendance (📈 progression / 📉 baisse)

### 15.3 Absences

- Liste des absences et incidents par enfant ; compteurs Absences / Retards d'après le type saisi par l'école ou l'enseignant
- Détail : date, type, justifié, motif, signalé par
- Bouton **Justifier** : envoie un message à l'école

### 15.4 Bulletins

- Bulletins publiés par l'école, par période
- **Télécharger PDF** (avec footer légal)
- Archivage par année

### 15.5 Paiements

- Mes mensualités : statut par mois (payé / dû / à venir)
- Parent de plusieurs enfants : un bandeau rappelle le **total à payer pour la famille**, avec un lien vers le détail par enfant (Aperçu)
- Historique des reçus avec téléchargement PDF
- **Bouton « Payer »** *(selon configuration de l'école)* : ouvre les contacts Mobile Money / instructions de virement

### 15.6 Messages

- Conversation avec l'école (un fil unique par parent)
- Notifications push à chaque nouveau message

---

## 16. Recherche globale & raccourcis

### 16.1 Recherche globale

- Raccourci : **Ctrl + K** (ou cliquer sur 🔍 dans le header)
- Tape un nom, un matricule, un nom de classe ou un nom de module
- Résultats classés par catégorie : Élèves, Enseignants, Parents, Modules
- Navigation au clavier : ↑ / ↓ pour parcourir, **Enter** pour ouvrir, **Echap** pour fermer

### 16.2 Raccourcis clavier

| Touche | Action |
|---|---|
| `Ctrl + K` | Ouvrir la recherche globale |
| `?` | Afficher l'aide raccourcis |
| `Echap` | Fermer modal / panneau |
| `Tab` / `Shift+Tab` | Passer au champ suivant / précédent |
| `Enter` | Valider / confirmer |

---

## 17. Conformité légale & archives

### 17.1 Conformité légale

Le module Conformité (`Paramètres → Officiel`) centralise les pièces réglementaires :
- Promoteur, autorisation de création, agrément, codes statistiques, cycles enseignés
- Le **widget tableau de bord** affiche un compte à rebours sur l'expiration de l'agrément (alerte si < 90 jours)
- Le **footer print** des bulletins/attestations reprend automatiquement les références légales

### 17.2 Archive multi-années

- Toutes les collections métier (élèves, classes, notes, paiements, salaires, etc.) portent un champ `annee`
- Le sélecteur **« Année consultée »** (dans Comptabilité et la page École) permet de consulter une année passée en lecture seule
- Pour saisir sur une nouvelle année, le DG bascule **« Année active »** dans `Panneau Admin → Année scolaire`
- Aucune donnée n'est supprimée lors d'un changement d'année — tout reste consultable

### 17.3 Migration des données historiques

Si vous arrivez d'un système précédent ou d'une version antérieure d'EduGest, contactez votre Super-Admin. Une migration legacy est disponible depuis le `SuperAdminPanel` pour rétroaffecter le champ `annee` aux données existantes.

---

## 18. FAQ & dépannage

**Q. Je ne vois plus mes données / je vois seulement le primaire.**
R. Vérifiez le sélecteur « Année consultée » en haut de la page. Vous êtes peut-être sur une année antérieure ou postérieure. Comparez avec l'« Année active » dans Panneau Admin.

**Q. Un enseignant supprimé continue d'apparaître dans le sélecteur des bons (Comptabilité → Salaires).**
R. Corrigé depuis la version 2026-05 — le sélecteur n'affiche désormais que les enseignants présents dans les collections actuelles.

**Q. La page reste sur « Chargement… » indéfiniment.**
R.
1. Vérifiez votre connexion Internet
2. F12 → onglet **Application → Service Workers → Unregister** + **Storage → Clear site data**
3. Rechargez avec **Ctrl + Shift + R**

**Q. J'ai perdu mon mot de passe.**
R. Sur l'écran de connexion, cliquez **🔑 Mot de passe oublié ?** et indiquez votre code école et votre identifiant (ou votre e-mail). Un parent peut aussi saisir **son numéro de téléphone**, écrit à sa façon (`622 12 34 56`, `+224 622…`) — utile s'il a oublié son identifiant.
- Si votre compte porte une adresse e-mail, vous recevez un lien : ouvrez-le, choisissez le nouveau mot de passe, puis **Se connecter** (le code école est pré-rempli et votre identifiant vous est rappelé). Le lien ne sert qu'une fois et expire au bout d'un court délai : s'il est refusé, refaites une demande.
- **Parent sans e-mail** (école au plan Premium) : un **code à 6 chiffres** arrive par SMS sur le numéro de votre compte. Dans la même fenêtre, saisissez-le avec votre nouveau mot de passe (deux fois), puis **Enregistrer le mot de passe** et **Se connecter** : votre identifiant est rappelé et pré-rempli. Le code vaut 15 minutes et 5 essais ; pas reçu ? **Renvoyer le code** après une minute (3 codes par heure au plus — chaque nouveau code annule le précédent). Le code ne part que vers le numéro enregistré par l'école : si ce numéro a changé, demandez à l'école de le corriger (fiche élève → **Compte parent**).
- Sinon (ni e-mail ni numéro, école hors Premium, envoi SMS non configuré), la Direction est prévenue dans sa messagerie interne et réinitialise le mot de passe depuis `Panneau Admin → Comptes`.

**Q. Un parent voit « Ce compte n'est plus actif : il a été regroupé… ».**
R. L'école a fusionné ses comptes en double (`Comptes & Postes → Doublons parents`) : tous ses enfants sont sur le compte conservé. Donnez-lui cet identifiant — le journal de la fusion l'indique — et, s'il n'en connaît pas le mot de passe, réinitialisez-le.

**Q. Comment changer la langue de l'interface ?**
R. Menu profil (en haut à droite) → 🌐 Langue → FR / EN / AR. Le RTL s'active automatiquement en arabe.

**Q. Comment changer la devise affichée ?**
R. `Paramètres → Affichage → Devise`. La nouvelle devise s'applique partout, y compris dans les PDF générés.

**Q. Les bulletins ne contiennent pas mes infos légales.**
R. Vérifiez que `Paramètres → Officiel` est complet (promoteur, agrément, etc.). Les bulletins lisent automatiquement ces données pour le footer.

**Q. Je veux désactiver une section (par ex. on n'a plus de Lycée).**
R. `Paramètres → Identité → Sections actives` → décocher *Lycée*. Le menu disparaît, les données restent accessibles via l'archive.

**Q. Comment notifier une fermeture d'école pour cause d'épidémie ?**
R. `Calendrier` → ajouter un événement « Fermeture » visible par les parents. Doublez d'un message global via `Messages parents → Diffusion`.

**Q. L'erreur « Element type is invalid » apparaît sur Super-Admin.**
R. Bug corrigé dans la version 2026-05-21. Si vous le voyez encore, désinscrivez le Service Worker (cf. plus haut) et rechargez.

**Q. Je vois des erreurs `permission-denied` dans la console après une coupure réseau.**
R. C'est un comportement normal du token JWT qui a expiré pendant la déconnexion. Depuis 2026-05-21, ces erreurs sont automatiquement silencées par le client.

---

## Annexe — Plans & limites

| Plan | Élèves max | Modules |
|---|---|---|
| Découverte | ~50 | Base : élèves, classes, notes |
| Standard | 500 | + paiements, bulletins simples |
| Pro | 2000 | + EDT, bulletins personnalisés, exports |
| Premium | Illimité | + fondation, rapports avancés, multi-écoles |

> Pour mettre à jour votre plan : `Paramètres → Officiel → Plan actuel → bouton « Mettre à niveau »`, ou contactez votre Super-Admin.

---

*Document généré à partir de la base EduGest. Pour toute question opérationnelle, joignez votre Super-Admin via les contacts de l'éditeur.*
