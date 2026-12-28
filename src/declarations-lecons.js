// ── Leçons déclarées par les enseignants (logique pure) ────────────────────
// Dans Pédagogue (Guinée Éducation), l'enseignant dit quelles leçons il a
// faites. Ses réponses arrivent dans declarations_lecons (migration
// 20261228120000), à part du cahier « Enseignements » qui, lui, compte pour la
// paie. Le chef de section les lit dans le même onglet et décide pour celles
// qui ne sont pas faites.
//
// Ce que l'école a saisi à la main passe toujours avant : une séance déjà dans
// le cahier n'est ni répétée, ni à vérifier.
import { normalizeSalaryName } from "./salary-utils";

export const DECISIONS = ["justifie", "a_rattraper", "non_effectue"];
// Une séance n'est « pas encore déclarée » qu'après ce délai : l'enseignant
// n'a pas toujours du réseau le jour même.
export const DELAI_DECLARATION_JOURS = 2;
export const JOURS_SUIVIS = 14;

const NOMS_JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const cle = (v) => String(v ?? "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");

// « 8h », « 08:00:00 » → « 08:00 », comme la fonction pedagogue-ticket.
export function heureNette(valeur) {
  const m = /^\s*(\d{1,2})\s*[:hH]\s*(\d{2})?/.exec(String(valeur ?? ""));
  return m && Number(m[1]) < 24 ? `${m[1].padStart(2, "0")}:${m[2] ?? "00"}` : "";
}

const enUtc = (iso) => new Date(`${iso}T00:00:00Z`);
export const jourDecale = (iso, jours) => new Date(enUtc(iso).getTime() + jours * 86400000).toISOString().slice(0, 10);

// Ligne de la table → objet de l'application.
export const declarationDeLigne = (r = {}) => ({
  _id: r.id, enseignantNom: r.enseignant_nom || "", classe: r.classe || "", matiere: r.matiere || "",
  date: r.date || "", heure: r.heure_debut || "", heureFin: r.heure_fin || "", titre: r.titre || "",
  etat: r.etat || "", rattrapeeLe: r.rattrapee_le || "", declareLe: r.declare_le || "",
  decision: r.decision || "", decidePar: r.decide_par || "", decideLe: r.decide_le || "",
  enseignementId: r.enseignement_id || "", aVerifier: Boolean(r.a_verifier),
});

const cleCours = (x) => `${normalizeSalaryName(x.enseignantNom || x.enseignant || "")}|${String(x.date || "").slice(0, 10)}|${cle(x.classe)}`;

// Séances notées à la main : recherche par enseignant, jour et classe, puis
// par heure (une ligne sans heure vaut pour tout le jour dans cette classe).
function saisiesParCours(enseignements, liees) {
  const parCours = new Map();
  for (const e of enseignements) {
    if (liees.has(e._id)) continue;
    const k = cleCours(e);
    parCours.set(k, [...(parCours.get(k) || []), heureNette(e.heure)]);
  }
  return (x) => (parCours.get(cleCours(x)) || []).some((h) => !h || h === x.heure);
}

const STATUTS = { faite: "effectue", rattrapee: "rattrape" };
const parDateDesc = (a, b) => b.date.localeCompare(a.date) || b.heure.localeCompare(a.heure) || a.enseignantNom.localeCompare(b.enseignantNom, "fr");

// Ce que le chef voit :
//  - aVerifier : pas faites sans décision, ou décompte à revoir parce que
//    l'enseignant a répondu autre chose depuis (`aRevoir`) ;
//  - aRattraper : le chef l'a demandé, l'enseignant ne l'a pas encore fait ;
//  - cahier : les lignes à montrer avec celles du cahier de l'école.
export function rangerDeclarations({ declarations = [], enseignements = [] } = {}) {
  const liees = new Set(declarations.map((d) => d.enseignementId).filter(Boolean));
  const auCahier = new Set(enseignements.map((e) => e._id));
  const dejaSaisie = saisiesParCours(enseignements, liees);
  const aVerifier = [];
  const aRattraper = [];
  const cahier = [];
  for (const d of [...declarations].sort(parDateDesc)) {
    if (!d.enseignementId && (d.etat === "retiree" || dejaSaisie(d))) continue;
    if (d.aVerifier) aVerifier.push({ ...d, aRevoir: Boolean(d.enseignementId) });
    else if (d.etat === "pas_faite" && d.decision === "a_rattraper") aRattraper.push(d);
    // Comptée non effectuée : la ligne du cahier de l'école la montre déjà.
    if (d.enseignementId && auCahier.has(d.enseignementId)) continue;
    cahier.push({
      _id: `declaration-${d._id}`, declaration: d, enseignantNom: d.enseignantNom, matiere: d.matiere, classe: d.classe,
      date: d.date, heure: d.heure, type: "Cours", observation: d.titre,
      // Libellé : lessonReports.status.<statut> (src/i18n).
      statut: d.aVerifier ? "a_verifier" : STATUTS[d.etat] || d.decision || "a_verifier",
    });
  }
  return { aVerifier, aRattraper, cahier };
}

