// ══════════════════════════════════════════════════════════════
//  Tableau des absences — les élèves les plus absents (logique pure)
// ══════════════════════════════════════════════════════════════
// Affiche lue au lever des couleurs et punaisée dans chaque classe : les
// élèves qui ont le plus manqué l'école sur une semaine, un mois ou depuis la
// rentrée, classe par classe, et pour toute la section.
//
// Les chiffres sont CEUX DU REGISTRE D'APPEL (registre-mensuel.js), mois par
// mois, pour qu'un parent qui conteste retrouve le même compte au registre :
//   • seules les absences NON JUSTIFIÉES comptent, renvois compris ; une
//     absence justifiée (maladie, absence annoncée par le parent et acceptée
//     par la Direction) ne met jamais un enfant sur l'affiche ;
//   • au secondaire, l'appel se fait par cours : le compte est en HEURES de
//     cours manquées, d'après l'emploi du temps de la classe (une classe sans
//     emploi du temps compte par journée) ; au primaire, en JOURNÉES ;
//   • un jour sans classe (dimanche, congé du calendrier, à venir) ne compte
//     pas ; deux signalements du même cours (professeur et Direction) ne
//     comptent qu'une fois.
// Au secondaire, le nombre de JOURNÉES touchées est donné aussi à côté des
// heures (« 13,5 h » sur « 3 j ») : dix heures en dix jours ne disent pas la
// même chose que dix heures en deux jours.
// Les retards sont donnés à côté, à titre d'information : ils ne classent
// qu'entre élèves également absents. De même pour la discipline de la
// période — renvois, sanctions, avertissements, autres signalements —,
// signalée sous le nom de l'élève.
//
// Les élèves partis n'y figurent pas : l'affiche s'adresse à ceux qui sont
// encore en classe.
import { dateFinIncident, dateIso, estRenvoi } from "../../../absences-eleves.js";
import { comparerClassesParNiveau, estSorti } from "../../../constants.js";
import { nomAffiche } from "../../../ordre-eleves.js";
import {
  cleMois, debutDeMois, dernierJour, formaterQuantite, moisDeLAnnee, moisPrecedent, registreDuMois,
} from "../../portail-enseignant/registre-mensuel.js";
import { seanceValide } from "../../portail-enseignant/seances.js";

// Discipline de la période signalée sous le nom, dans cet ordre : un renvoi
// d'abord (c'est aussi une absence), puis sanctions, avertissements, et tout
// autre type saisi (anciennes données).
export const DISCIPLINE = ["renvois", "sanctions", "avertissements", "autres"];
const CLE_DISCIPLINE = { Sanction: "sanctions", Avertissement: "avertissements" };
const TYPES_ABSENCE = new Set(["Absence", "Retard"]);

const CLES_DISCIPLINE = {
  renvois: "school.absenceBoard.discipline.renvois",
  sanctions: "school.absenceBoard.discipline.sanctions",
  avertissements: "school.absenceBoard.discipline.avertissements",
  autres: "school.absenceBoard.discipline.autres",
};

// Ce qu'on écrit d'un élève, à l'écran comme sur l'affiche. `traduire` :
// t (écran) ou tr (impression).
//   • mesure : en grand, ce qui classe (heures ou journées) ; en petit,
//     l'autre (les journées sous les heures, les heures sous les journées
//     quand la classe compte en heures) ;
//   • discipline : « Renvois : 1 », « Sanctions : 2 »… dans l'ordre DISCIPLINE.
export function mesureAbsence(ligne, unite, traduire, langue = "fr") {
  const heures = ligne.heures != null ? formaterQuantite(ligne.heures, "heures", langue) : "";
  const jours = (n) => traduire("school.absenceBoard.daysValue", { count: n });
  return unite === "heures"
    ? { grand: heures, petit: jours(ligne.joursNJ) }
    : { grand: jours(ligne.valeur), petit: heures };
}
export const disciplineDe = (ligne, traduire) => DISCIPLINE
  .filter((cle) => ligne[cle] > 0)
  .map((cle) => ({ cle, texte: traduire(CLES_DISCIPLINE[cle], { count: ligne[cle] }) }));

