// ── Le calendrier de l'année, saisi d'un coup (logique pure) ───────────────
// Rentrée, fin des cours, congés, jours fériés, compositions et examens sont
// des événements comme les autres (table `evenements`) : le bandeau les
// annonce, les registres d'appel y lisent les congés, et Guinée Éducation y
// place les leçons (supabase/functions/pedagogue-ticket/calendrier.ts).
//
// L'écran (components/calendrier/CalendrierAnnee.jsx) montre une ligne par
// date ; un événement n'a qu'un niveau, donc une ligne pour le collège et le
// lycée devient deux événements.
import officiels from "./calendriers-officiels.json";
import { SECTIONS_ECOLE, anneeScolaireDeDate, getSectionLabel } from "./constants.js";
import { DESTINATAIRES, JOURS_AVANT_DEFAUT, champsEvenement, periodeEvenement } from "./evenements-calendrier.js";

// i18n-ignore (valeur enregistrée)
const TOUS = "Tous";

// Les blocs de l'écran, dans l'ordre, et les types qu'ils rassemblent.
export const GROUPES_ANNEE = [
  { id: "annee", types: ["rentree", "fin"] },
  { id: "conges", types: ["conge"] },
  { id: "evaluations", types: ["exam"] },
];
const TYPES_ANNEE = GROUPES_ANNEE.flatMap((g) => g.types);
const estBorne = (type) => type === "rentree" || type === "fin";

// Titre enregistré d'une rentrée ou d'une fin des cours : il ne se saisit pas.
// i18n-ignore (valeur enregistrée)
export const TITRES_BORNES = { rentree: "Rentrée des classes", fin: "Fin des cours" };

const sectionsDuNiveau = (niveau, actives) => {
  const section = SECTIONS_ECOLE.find((s) => getSectionLabel(s) === niveau);
  return section ? [section] : [...actives];
};
const ordonner = (sections) => SECTIONS_ECOLE.filter((s) => sections.includes(s));
const parDate = (a, b) => (a.date || "9999").localeCompare(b.date || "9999");

let numero = 0;
export const nouvelleLigne = (type, champs = {}) => ({
  cle: `l${(numero += 1)}`,
  type,
  titre: TITRES_BORNES[type] || "",
  date: "",
  dateFin: "",
  description: "",
  destinataires: DESTINATAIRES,
  joursAvant: JOURS_AVANT_DEFAUT,
  sections: [],
  // Événements déjà en base derrière cette ligne : [{ _id, niveau }].
  evs: [],
  // Ce que la base contient : une ligne inchangée n'est pas réécrite.
  enBase: "",
  ...champs,
});

const signature = ({ type, titre, date, dateFin, sections }) => JSON.stringify([type, titre.trim(), date, dateFin, ordonner(sections)]);

// Dates de l'année déjà enregistrées, une ligne pour celles qui ne diffèrent
// que par le niveau.
function lignesEnregistrees(evenements, annee, actives) {
  const lignes = new Map();
  for (const ev of evenements) {
    if (!TYPES_ANNEE.includes(ev?.type) || anneeScolaireDeDate(periodeEvenement(ev).debut) !== annee) continue;
    const champs = champsEvenement(ev);
    const cle = JSON.stringify([champs.type, champs.titre, champs.date, champs.dateFin, champs.description, champs.destinataires, champs.joursAvant]);
    const sections = sectionsDuNiveau(champs.niveau, actives);
    const memes = lignes.get(cle) || [];
    let ligne = memes.find((l) => !l.sections.some((s) => sections.includes(s)));
    if (!ligne) {
      ligne = nouvelleLigne(champs.type, { ...champs, sections: [] });
      lignes.set(cle, [...memes, ligne]);
    }
    ligne.sections = ordonner([...ligne.sections, ...sections]);
    ligne.evs.push({ _id: ev._id, niveau: champs.niveau });
  }
  return [...lignes.values()].flat().map((l) => ({ ...l, enBase: signature(l) }));
}

const seChevauchent = (a, b) => a.date <= (b.dateFin || b.date) && b.date <= (a.dateFin || a.date);

// Calendrier officiel des sections ouvertes. Année pas encore connue : les
// lignes de la dernière, sans date — rien d'officiel n'est inventé.
function lignesOfficielles(annee, actives, destinataires) {
  const connue = officiels[annee];
  const derniere = Object.keys(officiels).sort().at(-1);
  return (connue || officiels[derniere]).flatMap(({ type, titre, date, dateFin = "", sections = SECTIONS_ECOLE }) => {
    const siennes = actives.filter((s) => sections.includes(s));
    return siennes.length ? [nouvelleLigne(type, { titre, date: connue ? date : "", dateFin: connue ? dateFin : "", sections: siennes, destinataires })] : [];
  });
}

export const calendrierOfficielConnu = (annee) => !!officiels[annee];

// Le calendrier de l'année est saisi dès que la rentrée ou la fin l'est.
export const calendrierSaisi = (evenements = [], annee = "") =>
  evenements.some((ev) => estBorne(ev?.type) && anneeScolaireDeDate(periodeEvenement(ev).debut) === annee);

