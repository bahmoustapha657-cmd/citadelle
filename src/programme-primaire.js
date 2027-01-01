// ── Programme du primaire : matières et emplois du temps modèles ────────────
// Source : plan d'études du premier cycle du Fondamental (INRAP, cadre
// d'orientation 2023), page « Plan d'études » des six brochures CP1 à CM2 :
// 30 h par semaine, récréations comprises. Logique pure, sans React.
//
// Une école guinéenne s'organise de trois façons :
//  - « matin »      : 8 h – 13 h, du lundi au samedi (privé, centre-ville) ;
//                     c'est aussi l'horaire du groupe du matin en rotation ;
//  - « matin_soir » : 8 h – 12 h et 15 h – 17 h 30, jeudi libre et samedi
//                     après-midi libre (écoles publiques, campagne). Ce cadre
//                     donne exactement les 30 h et les 5 récréations du plan ;
//  - « soir »       : 14 h – 17 h, du lundi au samedi : le groupe du soir en
//                     rotation (double vacation). 18 h seulement : chaque
//                     matière est réduite, français et calcul passent d'abord.
import { enHeure, enMinutes } from "./components/ecole/edt/edt-utils.js";
import { estEnseignee, estEvaluee } from "./matiere-nature.js";

const simple = (v) => String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/œ/g, "oe").replace(/[^a-z0-9]+/g, " ").trim();

// ── Niveaux ────────────────────────────────────────────────────────────────
export const NIVEAUX_PRIMAIRE = ["CP1", "CP2", "CE1", "CE2", "CM1", "CM2"];
const EN_LETTRES = { premiere: 1, deuxieme: 2, seconde: 2, troisieme: 3, quatrieme: 4, cinquieme: 5, sixieme: 6 };

// « 3ème Année B », « CE1 », « CE 1 A » → CE1. Un « CP » sans numéro (système
// francophone) suit le CP1. "" : nom libre, niveau inconnu.
export function niveauPrimaire(classe) {
  const nom = simple(classe);
  const cours = /^(cp|ce|cm) ?([12])?(?: |$)/.exec(nom);
  if (cours) return cours[2] || cours[1] === "cp" ? `${cours[1].toUpperCase()}${cours[2] || 1}` : "";
  const annee = /^([1-6]) ?(?:ere|er|re|eme|e)?(?: |$)/.exec(nom);
  const rang = annee ? Number(annee[1]) : EN_LETTRES[nom.split(" ")[0]];
  return rang ? NIVEAUX_PRIMAIRE[rang - 1] : "";
}

// ── Matières ───────────────────────────────────────────────────────────────
// `nature` : cf. matiere-nature.js. Ce qui est noté suit les compositions du
// primaire : au CP, langage, lecture, écriture, mathématiques, sciences et
// ECM ; au CE et au CM, dictée et questions, rédaction, mathématiques,
// sciences, histoire, géographie, anglais et ECM. Le reste est à l'emploi du
// temps sans être noté ; l'école change la nature d'une matière si elle la note.
// Une matière a UN nom dans l'école (contrainte en base) : la lecture, notée
// au CP, l'est donc partout, mais ne compte pas tant que personne ne la note.
const CP = ["CP1", "CP2"];
const CE = ["CE1", "CE2"];
const CM = ["CM1", "CM2"];
const TOUS = NIVEAUX_PRIMAIRE;
const mat = (nom, nature, niveaux, anciens = []) => ({ nom, nature, niveaux, anciens });

