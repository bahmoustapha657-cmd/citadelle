// Situation des dispenses de paiement, imprimée depuis la fenêtre
// « 🎓 Dispenses » : les élèves dispensés de l'année, classe par classe —
// taux de chaque poste, motif, qui l'a accordée, manque à gagner —, puis les
// statistiques : part de l'effectif dispensée, par poste (dispense totale ou
// partielle, taux moyen, montant), par motif, par classe, par section, et
// les demandes de la comptabilité encore en attente ou refusées.
//
// Manque à gagner : celui de la fenêtre et du bilan (getEleveMensualiteSnapshot)
// — ce que l'école renonce à percevoir sur ce qui restait dû ; ce qui a déjà
// été encaissé n'est pas compté.
//
// Ce que paie un dispensé, poste par poste (mêmes chiffres que la grille) :
//  • aPayer : la part laissée à la famille après la dispense, déjà encaissé
//    compris (payé + reste) ;
//  • paye : l'encaissé (mois au tarif figé, acomptes, inscription, frais) ;
//  • reste : ce qui reste dû sur l'année ;
//  • retard : mois ÉCHUS impayés, la règle de l'alerte mensualités et de la
//    situation des paiements (échéance de l'école, mois de garantie).
//
// Effectif : les élèves de l'année, comme la grille des mensualités (partis
// avant la rentrée sans rien payer et non réinscrits retirés exclus) — un
// élève dispensé, lui, est toujours compté.
//
// Catégories : les dispensés rangés selon un CRITÈRE —
//  • le taux d'un poste (les mensualités par défaut, ce qu'une école entend
//    par « dispensé à 100 % »), du plus fort au plus faible ; un élève
//    dispensé d'un autre poste seulement tombe dans la catégorie 0
//    (« autres postes seulement ») ;
//  • ou le motif (enfant du personnel, orphelin…), dans l'ordre des motifs.
// Chaque dispensé est dans une catégorie et une seule. On peut afficher ou
// imprimer une catégorie seule, ou toutes, rangées par catégorie.
// Mise en page : reports/situation-dispenses.js. Aucune dépendance React.
import { getDemande, STATUT_REFUSEE } from "../../../demande-dispense.js";
import { sansNonReinscritsEcartes } from "../../../ecartes-non-reinscrits.js";
import {
  MOTIFS_EXONERATION, POSTES_EXONERABLES, aUneExoneration, clampPourcentage, getExoneration,
} from "../../../exoneration-utils.js";
import { concerneParAnnee, getEleveMensualiteSnapshot } from "../../../mensualite-utils.js";
import { moisGarantieEcole } from "../../../paiements-scolarite.js";
import { reglagesAlerte, retardEleve } from "./alerte-mensualites.js";
import { grouperParClasse } from "./liste-mois.js";

// État des paiements d'un dispensé, du plus favorable au moins favorable :
//  • rien : rien à payer (dispensé de tout, rien encaissé) ;
//  • solde : tout payé ;
//  • ajour : il reste à payer, mais aucun mois échu impayé ;
//  • retard : au moins un mois échu impayé.
export const ETATS_PAIEMENT = ["rien", "solde", "ajour", "retard"];

export function etatPaiement({ aPayer = 0, reste = 0, moisRetard = 0 } = {}) {
  if (moisRetard > 0) return "retard";
  if (aPayer <= 0) return "rien";
  return reste > 0 ? "ajour" : "solde";
}

const montantsVides = () => ({ aPayer: 0, paye: 0, reste: 0 });
const montantsPoste = (paye, reste) => ({ aPayer: paye + reste, paye, reste });

// « eleves » : la liste des élèves dispensés puis les statistiques ;
// « stats » : les statistiques seules.
export const DETAILS_DISPENSES = ["eleves", "stats"];

// Critères de catégorie : le taux d'un poste, ou le motif. Par défaut, le
// taux des mensualités.
export const CRITERE_MOTIF = "motif";
export const CRITERES_CATEGORIE = [...POSTES_EXONERABLES, CRITERE_MOTIF];
export const CRITERE_CATEGORIE = "mensualites";

