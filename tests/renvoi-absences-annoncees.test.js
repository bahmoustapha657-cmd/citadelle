// Renvoi temporaire (appel du professeur, renvoi de plusieurs jours par la
// Direction) et absences annoncées par les parents : appel, registre,
// alertes, bulletin, journal.
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  compterAppel, autresCoursDuJour, etatEleve, marquesAvecAnnonces, planAppel, situationDuJour,
} from "../src/components/portail-enseignant/appel-logic.js";
import { registreMensuel, registreMensuelHeures } from "../src/components/portail-enseignant/registre-mensuel.js";
import {
  assiduiteEleve, couvreDate, dateFinIncident, elevesEnAlerte, joursCouverts, joursDeClasseCouverts, renvoisEnCours,
} from "../src/absences-eleves.js";
import {
  annonceCouvre, annonceDeLigne, annoncesDuJour, erreurAnnonce, jourCourt, periodeAnnonce, trierAnnonces,
} from "../src/absences-annoncees.js";
import { categorieDe } from "../src/components/historique/historique-categories.js";
import { toRow, transformRow } from "../src/backend/collection-map.js";

const RENVOI = "Renvoi temporaire";
const LUNDI = "2026-11-02";
const MATHS = { heureDebut: "08:00", heureFin: "10:00", matiere: "Maths" };
const FRANCAIS = { heureDebut: "10:00", heureFin: "12:00", matiere: "Français" };
const EDT = [
  { classe: "10ème A", jour: "Lundi", heureDebut: "08:00", heureFin: "10:00", matiere: "Maths" },
  { classe: "10ème A", jour: "Lundi", heureDebut: "10:00", heureFin: "12:00", matiere: "Français" },
  { classe: "10ème A", jour: "Lundi", heureDebut: "15:00", heureFin: "16:00", matiere: "Anglais" },
  { classe: "10ème A", jour: "Mardi", heureDebut: "08:00", heureFin: "12:00", matiere: "Physique" },
];
const ELEVES = [
  { _id: "e1", nom: "ALPHA", prenom: "Un", classe: "10ème A" },
  { _id: "e2", nom: "BETA", prenom: "Deux", classe: "10ème A" },
  { _id: "e3", nom: "GAMMA", prenom: "Trois", classe: "10ème A" },
];
const inc = (id, eleveId, type, extra = {}) => ({
  _id: id, eleveId, type, date: LUNDI, justifie: "Non", motif: "", signaledByEnseignantId: "prof-maths", ...extra,
});
const auCours = (cours) => ({ heureDebut: cours.heureDebut, heureFin: cours.heureFin, matiere: cours.matiere });

// ── Appel ──────────────────────────────────────────────────────────────────

test("appel : « Renvoyé » crée un renvoi de ce cours, avec son motif", () => {
  const plan = planAppel({
    eleves: ELEVES, incidents: [], date: LUNDI, enseignantId: "prof-maths", seance: MATHS,
    marques: { e1: "renvoye", e2: "absent" }, motifs: { e1: "  bavardages  ", e2: "ignoré" },
  });
  assert.deepEqual(plan.creations, [
    { eleveId: "e1", eleveNom: "ALPHA Un", type: RENVOI, motif: "bavardages" },
    { eleveId: "e2", eleveNom: "BETA Deux", type: "Absence", motif: "" },
  ]);
  assert.deepEqual([plan.modifications, plan.suppressions], [[], []]);
});