// Ces noms sont des données, écrites telles quelles dans la base : ils ne se
// traduisent pas (d'où les « i18n-ignore », qui valent pour deux lignes).
// `anciens` : noms que les écoles donnent déjà à la même matière. On ne la
// crée pas une seconde fois, et l'emploi du temps modèle prend le leur.
const MATHS = ["Calcul", "Maths", "Arithmétique"]; // i18n-ignore
export const MATIERES_PROGRAMME = [
  mat("Langage", "matiere", CP, ["Langage et comptine", "Élocution", "Expression orale"]), // i18n-ignore
  mat("Expression orale", "rubrique", [...CE, ...CM], ["Élocution", "Langage"]),
  mat("Lecture", "matiere", TOUS, ["Lecture expliquée", "Lecture compréhension"]), // i18n-ignore
  mat("Écriture", "matiere", [...CP, ...CE], ["Graphisme", "Copie"]),
  mat("Vocabulaire", "rubrique", [...CE, ...CM]),
  mat("Grammaire", "rubrique", [...CE, ...CM]),
  mat("Conjugaison", "rubrique", [...CE, ...CM]),
  mat("Orthographe", "rubrique", [...CE, ...CM]),
  mat("Expression écrite", "rubrique", [...CE, ...CM], ["Production écrite", "Construction de phrases"]), // i18n-ignore
  mat("Dictée et questions", "epreuve", [...CE, ...CM], ["Dictée", "Dictée-questions"]),
  mat("Rédaction", "epreuve", [...CE, ...CM]), // i18n-ignore
  mat("Mathématiques", "epreuve", TOUS, MATHS),
  mat("Nombres et calculs", "rubrique", TOUS, ["Numération", "Calcul numération", "Numération calcul", "Mathématiques", ...MATHS]), // i18n-ignore
  mat("Grandeurs et mesures", "rubrique", TOUS, ["Grandeur mesure", "Mesures", "Système métrique", "Mathématiques", ...MATHS]),
  mat("Espace et géométrie", "rubrique", TOUS, ["Espace géométrie", "Géométrie", "Mathématiques", ...MATHS]), // i18n-ignore
  mat("Résolution de problèmes", "rubrique", TOUS, ["Problème pratique", "Problème", "Problèmes", "Mathématiques", ...MATHS]),
  mat("Sciences et technologie", "matiere", TOUS, ["Sciences technologie", "Sciences d'observation", "Sciences", "Sciences naturelles"]), // i18n-ignore
  mat("Histoire", "matiere", [...CE, ...CM], ["Histoire-Géographie", "Histoire et géographie"]),
  mat("Géographie", "matiere", [...CE, ...CM], ["Histoire-Géographie", "Histoire et géographie"]), // i18n-ignore
  mat("Éducation civique et morale", "matiere", TOUS, ["ECM", "Éducation civique", "Instruction civique", "Morale"]),
  mat("Anglais", "matiere", [...CE, ...CM]),
  mat("Récitation", "rubrique", TOUS, ["Récitation et chant", "Poésie", "Récitation / poésie"]), // i18n-ignore
  mat("Chant", "rubrique", TOUS, ["Récitation et chant", "Musique"]),
  mat("Dessin", "rubrique", TOUS, ["Arts plastiques"]),
  mat("Travaux dirigés", "rubrique", TOUS, ["TD", "Travaux manuels"]), // i18n-ignore
  mat("Entrepreneuriat", "rubrique", [...CE, ...CM]),
  mat("Éducation physique et sportive", "rubrique", TOUS, ["Éducation physique", "Éducation physique et sport", "EPS", "Sport"]), // i18n-ignore
  mat("Entretien du matin", "rubrique", TOUS, ["EM", "Entretien", "Causerie"]),
];
const PAR_NOM = new Map(MATIERES_PROGRAMME.map((m) => [simple(m.nom), m]));

// Ce qu'il manque à l'école pour suivre le programme, d'après ses classes :
//  - `ajouts`   : matières à créer, avec les classes où elles s'enseignent ;
//  - `etendre`  : matières du programme déjà là, mais pas dans toutes les
//                 classes de leur niveau (classe ouverte depuis) ;
//  - `gardees`  : anciens noms qui tiennent déjà lieu d'une matière du
//                 programme (« Calcul »). Jamais renommés : les notes sont
//                 rangées sous le nom de la matière.
// Rien n'est retiré. `sansNiveau` : classes au nom libre, non reconnues.
const couvre = (matiere, classe) => !matiere.classes?.length || matiere.classes.includes(classe);