// Nombre d'élèves par affiche proposé à la Direction.
export const NOMBRES_ABSENTS = [3, 5, 10, 20];
export const NOMBRE_ABSENTS_DEFAUT = 5;

const deux = (n) => String(n).padStart(2, "0");
const cleJour = (d) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
// Midi local : aucun décalage horaire ne fait changer de jour.
const versDate = (jour) => {
  const [a, m, j] = String(jour).split("-").map(Number);
  return new Date(a, m - 1, j, 12);
};
const decaler = (jour, n) => {
  const d = versDate(jour);
  d.setDate(d.getDate() + n);
  return cleJour(d);
};
// Lundi de la semaine de `jour` (la semaine scolaire commence le lundi).
const lundiDe = (jour) => decaler(jour, -((versDate(jour).getDay() + 6) % 7));
const plusPetit = (a, b) => (a < b ? a : b);

/**
 * Périodes proposées : cette semaine, la semaine dernière (du lundi au
 * samedi), chaque mois de l'année scolaire (le plus récent d'abord), et
 * depuis la rentrée.
 * @returns {Array<{ id: string, type: "semaine"|"mois"|"annee", debut: string, fin: string, mois?: string }>}
 *   `fin` ne dépasse jamais aujourd'hui.
 */
export function periodesAbsences(annee = "", aujourdhui = new Date()) {
  const jour = cleJour(aujourdhui);
  const lundi = lundiDe(jour);
  const lundiPrecedent = decaler(lundi, -7);
  const mois = moisDeLAnnee(annee, aujourdhui);
  return [
    { id: "semaine", type: "semaine", debut: lundi, fin: jour },
    { id: "semaine-precedente", type: "semaine", debut: lundiPrecedent, fin: decaler(lundiPrecedent, 5) },
    ...[...mois].reverse().map((m) => ({ id: `mois:${m}`, type: "mois", mois: m, debut: `${m}-01`, fin: plusPetit(dernierJour(m), jour) })),
    ...(mois.length ? [{ id: "annee", type: "annee", debut: `${mois[0]}-01`, fin: jour }] : []),
  ];
}

// Période ouverte d'office : le mois en cours, ou le mois écoulé les
// premiers jours d'un mois (comme le registre d'appel, qu'on arrête alors).
export function periodeAbsencesParDefaut(periodes = [], aujourdhui = new Date()) {
  const voulu = `mois:${debutDeMois(aujourdhui) ? moisPrecedent(aujourdhui) : cleMois(aujourdhui)}`;
  return (periodes.find((p) => p.id === voulu) || periodes.find((p) => p.type === "mois") || periodes[0])?.id || "";
}

// Mois « AAAA-MM » touchés par la période, dans l'ordre.
function moisEntre(debut, fin) {
  const liste = [];
  for (let m = debut.slice(0, 7); m <= fin.slice(0, 7) && liste.length < 24;) {
    liste.push(m);
    const [a, mm] = m.split("-").map(Number);
    m = cleMois(new Date(a, mm, 1));
  }
  return liste;
}

// Jours du mois avant le début de la période : retirés du registre du mois,
// comme un congé, pour qu'ils ne comptent pas.
function joursAvant(mois, debut) {
  const jours = [];
  for (let j = `${mois}-01`; j < debut && j.slice(0, 7) === mois; j = decaler(j, 1)) jours.push(j);
  return jours;
}

/**
 * Cumul des absences d'une classe sur la période [debut, fin].
 * @returns {{ unite: "heures"|"jours", lignes: Array<{ eleve, absNJ, absJ, retards, joursNJ, heures, renvois, sanctions, avertissements, autres }> }}
 *   absNJ : minutes (heures) ou journées (jours) d'absence non justifiée,
 *   renvois compris ; joursNJ : journées où l'élève a manqué au moins un cours
 *   sans justification (la mesure commune quand les unités diffèrent) ;
 *   heures : les minutes manquées en classe comptée en heures, null sinon ;
 *   renvois : renvois qui touchent la période (un renvoi de plusieurs jours
 *   compte une fois) ; sanctions, avertissements, autres : signalés pendant
 *   la période.
 */
