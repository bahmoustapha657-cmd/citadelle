// Onglet « 👥 Comptes » → Enseignants : maternelle, primaire et secondaire
// séparés, chacun avec sa classe (logique pure, testée par
// tests/enseignants-niveaux.test.js).
//
// Niveau et classes suivent la MÊME règle que le portail et la base
// (backend/perimetre-enseignant.js) : la Direction voit ici ce que
// l'enseignant voit chez lui. Un compte sans classe ouvre un portail vide, et
// la base refuse ses notes : c'est ce qu'il faut repérer d'un coup d'œil.
import { comparerClassesParNiveau, isGroupeActif, isSectionActive } from "../../../constants.js";
import { classesBrutes, predicatClasse, sectionDuProfil } from "../../../backend/perimetre-enseignant.js";
import { compteActif } from "./activation-compte.js";

// Libellés traduits : comptesPostes.enseignants.niveaux.*
export const NIVEAUX_ENSEIGNANT = ["prescolaire", "primaire", "secondaire"];

// Collège et lycée : « secondaire ». Un ancien compte sans section ouvre le
// portail du collège : il est donc rangé là, comme au portail.
export const niveauCompte = (compte) => {
  const section = sectionDuProfil(compte);
  return section === "prescolaire" || section === "primaire" ? section : "secondaire";
};

export function compterParNiveau(comptes = []) {
  const n = { tous: comptes.length, prescolaire: 0, primaire: 0, secondaire: 0 };
  for (const c of comptes) n[niveauCompte(c)] += 1;
  return n;
}

// Niveaux proposés : ceux que l'école a ouverts, plus un niveau fermé qui
// porte encore des comptes (un compte ne disparaît jamais de l'écran).
export function niveauxProposes(schoolInfo, nombres = {}) {
  const ouvert = { prescolaire: isSectionActive(schoolInfo, "prescolaire"), primaire: isSectionActive(schoolInfo, "primaire"), secondaire: isGroupeActif(schoolInfo, "secondaire") };
  return NIVEAUX_ENSEIGNANT.filter((id) => ouvert[id] || nombres[id] > 0);
}

// Classe(s) d'un compte. `sources` : collections de SA section.
//   ok         : ses classes, sous leur vrai nom, dans l'ordre des niveaux ;
//   introuvable: une classe est écrite sur sa fiche ou à l'emploi du temps,
//                mais aucune classe de l'école ne porte ce nom ;
//   aucune     : rien ne le relie à une classe ;
//   inactif    : compte fermé par la Direction, ses classes sont retirées ;
//   inconnu    : lecture en cours ou en échec — surtout pas « sans classe ».
export function affectationCompte(compte, sources) {
  if (!compteActif(compte)) return { etat: "inactif", classes: [] };
  if (!sources || sources.chargement || sources.erreur) return { etat: "inconnu", classes: [] };
  const dansPerimetre = predicatClasse(classesBrutes(compte, sources));
  const classes = [...new Set((sources.classes || []).map((c) => c.nom).filter(dansPerimetre))]
    .sort(comparerClassesParNiveau);
  if (classes.length) return { etat: "ok", classes };
  // Le grade (« Instituteur ») fait partie de la règle commune, mais n'est
  // pas un nom de classe à montrer.
  const roster = (sources.roster || []).map((f) => ({ ...f, grade: "" }));
  const ecrites = classesBrutes(compte, { ...sources, roster });
  return ecrites.length ? { etat: "introuvable", classes: ecrites } : { etat: "aucune", classes: [] };
}

export const sansClasse = (affectation) => affectation?.etat === "aucune" || affectation?.etat === "introuvable";

// Map compte → affectation. `sources` : { prescolaire, primaire, college, lycee }.
export const affectations = (comptes = [], sources = {}) =>
  new Map(comptes.map((c) => [c._id, affectationCompte(c, sources[sectionDuProfil(c)])]));

// Un bloc par niveau. Dans chaque bloc : les comptes sans classe d'abord (ce
// qui est à régler), puis dans l'ordre des classes, les comptes fermés à la
// fin.
const RANG = { aucune: 0, introuvable: 0, ok: 1, inconnu: 1, inactif: 2 };
export function grouperParNiveau(comptes = [], parCompte = new Map(), niveaux = NIVEAUX_ENSEIGNANT) {
  const de = (c) => parCompte.get(c._id) || { etat: "inconnu", classes: [] };
  const comparer = (a, b) => {
    const [x, y] = [de(a), de(b)];
    return (RANG[x.etat] - RANG[y.etat])
      || (x.etat === "ok" && y.etat === "ok" ? comparerClassesParNiveau(x.classes[0], y.classes[0]) : 0)
      || String(a.nom || a.login || "").localeCompare(String(b.nom || b.login || ""), "fr", { sensitivity: "base" });
  };
  return niveaux.map((niveau) => {
    const lignes = comptes.filter((c) => niveauCompte(c) === niveau).sort(comparer);
    return { niveau, comptes: lignes, sansClasse: lignes.filter((c) => sansClasse(de(c))).length };
  }).filter((g) => g.comptes.length > 0);
}
