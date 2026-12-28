// Leçons déclarées dans Pédagogue, vues par le chef de section
// (src/declarations-lecons.js).
import test from "node:test";
import assert from "node:assert/strict";
import { declarationDeLigne, grouperParJour, heureNette, nonDeclarees, rangerDeclarations } from "../src/declarations-lecons.js";
import { getTeacherAbsenceHours, getTeacherScheduleSlots } from "../src/salary-utils";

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

test("ranger : comptée non effectuée, la séance n'apparaît qu'une fois ; rattrapée ensuite, elle revient à vérifier", () => {
  const ligne = { _id: "e1", enseignantNom: "Mamadou Diallo", classe: "9ème Année A", date: "2026-10-19", heure: "08:00", statut: "Non effectué" };
  const comptee = { decision: "non_effectue", enseignement_id: "e1" };
  let r = rangerDeclarations({ declarations: [D("1", { ...comptee, a_verifier: false })], enseignements: [ligne] });
  assert.deepEqual([r.aVerifier.length, r.cahier.length], [0, 0]);
  // La ligne du cahier n'est pas encore descendue sur l'appareil.
  r = rangerDeclarations({ declarations: [D("1", { ...comptee, a_verifier: false })] });
  assert.deepEqual(statuts(r), ["non_effectue"]);
  r = rangerDeclarations({ declarations: [D("1", { ...comptee, etat: "rattrapee", a_verifier: true })], enseignements: [ligne] });
  assert.deepEqual([r.aVerifier.length, r.aVerifier[0].aRevoir, r.cahier.length], [1, true, 0]);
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

test("paie : seule la ligne écrite par « non effectué » retire des heures, et les bonnes", () => {
  const emplois = [...EMPLOIS, { jour: "Vendredi", heureDebut: "14:00", heureFin: "17:00", classe: "9ème Année A", matiere: "Maths", enseignant: "Mamadou Diallo" }];
  const prof = { prenom: "Mamadou", nom: "Diallo" };
  const heures = (enseignements) => getTeacherAbsenceHours(enseignements, prof, getTeacherScheduleSlots(emplois, prof));
  // Les lignes ajoutées à l'écran n'ont jamais un statut que la paie connaît.
  const { cahier } = rangerDeclarations({ declarations: [D("1"), D("2", { decision: "non_effectue", enseignement_id: "e", a_verifier: false, date: "2026-10-23" })] });
  assert.equal(cahier.length, 2);
  assert.equal(heures([]), 0);
  // Telle que declaration_lecon_decider l'écrit : l'heure de l'emploi du temps, donc la durée de CE cours.
  assert.equal(heures([{ enseignantNom: "Mamadou Diallo", classe: "9ème Année A", date: "2026-10-23", heure: "14:00", type: "Cours", statut: "Non effectué" }]), 3);
});
