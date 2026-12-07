// Primaire et maternelle : un TITULAIRE tient la classe et enseigne presque
// toutes les matières ; seules quelques-unes sont confiées à un intervenant
// (anglais, EPS, arabe…). Au secondaire, au contraire, chaque matière a son
// professeur. L'emploi du temps en tient compte : le titulaire est attribué
// d'office aux créneaux de sa classe, au lieu de devoir le choisir à chaque
// case.

export const sectionATitulaire = (section) => section === "primaire" || section === "prescolaire";

const norm = (v) => String(v || "")
  .trim()
  .toLowerCase()
  .normalize("NFD")
  .replace(/[̀-ͯ]/g, "")
  .replace(/\s+/g, " ");

// Les créneaux anciens portent parfois « Prénom Nom (Matière) ».
const sansSuffixe = (v) => String(v || "").replace(/\s*\([^)]*\)\s*$/, "").trim();

export const nomEnseignant = (e) => `${e?.prenom || ""} ${e?.nom || ""}`.trim();

export const memeEnseignant = (a, b) => {
  const na = norm(sansSuffixe(a));
  return !!na && na === norm(sansSuffixe(b));
};

// Fiche du titulaire d'une classe, ou null. Deux façons de le désigner, qui
// ouvrent toutes deux ses élèves dans le portail (perimetre-enseignant.js) :
//  - sur la fiche de CLASSE (École → Classes, `enseignantId`) : c'est ainsi
//    qu'une maîtresse tient une SECONDE classe (moyenne section partagée
//    entre la maîtresse de petite et celle de grande section) ;
//  - sur la fiche ENSEIGNANT (« Classe titulaire », `classeTitle`) : sa
//    classe principale.
// La désignation sur la classe prime : c'est la plus précise.
export function ficheDuTitulaire(classe, ens = [], classes = []) {
  const cible = norm(classe);
  if (!cible) return null;
  const id = classes.find((c) => norm(c.nom) === cible)?.enseignantId;
  const designee = id ? ens.find((e) => e._id === id) : null;
  return designee || ens.find((e) => norm(e.classeTitle) === cible) || null;
}

// Titulaire d'une classe, tel qu'il s'écrit sur les créneaux (« Prénom Nom »),
// ou "" s'il n'est pas désigné : la fiche du titulaire (ci-dessus), à défaut
// l'« Enseignant principal » saisi en texte sur la classe (anciennes fiches).
export function titulaireDeClasse(classe, ens = [], classes = []) {
  const cible = norm(classe);
  if (!cible) return "";
  const fiche = ficheDuTitulaire(classe, ens, classes);
  if (fiche) return nomEnseignant(fiche);
  const principal = sansSuffixe(classes.find((c) => norm(c.nom) === cible)?.enseignant);
  if (!principal) return "";
  // Recalé sur la fiche quand elle existe (casse, accents) pour que le
  // sélecteur d'enseignant la reconnaisse.
  const connu = ens.find((e) => memeEnseignant(nomEnseignant(e), principal));
  return connu ? nomEnseignant(connu) : principal;
}

// Titulaire d'une classe pour les documents signés (registre d'appel) :
// { nom, civilite } — civilite « M » / « Mme » de sa fiche, "" si inconnue
// (titre neutre à l'impression). Nom vide s'il n'est pas désigné.
export function ficheTitulaire(classe, ens = [], classes = []) {
  const nom = titulaireDeClasse(classe, ens, classes);
  if (!nom) return { nom: "", civilite: "" };
  const fiche = ens.find((e) => memeEnseignant(nomEnseignant(e), nom));
  return { nom, civilite: fiche?.civilite || "" };
}

// Classe multigrade : une maîtresse qui tient deux classes (la sienne et la
// moitié d'une classe sans maître) les fait ENSEMBLE, à la même heure. Deux
// créneaux simultanés du même titulaire, chacun dans une classe dont il est
// le titulaire, ne sont donc pas un conflit d'emploi du temps.
export function memeTitulaireDesDeux(creneau = {}, autre = {}, ens = [], classes = []) {
  if (!creneau.enseignant || !memeEnseignant(creneau.enseignant, autre.enseignant)) return false;
  if (norm(creneau.classe) === norm(autre.classe)) return false;
  return memeEnseignant(titulaireDeClasse(creneau.classe, ens, classes), creneau.enseignant)
    && memeEnseignant(titulaireDeClasse(autre.classe, ens, classes), autre.enseignant);
}