// Valeur de catégorie d'une dispense (ou d'une demande, qui porte les mêmes
// champs) : son motif, ou son taux sur le poste (1 à 100 ; 0 s'il n'en est
// pas dispensé).
export const valeurCategorie = (exo, critere = CRITERE_CATEGORIE) => (critere === CRITERE_MOTIF
  ? exo?.motif || "autre"
  : clampPourcentage(exo?.[critere]));

// Catégorie d'un élève selon `critere`.
export const categorieEleve = (eleve, critere = CRITERE_CATEGORIE) => valeurCategorie(getExoneration(eleve), critere);

// Catégorie d'une ligne de ligneDispense.
const categorieLigne = (l, critere) => valeurCategorie({ ...l.taux, motif: l.motif }, critere);

const rangMotif = (motif) => {
  const i = MOTIFS_EXONERATION.findIndex((m) => m.id === motif);
  return i < 0 ? MOTIFS_EXONERATION.length : i;
};

// Ordre des catégories : taux du plus fort au plus faible, 0 (autres postes
// seulement) en dernier ; motifs dans l'ordre de MOTIFS_EXONERATION.
export const comparerCategories = (critere = CRITERE_CATEGORIE) => (critere === CRITERE_MOTIF
  ? (a, b) => rangMotif(a) - rangMotif(b) || String(a).localeCompare(String(b))
  : (a, b) => Number(a === 0) - Number(b === 0) || b - a);

/**
 * Range `items` par catégorie : [{ valeur, items }], dans l'ordre de
 * comparerCategories(critere).
 * @template T
 * @param {T[]} items
 * @param {(item: T) => number | string} valeurDe
 * @param {string} critere
 */
export function parCategorie(items = [], valeurDe = (e) => categorieEleve(e), critere = CRITERE_CATEGORIE) {
  const groupes = new Map();
  for (const item of items) {
    const valeur = valeurDe(item);
    if (!groupes.has(valeur)) groupes.set(valeur, []);
    groupes.get(valeur).push(item);
  }
  const comparer = comparerCategories(critere);
  return [...groupes].map(([valeur, membres]) => ({ valeur, items: membres }))
    .sort((a, b) => comparer(a.valeur, b.valeur));
}

// La dispense (ou la demande) est-elle de la catégorie choisie ? `valeur`
// null ou absente : toutes les catégories.
const dansCategorie = (exo, { critere = CRITERE_CATEGORIE, valeur = null } = {}) =>
  valeur === null || valeur === undefined || valeurCategorie(exo, critere) === valeur;

// Élèves de l'année dans `eleves` (une section).
export function elevesDeLAnnee(eleves = [], { moisAnnee = [], annee, schoolInfo = {}, aujourdhui = new Date() } = {}) {
  const gardes = new Set(sansNonReinscritsEcartes(eleves, schoolInfo, annee, aujourdhui));
  return eleves.filter((e) => concerneParAnnee(e, moisAnnee, annee) && (gardes.has(e) || aUneExoneration(e)));
}

/**
 * Ligne d'un élève dispensé, ou null s'il ne l'est pas :
 *  • taux : pourcentage de chaque poste (0 = poste non dispensé) ;
 *  • motif, precision, accordeePar, accordeeLe : ceux de la dispense ;
 *  • montants : manque à gagner de chaque poste ; total : leur somme ;
 *  • moisDispenses : mois de mensualité restant dus couverts par une
 *    dispense totale des mensualités ;
 *  • paiement : { aPayer, paye, reste } de chaque poste ; aPayer, paye,
 *    reste : leurs sommes ; moisPayes : mois de mensualité soldés ;
 *  • moisRetard / montantRetard : mois échus impayés et ce qu'ils doivent ;
 *  • etat : etatPaiement (rien, solde, ajour, retard).
 */
