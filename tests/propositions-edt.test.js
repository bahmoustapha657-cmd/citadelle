// Emploi du temps proposé par le titulaire (src/propositions-edt.js).
import test from "node:test";
import assert from "node:assert/strict";
import {
  bilanSemaine, classesAPreparer, copierJour, creneauxEnConflit, debutDeJournee, dureeLisible, erreurCreneau, etatsDesClasses, garderBrouillonEdt,
  intervenantsPrisAilleurs, lireBrouillonEdt, memesCreneaux, modifierCreneau, prochainCreneau, propositionCourante, propositionDeLigne,
  repriseCreneaux, separerCreneaux, tientLaClasse,
} from "../src/propositions-edt.js";

const c = (jour, heureDebut, heureFin, matiere, plus = {}) => ({ jour, heureDebut, heureFin, matiere, type: "cours", salle: "", ...plus });
const ENS = [
  { _id: "t1", prenom: "Aïssata", nom: "Exemple", classeTitle: "3ème Année A" },
  { _id: "t2", prenom: "Ibrahima", nom: "Modèle", classeTitle: "4ème Année A" },
  { _id: "i1", prenom: "John", nom: "Anglais" },
];
const CLASSES = [{ nom: "3ème Année A" }, { nom: "4ème Année A" }, { nom: "3ème Année B" }];

test("tient la classe : classe titulaire de la fiche, puis désignation sur la classe, puis texte", () => {
  const t1 = { enseignantId: "t1", enseignantNom: "Aïssata Exemple" };
  assert.equal(tientLaClasse(t1, "3ème Année A", ENS, CLASSES), true);
  assert.equal(tientLaClasse(t1, "4ème Année A", ENS, CLASSES), false);
  assert.equal(tientLaClasse(t1, "", ENS, CLASSES), false);
  // La désignation sur la classe prime sur la fiche.
  const designee = [{ nom: "3ème Année A", enseignantId: "t2" }];
  assert.equal(tientLaClasse(t1, "3ème Année A", ENS, designee), false);
  assert.equal(tientLaClasse({ enseignantId: "t2" }, "3ème Année A", ENS, designee), true);
  // Compte sans fiche rattachée : reconnu à son nom, accents et casse ignorés.
  assert.equal(tientLaClasse({ enseignantNom: "aissata exemple" }, "3ème Année A", ENS, CLASSES), true);
  // Enseignant principal saisi en texte.
  assert.equal(tientLaClasse({ nom: "Fanta Texte" }, "3ème Année B", ENS, [{ nom: "3ème Année B", enseignant: "Fanta Texte" }]), true);
  // Un intervenant ne tient pas la classe.
  assert.equal(tientLaClasse({ enseignantId: "i1" }, "3ème Année A", ENS, CLASSES), false);
});

test("sépare les heures d'intervenants de celles que la proposition remplace", () => {
  const officiels = [
    c("Lundi", "08:00", "09:00", "Lecture", { _id: "a", enseignant: "Aïssata Exemple" }),
    c("Lundi", "09:00", "10:00", "Anglais", { _id: "b", enseignant: "John Anglais" }),
    c("Lundi", "10:00", "10:15", "Récréation", { _id: "d", type: "recreation", enseignant: "John Anglais" }),
    c("Lundi", "10:15", "11:00", "Calcul", { _id: "e", enseignant: "" }),
  ];
  const { bloques, remplacables } = separerCreneaux(officiels, "Aïssata Exemple", ENS);
  assert.deepEqual(bloques.map((x) => x._id), ["b"]);
  assert.deepEqual(remplacables.map((x) => x._id), ["a", "d", "e"]);
});

test("un ancien titulaire ne bloque pas la classe", () => {
  // Parti de l'école : plus de fiche.
  const parti = [c("Lundi", "08:00", "09:00", "Lecture", { _id: "a", enseignant: "Ancien Parti" })];
  assert.equal(separerCreneaux(parti, "Aïssata Exemple", ENS).bloques.length, 0);
  // Encore là, mais avec quatre matières dans la classe : ce n'est pas un intervenant.
  const quatre = ["Lecture", "Calcul", "Dictée", "Histoire"].map((m, i) => c("Lundi", `0${8 - i}:00`, `0${8 - i}:30`, m, { enseignant: "Ibrahima Modèle" }));
  assert.equal(separerCreneaux(quatre, "Aïssata Exemple", ENS).bloques.length, 0);
  assert.equal(separerCreneaux(quatre.slice(0, 3), "Aïssata Exemple", ENS).bloques.length, 3);
  // Liste d'enseignants pas chargée : on ne débloque rien par erreur.
  assert.equal(separerCreneaux(parti, "Aïssata Exemple", []).bloques.length, 1);
});

