// Tableau des absences : les élèves les plus absents par classe et pour toute
// la section, sur une semaine, un mois ou depuis la rentrée — mêmes comptes
// que le registre d'appel. Noms fictifs uniquement (dépôt public).
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  cumulAbsencesClasse, periodeAbsencesParDefaut, periodesAbsences, tableauAbsencesSection, tableauxAbsencesParClasse,
} from "../src/components/ecole/absences-tab/classement-absences.js";

const LUN_SAM = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const AUJOURDHUI = new Date(2026, 11, 8, 10); // mardi 8 décembre 2026
const NOVEMBRE = { debut: "2026-11-01", fin: "2026-11-30" };
const inc = (eleveId, date, type = "Absence", justifie = "Non", extra = {}) => ({ eleveId, date, type, justifie, ...extra });
const eleve = (id, nom, classe, extra = {}) => ({ _id: id, nom, prenom: "ESSAI", classe, ...extra });

const PRIMAIRE = [
  eleve("p1", "AMINATA", "CM1"), eleve("p2", "BINTA", "CM1"), eleve("p3", "CHEICK", "CM1"),
  eleve("p4", "DJENABOU", "CM1", { statut: "Abandonné" }),
];
const parClasse = (eleves, incidents, extra = {}) => tableauxAbsencesParClasse({
  eleves, incidents, ...NOVEMBRE, joursOuvrables: LUN_SAM, aujourdhui: AUJOURDHUI, ...extra,
});

test("périodes : cette semaine, la semaine dernière, chaque mois (récent d'abord), depuis la rentrée", () => {
  const periodes = periodesAbsences("2026-2027", AUJOURDHUI);
  assert.deepEqual(periodes[0], { id: "semaine", type: "semaine", debut: "2026-12-07", fin: "2026-12-08" });
  assert.deepEqual(periodes[1], { id: "semaine-precedente", type: "semaine", debut: "2026-11-30", fin: "2026-12-05" });
  assert.deepEqual(periodes.filter((p) => p.type === "mois").map((p) => p.id), ["mois:2026-12", "mois:2026-11", "mois:2026-10", "mois:2026-09"]);
  assert.equal(periodes.find((p) => p.id === "mois:2026-12").fin, "2026-12-08"); // jamais au-delà d'aujourd'hui
  assert.deepEqual(periodes.at(-1), { id: "annee", type: "annee", debut: "2026-09-01", fin: "2026-12-08" });
  // Un dimanche : la semaine en cours a commencé le lundi d'avant.
  assert.equal(periodesAbsences("2026-2027", new Date(2026, 11, 6, 10))[0].debut, "2026-11-30");
});

test("période par défaut : le mois en cours, le mois écoulé ses premiers jours", () => {
  const periodes = periodesAbsences("2026-2027", AUJOURDHUI);
  assert.equal(periodeAbsencesParDefaut(periodes, AUJOURDHUI), "mois:2026-12");
  assert.equal(periodeAbsencesParDefaut(periodesAbsences("2026-2027", new Date(2026, 11, 3)), new Date(2026, 11, 3)), "mois:2026-11");
});

test("seules les absences NON justifiées comptent ; un même jour compte une fois ; pas le dimanche", () => {
  const [cm1] = parClasse(PRIMAIRE, [
    inc("p1", "2026-11-02"), inc("p1", "2026-11-02"), // signalée deux fois le même jour
    inc("p1", "2026-11-03"), inc("p1", "2026-11-29"), // dimanche : ne compte pas
    inc("p2", "2026-11-04", "Absence", "Oui"), inc("p2", "2026-11-05", "Absence", "Oui"), // malade : justifiées
    inc("p3", "2026-11-04"), inc("p3", "2026-11-05", "Retard"),
  ]);
  assert.equal(cm1.unite, "jours");
  assert.deepEqual(cm1.classement.map((l) => [l.eleve._id, l.valeur, l.rang]), [["p1", 2, 1], ["p3", 1, 2]]);
  assert.equal(cm1.classement[1].retards, 1);
  assert.equal(cm1.concernes, 2); // l'élève absente pour maladie n'y est pas
  assert.equal(cm1.total, 3);
  assert.equal(cm1.effectif, 3); // l'élève partie n'est pas comptée
});

test("un élève parti n'est jamais sur l'affiche, même très absent", () => {
  const [cm1] = parClasse(PRIMAIRE, [inc("p4", "2026-11-02"), inc("p4", "2026-11-03"), inc("p1", "2026-11-02")]);
  assert.deepEqual(cm1.classement.map((l) => l.eleve._id), ["p1"]);
});