// Lignes à l'ouverture : celles de l'école ; sinon le calendrier officiel,
// complété par ce que l'école a déjà saisi à la main, qui passe devant.
export function lignesDeLAnnee({ evenements = [], annee, sections, destinataires = DESTINATAIRES }) {
  const siennes = lignesEnregistrees(evenements, annee, sections);
  if (calendrierSaisi(evenements, annee)) return siennes.sort(parDate);
  const proposees = lignesOfficielles(annee, sections, destinataires).flatMap((l) => {
    const prises = l.date ? siennes.filter((x) => x.type === l.type && seChevauchent(x, l)).flatMap((x) => x.sections) : [];
    const restent = l.sections.filter((s) => !prises.includes(s));
    return restent.length ? [{ ...l, sections: restent }] : [];
  });
  // Sans dates, l'ordre du modèle est celui de l'année.
  return calendrierOfficielConnu(annee) ? [...siennes, ...proposees].sort(parDate) : [...siennes, ...proposees];
}

// Une ligne laissée sans date n'est pas enregistrée (l'écran le dit).
export const ligneComptee = (l) => !!(l.date || l.evs.length);

// Première erreur : { cle, titre?, sections? } → calendar.year.errors.<cle>.
export function erreurCalendrier(lignes, annee, sections) {
  const comptees = lignes.filter(ligneComptee);
  for (const l of comptees) {
    const titre = l.titre.trim();
    if (!titre) return { cle: "sansNom" };
    if (!l.date) return { cle: "sansDate", titre };
    if (l.dateFin && l.dateFin < l.date) return { cle: "ordre", titre };
    if (anneeScolaireDeDate(l.date) !== annee) return { cle: "horsAnnee", titre };
    if (!l.sections.length) return { cle: "sansNiveau", titre };
  }
  // Sans elles, les leçons de Guinée Éducation ne peuvent pas suivre l'école.
  for (const type of ["rentree", "fin"]) {
    const manquent = sections.filter((s) => !comptees.some((l) => l.type === type && l.sections.includes(s)));
    if (manquent.length) return { cle: type, sections: manquent };
  }
  const debut = (s) => comptees.filter((l) => l.type === "rentree" && l.sections.includes(s)).map((l) => l.date).sort()[0];
  const inverse = sections.filter((s) => comptees.some((l) => l.type === "fin" && l.sections.includes(s) && l.date <= debut(s)));
  return inverse.length ? { cle: "finAvantRentree", sections: inverse } : null;
}

// Niveaux à enregistrer : « Tous » quand toutes les sections ouvertes y sont.
const niveauxDe = (ligne, actives) =>
  (actives.every((s) => ligne.sections.includes(s)) ? [TOUS] : ordonner(ligne.sections).map(getSectionLabel));

// Ce que la base doit changer. Chaque écriture porte sa ligne ; la rentrée et
// la fin viennent en dernier : tant qu'elles manquent, l'écran propose encore
// les dates officielles qu'un enregistrement interrompu n'a pas écrites.
export function ecrituresDeLAnnee(lignes, retirees, sections) {
  const ecritures = [];
  for (const ligne of lignes.filter(ligneComptee)) {
    if (ligne.enBase && ligne.enBase === signature(ligne)) continue;
    const { titre, type, date, dateFin, description, destinataires, joursAvant } = ligne;
    const champs = (niveau) => champsEvenement({ titre, type, niveau, date, dateFin, description, destinataires, joursAvant });
    const restants = [...ligne.evs];
    const voulus = niveauxDe(ligne, sections);
    const gardes = new Map(voulus.flatMap((niveau) => {
      const i = restants.findIndex((e) => e.niveau === niveau);
      return i < 0 ? [] : [[niveau, restants.splice(i, 1)[0]]];
    }));
    for (const niveau of voulus) {
      const ancien = gardes.get(niveau) || restants.shift();
      ecritures.push({ cle: ligne.cle, borne: estBorne(type), op: ancien ? "modifier" : "ajouter", id: ancien?._id, niveau, champs: champs(niveau) });
    }
    for (const e of restants) ecritures.push({ cle: ligne.cle, borne: estBorne(type), op: "supprimer", id: e._id });
  }
  for (const ligne of retirees) {
    for (const e of ligne.evs) ecritures.push({ cle: ligne.cle, borne: estBorne(ligne.type), op: "supprimer", id: e._id });
  }
  return [...ecritures.filter((e) => !e.borne), ...ecritures.filter((e) => e.borne)];
}

// Après un enregistrement, même coupé en route : les lignes connaissent ce que
// la base contient, et un second essai n'écrit que le reste.
// `faites` : Map écriture aboutie → identifiant de son événement.
export function lignesApresEcriture(lignes, retirees, ecritures, faites) {
  const suivre = (ligne) => {
    const siennes = ecritures.filter((e) => e.cle === ligne.cle);
    if (!siennes.length) return ligne;
    const evs = new Map(ligne.evs.map((e) => [e._id, e]));
    for (const e of siennes.filter((x) => faites.has(x))) {
      const _id = faites.get(e);
      if (e.op === "supprimer") evs.delete(_id);
      else evs.set(_id, { _id, niveau: e.niveau });
    }
    return { ...ligne, evs: [...evs.values()], enBase: siennes.every((e) => faites.has(e)) ? signature(ligne) : "" };
  };
  return { lignes: lignes.map(suivre), retirees: retirees.map(suivre).filter((l) => l.evs.length) };
}