test("appel : un absent devenu renvoyé garde son signalement ; renvoyé l'emporte sur absent", () => {
  const incidents = [inc("a1", "e1", "Absence", auCours(MATHS))];
  const plan = planAppel({
    eleves: ELEVES, incidents, date: LUNDI, enseignantId: "prof-maths", seance: MATHS,
    marques: { e1: "renvoye" }, motifs: { e1: "insolence" },
  });
  assert.equal(plan.modifications.length, 1);
  assert.equal(plan.modifications[0].incident._id, "a1");
  assert.equal(plan.modifications[0].type, RENVOI);
  assert.equal(plan.modifications[0].motif, "insolence");
  // Doublon du même cours : le renvoi l'emporte à l'affichage.
  const doublons = [...incidents, inc("r1", "e1", RENVOI, auCours(MATHS))];
  const situation = situationDuJour(doublons, LUNDI, "prof-maths", MATHS);
  assert.equal(etatEleve("e1", situation, {}), "renvoye");
  assert.deepEqual(compterAppel(ELEVES, situation, {}), { presents: 2, absents: 0, retards: 0, renvoyes: 1 });
});

test("appel : le renvoi d'un cours se voit aux autres cours sans les bloquer", () => {
  const incidents = [inc("r1", "e1", RENVOI, { ...auCours(MATHS), signaledByEnseignantNom: "Prof Maths" })];
  const situation = situationDuJour(incidents, LUNDI, "prof-fr", FRANCAIS);
  assert.equal(situation.has("e1"), false); // présent en Français par défaut
  assert.deepEqual(autresCoursDuJour(incidents, LUNDI, FRANCAIS).get("e1"), [
    { etat: "renvoye", quand: "08:00–10:00", matiere: "Maths", auteur: "Prof Maths" },
  ]);
});

test("appel : un renvoi de plusieurs jours par la Direction vaut pour tous les cours de ces jours", () => {
  const direction = inc("r1", "e1", RENVOI, { signaledByEnseignantId: "", signaledByEnseignantNom: "Direction", dateFin: "2026-11-04" });
  for (const jour of ["2026-11-02", "2026-11-03", "2026-11-04"]) {
    const situation = situationDuJour([direction], jour, "prof-fr", FRANCAIS);
    assert.equal(situation.get("e1")?.etat, "renvoye", jour);
    assert.equal(situation.get("e1").modifiable, false);
    // Le professeur ne peut pas le recocher présent.
    assert.equal(etatEleve("e1", situation, { e1: "present" }), "renvoye");
    assert.equal(planAppel({ eleves: ELEVES, incidents: [direction], date: jour, marques: { e1: "present" }, enseignantId: "prof-fr", seance: FRANCAIS }).suppressions.length, 0);
    assert.equal(autresCoursDuJour([direction], jour, FRANCAIS).has("e1"), false); // pas affiché deux fois
  }
  assert.equal(situationDuJour([direction], "2026-11-02", "prof-fr", FRANCAIS).get("e1").dateFin, "2026-11-04");
  assert.equal(situationDuJour([direction], "2026-11-04", "prof-fr", FRANCAIS).get("e1").dateFin, "");
  assert.equal(situationDuJour([direction], "2026-11-05", "prof-fr", FRANCAIS).has("e1"), false);
  assert.equal(situationDuJour([direction], "2026-11-01", "prof-fr", FRANCAIS).has("e1"), false);
});

test("appel : un élève annoncé absent par son parent est coché absent d'office, sans forcer la main", () => {
  const annonces = new Map([["e1", { statut: "en_attente" }], ["e2", { statut: "acceptee" }], ["e3", { statut: "acceptee" }]]);
  const situation = new Map([["e3", { etat: "retard" }]]);
  assert.deepEqual(marquesAvecAnnonces({}, annonces, situation), { e1: "absent", e2: "absent" });
  // L'enseignant l'a recoché présent : son choix reste.
  assert.deepEqual(marquesAvecAnnonces({ e1: "present" }, annonces, situation), { e1: "present", e2: "absent" });
  assert.deepEqual(marquesAvecAnnonces({ e1: "retard" }), { e1: "retard" });
});

// ── Registre ───────────────────────────────────────────────────────────────