export function cumulAbsencesClasse({
  eleves = [], incidents = [], debut = "", fin = "", joursOuvrables, conges = new Set(),
  creneaux = [], parCours = false, aujourdhui = new Date(),
}) {
  const unite = parCours && creneaux.some(seanceValide) ? "heures" : "jours";
  const cumuls = new Map(eleves.map((eleve) => [eleve._id, {
    eleve, absNJ: 0, absJ: 0, retards: 0, joursNJ: 0, renvois: 0, sanctions: 0, avertissements: 0, autres: 0,
  }]));
  const resultat = () => ({
    unite, lignes: [...cumuls.values()].map((l) => ({ ...l, heures: unite === "heures" ? l.absNJ : null })),
  });
  const limite = plusPetit(fin, cleJour(aujourdhui));
  if (!debut || !limite || limite < debut) return resultat();
  // Les signalements de la classe qui touchent la période (un renvoi de
  // plusieurs jours peut commencer avant).
  const siens = incidents.filter((inc) => cumuls.has(inc.eleveId)
    && dateIso(inc.date) <= limite && dateFinIncident(inc) >= debut);
  if (siens.length) {
    for (const mois of moisEntre(debut, limite)) {
      const registre = registreDuMois({
        parCours, creneaux, eleves, incidents: siens, mois, joursOuvrables,
        aujourdhui: versDate(limite), conges, exclus: joursAvant(mois, debut),
      });
      for (const ligne of registre.lignes) {
        const cumul = cumuls.get(ligne.eleve._id);
        if (!cumul) continue;
        cumul.absNJ += ligne.absNJ;
        cumul.absJ += ligne.absJ;
        cumul.retards += ligne.retards;
        cumul.joursNJ += Object.values(ligne.marques)
          .filter((m) => (typeof m === "object" ? m.nj > 0 : m === "A" || m === "E")).length;
      }
    }
  }
  // Discipline : un renvoi qui touche la période compte une fois ; les autres
  // signalements, à leur date.
  for (const inc of siens) {
    const cumul = cumuls.get(inc.eleveId);
    if (estRenvoi(inc)) { cumul.renvois += 1; continue; }
    if (!inc.type || TYPES_ABSENCE.has(inc.type)) continue;
    const jour = dateIso(inc.date);
    if (jour >= debut && jour <= limite) cumul[CLE_DISCIPLINE[inc.type] || "autres"] += 1;
  }
  return resultat();
}

// Classement des absents sur la mesure `cle` (absNJ ou joursNJ) : du plus au
// moins absent, les retards puis l'ordre alphabétique de l'école départagent
// l'ordre d'écriture, pas le rang — deux élèves au même compte partagent le
// rang, le suivant saute d'autant. Les élèves sans absence n'y sont pas.
function classer(lignes, cle, tri) {
  const classement = lignes
    .filter((l) => l[cle] > 0)
    .map((l) => ({ ...l, valeur: l[cle] }))
    .sort((a, b) => b.valeur - a.valeur || b.retards - a.retards
      || nomAffiche(a.eleve, tri).localeCompare(nomAffiche(b.eleve, tri), "fr", { numeric: true, sensitivity: "base" }));
  classement.forEach((l, i) => {
    l.rang = i > 0 && l.valeur === classement[i - 1].valeur ? classement[i - 1].rang : i + 1;
  });
  return classement;
}

// Les `nombre` premiers RANGS : un ex aequo au dernier rang retenu entre aussi.
const premiers = (classement, nombre) => classement.filter((l) => l.rang <= nombre);

