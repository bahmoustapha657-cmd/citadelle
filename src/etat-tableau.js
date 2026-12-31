// ══════════════════════════════════════════════════════════════
//  Tableau de bord de l'État — regroupements à l'écran
// ══════════════════════════════════════════════════════════════
// Additionne les chiffres des écoles (src/etat-chiffres.js) par territoire,
// cycle et niveau. Les TAUX se calculent toujours sur les sommes, jamais en
// faisant la moyenne des taux : une école de 20 élèves ne pèse pas autant
// qu'une école de 2 000.
import { SECTIONS_ECOLE, getNiveauxForSection } from "./constants.js";
import { NIVEAU_AUTRE, TYPES_DEPART } from "./etat-chiffres.js";

const sexes = () => ({ total: 0, filles: 0, garcons: 0 });
const ajouter = (cumul, plus = {}) => { for (const cle of Object.keys(cumul)) cumul[cle] += Number(plus?.[cle]) || 0; };

// Part en %, null sans base : « — » à l'écran, jamais un faux 0 %.
export const part = (valeur, base) => (base > 0 ? (valeur / base) * 100 : null);
export const rapport = (valeur, base) => (base > 0 ? valeur / base : null);

// ── Territoires ────────────────────────────────────────────────
export const enfantsDe = (territoires, id) => territoires.filter((t) => (t.parent || null) === (id || null));

// `id` et tout ce qu'il contient ; null : le pays entier.
export function sousTerritoires(territoires, id) {
  if (!id) return new Set(territoires.map((t) => t.id));
  const pris = new Set();
  const aVoir = [id];
  while (aVoir.length) {
    const courant = aVoir.pop();
    if (pris.has(courant)) continue;
    pris.add(courant);
    for (const t of enfantsDe(territoires, courant)) aVoir.push(t.id);
  }
  return pris;
}

// De la région jusqu'à `id`.
export function cheminTerritoire(territoires, id) {
  const parId = new Map(territoires.map((t) => [t.id, t]));
  const chemin = [];
  for (let t = parId.get(id); t && !chemin.includes(t); t = parId.get(t.parent)) chemin.unshift(t);
  return chemin;
}

// Territoires dans l'ordre d'une liste de choix, chacun avec son chemin :
// « Boké › Boffa ».
export function territoiresOrdonnes(territoires) {
  const comparer = (a, b) => a.nom.localeCompare(b.nom, "fr", { sensitivity: "base" });
  const sortie = [];
  const descendre = (parent, prefixe) => {
    for (const t of enfantsDe(territoires, parent).sort(comparer)) {
      const chemin = prefixe ? `${prefixe} › ${t.nom}` : t.nom;
      sortie.push({ ...t, chemin });
      descendre(t.id, chemin);
    }
  };
  // Départ : les régions, ou, pour un agent qui ne reçoit que les territoires
  // sous le sien, ceux dont le parent n'est pas dans la liste.
  const ids = new Set(territoires.map((t) => t.id));
  for (const t of territoires.filter((x) => x.parent && !ids.has(x.parent)).sort(comparer)) {
    sortie.push({ ...t, chemin: t.nom });
    descendre(t.id, t.nom);
  }
  descendre(null, "");
  return sortie;
}

// Choix du territoire d'une école, étage par étage : la région, la
// préfecture ou la commune, puis la DSEE (facultative).
export function etagesDuTerritoire(territoires, id) {
  const etages = { region: "", milieu: "", secteur: "" };
  for (const t of cheminTerritoire(territoires, id)) {
    if (t.type === "region") etages.region = t.id;
    else if (t.type === "secteur") etages.secteur = t.id;
    else etages.milieu = t.id;
  }
  return etages;
}

// Le territoire retenu : le plus précis des étages choisis. La préfecture ou
// la commune est exigée — une région seule ne dirait à aucune DPE que l'école
// est chez elle.
export const territoireDesEtages = ({ milieu, secteur }) => (milieu ? secteur || milieu : "");

// ── Totaux ─────────────────────────────────────────────────────
function rangNiveau(section, niveau) {
  if (niveau === NIVEAU_AUTRE) return Number.MAX_SAFE_INTEGER;
  const rang = getNiveauxForSection(section).indexOf(niveau);
  return rang >= 0 ? rang : 1000;
}

const cumulVide = () => ({
  eleves: sexes(), classes: 0, redoublants: 0, enseignants: { total: 0, femmes: 0, hommes: 0 },
  evalues: sexes(), admis: sexes(),
  departs: Object.fromEntries(TYPES_DEPART.map((type) => [type, sexes()])),
  absences: { jours: 0, justifies: 0, eleves: 0, repetes: 0, retards: 0, renvois: 0 },
});