test("registre par journée : E = renvoyé, compté non justifié, étalé sur ses jours de classe", () => {
  // Du vendredi 6 au lundi 9 novembre : le dimanche 8 n'est ni compté ni signalé.
  const incidents = [
    inc("r1", "e1", RENVOI, { date: "2026-11-06", dateFin: "2026-11-09" }),
    inc("a1", "e2", "Absence", { date: "2026-11-06" }),
    inc("r2", "e2", RENVOI, { date: "2026-11-06" }), // même jour : E l'emporte
    inc("r3", "e3", RENVOI, { date: "2026-10-30", dateFin: "2026-11-03" }), // à cheval sur octobre
  ];
  const r = registreMensuel({
    eleves: ELEVES, incidents, mois: "2026-11", joursOuvrables: ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"],
    aujourdhui: new Date(2026, 11, 2, 12),
  });
  const [alpha, beta, gamma] = r.lignes;
  assert.deepEqual(alpha.marques, { "2026-11-06": "E", "2026-11-07": "E", "2026-11-09": "E" });
  assert.deepEqual([alpha.absNJ, alpha.renvois, alpha.absJ], [3, 3, 0]);
  assert.equal(alpha.presences, 25 - 3);
  assert.deepEqual(beta.marques, { "2026-11-06": "E" });
  assert.deepEqual(gamma.marques, { "2026-11-02": "E", "2026-11-03": "E" });
  assert.equal(r.horsJours, 0);
});

test("registre en heures : le renvoi d'un cours et celui de plusieurs jours manquent des heures non justifiées", () => {
  const incidents = [
    inc("r1", "e1", RENVOI, { ...auCours(FRANCAIS), justifie: "Oui" }), // justifié ou non : un renvoi n'est pas excusé
    inc("r2", "e2", RENVOI, { dateFin: "2026-11-03" }), // lundi entier + mardi entier
  ];
  const r = registreMensuelHeures({
    eleves: ELEVES, incidents, mois: "2026-11", joursOuvrables: ["Lundi", "Mardi"],
    aujourdhui: new Date(2026, 10, 4, 12), creneaux: EDT,
  });
  const [alpha, beta] = r.lignes;
  assert.deepEqual(alpha.marques[LUNDI], { nj: 120, j: 0, r: 0 });
  assert.deepEqual(beta.marques[LUNDI], { nj: 300, j: 0, r: 0 });
  assert.deepEqual(beta.marques["2026-11-03"], { nj: 240, j: 0, r: 0 });
  assert.equal(beta.absNJ, 540);
});

// ── Alertes, bulletin, Discipline ──────────────────────────────────────────

test("dates d'un renvoi : fin incluse, date de fin incohérente ignorée, format JJ/MM/AAAA accepté", () => {
  const r = { type: RENVOI, date: "06/11/2026", dateFin: "2026-11-09" };
  assert.equal(dateFinIncident(r), "2026-11-09");
  assert.deepEqual(joursCouverts(r), ["2026-11-06", "2026-11-07", "2026-11-08", "2026-11-09"]);
  assert.deepEqual(joursDeClasseCouverts(r), ["2026-11-06", "2026-11-07", "2026-11-09"]);
  assert.equal(couvreDate(r, "2026-11-09"), true);
  assert.equal(couvreDate(r, "2026-11-10"), false);
  assert.deepEqual(joursCouverts({ type: RENVOI, date: "2026-11-06", dateFin: "2026-11-01" }), ["2026-11-06"]);
  assert.deepEqual(joursCouverts({ type: RENVOI, date: "2026-11-06", dateFin: "" }), ["2026-11-06"]);
  assert.equal(joursCouverts({ type: RENVOI, date: "2026-01-01", dateFin: "2027-12-31" }).length, 62); // garde
  assert.deepEqual(joursCouverts({ type: RENVOI, date: "" }), []);
});