test("renvoi de plusieurs jours : une absence non justifiée par jour de classe", () => {
  // Du lundi 2 au lundi 9 novembre : 7 jours de classe (le dimanche 8 ne compte pas).
  const [cm1] = parClasse(PRIMAIRE, [inc("p2", "2026-11-02", "Renvoi temporaire", "Non", { dateFin: "2026-11-09" })]);
  assert.equal(cm1.classement[0].eleve._id, "p2");
  assert.equal(cm1.classement[0].valeur, 7);
});

test("ex aequo : même rang, et un ex aequo au dernier rang retenu entre aussi", () => {
  const [cm1] = parClasse(PRIMAIRE, [
    inc("p1", "2026-11-02"), inc("p1", "2026-11-03"),
    inc("p2", "2026-11-02"), inc("p2", "2026-11-03"), inc("p2", "2026-11-04", "Retard"),
    inc("p3", "2026-11-02"),
  ], { nombre: 1 });
  // p1 et p2 : 2 jours chacun, rang 1 tous les deux ; le retard de p2 la place devant.
  assert.deepEqual(cm1.classement.map((l) => [l.eleve._id, l.rang]), [["p2", 1], ["p1", 1]]);
  assert.equal(cm1.absents.at(-1).rang, 3);
});

test("une classe sans absent reste listée, sans personne à afficher", () => {
  const tableaux = parClasse(PRIMAIRE, [inc("p1", "2026-11-02")], { classes: ["CE2", "CM1"] });
  assert.deepEqual(tableaux.map((tb) => [tb.classe, tb.classement.length]), [["CE2", 0], ["CM1", 1]]);
});

test("semaine à cheval sur deux mois : les deux mois comptent, pas un jour avant le lundi", () => {
  const { lignes } = cumulAbsencesClasse({
    eleves: PRIMAIRE.slice(0, 1), joursOuvrables: LUN_SAM, aujourdhui: AUJOURDHUI,
    debut: "2026-11-30", fin: "2026-12-06",
    incidents: [inc("p1", "2026-11-28"), inc("p1", "2026-11-30"), inc("p1", "2026-12-01"), inc("p1", "2026-12-07")],
  });
  assert.equal(lignes[0].absNJ, 2);
});

test("un renvoi commencé avant la période ne compte que ses jours dans la période", () => {
  const { lignes } = cumulAbsencesClasse({
    eleves: PRIMAIRE.slice(0, 1), joursOuvrables: LUN_SAM, aujourdhui: AUJOURDHUI,
    debut: "2026-12-07", fin: "2026-12-08",
    incidents: [inc("p1", "2026-12-03", "Renvoi temporaire", "Non", { dateFin: "2026-12-10" })],
  });
  assert.equal(lignes[0].absNJ, 2); // lundi 7 et mardi 8 ; les jours à venir ne comptent pas
});

test("congés du calendrier : un jour de congé ne compte pas", () => {
  const [cm1] = parClasse(PRIMAIRE, [inc("p1", "2026-11-02"), inc("p1", "2026-11-03")], { conges: new Set(["2026-11-03"]) });
  assert.equal(cm1.classement[0].valeur, 1);
});

// ── Secondaire : appel par cours, compte en heures ─────────────────────────
const COLLEGE = [eleve("c1", "FATOU", "7ème A"), eleve("c2", "GASSIM", "7ème A"), eleve("c3", "HAWA", "8ème A")];
const EDT = [
  { classe: "7ème A", jour: "Lundi", heureDebut: "08:00", heureFin: "10:00", matiere: "Français" },
  { classe: "7ème A", jour: "Lundi", heureDebut: "10:00", heureFin: "12:00", matiere: "Mathématiques" },
  { classe: "8ème A", jour: "Lundi", heureDebut: "08:00", heureFin: "12:00", matiere: "Anglais" },
];
const cours = (eleveId, date, heureDebut, heureFin, justifie = "Non") => inc(eleveId, date, "Absence", justifie, { heureDebut, heureFin });

test("secondaire : heures de cours manquées d'après l'emploi du temps, absence d'une journée = tous ses cours", () => {
  const [septA] = parClasse(COLLEGE, [
    cours("c1", "2026-11-02", "08:00", "10:00"),
    cours("c1", "2026-11-02", "08:00", "10:00"), // même cours signalé deux fois
    inc("c2", "2026-11-09"), // toute la journée : 4 h
    cours("c2", "2026-11-16", "10:00", "12:00", "Oui"), // justifiée
  ], { emplois: EDT, parCours: true });
  assert.equal(septA.unite, "heures");
  assert.deepEqual(septA.classement.map((l) => [l.eleve._id, l.valeur, l.joursNJ]), [["c2", 240, 1], ["c1", 120, 1]]);
});

