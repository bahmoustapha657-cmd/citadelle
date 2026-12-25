import { useContext, useMemo, useState } from "react";
import i18n from "../../i18n";
import {
  comparerClassesParNiveau, fmt, getAnnee, isSectionActive, peutCreerComptesParent, peutModifierEleves, peutModifier,
} from "../../constants";
import { elevesAffiches, sectionAffichee, sectionEcriture } from "./mensualites-tab/toutes-sections";
import { hasWrite } from "../../../shared/postes-config.js";
import { SchoolContext } from "../../contexts/SchoolContext";
import { useFirestore } from "../../hooks/useFirestore";
import { useAnneeConsultee } from "../../hooks/use-annee-consultee";
import { lireVersionsDoc, majReglagesCompta, sauverParametresEcole } from "../../backend/data-supabase";
import {
  corrigerEncaissementEnTrop as corrigerEncaissementEnTropAction,
  encaisserVersement as encaisserVersementAction,
  retirerAcompte as retirerAcompteAction,
  toggleFraisAnnexe as toggleFraisAnnexeAction,
  toggleMens as toggleMensAction,
} from "./payment-actions";
import { ensureClasse as ensureClasseHelper, sortAlphaEleves } from "./eleves-helpers";
import { useComptaSalaires } from "./useComptaSalaires";
import { useJournalEnAttente } from "./use-journal-en-attente";
import { lireAttente } from "./journal-en-attente";
import { versementDuJour as lireVersementDuJour } from "./versement-du-jour";
import { getPeriodesForSchool } from "../../period-utils";
import {
  acompteInscription, concerneParAnnee, getMensualiteOverview, getTarifMensuelForClasse, montantDuInscription, montantDuMois,
} from "../../mensualite-utils";
import { periodeTranche, tranchesValides } from "../../paiements-scolarite";
import { buildTarifGetters, buildTarifData } from "./compta-tarifs";
import { scolaritePourAnnee } from "../admin/cloture-annee-utils";
import { saveSalaireAction, savePersonnelAction } from "./compta-saves";
import { avecPaie, indexerPaie } from "../../paie-enseignants";
import { intentionDispenses } from "./ouvrir-dispenses";
import { intentionDepartsSignales } from "../departs-signales/ouvrir-departs-signales";
import { motifsDecochageMois } from "./decochage-mois";
import { encaissementsEnTrop } from "./encaissements-doubles";