test("erreurs de saisie : horaire, matière, intervenant, chevauchement", () => {
  const bloques = [c("Lundi", "09:00", "10:00", "Anglais")];
  const creneaux = [c("Lundi", "08:00", "09:00", "Lecture")];
  const e = (x, indice) => erreurCreneau(x, { creneaux, bloques, indice })?.cle || null;
  assert.equal(e(c("Lundi", "10:00", "10:00", "Calcul")), "horaire");
  assert.equal(e(c("Lundi", "", "10:00", "Calcul")), "horaire");
  assert.equal(e(c("Lundi", "10:00", "11:00", " ")), "matiere");
  assert.equal(e(c("Lundi", "09:30", "10:30", "Calcul")), "intervenant");
  assert.equal(e(c("Lundi", "08:30", "09:00", "Calcul")), "croise");
  assert.equal(e(c("Lundi", "08:00", "09:00", "Calcul"), 0), null, "le créneau modifié ne se gêne pas lui-même");
  assert.equal(e(c("Lundi", "10:00", "11:00", "Calcul")), null, "bout à bout n'est pas un chevauchement");
  assert.equal(e(c("Mardi", "09:30", "10:30", "Calcul")), null);
});

test("prochaine heure libre : à la suite, en sautant l'intervenant, sans le recouvrir", () => {
  const bloques = [c("Lundi", "09:30", "10:00", "Anglais")];
  assert.deepEqual(prochainCreneau([], [], "Lundi", { debutJournee: "08:00", duree: 45 }), { heureDebut: "08:00", heureFin: "08:45" });
  assert.deepEqual(prochainCreneau([c("Lundi", "08:00", "09:00", "Lecture")], bloques, "Lundi", { duree: 60 }), { heureDebut: "09:00", heureFin: "09:30" });
  assert.deepEqual(prochainCreneau([c("Lundi", "08:00", "09:30", "Lecture")], bloques, "Lundi", { duree: 60 }), { heureDebut: "10:00", heureFin: "11:00" });
  // Un trou laissé au milieu de la journée se remplit d'abord.
  const troue = [c("Lundi", "08:00", "09:00", "Lecture"), c("Lundi", "10:00", "11:00", "Calcul")];
  assert.deepEqual(prochainCreneau(troue, [], "Lundi", { duree: 60 }), { heureDebut: "09:00", heureFin: "10:00" });
});

test("allonger un cours pousse les suivants, qui sautent l'intervenant", () => {
  const bloques = [c("Lundi", "10:00", "11:00", "Anglais")];
  const creneaux = [c("Lundi", "08:00", "09:00", "Lecture"), c("Lundi", "09:00", "10:00", "Calcul"), c("Mardi", "08:00", "09:00", "Lecture")];
  const { creneaux: suite } = modifierCreneau(creneaux, bloques, 0, c("Lundi", "08:00", "09:30", "Lecture"));
  assert.deepEqual(suite.map((x) => `${x.jour} ${x.heureDebut}-${x.heureFin} ${x.matiere}`), [
    "Lundi 08:00-09:30 Lecture", "Lundi 11:00-12:00 Calcul", "Mardi 08:00-09:00 Lecture"]);
  assert.deepEqual(creneauxEnConflit(suite, bloques), []);
  // Sur une heure d'intervenant, ou recouvrant un cours commencé avant : refusé.
  assert.equal(modifierCreneau(creneaux, bloques, 1, c("Lundi", "09:30", "10:30", "Calcul")).erreur.cle, "intervenant");
  assert.equal(modifierCreneau(creneaux, bloques, 1, c("Lundi", "08:30", "09:30", "Calcul")).erreur.cle, "croise");
  // Plus de place avant minuit.
  const tard = [c("Lundi", "21:00", "22:00", "A"), c("Lundi", "22:00", "23:30", "B")];
  assert.equal(modifierCreneau(tard, [], 0, c("Lundi", "21:00", "23:00", "A")).erreur.cle, "journee");
});

test("copier un jour remplace les autres, sans toucher aux intervenants", () => {
  const bloques = [c("Mardi", "09:00", "10:00", "Anglais")];
  const creneaux = [c("Lundi", "08:00", "09:00", "Lecture"), c("Lundi", "09:00", "10:00", "Calcul"), c("Mardi", "11:00", "12:00", "Dessin"), c("Jeudi", "08:00", "09:00", "Chant")];
  assert.deepEqual(copierJour(creneaux, bloques, "Lundi", ["Lundi", "Mardi"]).map((x) => `${x.jour} ${x.heureDebut} ${x.matiere}`), [
    "Lundi 08:00 Lecture", "Lundi 09:00 Calcul", "Mardi 08:00 Lecture", "Jeudi 08:00 Chant"]);
});

