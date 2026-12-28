// Leçons déclarées dans Pédagogue, vues par le chef de section
// (src/declarations-lecons.js).
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { declarationDeLigne, grouperParJour, heureNette, nonDeclarees, rangerDeclarations } from "../src/declarations-lecons.js";
import { recalculerFicheSecondaire } from "../src/components/comptabilite/presences/presences-secondaire.js";

const D = (id, plus = {}) => declarationDeLigne({
  id, enseignant_nom: "Mamadou Diallo", classe: "9ème Année A", matiere: "Maths", date: "2026-10-19", heure_debut: "08:00", heure_fin: "10:00",
  titre: "Notion d'application", etat: "pas_faite", declare_le: "2026-10-19T12:00:00Z", a_verifier: plus.etat ? plus.etat === "pas_faite" : true, ...plus,
});
const statuts = (r) => r.cahier.map((l) => l.statut);

test("ranger : à vérifier, à rattraper, et une ligne au cahier pour chaque réponse", () => {
  const r = rangerDeclarations({ declarations: [
    D("1"),
    D("2", { heure_debut: "10:00", etat: "faite" }),
    D("3", { date: "2026-10-20", decision: "a_rattraper", a_verifier: false }),
    D("4", { date: "2026-10-21", decision: "justifie", a_verifier: false }),
    D("5", { date: "2026-10-22", etat: "rattrapee", rattrapee_le: "2026-10-23", decision: "a_rattraper" }),
    D("6", { date: "2026-10-23", etat: "retiree" }),
  ] });
  assert.deepEqual(r.aVerifier.map((d) => d._id), ["1"]);
  assert.deepEqual(r.aRattraper.map((d) => d._id), ["3"]);
  assert.deepEqual(statuts(r), ["rattrape", "justifie", "a_rattraper", "effectue", "a_verifier"]);
});

test("ranger : ce que l'école a noté à la main passe avant la déclaration", () => {
  const manuelle = { _id: "m", enseignantNom: "DIALLO  mamadou".split("  ").reverse().join(" "), classe: "9eme annee A", date: "2026-10-19", heure: "08:00", statut: "Absent" };
  for (const e of [manuelle, { ...manuelle, heure: "" }]) {
    const r = rangerDeclarations({ declarations: [D("1")], enseignements: [e] });
    assert.deepEqual([r.aVerifier.length, r.cahier.length], [0, 0]);
  }
  // Une autre heure, un autre jour ou un collègue : rien à voir.
  for (const plus of [{ heure: "10:00" }, { date: "2026-10-20" }, { enseignantNom: "Fatou Camara" }, { classe: "9ème Année B" }]) {
    assert.equal(rangerDeclarations({ declarations: [D("1")], enseignements: [{ ...manuelle, ...plus }] }).aVerifier.length, 1);
  }
});

test("ranger : une leçon rattrapée ou corrigée ne demande plus rien au chef", () => {
  for (const etat of ["rattrapee", "faite"]) {
    const r = rangerDeclarations({ declarations: [D("1", { etat, decision: "justifie" })] });
    assert.deepEqual([r.aVerifier.length, r.aRattraper.length, r.cahier.length], [0, 0, 1]);
  }
});

test("grouper : une journée manquée se décide en une fois", () => {
  const g = grouperParJour([D("2", { heure_debut: "10:00" }), D("1"), D("3", { date: "2026-10-20" }), D("4", { enseignant_nom: "Fatou Camara" })]);
  assert.deepEqual(g.map((x) => x.lecons.map((d) => d._id)), [["1", "2"], ["3"], ["4"]]);
});

const EMPLOIS = [
  { jour: "Lundi", heureDebut: "08:00", heureFin: "10:00", classe: "9ème Année A", matiere: "Maths", enseignant: "Mamadou Diallo" },
  { jour: "Lundi", heureDebut: "10h", heureFin: "12h", classe: "9ème Année B", matiere: "Maths", enseignant: "Mamadou Diallo" },
  { jour: "Mercredi", heureDebut: "08:00", heureFin: "10:00", classe: "9ème Année A", matiere: "Maths", enseignant: "Mamadou Diallo" },
  { jour: "Lundi", heureDebut: "08:00", heureFin: "10:00", classe: "9ème Année B", matiere: "Français", enseignant: "Fatou Camara" },
];
const DEBUTS = [{ enseignantNom: "Mamadou Diallo", depuis: "2026-10-12" }];
const oubliees = (declarations, plus = {}) =>
  nonDeclarees({ emplois: EMPLOIS, declarations, debuts: DEBUTS, aujourdhui: "2026-10-21", ...plus })
    .flatMap((e) => e.seances.map((s) => `${e.enseignantNom} ${s.date} ${s.heure} ${s.classe}`));