// Toute la logique du module Comptabilité : chargement Firestore de
// toutes les collections (filtrées par année consultée), permissions,
// totaux, tarifs, et les handlers d'enregistrement avec gardes anti-doublon.
export function useComptabilite({ readOnly, annee, userRole, permissions = null, verrouOuvert = false, auteur = "" }) {
  // readOnly=true → admin/direction : zéro action
  // canEdit → modifier/supprimer des enregistrements existants (verrou admin requis sauf admin lui-même — mais admin est readOnly)
  // canCreate → ajouter de nouveaux enregistrements (toujours permis si !readOnly)
  const { schoolId, schoolInfo, moisAnnee, moisSalaire, toast, logAction, envoyerPush } = useContext(SchoolContext);
  const anneeCourante = annee || getAnnee();
  // Suit l'année courante tant qu'on n'en choisit pas une autre : au
  // rechargement, elle arrive APRÈS le premier affichage (cf. le hook).
  const [anneeConsultee, setAnneeConsultee] = useAnneeConsultee(anneeCourante);
  // Année OFFICIELLE de l'école, comme dans le module École : l'année affichée
  // peut être une année passée consultée depuis l'Administration, ou l'année
  // gardée en cache par l'appareil tant que la fiche de l'école n'est pas
  // chargée. Comparée à elle, la comptabilité restait ouverte à l'écriture sur
  // une année close, et les encaissements y partaient.
  const anneeOfficielle = schoolInfo?.anneeScolaire || anneeCourante;
  // Vue archive : désactive la création (les écritures iraient sur l'année
  // courante). La LECTURE, elle, est filtrée sur `anneeConsultee` en toutes
  // circonstances — voir les chargements ci-dessous.
  const enModeArchive = anneeConsultee !== anneeOfficielle;
  const canCreate = !readOnly && !enModeArchive;
  const canEdit = !readOnly && !enModeArchive && (peutModifier(userRole) || verrouOuvert);
  // Décocher un mois payé : autorisation de la Direction (canEdit), sauf à
  // La Citadelle pour une erreur de saisie (cf. decochage-mois).
  const motifsDecochage = motifsDecochageMois({ canCreate, canEdit, schoolId });
  // Postes flexibles : tout poste qui écrit la compta gère aussi la fiche
  // élève (inscriptions, mensualités) — même périmètre que le comptable.
  const canEditEleves = !readOnly && !enModeArchive
    && (peutModifierEleves(userRole) || hasWrite(permissions, "compta") || verrouOuvert);
  // Compte parent de la fratrie (saisie rapide) : même droit que depuis la
  // fiche élève (use-ecole.js).
  const canCreateParent = !readOnly && !enModeArchive
    && (peutCreerComptesParent(userRole) || hasWrite(permissions, "compta"));
  // Grands livres filtrés sur l'année consultée en PERMANENCE. Auparavant le
  // filtre ne s'appliquait qu'en mode archive : en mode normal, recettes,
  // dépenses et versements de TOUTES les années étaient chargés, et le Bilan
  // les additionnait. Invisible tant qu'une seule année existe, faux dès la
  // rentrée suivante — d'autant que les graphiques par période raisonnent sur
  // T1/T2/T3 sans regarder l'année, donc deux T1 se seraient confondus.
  const { items: recettes, chargement: cR, ajouter: ajR, modifier: modR, supprimer: supR } = useFirestore("recettes", { annee: anneeConsultee });
  const { items: depenses, chargement: cD, ajouter: ajD, modifier: modD, supprimer: supD } = useFirestore("depenses", { annee: anneeConsultee });
  // Même raison que les bons : les fiches de paie sont regroupées par MOIS,
  // deux exercices se seraient superposés sur le même mois.
  const { items: salaires, chargement: cS, ajouter: ajS, modifier: modS, modifierChamp: modChampS, supprimer: supS } = useFirestore("salaires", { annee: anneeConsultee });
  // Bons filtrés en permanence eux aussi : ils sont appariés par MOIS sur les
  // fiches de paie, donc un bon de « Nov » de l'an dernier se serait cumulé au
  // « Nov » de la nouvelle année pour la même personne.
  const { items: bons, ajouter: ajBon, modifier: modBon, supprimer: supBon } = useFirestore("bons", { annee: anneeConsultee });
  // Registre des absences/retards du personnel : rattaché aux fiches de paie
  // par MOIS, donc filtré par année comme les bons.
  const { items: presences, chargement: cPres, ajouter: ajPres, modifier: modPres, supprimer: supPres } = useFirestore("presences", { annee: anneeConsultee });
  const { items: personnel, chargement: cPers, ajouter: ajPers, modifier: modPers, supprimer: supPers } = useFirestore("personnel");
  const { items: versements, chargement: cV, ajouter: ajV, modifier: modV, supprimer: supV } = useFirestore("versements", { annee: anneeConsultee });
  // Journal des encaissements de scolarité (grand livre, ajout seul) : la
  // source d'historique que les champs de la fiche élève ne peuvent pas être.
  // Filtré sur l'année consultée, TOUJOURS — et pas seulement en mode archive
  // comme les autres grands livres : le journal grossit d'une ligne par
  // encaissement (ordre de 4 500/an pour une école de 500 élèves) et il n'y a
  // aucune raison de charger les exercices passés pour afficher l'exercice en
  // cours.
  const { items: paiements, chargement: cPaie, ajouter: ajouterPaiement } = useFirestore("paiements", { annee: anneeConsultee });
  // Une ligne que le journal refuse est gardée sur l'appareil puis renvoyée,
  // au lieu d'être perdue (cf. journal-en-attente).
  const ajPaiement = useJournalEnAttente(schoolId, ajouterPaiement, toast);
  // Ce qu'un élève a payé AUJOURD'HUI, relu au journal au moment d'imprimer
  // son reçu — lignes encore gardées sur l'appareil comprises (cf.
  // versement-du-jour).
  const versementDuJour = (eleveId) => lireVersementDuJour([...paiements, ...lireAttente(schoolId)], eleveId);
  const { items: elevesCBrut, chargement: cEC, ajouter: ajEC, supprimer: supEC, modifierChamp: modEC, refresh: refEC } = useFirestore("elevesCollege");
  const { items: elevesPBrut, chargement: cEP, ajouter: ajEP, supprimer: supEP, modifierChamp: modEP, refresh: refEP } = useFirestore("elevesPrimaire");
  const { items: elevesLBrut, chargement: cEL, ajouter: ajEL, supprimer: supEL, modifierChamp: modEL, refresh: refEL } = useFirestore("elevesLycee");
  // Préscolaire : section à part entière, donc scolarité/inscriptions à part.
  const { items: elevesPreBrut, chargement: cEPre, ajouter: ajEPre, supprimer: supEPre, modifierChamp: modEPre, refresh: refEPre } = useFirestore("elevesPrescolaire");
  // Vue archive : les élèves ne sont pas dupliqués par année, c'est la clôture
  // d'année qui fige leur scolarité dans la fiche (extra.historique[annee]).
  // On lit donc l'instantané de l'année consultée — repli sur la fiche
  // courante si cette année-là n'a jamais été clôturée.
  const projeterAnnee = (liste) => (enModeArchive
    ? liste.map((e) => scolaritePourAnnee(e, anneeConsultee, anneeOfficielle))
    : liste);
  const elevesC = projeterAnnee(elevesCBrut);
  const elevesP = projeterAnnee(elevesPBrut);
  const elevesL = projeterAnnee(elevesLBrut);
  const elevesPre = projeterAnnee(elevesPreBrut);
  const { items: tarifsClasses, ajouter: ajTarif, modifierChamp: modChampTarif } = useFirestore("tarifs");
  const { items: classesCollegeList, ajouter: ajClasseCollege } = useFirestore("classesCollege");
  const { items: classesPrimaireList, ajouter: ajClassePrimaire } = useFirestore("classesPrimaire");
  const { items: classesLyceeList, ajouter: ajClasseLycee } = useFirestore("classesLycee");
  const { items: classesPrescolaireList, ajouter: ajClassePrescolaire } = useFirestore("classesPrescolaire");
  // Enseignants — création/édition de la paie depuis Compta (vue hybride)
  const { items: ensCollegeBrut, ajouter: ajEnsCol, modifier: modEnsCol, supprimer: supEnsCol } = useFirestore("ensCollege");
  const { items: ensLyceeBrut, ajouter: ajEnsLyc, modifier: modEnsLyc, supprimer: supEnsLyc } = useFirestore("ensLycee");
  const { items: ensPrimaireBrut, ajouter: ajEnsPrim, modifier: modEnsPrim, supprimer: supEnsPrim } = useFirestore("ensPrimaire");
  // Enseignants de maternelle : ils doivent figurer sur la paie comme les autres.
  const { items: ensPrescolaireBrut, ajouter: ajEnsPresco, modifier: modEnsPresco, supprimer: supEnsPresco } = useFirestore("ensPrescolaire");
  // Paie des enseignants : table réservée à la Comptabilité (src/paie-enseignants.js),
  // remise ici sur chaque fiche. Toute la compta (liste, génération des
  // salaires, présences) lit donc la paie sur la fiche, comme avant.
  const { items: paieEns } = useFirestore("paieEnseignants");
  const paieParId = useMemo(() => indexerPaie(paieEns), [paieEns]);
  const ensCollege = useMemo(() => avecPaie(ensCollegeBrut, paieParId), [ensCollegeBrut, paieParId]);
  const ensLycee = useMemo(() => avecPaie(ensLyceeBrut, paieParId), [ensLyceeBrut, paieParId]);
  const ensPrimaire = useMemo(() => avecPaie(ensPrimaireBrut, paieParId), [ensPrimaireBrut, paieParId]);
  const ensPrescolaire = useMemo(() => avecPaie(ensPrescolaireBrut, paieParId), [ensPrescolaireBrut, paieParId]);
  // Groupe de paie « Primaire » (forfait mensuel) : maternelle comprise. Sans
  // elle, la génération des salaires, les bons et les présences ignoraient
  // ses enseignants.
  const ensPaiePrimaire = [...ensPrimaire, ...ensPrescolaire];
  const { items: emploisCollege } = useFirestore("classesCollege_emplois");
  const { items: emploisLycee } = useFirestore("classesLycee_emplois");
  const { items: engCollege } = useFirestore("ensCollege_enseignements");
  const { items: engLycee } = useFirestore("ensLycee_enseignements");

  // Arrivée depuis l'alerte « demandes de dispense » du tableau de bord :
  // onglet Mensualités, sur la section qui a des demandes (cf. ouvrir-dispenses).
  // De l'alerte « départs signalés » : onglet Élèves (cf. ouvrir-departs-signales).
  const [tab, setTab] = useState(() => (intentionDispenses() !== null ? "mens"
    : intentionDepartsSignales() ? "enrolment" : "bilan"));
  const [sousTabSal, setSousTabSal] = useState("etats");
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [niveauChoisi, setNiveau] = useState(() => intentionDispenses() || "college");
  // Cycle des mensualités : le choix s'il est ouvert dans l'école, sinon la
  // première section ouverte (Paramètres → Identité). « Tout » (TOUTES_SECTIONS)
  // montre toutes les sections ouvertes à la fois, dès qu'il y en a deux.
  const niveau = sectionAffichee(schoolInfo, niveauChoisi, schoolId);
  const [filtClasse, setFiltClasse] = useState("all");
  const [moisSel, setMoisSel] = useState(() => moisSalaire[0] || "Octobre");
  const [primeDefaut, setPrimeDefaut] = useState(0);
  const [filtrePrimNom, setFiltrePrimNom] = useState("");
  const [filtrePrimClasse, setFiltrePrimClasse] = useState("all");

  const elevesParNiveau = { college: elevesC, lycee: elevesL, primaire: elevesP, prescolaire: elevesPre };
  const modChampParNiveau = { college: modEC, lycee: modEL, primaire: modEP, prescolaire: modEPre };
  const ajoutParNiveau = { college: ajEC, lycee: ajEL, primaire: ajEP, prescolaire: ajEPre };
  const suppressionParNiveau = { college: supEC, lycee: supEL, primaire: supEP, prescolaire: supEPre };
  // Relecture de la liste de départ quand une fiche change de section
  // (formulaire élève : Grande Section → 1ère Année).
  const rechargerParNiveau = { college: refEC, lycee: refEL, primaire: refEP, prescolaire: refEPre };
  // Wrappers : injectent les listes de classes + ajouts Firestore au helper.
  const sortAlpha = (arr) => sortAlphaEleves(arr, schoolInfo.triEleves);
  const ensureClasse = (nom, niv, dejaCreees) => {
    const cfg = niv === "prescolaire" ? { classesList: classesPrescolaireList, ajClasse: ajClassePrescolaire }
      : niv === "primaire" ? { classesList: classesPrimaireList, ajClasse: ajClassePrimaire }
        : niv === "lycee" ? { classesList: classesLyceeList, ajClasse: ajClasseLycee }
          : { classesList: classesCollegeList, ajClasse: ajClasseCollege };
    return ensureClasseHelper(nom, { ...cfg, dejaCreees });
  };

  const totR = recettes.reduce((s, x) => s + Number(x.montant), 0);
  const totD = depenses.reduce((s, x) => s + Number(x.montant), 0);
  const totVers = versements.reduce((s, x) => s + Number(x.montant), 0);

  const eleves = elevesAffiches(elevesParNiveau, niveau, schoolInfo);
  // Écriture d'un paiement : dans la collection de la section de l'élève. En
  // vue « Tout », la grille mêle les sections ; écrire par une autre
  // collection changerait l'élève de section (cf. toutes-sections.js).
  const modEleves = (id, champs) => {
    const mod = modChampParNiveau[sectionEcriture(elevesParNiveau, id, niveau)];
    if (!mod) return Promise.reject(new Error(i18n.t("accounting.mens.sectionNotFound")));
    return mod(id, champs);
  };
  // Relecture de la fiche juste avant un encaissement (cf. fiche-a-jour) :
  // même collection que modEleves.
  const collectionParNiveau = { college: "elevesCollege", lycee: "elevesLycee", primaire: "elevesPrimaire", prescolaire: "elevesPrescolaire" };
  const lireFiche = (id) => lireVersionsDoc(schoolId, collectionParNiveau[sectionEcriture(elevesParNiveau, id, niveau)] || "elevesCollege", id);
  // Grille des mensualités : les élèves qui relèvent de l'année consultée. Un
  // élève parti avant sa rentrée, sans rien d'encaissé, n'y a plus sa place —
  // il y traînait avec neuf mois « impayés » qu'il ne devait pas.
  const elevesScolarite = eleves.filter((e) => concerneParAnnee(e, moisAnnee, anneeConsultee));
  // Classes dans l'ordre des niveaux : en vue « Tout », celles de toutes les sections.
  const classesU = [...new Set(elevesScolarite.map((e) => e.classe))].filter(Boolean).sort(comparerClassesParNiveau);
  const tousElevesScolarite = [...elevesC, ...elevesL, ...elevesP, ...elevesPre];
  // Reçu famille : les frères et sœurs se cherchent dans TOUTES les sections
  // (un aîné au collège, un cadet au primaire), parmi les élèves de l'année.
  // Rangés par section pour la recherche, qui signale les autres sections.
  const elevesAnneeParNiveau = Object.fromEntries(Object.entries(elevesParNiveau)
    .map(([n, liste]) => [n, liste.filter((e) => concerneParAnnee(e, moisAnnee, anneeConsultee))]));
  const elevesFamille = Object.values(elevesAnneeParNiveau).flat();

  const {
    getTarifConfig, getTarif, getTarifBase, getTarifRevision, getTarifAutre,
    getTarifIns, getTarifReinsc, getTarifInscriptionEleve, getTarifFraisDivers,
  } = buildTarifGetters(tarifsClasses);
  const saveTarif = async (classe, montant, inscription = null, reinscription = null, revision = null, autre = null, fraisDivers = null) => {
    const existing = getTarifConfig(classe);
    const data = buildTarifData(montant, { inscription, reinscription, revision, autre, fraisDivers });
    // Fusion champ par champ : un champ omis (null) garde sa valeur. Le
    // `modifier` complet réécrivait tout le jsonb `extra` — modifier la
    // seule mensualité d'une classe effaçait ses frais divers.
    if (existing) await modChampTarif(existing._id, data);
    else await ajTarif({ classe, ...data });
  };
  const elevesFiltres = sortAlpha(filtClasse === "all" ? elevesScolarite : elevesScolarite.filter((e) => e.classe === filtClasse));

  // Wrappers : injectent les deps (modEleves, readOnly, canEdit, toast,
  // envoyerPush) à chaque appel. Le helper extrait porte la logique métier.
  // Année portée par les écritures du journal : celle de l'exercice en cours
  // (on n'écrit jamais en mode archive, canCreate/canEdit y sont faux).
  const anneeEcriture = anneeOfficielle;
  // Signature des écritures : le NOM de la personne connectée. Repli sur son
  // poste si le profil n'a pas de nom — mieux vaut « comptable » que rien.
  const signature = auteur || userRole || "";
  const toggleFraisAnnexe = (_id, opts) => toggleFraisAnnexeAction(_id, opts, {
    readOnly, canCreate, canEdit, toast, modEleves, logAction,
    ajPaiement, annee: anneeEcriture, auteur: signature, lireFiche,
    eleve: tousElevesScolarite.find((e) => e._id === _id) || null,
  });
  // Encaissement GROUPÉ des inscriptions (rentrée : réinscrire une classe).
  // Une seule confirmation, qui annonce le nombre d'élèves ET le total —
  // c'est de l'argent qu'on déclare reçu, la question doit être explicite.
  // Chaque élève passe ensuite par le chemin normal : fiche, journal des
  // paiements daté et signé, trace d'audit.
  const encaisserInscriptions = async (elevesCibles = []) => {
    const aTraiter = elevesCibles.filter((e) => !e.inscriptionPayee);
    if (!aTraiter.length) { toast(i18n.t("accounting.groupEnrol.allPaid"), "info"); return; }
    // Dû après dispense, moins un éventuel acompte déjà versé.
    const duNet = (e) => montantDuInscription(e, getTarifInscriptionEleve(e));
    const total = aTraiter.reduce((s, e) => s + Math.max(0, duNet(e) - acompteInscription(e)), 0);
    const message = i18n.t("accounting.groupEnrol.confirm", { count: aTraiter.length, total: fmt(total) });
    if (!confirm(message)) return;
    for (const eleve of aTraiter) {
      await toggleFraisAnnexe(eleve._id, {
        poste: "inscription",
        eleve,
        valeurActuelle: false,
        label: eleve.typeInscription === "Réinscription" ? "Réinscription" : "Inscription", // i18n-ignore
        montant: duNet(eleve),
        nomEleve: `${eleve.nom} ${eleve.prenom}`,
        confirmer: false,
      });
    }
    toast(i18n.t("accounting.groupEnrol.done", { count: aTraiter.length, total: fmt(total) }), "success");
  };

  // Dispenses de paiement : les dépendances d'écriture, la garde « Direction »
  // vivant dans exoneration-actions. `modEleves` suit le niveau affiché, comme
  // pour les paiements.
  //
  // Fenêtre « Dispenses » : ouverte depuis Mensualités comme depuis
  // l'Enrôlement, elle choisit elle-même sa section ; elle reçoit donc les
  // élèves et l'écriture de CHAQUE section (sections ouvertes de l'école).
  // `envoyerPush` : une demande de dispense prévient la Direction sur son téléphone.
  const estDirection = userRole === "direction";
  const dispenses = {
    elevesParSection: elevesParNiveau,
    modParSection: modChampParNiveau,
    sections: ["college", "lycee", "primaire", "prescolaire"].filter((s) => isSectionActive(schoolInfo, s)),
    annee: annee || getAnnee(),
    moisAnnee,
    tarifsClasses,
    // En-tête et monnaie de la situation imprimée.
    schoolInfo,
    estDirection,
    // La comptabilité demande, la Direction accorde ; jamais sur une année close.
    peutDemander: !estDirection && canEdit,
    deps: { logAction, toast, envoyerPush, auteur: signature },
  };

  const toggleMens = (_id, mois, mensActuels, mensDatesActuels, nomEleve) => {
    // Fige le montant dû au moment du paiement (mensMontants[mois]) : les
    // totaux perçus ne bougent plus si le tarif change en cours d'année. Dû
    // après dispense : un élève à demi-tarif paie la moitié.
    const eleve = tousElevesScolarite.find((e) => e._id === _id);
    return toggleMensAction(_id, mois, mensActuels, mensDatesActuels, nomEleve, {
      readOnly, canCreate, canEdit, toast, modEleves, envoyerPush, logAction,
      montantMois: montantDuMois(eleve || {}, getTarifMensuelForClasse(tarifsClasses, eleve?.classe || "")),
      mensMontantsActuels: eleve?.mensMontants || null,
      mensAcomptesActuels: eleve?.mensAcomptes || null,
      ajPaiement, annee: anneeEcriture, auteur: signature, eleve: eleve || null, lireFiche,
      motifsDecochage,
    });
  };

  // Versement d'un montant libre, d'une tranche ou d'un acompte sur un frais :
  // le plan (paiements-scolarite) est calculé par la fenêtre d'encaissement.
  const encaisserVersement = (_id, opts) => encaisserVersementAction(_id, {
    ...opts, eleve: opts.eleve || tousElevesScolarite.find((e) => e._id === _id) || null,
  }, {
    readOnly, canCreate, toast, modEleves, envoyerPush, logAction,
    ajPaiement, annee: anneeEcriture, auteur: signature, lireFiche,
  });
  // Paiements comptés plusieurs fois en caisse : le journal en retient plus
  // que la fiche de l'élève (deux postes hors ligne, fiche périmée). Comparés
  // sur l'année consultée, aux fiches de cette année-là (un passage linéaire
  // sur le journal ; le compilateur React le mémorise).
  const encaissementsDoubles = encaissementsEnTrop({
    paiements, eleves: tousElevesScolarite, tarifsClasses, annee: anneeConsultee,
  });
  // Correction : mêmes droits que décocher un mois payé (motifsDecochage,
  // vide en lecture seule et sur une année archivée).
  const corrigerEncaissementEnTrop = motifsDecochage.length
    ? (poste) => corrigerEncaissementEnTropAction(poste, {
      motifs: motifsDecochage, toast, logAction, ajPaiement, annee: anneeEcriture, auteur: signature,
    })
    : null;
  const retirerAcompte = (_id, opts) => retirerAcompteAction(_id, {
    ...opts, eleve: opts.eleve || tousElevesScolarite.find((e) => e._id === _id) || null,
  }, {
    readOnly, canEdit, toast, modEleves, logAction,
    ajPaiement, annee: anneeEcriture, auteur: signature, lireFiche,
  });

  // Tranches de paiement : réglage d'école (ecoles.extra), donc modifiable par
  // qui peut régler l'école — direction, administration. Le comptable s'en
  // sert pour encaisser mais ne les change pas (la base le lui refuserait).
  const tranchesPaiement = tranchesValides(schoolInfo?.tranchesPaiement, moisAnnee);
  const peutReglerTranches = !enModeArchive && (userRole === "direction"
    || (permissions ? (hasWrite(permissions, "parametres") || hasWrite(permissions, "admin_panel")) : userRole === "admin"));
  const sauverTranches = async (tranches) => {
    await sauverParametresEcole(schoolId, { tranchesPaiement: tranches });
    // Journal des actions : toujours en français.
    // i18n-ignore
    logAction?.("Tranches de paiement modifiées",
      tranches.map((t) => `${t.nom} : ${periodeTranche(t)}`).join(" · ") || "aucune tranche"); // i18n-ignore
  };

  const enreg = (aj, mod, extra = {}) => {
    if (readOnly) return;
    const r = { ...form, ...extra };
    if (modal.startsWith("add")) aj({ ...r, annee: anneeEcriture }); else mod(r);
    setModal(null);
  };

  const saveSalaire = async (extra = {}) => {
    if (readOnly) return;
    const r = { ...form, ...extra };
    const ok = await saveSalaireAction(r, {
      isEdit: modal === "edit_s", salaires, toast, modS, ajS,
      anneeRecord: anneeEcriture,
    });
    if (ok) setModal(null);
  };

  const savePersonnel = async () => {
    if (readOnly) return;
    const r = { ...form, salaireBase: Number(form.salaireBase || 0) };
    const ok = await savePersonnelAction(r, {
      isEdit: modal === "edit_p", personnel, toast, ajPers, modPers,
    });
    if (ok) setModal(null);
  };

  // Domaine paie : état dérivé (filtrage mois/section, totaux) + actions
  // (génération auto, application des bons, impression). Voir useComptaSalaires.
  const salairesDomaine = useComptaSalaires({
    salaires, bons, presences, moisSel, moisSalaire,
    ensCollege, ensLycee, ensPrimaire: ensPaiePrimaire, ensPrescolaire, personnel,
    emploisCollege, emploisLycee, engCollege, engLycee,
    primeDefaut, annee: anneeEcriture, anneeConsultee, schoolInfo,
    modS, ajS, supS, readOnly, toast, logAction,
    // Paiement d'un salaire : payer = même droit que créer une fiche ; annuler
    // un paiement = modifier, donc autorisation de la Direction.
    modChampS, canCreate, canEdit, auteur: signature,
    lireFiche: (id) => lireVersionsDoc(schoolId, "salaires", id),
  });
  const {
    moisLabel, totNetSec, totNetPrim, totNetPers, salairesMois,
  } = salairesDomaine;

  const mensualiteOverview = getMensualiteOverview(tousElevesScolarite, moisAnnee, tarifsClasses, anneeConsultee);
  const periodes = getPeriodesForSchool(schoolInfo, moisAnnee);
  const defaultPeriode = periodes[0] || "T1";
  const impaye = mensualiteOverview.totalDu - mensualiteOverview.totalPercu;
  const pctImpaye = mensualiteOverview.totalDu > 0
    ? ((impaye / mensualiteOverview.totalDu) * 100).toFixed(1)
    : 0;

  const anneeBase = Number(String(anneeOfficielle).split("-")[0]) || new Date().getFullYear();
  const anneesDispo = Array.from({ length: 7 }, (_, i) => `${anneeBase - i}-${anneeBase - i + 1}`);

  const toggleBlocage = async () => {
    const blocage = !!schoolInfo.blocageParentImpaye;
    if (!canCreate) { toast(i18n.t("accounting.blocage.reserved"), "warning"); return; }
    try {
      // Écrivait dans FIRESTORE alors que la production lit Supabase : le
      // message « Accès parents bloqué » s'affichait sans que le blocage ne
      // s'applique jamais. schoolInfo se rafraîchit ensuite tout seul, les
      // paramètres d'école étant en temps réel (liquidation Firebase, lot 2).
      // RPC dédiée : la policy ecoles_update est fermée au comptable, et
      // l'update direct y était refusé EN SILENCE (0 ligne, succès affiché).
      await majReglagesCompta({ blocageParentImpaye: !blocage });
      toast(i18n.t(blocage ? "accounting.blocage.restored" : "accounting.blocage.applied"), "success");
    } catch (e) {
      console.error("toggleBlocage error:", e);
      toast(i18n.t("accounting.blocage.failed"), "error");
    }
  };

  return {
    schoolInfo, moisAnnee, moisSalaire, toast, logAction,
    // Classes où l’on peut désigner un titulaire (paie forfaitaire « Primaire »,
    // maternelle comprise) : liste du formulaire enseignant.
    classesTitulaire: [...classesPrimaireList, ...classesPrescolaireList].map((c) => c.nom).filter(Boolean),
    // `anneeCourante` : celle marquée « (courante) » dans le sélecteur — l'officielle.
    anneeCourante: anneeOfficielle, anneeConsultee, setAnneeConsultee, enModeArchive,
    canCreate, canEdit, canEditEleves, canCreateParent, anneesDispo, toggleBlocage,
    peutDecocherMois: motifsDecochage.length > 0,
    // Qui saisit / décide (registre des présences).
    auteur: signature,
    recettes, cR, ajR, modR, supR,
    depenses, cD, ajD, modD, supD,
    salaires, cS, ajS, modS, supS,
    bons, ajBon, modBon, supBon,
    presences, cPres, ajPres, modPres, supPres,
    personnel, cPers, supPers,
    versements, cV, ajV, modV, supV,
    paiements, cPaie, ajPaiement, versementDuJour, encaissementsDoubles, corrigerEncaissementEnTrop,
    elevesC, elevesP, elevesL, elevesPre, cEC, cEP, cEL, cEPre,
    tarifsClasses,
    ensCollege, ensLycee, ensPrimaire, ensPrescolaire, ensPaiePrimaire,
    ajEnsCol, ajEnsLyc, ajEnsPrim, ajEnsPresco, modEnsCol, modEnsLyc, modEnsPrim, modEnsPresco, supEnsCol, supEnsLyc, supEnsPrim, supEnsPresco,
    tab, setTab, sousTabSal, setSousTabSal, modal, setModal, form, setForm,
    niveau, setNiveau, filtClasse, setFiltClasse, moisSel, setMoisSel,
    primeDefaut, setPrimeDefaut, filtrePrimNom, setFiltrePrimNom, filtrePrimClasse, setFiltrePrimClasse,
    ajoutParNiveau, suppressionParNiveau, modChampParNiveau, rechargerParNiveau, ensureClasse, sortAlpha,
    totR, totD, totVers, eleves, classesU, tousElevesScolarite, elevesFamille, elevesAnneeParNiveau, elevesFiltres,
    getTarif, getTarifBase, getTarifRevision, getTarifAutre, getTarifIns, getTarifReinsc,
    getTarifInscriptionEleve, getTarifFraisDivers, saveTarif,
    toggleFraisAnnexe, toggleMens, encaisserInscriptions, dispenses, enreg, saveSalaire, savePersonnel,
    encaisserVersement, retirerAcompte, tranchesPaiement, peutReglerTranches, sauverTranches,
    salairesDomaine, moisLabel, totNetSec, totNetPrim, totNetPers, salairesMois,
    mensualiteOverview, periodes, defaultPeriode, impaye, pctImpaye,
  };
}
