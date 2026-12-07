// ── Titulaire d'une classe et partage de ses élèves (logique pure) ──────────
// Cas réel (maternelle, décembre 2026) : pas de maîtresse pour la moyenne
// section. La maîtresse de petite section et celle de grande section se
// PARTAGENT ses élèves, et aucune ne doit voir ceux de l'autre.
//
// Tout le reste de l'application (portail, appel, notes, droits en base)
// travaille PAR CLASSE. Le partage se fait donc en classes : la moyenne
// section devient deux classes (« Moyenne Section A » et « … B »), chacune
// tenue par UNE maîtresse, désignée sur la fiche de la classe
// (`enseignantId`, lu par perimetre-enseignant.js). Chaque maîtresse a alors
// deux classes dans son portail, et seulement ses élèves.
//
// Un titulaire par classe : désigner une maîtresse sur une classe retire
// cette classe de la fiche d'une collègue qui la portait en « Classe
// titulaire » (sinon les deux verraient les mêmes élèves).
//
// `enseignantId` n'est écrit QUE pour une classe que la maîtresse ne porte
// pas sur sa fiche (sa seconde classe). Pour sa classe principale, la fiche
// suffit : un double lien lui laisserait l'ancienne classe le jour où sa
// fiche change de classe titulaire.
import { ficheDuTitulaire, memeEnseignant, nomEnseignant } from "../edt/edt-titulaire.js";

const norm = (v) => String(v || "").trim().toLowerCase().normalize("NFD")
  .replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");
const memeClasse = (a, b) => !!norm(a) && norm(a) === norm(b);

// La fiche porte cette classe en « Classe titulaire ».
export const porteLaClasse = (fiche, nomClasse) => !!fiche
  && (memeClasse(fiche.classeTitle, nomClasse) || memeClasse(fiche.classeTitre, nomClasse));

// Champs de la classe pour le titulaire choisi (fiche, ou null : aucun).
export const designation = (fiche, nomClasse) => ({
  enseignantId: fiche && !porteLaClasse(fiche, nomClasse) ? fiche._id : null,
  enseignant: fiche ? nomEnseignant(fiche) : "",
});

// Fiche du titulaire actuel d'une classe : désigné sur la classe, ou porté
// par une fiche (« Classe titulaire »), ou à défaut le nom saisi en texte sur
// la classe quand il correspond à une fiche.
export function titulaireActuel(nomClasse, ens = [], classes = []) {
  const fiche = ficheDuTitulaire(nomClasse, ens, classes);
  if (fiche) return fiche;
  const texte = classes.find((c) => memeClasse(c.nom, nomClasse))?.enseignant;
  return texte ? ens.find((e) => memeEnseignant(nomEnseignant(e), texte)) || null : null;
}

// Fiches qui portent cette classe en « Classe titulaire » sans être le
// titulaire choisi : elles la perdent.
export function fichesALiberer(nomClasse, ficheId, ens = []) {
  if (!ficheId) return [];
  return ens.filter((e) => e._id !== ficheId && porteLaClasse(e, nomClasse));
}

// La fiche sans cette classe.
export function ficheLiberee(fiche, nomClasse) {
  return {
    ...fiche,
    ...(memeClasse(fiche.classeTitle, nomClasse) ? { classeTitle: "" } : {}),
    ...(memeClasse(fiche.classeTitre, nomClasse) ? { classeTitre: "" } : {}),
  };
}

// Nom proposé pour la classe qui reçoit une partie des élèves :
// « Moyenne Section A » → « Moyenne Section B » (première lettre libre),
// « Moyenne Section » → « Moyenne Section B ».
export function nomSuggere(nomSource = "", classes = []) {
  const nom = String(nomSource).trim();
  if (!nom) return "";
  const m = /^(.*\S)\s+([A-Z])$/.exec(nom);
  const base = m ? m[1] : nom;
  const pris = (n) => classes.some((c) => memeClasse(c.nom, n));
  for (let code = "B".charCodeAt(0); code <= "Z".charCodeAt(0); code += 1) {
    const candidat = `${base} ${String.fromCharCode(code)}`;
    if (!pris(candidat)) return candidat;
  }
  return "";
}