// Un enseignant absent un jour manque plusieurs cours : le chef décide une fois.
export function grouperParJour(liste = []) {
  const groupes = new Map();
  for (const d of liste) {
    const k = `${normalizeSalaryName(d.enseignantNom)}|${d.date}|${d.aRevoir ? d.etat : ""}`;
    const g = groupes.get(k) || { cle: k, enseignantNom: d.enseignantNom, date: d.date, aRevoir: d.aRevoir, etat: d.etat, lecons: [] };
    g.lecons.push(d);
    groupes.set(k, g);
  }
  return [...groupes.values()].map((g) => ({ ...g, lecons: [...g.lecons].sort((a, b) => a.heure.localeCompare(b.heure)) }));
}

// Séances de l'emploi du temps restées sans réponse, par enseignant. Ne sont
// comptés que :
//  - ceux qui déclarent déjà (`debuts`), depuis leur première déclaration ;
//  - les jours où au moins un enseignant de la section a répondu : un congé,
//    un jour férié ou une semaine de composition ne sont pas des oublis.
export function nonDeclarees({ emplois = [], declarations = [], debuts = [], enseignements = [], aujourdhui = "" } = {}) {
  if (!aujourdhui || !debuts.length) return [];
  const depuis = new Map();
  for (const d of debuts) {
    const k = normalizeSalaryName(d.enseignantNom);
    if (!depuis.has(k) || d.depuis < depuis.get(k)) depuis.set(k, d.depuis);
  }
  const joursOuverts = new Set(declarations.filter((d) => d.etat !== "retiree").map((d) => d.date));
  const dejaSaisie = saisiesParCours(enseignements, new Set());
  const reponses = new Map();
  for (const d of declarations) if (d.etat !== "retiree") reponses.set(cleCours(d), [...(reponses.get(cleCours(d)) || []), d.heure]);

  const parEnseignant = new Map();
  for (let i = DELAI_DECLARATION_JOURS; i <= JOURS_SUIVIS; i += 1) {
    const date = jourDecale(aujourdhui, -i);
    if (!joursOuverts.has(date)) continue;
    const jour = NOMS_JOURS[enUtc(date).getUTCDay()];
    const parCours = new Map();
    for (const c of emplois) {
      const nom = normalizeSalaryName(c.enseignant);
      const heure = heureNette(c.heureDebut || String(c.heure || "").split(/\s*[-–à]\s*/)[0]);
      if (!nom || !heure || !c.matiere || !c.classe || cle(c.jour) !== jour) continue;
      if (!depuis.has(nom) || date < depuis.get(nom)) continue;
      const s = { enseignantNom: c.enseignant, classe: c.classe, matiere: c.matiere, date, heure };
      parCours.set(cleCours(s), [...(parCours.get(cleCours(s)) || []), s]);
    }
    for (const [k, seances] of parCours) {
      const heures = reponses.get(k) || [];
      let restantes = seances.filter((s) => !heures.includes(s.heure));
      // L'heure du cours a changé depuis : une réponse donnée à l'ancienne heure compte.
      const ailleurs = heures.filter((h) => !seances.some((s) => s.heure === h)).length;
      restantes = restantes.slice(ailleurs).filter((s) => !dejaSaisie(s));
      for (const s of restantes) {
        const nom = normalizeSalaryName(s.enseignantNom);
        const e = parEnseignant.get(nom) || { enseignantNom: s.enseignantNom, seances: [] };
        e.seances.push(s);
        parEnseignant.set(nom, e);
      }
    }
  }
  return [...parEnseignant.values()]
    .map((e) => ({ ...e, seances: e.seances.sort((a, b) => a.date.localeCompare(b.date) || a.heure.localeCompare(b.heure)) }))
    .sort((a, b) => b.seances.length - a.seances.length || a.enseignantNom.localeCompare(b.enseignantNom, "fr"));
}