test("reprise d'un autre emploi du temps : rien ne tombe sur une heure bloquée", () => {
  const bloques = [c("Lundi", "09:00", "10:00", "Anglais")];
  const repris = repriseCreneaux([
    c("Lundi", "09:30", "10:30", "Calcul", { _id: "x", enseignant: "Autre" }), c("Lundi", "08:00", "09:00", "Lecture"), c("Fériée", "08:00", "09:00", "?"),
    c("Lundi", "08:30", "09:00", "Doublon"),
  ], bloques);
  assert.deepEqual(repris, [c("Lundi", "08:00", "09:00", "Lecture")]);
});

test("bilan : heures par matière, récréation exclue, matières oubliées", () => {
  const b = bilanSemaine([c("Lundi", "08:00", "09:30", "Calcul"), c("Lundi", "09:30", "09:45", "Récréation", { type: "recreation" }), c("Mardi", "08:00", "09:00", "calcul")],
    [c("Mardi", "09:00", "10:00", "Anglais")], ["Calcul", "Lecture", "Anglais"]);
  assert.deepEqual(b, { parMatiere: [{ nom: "Calcul", minutes: 150 }, { nom: "Anglais", minutes: 60 }], total: 210, absentes: ["Lecture"] });
  assert.deepEqual([150, 60, 45, 0].map(dureeLisible), ["2 h 30", "1 h", "45 min", "0 min"]);
});

test("classes à préparer : seulement les siennes, jamais au collège", () => {
  const emplois = [
    c("Lundi", "07:45", "08:30", "Lecture", { classe: "4ème Année A", enseignant: "Ibrahima Modèle" }),
    c("Lundi", "08:30", "09:30", "Calcul", { classe: "4ème Année A", enseignant: "Ibrahima Modèle" }),
    c("Lundi", "09:30", "10:30", "Dictée", { classe: "4ème Année A", enseignant: "Ibrahima Modèle" }),
    c("Lundi", "10:30", "11:30", "Anglais", { classe: "4ème Année A", enseignant: "John Anglais" }),
    c("Lundi", "10:30", "11:30", "Anglais", { classe: "3ème Année A", enseignant: "John Anglais" }),
  ];
  const matieres = [{ nom: "Lecture" }, { nom: "Dessin", classes: ["4ème Année A"] }, { nom: "Calcul", classes: ["3ème Année A"] }];
  const args = { compte: { enseignantId: "t1" }, classes: CLASSES, ens: ENS, emplois, matieres };
  const [a, ...autres] = classesAPreparer({ ...args, section: "primaire" });
  assert.equal(autres.length, 0);
  assert.equal(a.classe, "3ème Année A");
  assert.equal(a.titulaire, "Aïssata Exemple");
  assert.deepEqual(a.bloques.map((x) => x.matiere), ["Anglais"]);
  assert.deepEqual(a.actuels, []);
  assert.deepEqual(a.matieres, ["Lecture", "Calcul"]);
  assert.equal(a.debutJournee, "07:45");
  // Le modèle vient de l'autre classe, sans les heures de l'intervenant.
  assert.deepEqual(a.modeles.map((m) => [m.classe, m.creneaux.length]), [["4ème Année A", 3]]);
  assert.deepEqual(classesAPreparer({ ...args, section: "college" }), []);
  assert.deepEqual(classesAPreparer({ ...args, compte: { enseignantId: "i1" }, section: "primaire" }), []);
});

test("début de journée : les heures des intervenants, placées en premier, ne le retardent pas", () => {
  const anglais = c("Lundi", "10:00", "11:00", "Anglais", { classe: "3ème Année A", enseignant: "John Anglais" });
  const lecture = (h, classe) => c("Lundi", h, "11:30", "Lecture", { classe, enseignant: "Ibrahima Modèle" });
  assert.equal(debutDeJournee([], ENS, CLASSES), "08:00");
  assert.equal(debutDeJournee([anglais], ENS, CLASSES), "08:00");
  // L'école commence à 8 h 30 : un titulaire le montre, dans une autre classe.
  assert.equal(debutDeJournee([anglais, lecture("08:30", "4ème Année A")], ENS, CLASSES), "08:30");
  // Un intervenant qui passe avant tout le monde ouvre la journée.
  assert.equal(debutDeJournee([{ ...anglais, heureDebut: "07:30", heureFin: "08:15" }], ENS, CLASSES), "07:30");
  const [a] = classesAPreparer({ compte: { enseignantId: "t1" }, section: "primaire", classes: CLASSES, ens: ENS, emplois: [anglais], matieres: [{ nom: "Lecture" }] });
  assert.deepEqual(prochainCreneau([], a.bloques, "Lundi", { debutJournee: a.debutJournee, duree: 60 }), { heureDebut: "08:00", heureFin: "09:00" });
});