export function completerMatieres(matieres = [], classes = []) {
  const noms = classes.map((c) => c.nom).filter(Boolean);
  const parNom = new Map(matieres.map((m) => [simple(m.nom), m]));
  const ajouts = [];
  const etendre = [];
  const gardees = new Map();
  for (const { nom, nature, niveaux, anciens } of MATIERES_PROGRAMME) {
    const visees = noms.filter((c) => niveaux.includes(niveauPrimaire(c)));
    if (!visees.length) continue;
    const deja = parNom.get(simple(nom));
    if (deja) {
      const manquantes = visees.filter((c) => !couvre(deja, c));
      if (manquantes.length) etendre.push({ matiere: deja, ajoutees: manquantes, classes: [...deja.classes, ...manquantes] });
      continue;
    }
    // Un ancien nom vaut s'il joue le même rôle : enseigné pour une matière de
    // l'emploi du temps, noté pour une épreuve.
    const joueLeRole = nature === "epreuve" ? estEvaluee : estEnseignee;
    const anciennes = anciens.map((a) => parNom.get(simple(a))).filter((m) => m && joueLeRole(m));
    const restantes = visees.filter((c) => {
      const tenue = anciennes.find((m) => couvre(m, c));
      if (tenue) gardees.set(tenue.nom, new Set([...(gardees.get(tenue.nom) || []), nom]));
      return !tenue;
    });
    if (!restantes.length) continue;
    // Tous les niveaux : sans liste de classes, la matière suit aussi les
    // classes ouvertes plus tard.
    const partout = niveaux === TOUS && restantes.length === visees.length;
    ajouts.push({ nom, nature, coefficient: 1, classes: partout ? [] : restantes });
  }
  return {
    ajouts, etendre,
    gardees: [...gardees].map(([ancien, nouveaux]) => ({ ancien, nouveaux: [...nouveaux] })),
    sansNiveau: noms.filter((c) => !niveauPrimaire(c)),
  };
}

// ── Emplois du temps ───────────────────────────────────────────────────────
const SEMAINE = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const SANS_JEUDI = ["Lundi", "Mardi", "Mercredi", "Vendredi", "Samedi"];

// `blocs` : début de chaque partie de la journée, séparées par « | » dans les
// grilles ci-dessous. La récréation prend place entre les deux premières.
export const ORGANISATIONS = [
  { cle: "matin", icone: "☀️", jours: SEMAINE, blocs: ["08:00", "10:15", ""], recreation: ["10:00", "10:15"] },
  { cle: "matin_soir", icone: "🌤️", jours: SANS_JEUDI, blocs: ["08:00", "10:15", "15:00"], recreation: ["10:00", "10:15"] },
  { cle: "soir", icone: "🔁", jours: SEMAINE, blocs: ["14:00", "15:45", ""], recreation: ["15:30", "15:45"] },
];

const ABREGES = {
  en: "Entretien du matin", lg: "Langage", eo: "Expression orale", lc: "Lecture", ec: "Écriture", // i18n-ignore
  vo: "Vocabulaire", gr: "Grammaire", cj: "Conjugaison", or: "Orthographe", ee: "Expression écrite",
  no: "Nombres et calculs", gm: "Grandeurs et mesures", es: "Espace et géométrie", pb: "Résolution de problèmes", // i18n-ignore
  sc: "Sciences et technologie", hi: "Histoire", ge: "Géographie", ci: "Éducation civique et morale", an: "Anglais",
  re: "Récitation", ch: "Chant", ds: "Dessin", td: "Travaux dirigés", ep: "Éducation physique et sportive", eu: "Entrepreneuriat", // i18n-ignore
};