test("alertes et bulletin : un renvoi compte une absence non justifiée par jour de classe", () => {
  const absences = [
    { eleveId: "e1", type: RENVOI, date: "2026-11-06", dateFin: "2026-11-09" }, // 3 jours de classe
    { eleveId: "e2", type: "Absence", justifie: "Non", date: "2026-11-06" },
    { eleveId: "e2", type: RENVOI, date: "2026-11-02", heureDebut: "08:00", heureFin: "10:00" },
  ];
  assert.deepEqual(elevesEnAlerte(ELEVES, absences, 3).map((e) => [e._id, e.nbAbs]), [["e1", 3]]);
  assert.deepEqual(elevesEnAlerte(ELEVES, absences, 2).map((e) => [e._id, e.nbAbs]), [["e1", 3], ["e2", 2]]);
  assert.deepEqual(assiduiteEleve(absences, "e1", "2026-2027"), { absJ: 0, absNJ: 3, retards: 0 });
  // Renvoi à cheval sur la fin de l'année scolaire (31 juillet) : la suite ne compte pas.
  const fin = [{ eleveId: "e1", type: RENVOI, date: "2027-07-30", dateFin: "2027-08-03" }];
  assert.deepEqual(assiduiteEleve(fin, "e1", "2026-2027"), { absJ: 0, absNJ: 2, retards: 0 });
  assert.deepEqual(assiduiteEleve(fin, "e1", "2027-2028"), { absJ: 0, absNJ: 2, retards: 0 }); // 2 et 3 août
});

test("Discipline : renvois en cours ou à venir, les plus proches d'abord", () => {
  const incidents = [
    { _id: "passe", type: RENVOI, date: "2026-11-02" },
    { _id: "long", type: RENVOI, date: "2026-11-03", dateFin: "2026-11-06" },
    { _id: "prochain", type: RENVOI, date: "2026-11-09" },
    { _id: "cours10", type: RENVOI, date: "2026-11-05", heureDebut: "10:00" },
    { _id: "cours08", type: RENVOI, date: "2026-11-05", heureDebut: "08:00" },
    { _id: "absence", type: "Absence", date: "2026-11-05" },
  ];
  assert.deepEqual(renvoisEnCours(incidents, "2026-11-05").map((r) => r._id), ["long", "cours08", "cours10", "prochain"]);
});

test("journal : renvois et absences annoncées rangés dans « Renvois et absences annoncées »", () => {
  assert.equal(categorieDe({ action: "Renvoi temporaire" }), "discipline");
  assert.equal(categorieDe({ action: "Absence annoncée par un parent" }), "discipline");
  assert.equal(categorieDe({ action: "Élève inscrit" }), "eleves");
});

test("absences : la date de fin d'un renvoi passe par date_fin", () => {
  const { row } = toRow("absences", { eleveId: "e1", type: RENVOI, date: "2026-11-06", dateFin: "2026-11-09" });
  assert.equal(row.date_fin, "2026-11-09");
  assert.equal(transformRow("absences", { id: "x", eleve_id: "e1", type: RENVOI, date: "2026-11-06", date_fin: "2026-11-09" }).dateFin, "2026-11-09");
  assert.equal(transformRow("absences", { id: "x", eleve_id: "e1", type: "Absence", date: "2026-11-06" }).dateFin, "");
});

// ── Absences annoncées par les parents ─────────────────────────────────────

const annonce = (id, eleveId, du, au, statut = "en_attente", creeLe = "2026-11-01T08:00:00Z") =>
  ({ _id: id, eleveId, du, au, statut, creeLe, motif: "maladie" });