test("section : en heures si toutes les classes comptent en heures, en journées sinon", () => {
  const incidents = [
    cours("c1", "2026-11-02", "08:00", "10:00"), cours("c1", "2026-11-09", "08:00", "10:00"), // 4 h sur 2 jours
    inc("c2", "2026-11-09"), // 4 h sur 1 jour
    inc("c3", "2026-11-02"), inc("c3", "2026-11-09"), inc("c3", "2026-11-16"), // 12 h sur 3 jours
  ];
  const enHeures = parClasse(COLLEGE, incidents, { emplois: EDT, parCours: true });
  const section = tableauAbsencesSection(enHeures, { nombre: 10 });
  assert.equal(section.unite, "heures");
  assert.deepEqual(section.classement.map((l) => [l.eleve._id, l.valeur, l.rang]), [["c3", 720, 1], ["c1", 240, 2], ["c2", 240, 2]]);
  assert.equal(section.effectif, 3);

  // La 8ème A n'a pas d'emploi du temps : elle compte par journée, la section aussi.
  const mixte = parClasse(COLLEGE, incidents, { emplois: EDT.slice(0, 2), parCours: true });
  assert.deepEqual(mixte.map((tb) => tb.unite), ["heures", "jours"]);
  const sectionMixte = tableauAbsencesSection(mixte, { nombre: 2 });
  assert.equal(sectionMixte.unite, "jours");
  assert.deepEqual(sectionMixte.classement.map((l) => [l.eleve._id, l.valeur]), [["c3", 3], ["c1", 2]]);
});

// ── Affiche imprimée ───────────────────────────────────────────────────────
test("affiche : classe en ruban, heures au secondaire, noms échappés, rappel des absences justifiées", async () => {
  const { htmlTableauxAbsences } = await import("../src/reports/tableau-absences.js");
  const html = htmlTableauxAbsences([{
    classe: "7ème A", unite: "heures", concernes: 2, effectif: 40,
    classement: [
      { nom: "ESSAI <Fatou>", classe: "7ème A", valeur: 750, heures: 750, joursNJ: 3, retards: 2, rang: 1, renvois: 1, sanctions: 2 },
      { nom: "ESSAI Gassim", classe: "7ème A", valeur: 120, heures: 120, joursNJ: 1, retards: 0, rang: 2 },
    ],
  }], { nom: "École d'essai", ville: "Conakry", couleur1: "#123456" }, { periodeLabel: "Mois de novembre 2026", annee: "2026-2027" });
  assert.match(html, /7ème A/);
  assert.match(html, /ESSAI &lt;Fatou&gt;/);
  assert.doesNotMatch(html, /<Fatou>/);
  assert.match(html, /12,5 h/);
  assert.match(html, /2 h/);
  assert.match(html, /12,5 h<small>3 j<\/small>/); // les jours sous les heures
  assert.match(html, /Renvois : 1 · Sanctions : 2/);
  assert.equal((html.match(/class="disc"/g) || []).length, 1); // rien sous un élève sans discipline
  assert.match(html, /Mois de novembre 2026/);
  assert.match(html, /absences\.?|Absences non justifiées/i);
  assert.equal((html.match(/class="colonne"/g) || []).length, 1);
});

test("affiche de section : la classe sous chaque nom, deux colonnes au-delà de dix élèves", async () => {
  const { htmlTableauxAbsences } = await import("../src/reports/tableau-absences.js");
  const classement = Array.from({ length: 12 }, (_, i) => ({ nom: `ESSAI ${i}`, classe: i % 2 ? "CM1" : "CM2", valeur: 12 - i, retards: 0, rang: i + 1 }));
  const html = htmlTableauxAbsences([{ unite: "jours", classement, concernes: 12, effectif: 300 }], {}, { portee: "Primaire" });
  assert.equal((html.match(/class="colonne"/g) || []).length, 2);
  assert.equal((html.match(/class="cl"/g) || []).length, 12);
  assert.match(html, /Primaire/);
});

test("rien à imprimer : pas de fenêtre ouverte", async () => {
  const { imprimerTableauxAbsences } = await import("../src/reports/tableau-absences.js");
  assert.equal(imprimerTableauxAbsences([{ classe: "CM1", classement: [] }]), false);
});

