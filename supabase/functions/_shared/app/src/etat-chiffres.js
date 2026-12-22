// GÉNÉRÉ par scripts/partager-edge.mjs depuis src/etat-chiffres.js — ne pas modifier ici.
// ══════════════════════════════════════════════════════════════
//  Tableau de bord de l'État — les chiffres d'UNE école
// ══════════════════════════════════════════════════════════════
// Le ministère, les IRE, DPE, DCE et DSEE suivent les écoles par des TOTAUX :
// effectifs, résultats, enseignants, absences et abandons. Ce module les
// calcule ; la fonction Edge `etat` (copie : scripts/partager-edge.mjs) les
// range dans la table etat_chiffres, seule chose que l'État peut lire.
//
// RIEN de personnel ne sort d'ici : ni nom, ni matricule, ni photo, ni
// montant. Le nom libre d'une classe non plus (« CP de Mme … » nomme
// quelqu'un) : une classe hors des niveaux officiels est comptée « autre ».
// Garde : tests/etat-chiffres.test.js.
//
// Mêmes règles que l'écran de l'école, pour que les chiffres se recoupent :
//  - effectifs : ceux des statistiques de rentrée DGECS (dgecs.js), sans les
//    partis ni les non réinscrits écartés ;
//  - résultats d'une période : la moyenne générale du bulletin.
import { anneeScolaireDeDate, estSorti, getBaremeForSection, getNiveauxForSection, getSectionsActives, getSystemeScolaire } from "./constants.js";
import { dateIso, estRenvoi, joursDeClasseCouverts } from "./absences-eleves.js";
import { elevesPourPeriode } from "./depart-utils.js";
import { niveauDeClasse, statistiquesRentree } from "./dgecs.js";
import { sansNonReinscritsEcartes } from "./ecartes-non-reinscrits.js";
import { notesDeLEleve } from "./note-index.js";
import { definirCalendrierNotes, getGeneralAverage, matieresNotees } from "./note-utils.ts";
import { evaluationDeLAnnee } from "./reglages-annee.js";
import { matieresForClasse } from "./components/ecole/ecole-logic.js";

// À augmenter quand la forme de `donnees` change (src/etat-tableau.js la lit).
export const VERSION_CHIFFRES = 1;

// i18n-ignore
export const NIVEAU_AUTRE = "autre";

// Seuil de l'alerte « absences répétées » : celui de la Discipline
// (elevesEnAlerte).
export const SEUIL_ABSENCES = 3;

// Statut de sortie de la fiche → clé du décompte des départs.
const DEPARTS = { "Abandonné": "abandons", "Transféré": "transferts", "Exclu": "exclusions", "Décédé": "deces", "Diplômé": "diplomes" };
export const TYPES_DEPART = Object.values(DEPARTS);

const compter = (liste) => ({
  total: liste.length,
  filles: liste.filter((e) => e.sexe === "F").length,
  garcons: liste.filter((e) => e.sexe === "M").length,
});

const normaliser = (texte) => String(texte || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/\s+/g, " ").trim();

// Enseignants de l'école, une personne comptée une fois : un professeur du
// collège et du lycée a une fiche dans chaque section.
function compterEnseignants(enseignants) {
  const personnes = new Map();
  for (const e of enseignants) {
    const cle = normaliser(`${e.nom || ""} ${e.prenom || ""}`) || e._id;
    const deja = personnes.get(cle);
    if (!deja || (!deja.civilite && e.civilite)) personnes.set(cle, e);
  }
  const liste = [...personnes.values()];
  return {
    total: liste.length,
    femmes: liste.filter((e) => e.civilite === "Mme").length,
    hommes: liste.filter((e) => e.civilite === "M").length,
  };
}