test("annonce : saisie contrôlée comme sur le serveur", () => {
  const ok = { du: "2026-11-05", au: "2026-11-06", motif: "maladie" };
  const auj = "2026-11-05";
  assert.equal(erreurAnnonce(ok, auj), "");
  assert.equal(erreurAnnonce({ ...ok, au: "" }, auj), ""); // un seul jour
  assert.equal(erreurAnnonce({ ...ok, du: "" }, auj), "dates");
  assert.equal(erreurAnnonce({ ...ok, du: "05/11/2026" }, auj), "dates");
  assert.equal(erreurAnnonce({ ...ok, au: "2026-11-04" }, auj), "ordre");
  assert.equal(erreurAnnonce({ ...ok, au: "2026-12-06" }, auj), "tropLong"); // 31 jours au plus
  assert.equal(erreurAnnonce({ ...ok, au: "2026-12-05" }, auj), "");
  assert.equal(erreurAnnonce({ ...ok, du: "2026-10-21", au: "2026-10-21" }, auj), ""); // 15 jours en arrière
  assert.equal(erreurAnnonce({ ...ok, du: "2026-10-20", au: "2026-10-20" }, auj), "tropLoin");
  assert.equal(erreurAnnonce({ ...ok, du: "2027-01-04", au: "2027-01-04" }, auj), ""); // 60 jours en avance
  assert.equal(erreurAnnonce({ ...ok, du: "2027-01-05", au: "2027-01-05" }, auj), "tropLoin");
  assert.equal(erreurAnnonce({ ...ok, motif: "fete" }, auj), "motif");
});

test("annonce : ligne de la base, jours couverts, l'acceptée avant celle en attente", () => {
  const a = annonceDeLigne({ id: "x", eleve_id: "e1", section: "college", du: "2026-11-05", au: null, motif: "rdv", statut: "acceptee", parent_nom: "Parent", traite_par: "Direction" });
  assert.deepEqual([a._id, a.eleveId, a.du, a.au, a.motif, a.statut, a.parentNom, a.traitePar, a.precision], ["x", "e1", "2026-11-05", "2026-11-05", "rdv", "acceptee", "Parent", "Direction", ""]);
  assert.equal(annonceCouvre(a, "2026-11-05"), true);
  assert.equal(annonceCouvre(a, "2026-11-06"), false);
  const liste = [
    annonce("1", "e1", "2026-11-05", "2026-11-07"),
    annonce("2", "e1", "2026-11-06", "2026-11-06", "acceptee"),
    annonce("3", "e2", "2026-11-06", "2026-11-06", "refusee"),
    annonce("4", "e3", "2026-11-06", "2026-11-06", "annulee"),
  ];
  const jour = annoncesDuJour(liste, "2026-11-06");
  assert.deepEqual([...jour.keys()], ["e1"]);
  assert.equal(jour.get("e1")._id, "2");
  assert.equal(annoncesDuJour(liste, "2026-11-07").get("e1")._id, "1");
  assert.equal(annoncesDuJour(liste, "").size, 0);
});

test("annonce : en attente d'abord (les plus proches), puis les autres (les plus récentes)", () => {
  const liste = [
    annonce("traitee-ancienne", "e1", "2026-11-01", "2026-11-01", "acceptee"),
    annonce("attente-loin", "e1", "2026-11-20", "2026-11-20"),
    annonce("traitee-recente", "e2", "2026-11-10", "2026-11-10", "refusee"),
    annonce("attente-proche", "e2", "2026-11-06", "2026-11-06"),
  ];
  assert.deepEqual(trierAnnonces(liste).map((a) => a._id), ["attente-proche", "attente-loin", "traitee-recente", "traitee-ancienne"]);
});

test("annonce : période lisible « le 05/11 » ou « du 05/11 au 07/11 »", () => {
  const t = (cle, v) => `${cle}:${JSON.stringify(v)}`;
  assert.equal(jourCourt("2026-11-05"), "05/11");
  assert.equal(periodeAnnonce(t, { du: "2026-11-05", au: "2026-11-05" }), 'vieScolaire.periodeJour:{"jour":"05/11"}');
  assert.equal(periodeAnnonce(t, { du: "2026-11-05", au: "2026-11-07" }), 'vieScolaire.periodeDuAu:{"du":"05/11","au":"07/11"}');
});