export function ligneDispense(eleve = {}, {
  moisAnnee = [], annee, tarifsClasses = [], schoolInfo = {}, aujourdhui = new Date(),
} = {}) {
  const exo = getExoneration(eleve);
  if (!exo) return null;
  const s = getEleveMensualiteSnapshot(eleve, moisAnnee, tarifsClasses, annee);
  const paiement = {
    mensualites: montantsPoste(s.montantMensualitesPercu, s.soldeMensualites),
    inscription: montantsPoste(s.montantInscriptionPercu, s.soldeInscription),
    fraisAnnexes: montantsPoste(s.montantAutrePercu, s.soldeAutre),
  };
  const somme = (champ) => POSTES_EXONERABLES.reduce((n, poste) => n + paiement[poste][champ], 0);
  const retard = retardEleve(eleve, {
    moisAnnee, annee, tarifsClasses, aujourdhui,
    jourEcheance: reglagesAlerte(schoolInfo).jourEcheance, moisGarantie: moisGarantieEcole(schoolInfo),
  });
  const ligne = {
    eleve,
    taux: Object.fromEntries(POSTES_EXONERABLES.map((poste) => [poste, clampPourcentage(exo[poste])])),
    motif: exo.motif || "autre",
    precision: exo.precision || "",
    accordeePar: exo.accordeePar || "",
    accordeeLe: exo.accordeeLe || "",
    montants: { ...s.exonereParPoste },
    total: s.montantExonere,
    moisDispenses: s.nbExoneres,
    paiement,
    aPayer: somme("aPayer"),
    paye: somme("paye"),
    reste: somme("reste"),
    moisPayes: s.nbPayes,
    moisRetard: retard.mois.length,
    montantRetard: retard.montant,
  };
  return { ...ligne, etat: etatPaiement(ligne) };
}

const posteVide = () => ({ eleves: 0, totale: 0, partielle: 0, sommeTaux: 0, tauxMoyen: 0, montant: 0 });

/**
 * Statistiques d'un groupe (une classe, une section, toute la sélection) :
 *  • effectif (élèves de l'année), dispenses (élèves dispensés) ;
 *  • parPoste : pour chaque poste, élèves dispensés dessus, dont à 100 %
 *    (totale) et à moins (partielle), taux moyen (arrondi), manque à gagner ;
 *  • parMotif : élèves et manque à gagner par motif — motifs présents
 *    seulement, le plus fréquent d'abord ;
 *  • montant : manque à gagner total ; moisDispenses : mois dispensés ;
 *  • paiement : { aPayer, paye, reste } de chaque poste, tous dispensés
 *    réunis ; aPayer, paye, reste : leurs sommes ;
 *  • etats : nombre de dispensés par état (rien, solde, ajour, retard) ;
 *    rienPaye : ceux qui ont quelque chose à payer et n'ont encore rien
 *    payé ; montantRetard : ce que doivent les mois échus impayés.
 */
export function statsDispenses(lignes = [], effectif = lignes.length) {
  const parPoste = Object.fromEntries(POSTES_EXONERABLES.map((poste) => [poste, posteVide()]));
  const paiement = Object.fromEntries(POSTES_EXONERABLES.map((poste) => [poste, montantsVides()]));
  const etats = Object.fromEntries(ETATS_PAIEMENT.map((etat) => [etat, 0]));
  const motifs = new Map();
  let montant = 0;
  let moisDispenses = 0;
  let rienPaye = 0;
  let montantRetard = 0;
  for (const l of lignes) {
    for (const poste of POSTES_EXONERABLES) {
      for (const champ of ["aPayer", "paye", "reste"]) paiement[poste][champ] += l.paiement?.[poste]?.[champ] || 0;
    }
    if (l.etat) etats[l.etat] += 1;
    if (l.aPayer > 0 && !l.paye) rienPaye += 1;
    montantRetard += l.montantRetard || 0;
    for (const poste of POSTES_EXONERABLES) {
      const taux = l.taux[poste] || 0;
      if (!taux) continue;
      const p = parPoste[poste];
      p.eleves += 1;
      if (taux >= 100) p.totale += 1; else p.partielle += 1;
      p.sommeTaux += taux;
      p.montant += l.montants[poste] || 0;
    }
    const m = motifs.get(l.motif) || { motif: l.motif, eleves: 0, montant: 0 };
    m.eleves += 1;
    m.montant += l.total;
    motifs.set(l.motif, m);
    montant += l.total;
    moisDispenses += l.moisDispenses || 0;
  }
  for (const p of Object.values(parPoste)) p.tauxMoyen = p.eleves ? Math.round(p.sommeTaux / p.eleves) : 0;
  const parMotif = [...motifs.values()]
    .sort((a, b) => b.eleves - a.eleves || b.montant - a.montant || rangMotif(a.motif) - rangMotif(b.motif));
  const somme = (champ) => POSTES_EXONERABLES.reduce((n, poste) => n + paiement[poste][champ], 0);
  return {
    effectif, dispenses: lignes.length, parPoste, parMotif, montant, moisDispenses,
    paiement, aPayer: somme("aPayer"), paye: somme("paye"), reste: somme("reste"), etats, rienPaye, montantRetard,
  };
}