test("pas encore déclaré : après 2 jours, pour qui déclare déjà", () => {
  // Lundi 19 : 08:00 déclaré, 10:00 oublié. Fatou Camara n'utilise pas Pédagogue : jamais citée.
  assert.deepEqual(oubliees([D("1", { etat: "faite" })]), ["Mamadou Diallo 2026-10-19 10:00 9ème Année B"]);
  // Mardi 20 : le délai n'est pas passé.
  assert.deepEqual(oubliees([D("1", { etat: "faite" })], { aujourdhui: "2026-10-20" }), []);
});

test("pas encore déclaré : ni un jour où personne n'a répondu, ni avant sa première déclaration, ni ce que l'école a noté", () => {
  assert.deepEqual(oubliees([]), []);
  assert.deepEqual(oubliees([D("1", { etat: "faite" })], { debuts: [] }), []);
  const autre = D("9", { enseignant_nom: "Fatou Camara", date: "2026-10-12", etat: "faite" });
  assert.deepEqual(oubliees([autre]).length, 2);
  assert.deepEqual(oubliees([autre], { debuts: [{ enseignantNom: "Mamadou Diallo", depuis: "2026-10-13" }] }), []);
  const note = { _id: "m", enseignantNom: "Mamadou Diallo", classe: "9ème Année B", date: "2026-10-19", heure: "10:00", statut: "Absent" };
  assert.deepEqual(oubliees([D("1", { etat: "faite" })], { enseignements: [note] }), []);
});

test("pas encore déclaré : un cours déplacé depuis garde la réponse donnée à l'ancienne heure", () => {
  assert.deepEqual(oubliees([D("1", { etat: "faite", heure_debut: "09:00" })]), ["Mamadou Diallo 2026-10-19 10:00 9ème Année B"]);
});

test("heures : écrites à la main ou avec des secondes", () => {
  assert.deepEqual(["8h", "08h30", "08:00:00", "", "midi", "25:00"].map(heureNette), ["08:00", "08:30", "08:00", "", "", ""]);
});

test("paie : une leçon déclarée ne touche jamais le salaire ; seul « Absent », coché par le responsable, retire des heures", () => {
  const prof = { _id: "p1", prenom: "Mamadou", nom: "Diallo", primeHoraire: 10000 };
  const fiche = (enseignements, presences = []) => {
    const { fiche: f } = recalculerFicheSecondaire(
      { nom: "Mamadou Diallo", section: "Secondaire", mois: "Octobre" },
      { ensCollege: [prof], emploisCollege: EMPLOIS, engCollege: enseignements, presences, anneeScolaire: "2026-2027" },
    );
    return [f.nonExecute, f.retenueAbsences];
  };
  // Toutes les réponses possibles, de l'enseignant et du chef.
  const declarations = ["faite", "pas_faite", "rattrapee"].flatMap((etat, i) =>
    ["", "justifie", "a_rattraper"].map((decision, k) => D(`${i}${k}`, { etat, decision, a_verifier: etat === "pas_faite" && !decision, date: `2026-10-${19 + i}` })));
  const { cahier } = rangerDeclarations({ declarations });
  assert.equal(cahier.length, 9);
  assert.deepEqual(fiche(cahier), [0, 0]);
  const saisie = (statut) => ({ enseignantNom: "Mamadou Diallo", classe: "9ème Année A", date: "2026-10-19", heure: "08:00", type: "Cours", statut });
  assert.deepEqual(fiche([saisie("Non effectué")]), [0, 0]);
  assert.deepEqual(fiche([saisie("Absent")]), [2, 0]);
  // « Signaler un prof » ou la feuille de présence : absence d'un lundi (4 h), puis trois retards (½ journée).
  const fait = (date, type) => ({ agentNom: "Mamadou Diallo", section: "Secondaire", date, type, statut: "injustifiee" });
  assert.deepEqual(fiche([], [fait("2026-10-19", "absence")]), [0, 40000]);
  assert.ok(fiche([], ["19", "21", "26"].map((j) => fait(`2026-10-${j}`, "retard")))[1] > 0);
  // Absent le jour d'un « Non effectué » : l'absence compte, en entier.
  assert.deepEqual(fiche([saisie("Non effectué")], [fait("2026-10-19", "absence")]), [0, 40000]);
});

// Aucune fonction des déclarations n'écrit dans le cahier qui compte pour la paie.
test("migration : la réponse du chef n'écrit plus dans « Enseignements »", () => {
  const fichier = readdirSync("supabase/migrations").filter((n) => readFileSync(`supabase/migrations/${n}`, "utf8").includes("function public.declaration_lecon_decider(")).sort().at(-1);
  const sql = readFileSync(`supabase/migrations/${fichier}`, "utf8");
  const debut = sql.indexOf("function public.declaration_lecon_decider(");
  const corps = sql.slice(debut, sql.indexOf("\n$$;", debut));
  assert.ok(corps.length > 500);
  assert.doesNotMatch(corps, /enseignements/);
});