// ── Secondaire : une matière d'une classe = UN professeur ───────────────────
// Partager une matière entre deux professeurs (« Physique 1 » et « Physique
// 2 ») mélangeait leurs notes : chacun écrasait celles de l'autre. C'est
// interdit à la saisie de l'emploi du temps. Le numéro final ne fait donc pas
// une autre matière : « Physique 2 » = « Physique ».
export const matiereDeBase = (matiere) => norm(matiere).replace(/\s*\d+$/, "").trim();

const creneauDeMatiere = (e, base, exclureId) => e._id !== exclureId && e.type !== "recreation"
  && !!base && matiereDeBase(e.matiere) === base;

// Professeurs qui tiennent déjà cette matière dans la classe, sur ses AUTRES
// créneaux (celui en cours de modification exclu).
export function professeursDeLaMatiere(emploisClasse = [], matiere = "", exclureId = null) {
  const base = matiereDeBase(matiere);
  const noms = [];
  for (const e of emploisClasse) {
    if (!creneauDeMatiere(e, base, exclureId) || !sansSuffixe(e.enseignant)) continue;
    if (!noms.some((n) => memeEnseignant(n, e.enseignant))) noms.push(sansSuffixe(e.enseignant));
  }
  return noms;
}

// Créneaux de cette matière dans la classe qui ne sont pas à `enseignant` :
// ceux qui lui passent quand il remplace le professeur de la matière.
export function creneauxARemplacer(emploisClasse = [], matiere = "", enseignant = "", exclureId = null) {
  const base = matiereDeBase(matiere);
  return emploisClasse.filter((e) => creneauDeMatiere(e, base, exclureId)
    && sansSuffixe(e.enseignant) && !memeEnseignant(e.enseignant, enseignant));
}

// Enseignant proposé d'office pour un créneau de la classe : celui qui assure
// déjà cette matière dans la classe (l'intervenant d'anglais reste
// l'intervenant d'anglais), sinon le titulaire.
export function enseignantParDefaut({ emploisClasse = [], matiere = "", titulaire = "", exclureId = null }) {
  if (matiere) {
    const compte = new Map();
    for (const e of emploisClasse) {
      if (e._id === exclureId || e.type === "recreation" || e.matiere !== matiere || !e.enseignant) continue;
      compte.set(e.enseignant, (compte.get(e.enseignant) || 0) + 1);
    }
    const [plusFrequent] = [...compte.entries()].sort((a, b) => b[1] - a[1])[0] || [];
    if (plusFrequent) return plusFrequent;
  }
  return titulaire;
}

// Créneaux de la classe qui ne sont pas (ou plus) tenus par le titulaire,
// regroupés par enseignant : sans enseignant, ancien titulaire, intervenant.
// Sert au bandeau qui propose de les lui confier.
export function creneauxHorsTitulaire(emploisClasse = [], titulaire = "") {
  const groupes = new Map();
  for (const e of emploisClasse) {
    if (e.type === "recreation") continue;
    if (titulaire && memeEnseignant(e.enseignant, titulaire)) continue;
    const cle = sansSuffixe(e.enseignant);
    if (!groupes.has(cle)) groupes.set(cle, []);
    groupes.get(cle).push(e);
  }
  return [...groupes.entries()]
    .map(([enseignant, creneaux]) => ({ enseignant, creneaux }))
    .sort((a, b) => (a.enseignant ? 1 : 0) - (b.enseignant ? 1 : 0) || b.creneaux.length - a.creneaux.length);
}

// Copie de l'EDT d'une classe vers une autre : les créneaux du titulaire de la
// classe source passent au titulaire de la classe cible (sinon, sans
// enseignant) — copier tel quel mettait le même maître dans deux classes à
// la même heure. Les intervenants sont gardés.
export function creneauxCopies(emploisSource = [], { dest, titulaireSource = "", titulaireDest = "" }) {
  return emploisSource.map((e) => {
    const copie = {
      ...e,
      classe: dest,
      ...(titulaireSource && memeEnseignant(e.enseignant, titulaireSource) ? { enseignant: titulaireDest } : {}),
    };
    delete copie._id;
    return copie;
  });
}