// Toutes les classes de `population` (ordre des niveaux) avec les
// statistiques de leurs élèves pris dans `lignes`, et `lignes` = ceux-là.
function classesDe(population, lignes) {
  const parEleve = new Map(lignes.map((l) => [l.eleve, l]));
  const dispensesDe = (items) => items.map(({ eleve }) => parEleve.get(eleve)).filter(Boolean);
  return grouperParClasse(population.map((eleve) => ({ eleve })), (items) => statsDispenses(dispensesDe(items), items.length))
    .map((g) => ({ ...g, lignes: dispensesDe(g.lignes) }));
}

/**
 * Situation des dispenses des `sections` choisies.
 * Options, en plus de celles de ligneDispense : `critere` (un poste, dont
 * le taux fait la catégorie, ou « motif » ; le taux des mensualités par
 * défaut) et `valeur` (une catégorie seule : un taux ou un motif ; null ou
 * absente : toutes). Une catégorie choisie ne garde que ses dispensés et ses
 * demandes ; l'effectif reste celui de toute l'année.
 *  • lignes : les élèves dispensés ;
 *  • classes : TOUTES les classes de l'année (ordre des niveaux), dispensés
 *    ou non, avec leurs statistiques et `lignes` = leurs élèves dispensés ;
 *  • groupes : les classes qui ont au moins un élève dispensé ;
 *  • sections : statistiques de chaque section ;
 *  • total : statistiques de la sélection entière ;
 *  • categories : TOUTES les catégories présentes selon le critère, quelle
 *    que soit celle choisie (parCategorie) — { valeur, ...statistiques,
 *    groupes : ses classes qui ont au moins un élève de la catégorie } ;
 *  • critere, valeur : la catégorie choisie (valeur null : toutes) ;
 *  • demandes : demandes de l'année en attente puis refusées
 *    ({ eleve, section, demande }), sur toutes les fiches des sections.
 * @param {Record<string, Record<string, any>[]>} elevesParSection
 * @param {string[]} sections
 */
export function situationDispenses(elevesParSection = {}, sections = [], options = {}) {
  const critere = CRITERES_CATEGORIE.includes(options.critere) ? options.critere : CRITERE_CATEGORIE;
  const valeur = options.valeur ?? null;
  const categorie = { critere, valeur };
  const parSection = sections.map((section) => {
    const population = elevesDeLAnnee(elevesParSection[section] || [], options);
    const toutes = population.map((e) => ligneDispense(e, options)).filter(Boolean);
    return { section, population, toutes, lignes: toutes.filter((l) => dansCategorie({ ...l.taux, motif: l.motif }, categorie)) };
  });
  const population = parSection.flatMap((s) => s.population);
  const lignes = parSection.flatMap((s) => s.lignes);
  const classes = classesDe(population, lignes);
  const categories = parCategorie(parSection.flatMap((s) => s.toutes), (l) => categorieLigne(l, critere), critere)
    .map((c) => ({
      valeur: c.valeur,
      ...statsDispenses(c.items, population.length),
      groupes: classesDe(population, c.items).filter((g) => g.dispenses > 0),
    }));
  const demandes = sections.flatMap((section) => (elevesParSection[section] || [])
    .map((eleve) => ({ eleve, section, demande: getDemande(eleve, options.annee) }))
    .filter((d) => d.demande && dansCategorie(d.demande, categorie)));
  const refusee = (d) => (d.demande.statut === STATUT_REFUSEE ? 1 : 0);
  return {
    lignes,
    classes,
    groupes: classes.filter((g) => g.dispenses > 0),
    sections: parSection.map((s) => ({ section: s.section, ...statsDispenses(s.lignes, s.population.length) })),
    total: statsDispenses(lignes, population.length),
    categories,
    critere,
    valeur,
    demandes: demandes.sort((a, b) => refusee(a) - refusee(b)),
  };
}