// Plan d'un partage : ce qu'il faut écrire pour que les élèves cochés de
// `source` passent dans la classe `cibleNom` (créée si besoin), chaque classe
// tenue par la maîtresse choisie. Renvoie { erreur } si le partage n'a pas de
// sens. Ne déplace que des élèves réellement dans la classe source.
//   ficheSourceId / ficheCibleId : titulaire choisi ("" = inchangé).
export function planPartage({
  source, cibleNom = "", eleveIds = [], ficheSourceId = "", ficheCibleId = "",
  ens = [], classes = [], eleves = [], matieres = [],
} = {}) {
  if (!source?.nom) return { erreur: "source" };
  const nom = String(cibleNom).trim().replace(/\s+/g, " ");
  if (!nom) return { erreur: "nomVide" };
  if (memeClasse(nom, source.nom)) return { erreur: "memeClasse" };
  const ids = new Set(eleveIds);
  const deplaces = eleves.filter((e) => ids.has(e._id) && e.classe === source.nom).map((e) => e._id);
  if (!deplaces.length) return { erreur: "aucunEleve" };
  if (ficheSourceId && ficheSourceId === ficheCibleId) return { erreur: "memeEnseignant" };

  const fiche = (id) => (id ? ens.find((e) => e._id === id) || null : null);
  const fSource = fiche(ficheSourceId);
  const fCible = fiche(ficheCibleId);
  const cible = classes.find((c) => memeClasse(c.nom, nom)) || null;
  const nomCible = cible?.nom || nom;

  // Classe à réécrire seulement si son titulaire change.
  const aChanger = (classe, f) => f && ficheDuTitulaire(classe.nom, ens, classes)?._id !== f._id;
  const classesAModifier = [];
  if (aChanger(source, fSource)) classesAModifier.push({ ...source, ...designation(fSource, source.nom) });
  if (cible && aChanger(cible, fCible)) classesAModifier.push({ ...cible, ...designation(fCible, cible.nom) });
  const classeACreer = cible ? null : { nom: nomCible, effectif: 0, ...designation(fCible, nomCible) };

  // Une collègue qui portait l'une des deux classes en « Classe titulaire »
  // la perd ; une fiche qui portait les deux n'est écrite qu'une fois.
  const liberees = new Map();
  for (const [nomClasse, f] of [[source.nom, fSource], [nomCible, fCible]]) {
    for (const e of fichesALiberer(nomClasse, f?._id, ens)) {
      liberees.set(e._id, ficheLiberee(liberees.get(e._id) || e, nomClasse));
    }
  }

  // Matières réservées à certaines classes : la nouvelle classe suit la
  // source (sinon ses élèves n'auraient plus ces matières au bulletin).
  const matieresAModifier = matieres
    .filter((m) => Array.isArray(m.classes) && m.classes.includes(source.nom) && !m.classes.includes(nomCible))
    .map((m) => ({ ...m, classes: [...m.classes, nomCible] }));

  return {
    cible: nomCible,
    classeACreer,
    classesAModifier,
    fichesALiberer: [...liberees.values()],
    matieresAModifier,
    eleves: deplaces,
  };
}

// Créneaux de l'emploi du temps d'une classe tenus par une maîtresse qui
// n'en est plus le titulaire : elle verrait encore ces élèves (le portail
// ouvre aussi les classes où l'on a cours). Sert à l'avertir.
export function creneauxDeLAutre(emplois = [], nomClasse = "", nomAutre = "") {
  if (!nomAutre) return [];
  return emplois.filter((e) => memeClasse(e.classe, nomClasse) && e.type !== "recreation"
    && memeEnseignant(e.enseignant, nomAutre));
}