// ── Encadré « Discipline » ─────────────────────────────────────────────────
// Un élève sanctionné ou averti sans être absent n'entre pas au classement
// des absences : il est signalé à part, dans un encadré, avec les élèves
// absents qui n'ont pas trouvé place parmi les premiers. Les plus lourds
// d'abord (renvois, puis sanctions, avertissements, autres), puis l'ordre
// alphabétique de l'école.
const aDeLaDiscipline = (l) => DISCIPLINE.some((cle) => l[cle] > 0);
function signales(lignes, tri) {
  return lignes.filter(aDeLaDiscipline).sort((a, b) => DISCIPLINE.reduce((r, cle) => r || b[cle] - a[cle], 0)
    || nomAffiche(a.eleve, tri).localeCompare(nomAffiche(b.eleve, tri), "fr", { numeric: true, sensitivity: "base" }));
}
// Les `nombre` premiers signalés qui ne sont pas déjà au tableau des absents ;
// `disciplineTotal` dit combien il y en avait en tout.
function encadreDiscipline(liste, classement, nombre) {
  const affiches = new Set(classement.map((l) => l.eleve._id));
  const reste = liste.filter((l) => !affiches.has(l.eleve._id));
  return { discipline: reste.slice(0, nombre), disciplineTotal: reste.length };
}

/**
 * Tableau des absences de chaque classe.
 * @param {object} o
 * @param {Array} o.eleves élèves de la section (les partis sont écartés ici)
 * @param {Array} o.incidents signalements de la section (table absences)
 * @param {Array} o.emplois emploi du temps de la section (créneaux par classe)
 * @param {boolean} o.parCours secondaire : appel par cours, compte en heures
 * @param {string[]} o.classes classes connues (affichées même sans absent)
 * @returns {Array<{ classe, unite, effectif, concernes, total, absents, classement, signales, discipline, disciplineTotal }>}
 *   dans l'ordre des niveaux ; `absents` = tous les élèves classés,
 *   `classement` = les `nombre` premiers rangs ; `total` = somme des absences
 *   non justifiées de la classe, dans son unité ; `signales` = tous les
 *   élèves qui ont un fait de discipline ; `discipline` = l'encadré (ceux qui
 *   ne sont pas au classement affiché, `nombre` au plus).
 */
export function tableauxAbsencesParClasse({
  eleves = [], incidents = [], debut, fin, joursOuvrables, conges, emplois = [], parCours = false,
  nombre = NOMBRE_ABSENTS_DEFAUT, classes = [], tri, aujourdhui = new Date(),
}) {
  const presents = eleves.filter((e) => !estSorti(e));
  const noms = [...new Set([...classes, ...presents.map((e) => e.classe)].filter(Boolean))].sort(comparerClassesParNiveau);
  return noms.map((classe) => {
    const groupe = presents.filter((e) => e.classe === classe);
    const { unite, lignes } = cumulAbsencesClasse({
      eleves: groupe, incidents, debut, fin, joursOuvrables, conges, parCours, aujourdhui,
      creneaux: emplois.filter((c) => c.classe === classe),
    });
    const absents = classer(lignes, "absNJ", tri);
    const classement = premiers(absents, nombre);
    const liste = signales(lignes, tri);
    return {
      classe, unite, effectif: groupe.length, concernes: absents.length,
      total: absents.reduce((s, l) => s + l.valeur, 0),
      absents, classement, signales: liste, ...encadreDiscipline(liste, classement, nombre),
    };
  });
}

/**
 * Les plus absents de toute la section, d'après les tableaux par classe.
 * En heures si toutes les classes comptent en heures ; sinon en journées
 * d'absence pour tout le monde (une heure et une journée ne se comparent pas).
 */
export function tableauAbsencesSection(parClasse = [], { nombre = NOMBRE_ABSENTS_DEFAUT, tri } = {}) {
  const peuplees = parClasse.filter((tb) => tb.effectif > 0);
  const unite = peuplees.length && peuplees.every((tb) => tb.unite === "heures") ? "heures" : "jours";
  const cle = unite === "heures" ? "absNJ" : "joursNJ";
  const absents = classer(peuplees.flatMap((tb) => tb.absents), cle, tri);
  const classement = premiers(absents, nombre);
  return {
    unite,
    effectif: peuplees.reduce((s, tb) => s + tb.effectif, 0),
    concernes: absents.length,
    classement,
    ...encadreDiscipline(signales(peuplees.flatMap((tb) => tb.signales || []), tri), classement, nombre),
  };
}