// Somme d'un ensemble d'écoles. `section` vide : tous les cycles.
// `niveaux` : une ligne par cycle et niveau, dans l'ordre de la scolarité.
export function totaliser(ecoles = [], section = "") {
  const total = { ecoles: ecoles.length, sansChiffres: 0, ...cumulVide() };
  const sections = new Map();
  const niveaux = new Map();
  for (const ecole of ecoles) {
    const chiffres = ecole.chiffres;
    if (!chiffres?.sections) { total.sansChiffres += 1; continue; }
    // Tous cycles : le total de l'école, où un professeur du collège ET du
    // lycée ne compte qu'une fois.
    if (!section) ajouter(total.enseignants, chiffres.enseignants);
    for (const [cle, s] of Object.entries(chiffres.sections)) {
      if ((section && cle !== section) || !SECTIONS_ECOLE.includes(cle)) continue;
      if (!sections.has(cle)) sections.set(cle, { section: cle, ecoles: 0, ...cumulVide() });
      const cumulSection = sections.get(cle);
      cumulSection.ecoles += 1;
      ajouter(cumulSection.enseignants, s.enseignants);
      if (section) ajouter(total.enseignants, s.enseignants);
      for (const cumul of [total, cumulSection]) {
        for (const type of TYPES_DEPART) ajouter(cumul.departs[type], s.departs?.[type]);
        ajouter(cumul.absences, s.absences);
      }
      for (const n of s.niveaux || []) {
        const id = `${cle}|${n.niveau}`;
        if (!niveaux.has(id)) niveaux.set(id, { section: cle, niveau: n.niveau, ...cumulVide(), note: false });
        const ligne = niveaux.get(id);
        if (n.evalues) ligne.note = true;
        for (const cumul of [total, cumulSection, ligne]) {
          ajouter(cumul.eleves, n);
          cumul.classes += n.classes || 0;
          cumul.redoublants += n.redoublants || 0;
          ajouter(cumul.evalues, n.evalues);
          ajouter(cumul.admis, n.admis);
        }
      }
    }
  }
  return {
    ...total,
    sections: SECTIONS_ECOLE.filter((s) => sections.has(s)).map((s) => sections.get(s)),
    niveaux: [...niveaux.values()].sort((a, b) => SECTIONS_ECOLE.indexOf(a.section) - SECTIONS_ECOLE.indexOf(b.section)
      || rangNiveau(a.section, a.niveau) - rangNiveau(b.section, b.niveau) || a.niveau.localeCompare(b.niveau, "fr")),
  };
}

// Indicateurs d'un total, tels qu'ils s'affichent.
export function indicateurs(total) {
  const partis = TYPES_DEPART.reduce((s, type) => s + total.departs[type].total, 0);
  return {
    partFilles: part(total.eleves.filles, total.eleves.total),
    reussite: part(total.admis.total, total.evalues.total),
    reussiteFilles: part(total.admis.filles, total.evalues.filles),
    reussiteGarcons: part(total.admis.garcons, total.evalues.garcons),
    elevesParEnseignant: rapport(total.eleves.total, total.enseignants.total),
    elevesParClasse: rapport(total.eleves.total, total.classes),
    // Abandons sur les élèves de l'année : présents, et partis depuis.
    abandon: part(total.departs.abandons.total, total.eleves.total + partis),
    joursParEleve: rapport(total.absences.jours, total.eleves.total),
    partJustifiees: part(total.absences.justifies, total.absences.jours),
  };
}

// ── Ce que montre l'écran ──────────────────────────────────────
// `territoireId` : territoire ouvert (null : le pays, pour le ministère ; les
// autres agents partent du leur).
// `ecoleId` : une seule école. Lignes de comparaison : les territoires
// directement dessous qui ont des écoles, puis les écoles rattachées au
// territoire lui-même.
export function vueTableau({ territoires = [], ecoles = [], territoireId = null, ecoleId = null, section = "", statut = "" }) {
  const retenues = ecoles.filter((e) => (!statut || e.statut === statut)
    && (!section || !e.chiffres?.sections || e.chiffres.sections[section]));
  const portee = sousTerritoires(territoires, territoireId);
  const dansPortee = retenues.filter((e) => portee.has(e.territoire));
  const ecole = ecoleId ? dansPortee.find((e) => e.id === ecoleId) || null : null;
  const affichees = ecole ? [ecole] : dansPortee;
  const ligne = (type, x, liste) => {
    const total = totaliser(liste, section);
    return { type, id: x.id, nom: x.nom, genre: x.type || "", statut: x.statut || "", total, ...indicateurs(total) };
  };
  const sousLignes = ecole ? [] : enfantsDe(territoires, territoireId).map((t) => {
    const dedans = sousTerritoires(territoires, t.id);
    return [t, dansPortee.filter((e) => dedans.has(e.territoire))];
  }).filter(([, liste]) => liste.length).map(([t, liste]) => ligne("territoire", t, liste));
  const directes = ecole ? [] : dansPortee.filter((e) => e.territoire === territoireId).map((e) => ligne("ecole", e, [e]));
  const total = totaliser(affichees, section);
  return { ecole, total, ...indicateurs(total), lignes: [...sousLignes, ...directes] };
}

// Date du calcul le plus récent parmi les écoles affichées.
export const dernierCalcul = (ecoles = []) =>
  ecoles.map((e) => e.calculeLe).filter(Boolean).sort((a, b) => new Date(b) - new Date(a))[0] || null;