test("états des classes pour le directeur, ce qui attend en tête", () => {
  const ligne = (classe, statut, plus = {}) => propositionDeLigne({ id: classe + statut, classe, statut, annee: "2026-2027", created_at: "2026-12-01", creneaux: [], ...plus });
  const propositions = [
    ligne("4ème Année A", "envoyee", { created_at: "2026-12-10" }), ligne("4ème Année A", "validee"),
    ligne("3ème Année B", "retiree"),
    ligne("3ème Année A", "renvoyee", { annee: "2025-2026" }),
  ];
  const emplois = [c("Lundi", "08:00", "09:00", "Lecture", { classe: "3ème Année A" })];
  const etats = etatsDesClasses({ classes: CLASSES, ens: ENS, emplois, propositions, avecCompte: ["3EME ANNEE A"], annee: "2026-2027" });
  assert.deepEqual(etats.map((e) => [e.classe, e.etat, e.peutProposer]), [
    ["4ème Année A", "a_valider", false], ["3ème Année B", "vide", false], ["3ème Année A", "en_place", true]]);
  assert.equal(propositionCourante(propositions, "3ème Année B", "2026-2027"), null);
  // Validée, mais l'emploi du temps a été vidé depuis : la classe n'en a plus.
  const videe = etatsDesClasses({ classes: [CLASSES[1]], propositions: [ligne("4ème Année A", "validee")], annee: "2026-2027" });
  assert.equal(videe[0].etat, "vide");
  assert.equal(videe[0].peutProposer, null);
});

test("intervenant attendu dans deux classes à la même heure", () => {
  const bloques = [c("Lundi", "09:00", "10:00", "Anglais", { enseignant: "John Anglais" })];
  const emplois = [
    c("Lundi", "09:30", "10:30", "Anglais", { classe: "4ème Année A", enseignant: "John Anglais" }),
    c("Lundi", "10:00", "11:00", "Anglais", { classe: "3ème Année B", enseignant: "John Anglais" }),
    c("Lundi", "09:00", "10:00", "Anglais", { classe: "3ème Année A", enseignant: "John Anglais" }),
  ];
  assert.deepEqual(intervenantsPrisAilleurs(bloques, emplois, "3ème Année A"), [{ enseignant: "John Anglais", jour: "Lundi", heureDebut: "09:00", classe: "4ème Année A" }]);
});

test("mêmes créneaux : l'ordre et les champs techniques ne comptent pas", () => {
  const a = [c("Lundi", "08:00:00", "09:00:00", "Lecture", { _id: "1", enseignant: "X" }), c("Mardi", "08:00", "09:00", "Calcul")];
  assert.equal(memesCreneaux(a, [c("Mardi", "08:00", "09:00", "Calcul"), c("Lundi", "08:00", "09:00", "Lecture")]), true);
  assert.equal(memesCreneaux(a, [c("Lundi", "08:00", "09:00", "Lecture")]), false);
});

test("brouillon : gardé par compte et par classe, l'échec du stockage se dit", () => {
  const m = new Map();
  const stockage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  const creneaux = [c("Lundi", "08:00", "09:00", "Lecture")];
  assert.equal(garderBrouillonEdt("u1", "3ème Année A", { creneaux, message: "Bonjour" }, { stockage }), true);
  assert.deepEqual(lireBrouillonEdt("u1", "3ème Année A", { stockage }), { creneaux, message: "Bonjour" });
  assert.equal(lireBrouillonEdt("u2", "3ème Année A", { stockage }), null);
  assert.equal(lireBrouillonEdt("u1", "4ème Année A", { stockage }), null);
  garderBrouillonEdt("u1", "3ème Année A", null, { stockage });
  assert.equal(m.size, 0);
  assert.equal(garderBrouillonEdt("u1", "x", { creneaux }, { stockage: { setItem() { throw new Error("plein"); } } }), false);
  m.set("LC_edtBrouillon_u1_x", "{abîmé");
  assert.equal(lireBrouillonEdt("u1", "x", { stockage }), null);
});