// Une ligne par jour : « matière + minutes », dans l'ordre de la journée.
//
// MATIN. L'anglais et l'EPS ne tombent jamais à la même heure dans deux
// classes : un seul professeur d'anglais, un seul professeur d'EPS et une
// seule cour suffisent pour toute l'école. Le plan d'études compte 5
// récréations et ce cadre en a 6 : les 15 minutes sont prises sur l'EPS au CP,
// sur les travaux dirigés ensuite (et le dessin au CE).
// CP : la feuille « Emploi du temps général CP1-2 » des écoles, case par case.
// Une seule case change : samedi 12 h, l'espace et géométrie y remplace les
// sciences, pour donner au calcul ses 5 h et aux sciences leur 1 h 45.
const MATIN_CP = (mardi, mercredi, vendredi) => [
  "en15 lg30 lc30 ch15 ec30 | lg30 lc30 no45 lg30 lc30",
  `${mardi}15 lg30 lc30 re15 ec30 | lg30 lc30 gm45 lg30 lc30`,
  `${mercredi}15 lg30 lc30 ch15 ec30 | lg30 lc30 es30 no15 lg30 lc30`,
  "re15 lg30 lc30 ds15 ec30 | lg30 lc30 no45 lg30 lc30",
  `en15 ${vendredi} ds15 lc30 | sc30 ci30 no45 ec30 td30`,
  "en15 lg30 lc30 sc45 | ci30 sc30 pb30 es45 td30",
];
const MATIN = {
  CP1: MATIN_CP("ep", "en", "ep30 lg30"),
  CP2: MATIN_CP("en", "ep", "lg30 ep30"),
  CE1: [
    "en15 eo45 lc30 ec30 | no60 sc45 vo30 ge30",
    "en15 eo30 lc30 ec30 ch15 | gm60 cj30 lc30 ee30 td15",
    "en15 lc30 or30 ci30 ds15 | es60 sc45 lc30 vo30",
    "en15 eo30 lc30 ec30 ch15 | no60 gr30 lc30 ds15 ep30",
    "ci30 lc30 or30 re30 | no30 gr30 an30 sc45 lc30",
    "pb30 ep30 lc30 cj30 | hi30 ee30 td45 eu60",
  ],
  CE2: [
    "en15 eo45 lc30 ec30 | no60 sc45 ge30 ep30",
    "en15 eo30 lc30 ec30 ch15 | gm60 cj30 lc30 ee30 td15",
    "en15 lc30 or30 ci30 ds15 | es60 sc45 lc30 vo30",
    "en15 eo30 lc30 ec30 ch15 | no60 gr30 lc30 vo30 ds15",
    "ci30 lc30 or30 re30 | no30 an30 gr30 sc45 lc30",
    "pb30 lc30 ep30 cj30 | hi30 ee30 td45 eu60",
  ],
  CM1: [
    "en15 eo30 lc30 ee30 ds15 | no45 es45 sc45 ge30",
    "en15 eo30 lc30 ee30 ch15 | gm45 cj45 ci45 ep30",
    "en15 eo30 lc30 ee30 ds15 | es45 or45 gm45 vo30",
    "en15 eo30 lc30 ee30 ch15 | no45 sc45 gr45 vo30",
    "ci45 re30 or45 | no45 gr45 an30 sc45",
    "pb45 cj45 ep30 | hi30 an30 td45 eu60",
  ],
  CM2: [
    "en15 eo30 lc30 ee30 ds15 | no45 es45 sc45 ge30",
    "en15 eo30 lc30 ee30 ch15 | gm45 cj45 ci45 vo30",
    "en15 eo30 lc30 ee30 ds15 | es45 or45 gm45 ep30",
    "en15 eo30 lc30 ee30 ch15 | no45 sc45 gr45 vo30",
    "ci45 re30 or45 | no45 gr45 sc45 an30",
    "ep30 pb45 cj45 | an30 hi30 td45 eu60",
  ],
};

// MATIN ET SOIR, lundi, mardi, mercredi, vendredi, samedi : exactement le plan
// d'études (au CE, dessin 30 min au lieu de 35 et travaux dirigés 1 h 15 au
// lieu de 1 h 10). Une grille par cours, pas par classe : à la campagne, deux
// classes du même cours ont souvent le même maître.
const MATIN_SOIR_CP = [
  "en15 ep30 lg30 lc30 ch15 | no30 ec30 sc45 | lg30 lc30 no30 lg30 lc30",
  "en15 lg30 lc30 ci30 re15 | gm30 ec30 lg30 ds15 | lc30 gm30 lg30 lc30 td30",
  "en15 ep30 lg30 lc30 ch15 | es30 ec30 lg30 re15 | lc30 es30 sc30 lg30 lc30",
  "en15 lg30 lc30 ci30 no15 | no45 ec30 lg30 | lc30 sc30 td30 lg30 lc30",
  "lg30 lc30 pb30 ec30 | lg30 lc30 no30 ds15",
];
const MATIN_SOIR_CE = [
  "en15 eo45 lc30 no30 | no30 gr30 sc45 | lc30 vo30 ec30 ge30 td30",
  "en15 ci30 ch15 lc30 gm30 | gm30 cj30 re30 ds15 | lc30 eo30 ee30 ec30 hi30",
  "en15 ep30 ch15 lc30 es30 | es30 or30 sc45 | lc30 vo30 ec30 eu60",
  "en15 ci30 ds15 lc30 no30 | no30 gr30 sc45 | lc30 eo30 cj30 an30 ep30",
  "or30 ee30 lc30 pb30 | no30 lc30 td45",
];
const MATIN_SOIR_CM = [
  "en15 eo30 lc30 no45 | gr45 ee30 hi30 | no45 sc45 vo30 ep30",
  "en15 eo30 lc30 gm45 | cj45 ee30 ge30 | gm45 ci45 an30 td30",
  "en15 eo30 lc30 es45 | or45 ee30 re30 | es45 sc45 vo30 ep30",
  "en15 eo30 lc30 no45 | gr45 ee30 ch15 ds15 | sc45 ci45 an30 td30",
  "pb45 cj45 ch15 ds15 | or45 eu60",
];