// ── Jours au secondaire, discipline de la période ──────────────────────────
test("secondaire : les heures ET le nombre de jours touchés ; au primaire, pas d'heures", () => {
  const [septA] = parClasse(COLLEGE, [
    cours("c1", "2026-11-02", "08:00", "10:00"), cours("c1", "2026-11-09", "08:00", "10:00"), cours("c1", "2026-11-16", "10:00", "12:00"),
    inc("c2", "2026-11-09"),
  ], { emplois: EDT, parCours: true });
  const c1 = septA.absents.find((l) => l.eleve._id === "c1");
  assert.equal(c1.heures, 360); // 6 h…
  assert.equal(c1.joursNJ, 3); // … sur 3 jours
  const c2 = septA.absents.find((l) => l.eleve._id === "c2");
  assert.deepEqual([c2.heures, c2.joursNJ], [240, 1]);
  const [cm1] = parClasse(PRIMAIRE, [inc("p1", "2026-11-02")]);
  assert.equal(cm1.absents[0].heures, null);
});

test("discipline : renvois (une fois chacun), sanctions, avertissements, autres, dans la période seulement", () => {
  const [cm1] = parClasse(PRIMAIRE, [
    inc("p1", "2026-11-02"),
    inc("p1", "2026-11-03", "Renvoi temporaire", "Non", { dateFin: "2026-11-05" }), // 3 jours, un renvoi
    inc("p1", "2026-10-30", "Renvoi temporaire", "Non", { dateFin: "2026-11-02" }), // commencé avant : compte
    inc("p1", "2026-11-10", "Sanction"), inc("p1", "2026-11-11", "Sanction"),
    inc("p1", "2026-11-12", "Avertissement"),
    inc("p1", "2026-10-20", "Avertissement"), // avant la période : ne compte pas
    inc("p1", "2026-11-13", "Exclusion"), // type d'avant, rangé dans « autres »
    inc("p2", "2026-11-12", "Avertissement"), // sans absence : pas sur l'affiche
  ]);
  const p1 = cm1.classement[0];
  assert.equal(p1.eleve._id, "p1");
  assert.deepEqual([p1.renvois, p1.sanctions, p1.avertissements, p1.autres], [2, 2, 1, 1]);
  assert.equal(p1.valeur, 4); // 2 nov. (absence + fin du 1er renvoi) + 3, 4, 5 nov.
  assert.deepEqual(cm1.classement.map((l) => l.eleve._id), ["p1"]);
});

// ── Encadré « Discipline » ─────────────────────────────────────────────────
test("encadré Discipline : les sanctionnés sans absence, et les absents hors des premiers ; les plus lourds d'abord", () => {
  const [cm1] = parClasse(PRIMAIRE, [
    inc("p1", "2026-11-02"), inc("p1", "2026-11-03"), inc("p1", "2026-11-10", "Sanction"), // au classement : pas dans l'encadré
    inc("p2", "2026-11-02"), inc("p2", "2026-11-12", "Avertissement"), // absente, mais hors des premiers (nombre = 1)
    inc("p3", "2026-11-11", "Sanction"), // jamais absent
    inc("p4", "2026-11-11", "Sanction"), // partie : jamais affichée
  ], { nombre: 1 });
  assert.deepEqual(cm1.classement.map((l) => l.eleve._id), ["p1"]);
  // p3 (sanction) avant p2 (avertissement) ; une seule place (nombre = 1).
  assert.deepEqual(cm1.discipline.map((l) => l.eleve._id), ["p3"]);
  assert.equal(cm1.disciplineTotal, 2);
  assert.deepEqual(parClasse(PRIMAIRE, [inc("p3", "2026-11-11", "Avertissement")])[0].discipline.map((l) => l.avertissements), [1]);
});

test("encadré Discipline de la section : hors du classement de la section", () => {
  const tableaux = parClasse(COLLEGE, [
    cours("c1", "2026-11-02", "08:00", "10:00"), inc("c1", "2026-11-03", "Sanction"),
    inc("c2", "2026-11-03", "Avertissement"),
    inc("c3", "2026-11-09", "Renvoi temporaire"), // renvoi un lundi : absent ET signalé
  ], { emplois: EDT, parCours: true });
  const section = tableauAbsencesSection(tableaux, { nombre: 1 });
  assert.deepEqual(section.classement.map((l) => l.eleve._id), ["c3"]); // 4 h de renvoi contre 2 h
  assert.deepEqual(section.discipline.map((l) => l.eleve._id), ["c1"]); // sanction avant avertissement, 1 place
  assert.equal(section.disciplineTotal, 2);
});