// Résultats d'une section, élève par élève : sa moyenne générale à chaque
// période où il a été noté (celle de son bulletin), puis « à ce jour » la
// moyenne de ces périodes. Une période sans note de l'élève ne compte pas :
// au début d'un trimestre, la compter 0 ferait s'effondrer le taux de réussite
// du pays. Réussite : la moitié du barème (5/10 ou 10/20).
function resultatsSection({ section, eleves, notes, matieres, periodes }) {
  const seuil = getBaremeForSection(section) / 2;
  const parClasse = new Map();
  for (const e of elevesPourPeriode(eleves, notes)) {
    if (!e.classe) continue;
    if (!parClasse.has(e.classe)) parClasse.set(e.classe, []);
    parClasse.get(e.classe).push(e);
  }
  const moyennes = new Map();
  for (const [classe, liste] of parClasse) {
    const matieresClasse = matieresForClasse(matieres, classe);
    for (const periode of periodes) {
      const notesEleves = liste.map((e) => [e, notesDeLEleve(notes, e._id, periode)]).filter(([, siennes]) => siennes.length);
      const comptees = matieresNotees(matieresClasse, notesEleves.flatMap(([, siennes]) => siennes));
      const noms = new Set(comptees.map((m) => m.nom));
      for (const [e, siennes] of notesEleves) {
        if (!siennes.some((n) => noms.has(n.matiere))) continue;
        const moyenne = getGeneralAverage(siennes, comptees, classe, section);
        if (moyenne == null || !Number.isFinite(moyenne)) continue;
        if (!moyennes.has(e._id)) moyennes.set(e._id, { eleve: e, parPeriode: new Map() });
        moyennes.get(e._id).parPeriode.set(periode, moyenne);
      }
    }
  }
  const bilan = (lignes) => ({
    evalues: compter(lignes.map((l) => l.eleve)),
    // Marge d'un milliardième : 9,999999999 issu d'une division est un 10.
    admis: compter(lignes.filter((l) => l.moyenne + 1e-9 >= seuil).map((l) => l.eleve)),
  });
  // « À ce jour » : les élèves encore présents ; un parti ne compte plus.
  const aCeJour = [...moyennes.values()].filter(({ eleve }) => !estSorti(eleve)).map(({ eleve, parPeriode }) => {
    const valeurs = [...parPeriode.values()];
    return { eleve, moyenne: valeurs.reduce((s, v) => s + v, 0) / valeurs.length };
  });
  return {
    pour: (garder) => bilan(aCeJour.filter((l) => garder(l.eleve))),
    periodes: periodes.map((periode) => ({
      periode,
      ...bilan([...moyennes.values()].filter((m) => m.parPeriode.has(periode))
        .map((m) => ({ eleve: m.eleve, moyenne: m.parPeriode.get(periode) }))),
    })).filter((p) => p.evalues.total > 0),
  };
}

// Absences de l'année scolaire, en JOURS par élève : au secondaire on fait
// l'appel à chaque cours, quatre cours manqués le même jour ne font pas
// quatre absences — sinon un collège paraîtrait quatre fois plus absent
// qu'une école primaire. Un jour n'est justifié que si tout l'est.
function absencesSection(absences, idsPresents, annee) {
  const jours = new Map();
  let retards = 0;
  let renvois = 0;
  const noter = (eleveId, jour, justifie) => {
    if (!jour || anneeScolaireDeDate(jour) !== annee) return false;
    if (!jours.has(eleveId)) jours.set(eleveId, new Map());
    const siens = jours.get(eleveId);
    siens.set(jour, (siens.get(jour) ?? true) && justifie);
    return true;
  };
  for (const a of absences) {
    if (!idsPresents.has(a.eleveId)) continue;
    if (estRenvoi(a)) {
      if (joursDeClasseCouverts(a).filter((j) => noter(a.eleveId, j, false)).length) renvois += 1;
    } else if (a.type === "Absence") noter(a.eleveId, dateIso(a.date), a.justifie === "Oui");
    else if (a.type === "Retard" && anneeScolaireDeDate(dateIso(a.date)) === annee) retards += 1;
  }
  const total = { jours: 0, justifies: 0, eleves: 0, repetes: 0, retards, renvois };
  for (const siens of jours.values()) {
    const nonJustifies = [...siens.values()].filter((justifie) => !justifie).length;
    total.eleves += 1;
    total.jours += siens.size;
    total.justifies += siens.size - nonJustifies;
    if (nonJustifies >= SEUIL_ABSENCES) total.repetes += 1;
  }
  return total;
}