// SOIR (rotation), du lundi au samedi, jeudi compris : le calendrier officiel
// en fait un jour de classe pour les écoles à double vacation.
const SOIR_CP = [
  "lg30 lc30 no30 | lg30 lc30 ch15",
  "lg30 lc30 ec30 | gm45 sc30",
  "lg30 lc30 no30 | lg30 lc30 re15",
  "lg30 lc30 ec30 | es45 ci30",
  "lg30 lc30 no30 | sc30 ep30 ds15",
  "lg30 lc30 ec30 | pb45 td30",
];
const SOIR_CE = [
  "eo30 lc30 no30 | gr30 ec30 ch15",
  "lc30 cj30 ci30 | gm45 sc30",
  "lc30 no30 or30 | vo30 an30 ds15",
  "eo30 lc30 ec30 | es45 hi30",
  "lc30 no30 ee30 | sc30 ep30 re15",
  "lc30 ge30 eu30 | pb45 td30",
];
const SOIR_CM = [
  "no45 gr45 | lc30 eo30 ch15",
  "gm45 cj45 | sc45 ee30",
  "es45 or45 | lc30 hi30 ds15",
  "no45 ci45 | eo30 an30 re15",
  "ee30 lc30 vo30 | no45 ep30",
  "sc30 ge30 eu30 | pb45 td30",
];
const parCours = (cp, ce, cm) => ({ CP1: cp, CP2: cp, CE1: ce, CE2: ce, CM1: cm, CM2: cm });
const GRILLES = {
  matin: MATIN,
  matin_soir: parCours(MATIN_SOIR_CP, MATIN_SOIR_CE, MATIN_SOIR_CM),
  soir: parCours(SOIR_CP, SOIR_CE, SOIR_CM),
};

// Semaine modèle d'un niveau, avec les noms du programme.
export function semaineModele(niveau, organisation, { recreation = "Récréation", decalage = 0 } = {}) { // i18n-ignore
  const cadre = ORGANISATIONS.find((o) => o.cle === organisation);
  const grille = GRILLES[organisation]?.[niveau];
  if (!cadre || !grille) return [];
  const heure = (minutes) => enHeure(minutes + decalage);
  return grille.flatMap((ligne, i) => {
    const jour = cadre.jours[i];
    const cours = ligne.split("|").flatMap((partie, bloc) => {
      let debut = enMinutes(cadre.blocs[bloc]);
      return partie.trim().split(/\s+/).map((mot) => {
        const duree = Number(mot.slice(2));
        const creneau = { jour, heureDebut: heure(debut), heureFin: heure(debut + duree), type: "cours", matiere: ABREGES[mot.slice(0, 2)], salle: "" };
        debut += duree;
        return creneau;
      });
    });
    const [debut, fin] = cadre.recreation.map((h) => heure(enMinutes(h)));
    const pause = { jour, heureDebut: debut, heureFin: fin, type: "recreation", matiere: recreation, salle: "" };
    return [...cours, pause].sort((a, b) => a.heureDebut.localeCompare(b.heureDebut));
  });
}

// Nom de la matière dans CETTE école : le sien s'il existe (« Calcul » pour
// « Nombres et calculs »), sinon celui du programme.
export function nomDansLEcole(nom, matieres = []) {
  const siennes = new Map(matieres.map((m) => [simple(m), m]));
  const noms = [nom, ...(PAR_NOM.get(simple(nom))?.anciens || [])];
  return noms.map((n) => siennes.get(simple(n))).find(Boolean) || nom;
}

const seCroisent = (a, b) => a.jour === b.jour && a.heureDebut < String(b.heureFin).slice(0, 5) && String(b.heureDebut).slice(0, 5) < a.heureFin;
const dureeDe = (c) => enMinutes(c.heureFin) - enMinutes(c.heureDebut);