test("affiche : encadré Discipline sous le tableau, « + N autres », et affiche d'une classe sans absent mais signalée", async () => {
  const { htmlTableauxAbsences, imprimerTableauxAbsences } = await import("../src/reports/tableau-absences.js");
  const signale = (nom, extra) => ({ nom, classe: "7ème A", renvois: 0, sanctions: 0, avertissements: 0, autres: 0, ...extra });
  const html = htmlTableauxAbsences([{
    classe: "7ème A", unite: "heures", concernes: 0, effectif: 40, classement: [],
    discipline: [signale("ESSAI Hawa", { sanctions: 1 }), signale("ESSAI <Paul>", { avertissements: 2 })], disciplineTotal: 5,
  }], {}, {});
  assert.match(html, /class="encadre"/);
  assert.match(html, /Discipline : autres élèves signalés/);
  assert.match(html, /ESSAI Hawa<\/b> — <i>Sanctions : 1<\/i>/);
  assert.match(html, /ESSAI &lt;Paul&gt;/);
  assert.match(html, /\+ 3 autre\(s\) élève\(s\) signalé\(s\)/);
  assert.match(html, /Aucune absence non justifiée sur la période\./);
  // Rien à afficher du tout : pas d'affiche.
  assert.equal(imprimerTableauxAbsences([{ classe: "CM1", classement: [], discipline: [] }]), false);
  // Sans élève signalé, pas d'encadré.
  assert.doesNotMatch(htmlTableauxAbsences([{ classe: "CM1", unite: "jours", classement: [{ nom: "ESSAI", valeur: 1, joursNJ: 1, retards: 0, rang: 1 }] }]), /class="encadre"/);
});

// ── Photos des élèves ──────────────────────────────────────────────────────
test("affiche : la photo de chaque élève à côté du rang, les initiales de qui n'en a pas, l'encadré aussi", async () => {
  const { htmlTableauxAbsences } = await import("../src/reports/tableau-absences.js");
  const html = htmlTableauxAbsences([{
    classe: "CM1", unite: "jours", concernes: 2, effectif: 30,
    classement: [
      { nom: "ESSAI Aminata", initiales: "AE", photo: "https://exemple.test/photos/a.jpg?v=1&t=2", valeur: 4, joursNJ: 4, retards: 0, rang: 1 },
      { nom: "ESSAI Fatou", initiales: "FE", photo: "", valeur: 2, joursNJ: 2, retards: 1, rang: 2 },
    ],
    discipline: [{ nom: "ESSAI Hawa", initiales: "HE", photo: "https://exemple.test/photos/h.jpg", sanctions: 1 }], disciplineTotal: 1,
  }], {}, {});
  assert.match(html, /class="affiche[^"]* portraits"/);
  // Adresse échappée, chargée en CORS (COEP de l'application).
  assert.match(html, /<span class="ph"><span>AE<\/span><img crossOrigin="anonymous" src="https:\/\/exemple\.test\/photos\/a\.jpg\?v=1&amp;t=2" alt=""\/><\/span>/);
  assert.match(html, /<span class="ph"><span>FE<\/span><\/span>/); // pas de photo : les initiales
  assert.match(html, /<div class="fait"><span class="ph"><span>HE<\/span><img[^>]*h\.jpg/);
  assert.match(html, /\.ph img/); // photo qui ne se charge pas : retirée, les initiales réapparaissent
  // Personne n'a de photo : l'affiche reste celle d'avant.
  const sans = htmlTableauxAbsences([{ classe: "CM1", unite: "jours", classement: [{ nom: "ESSAI", initiales: "E", valeur: 1, joursNJ: 1, retards: 0, rang: 1 }] }]);
  assert.doesNotMatch(sans, /class="ph"/);
  assert.doesNotMatch(sans, /class="affiche[^"]*portraits/);
});

test("affiche avec photos : deux colonnes dès huit élèves (dix sans photo)", async () => {
  const { htmlTableauxAbsences } = await import("../src/reports/tableau-absences.js");
  const classement = (photo) => Array.from({ length: 8 }, (_, i) => ({ nom: `ESSAI ${i}`, initiales: "E", photo: i === 0 ? photo : "", valeur: 8 - i, retards: 0, rang: i + 1 }));
  const colonnes = (html) => (html.match(/class="colonne"/g) || []).length;
  assert.equal(colonnes(htmlTableauxAbsences([{ classe: "CM1", unite: "jours", classement: classement("https://exemple.test/p.jpg") }])), 2);
  assert.equal(colonnes(htmlTableauxAbsences([{ classe: "CM1", unite: "jours", classement: classement("") }])), 1);
});