function departsSection(eleves, annee) {
  const departs = {};
  for (const [statut, cle] of Object.entries(DEPARTS)) {
    departs[cle] = compter(eleves.filter((e) => e.statut === statut && anneeScolaireDeDate(dateIso(e.dateDepart)) === annee));
  }
  return departs;
}

// Les chiffres d'une école pour son année officielle. Listes au format de
// l'application (collection-map.js), toutes sections mêlées ; `notes` : celles
// de l'année. `schoolInfo` : la fiche école (mergeSchoolInfo ou équivalent).
export function chiffresEcole({
  schoolInfo = {}, annee = schoolInfo.anneeScolaire || "", eleves = [], classes = [], enseignants = [],
  matieres = [], notes = [], absences = [], maintenant = new Date(),
} = {}) {
  const systeme = getSystemeScolaire(schoolInfo);
  definirCalendrierNotes(schoolInfo.moisDebut || "Octobre");
  const actives = getSectionsActives(schoolInfo);
  const deSection = (liste, section) => liste.filter((x) => x.section === section);

  const sections = {};
  for (const section of actives) {
    const siens = deSection(eleves, section);
    const presents = sansNonReinscritsEcartes(siens, schoolInfo, annee, maintenant).filter((e) => !estSorti(e));
    const profs = deSection(enseignants, section);
    const stats = statistiquesRentree({ eleves: presents, classes: deSection(classes, section), enseignants: profs, section, schoolInfo, annee });

    const officiels = new Set(getNiveauxForSection(section, systeme));
    const niveauDe = (classe) => {
      const niveau = niveauDeClasse(classe, systeme);
      return officiels.has(niveau) ? niveau : NIVEAU_AUTRE;
    };
    // La maternelle n'a ni note chiffrée ni admission.
    const resultats = section === "prescolaire" ? null : resultatsSection({
      section, eleves: siens, notes: deSection(notes, section),
      ...evaluationDeLAnnee({ infoDuJour: schoolInfo, matieresDuJour: deSection(matieres, section), annee, section }),
    });

    const niveaux = new Map();
    for (const ligne of stats.lignes) {
      const cle = officiels.has(ligne.niveau) ? ligne.niveau : NIVEAU_AUTRE;
      const n = niveaux.get(cle) || { niveau: cle, classes: 0, total: 0, filles: 0, garcons: 0, redoublants: 0 };
      n.classes += ligne.classes;
      n.total += ligne.total;
      n.filles += ligne.filles;
      n.garcons += ligne.garcons;
      n.redoublants += ligne.redoublants.total;
      niveaux.set(cle, n);
    }
    const lignes = [...niveaux.values()].map((n) => (resultats
      ? { ...n, ...resultats.pour((e) => niveauDe(e.classe) === n.niveau) } : n));

    const departs = departsSection(siens, annee);
    const partis = TYPES_DEPART.reduce((s, cle) => s + departs[cle].total, 0);
    if (!presents.length && !lignes.length && !profs.length && !partis) continue;
    sections[section] = {
      niveaux: lignes,
      enseignants: compterEnseignants(profs),
      departs,
      absences: absencesSection(deSection(absences, section), new Set(presents.map((e) => e._id)), annee),
      ...(resultats ? { periodes: resultats.periodes } : {}),
    };
  }

  return {
    version: VERSION_CHIFFRES,
    sections,
    enseignants: compterEnseignants(enseignants.filter((e) => actives.includes(e.section))),
  };
}