// Emploi du temps modèle posé dans une classe de l'école.
//  - `matieres`  : noms des matières enseignées dans la classe ;
//  - `bloques`   : heures des intervenants, placées par la direction : leur
//                  matière n'est pas à replacer, et un cours du modèle qui
//                  tombe sur leur heure prend la place ainsi libérée ;
//  - `jours`     : jours ouverts de la section ;
//  - `debutJournee` : l'école qui commence à 7 h 30 voit tout avancé d'autant.
// Rend { niveau, creneaux, aReplacer, joursFermes }, ou null si le niveau de
// la classe n'est pas reconnu. `aReplacer` : cours du modèle sans place.
export function modelePourClasse({
  classe = "", organisation = "matin", matieres = [], bloques = [], jours = SEMAINE, debutJournee = "08:00", recreation = "Récréation", // i18n-ignore
} = {}) {
  const niveau = niveauPrimaire(classe);
  if (!niveau) return null;
  const debut = enMinutes(debutJournee) ?? 480;
  // Un début tiré d'une classe du soir (14 h) n'est pas celui de la journée.
  const decalage = organisation !== "soir" && debut >= 420 && debut <= 540 ? debut - 480 : 0;
  const semaine = semaineModele(niveau, organisation, { recreation, decalage })
    .map((c) => (c.type === "recreation" ? c : { ...c, matiere: nomDansLEcole(c.matiere, matieres) }));
  const confiees = new Set(bloques.map((c) => simple(c.matiere)));
  const occupe = (c) => bloques.some((b) => seCroisent(c, b));
  const creneaux = [];
  const libres = [];
  let aReplacer = [];
  for (const c of semaine) {
    const ferme = !jours.includes(c.jour);
    if (c.type === "recreation") { if (!ferme && !occupe(c)) creneaux.push(c); continue; }
    if (confiees.has(simple(c.matiere))) { if (!ferme && !occupe(c)) libres.push(c); continue; }
    if (ferme || occupe(c)) aReplacer.push(c);
    else creneaux.push(c);
  }
  aReplacer = aReplacer.filter((c) => {
    const i = libres.findIndex((l) => dureeDe(l) === dureeDe(c));
    if (i < 0) return true;
    const [{ jour, heureDebut, heureFin }] = libres.splice(i, 1);
    creneaux.push({ ...c, jour, heureDebut, heureFin });
    return false;
  });
  creneaux.sort((a, b) => SEMAINE.indexOf(a.jour) - SEMAINE.indexOf(b.jour) || a.heureDebut.localeCompare(b.heureDebut));
  const cadre = ORGANISATIONS.find((o) => o.cle === organisation);
  return { niveau, creneaux, aReplacer, joursFermes: cadre.jours.filter((j) => !jours.includes(j)) };
}

// Plan d'études officiel, en minutes par semaine (récréations : 75 min).
const PLAN_CP = { en: 60, lg: 420, lc: 420, ec: 150, maths: 300, sc: 105, ci: 60, ch: 30, re: 30, ds: 30, td: 60, ep: 60 };
const PLAN_CE = {
  en: 60, eo: 105, lc: 300, ec: 90, vo: 60, gr: 60, cj: 60, or: 60, ee: 60, an: 30, maths: 300, sc: 135, hi: 30, ge: 30, ci: 60,
  re: 30, ch: 30, ds: 35, td: 70, eu: 60, ep: 60,
};
const PLAN_CM = {
  en: 60, eo: 120, lc: 120, vo: 60, gr: 90, cj: 90, or: 90, ee: 120, an: 60, maths: 360, sc: 135, hi: 30, ge: 30, ci: 90,
  re: 30, ch: 30, ds: 30, td: 60, eu: 60, ep: 60,
};
const EN_MATHS = new Set(["no", "gm", "es", "pb"]);
const PLANS = parCours(PLAN_CP, PLAN_CE, PLAN_CM);

// Minutes du modèle et du plan d'études, matière par matière.
export function comparerAuPlan(niveau, organisation) {
  const noms = { ...ABREGES, maths: "Mathématiques" }; // i18n-ignore
  const abrege = Object.fromEntries(Object.entries(ABREGES).map(([k, nom]) => [nom, EN_MATHS.has(k) ? "maths" : k]));
  const places = {};
  for (const c of semaineModele(niveau, organisation)) {
    if (c.type !== "recreation") places[abrege[c.matiere]] = (places[abrege[c.matiere]] || 0) + dureeDe(c);
  }
  return Object.entries(PLANS[niveau] || {}).map(([k, officiel]) => ({ matiere: noms[k], officiel, modele: places[k] || 0 }));
}
