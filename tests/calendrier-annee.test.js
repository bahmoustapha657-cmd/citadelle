// Calendrier de l'année : dates officielles proposées, dates de l'école
// reprises, contrôles, et ce que l'enregistrement change en base.
import test from "node:test";
import assert from "node:assert/strict";
import {
  calendrierSaisi, ecrituresDeLAnnee, erreurCalendrier, ligneComptee, lignesApresEcriture, lignesDeLAnnee, nouvelleLigne,
} from "../src/calendrier-annee.js";
import { anneeScolaireDeDate } from "../src/constants.js";
import { evenementsDuBandeau } from "../src/evenements-calendrier.js";
import { getProchains, typesPour } from "../src/components/calendrier/calendrier-data.js";
import { joursDeConge } from "../src/components/portail-enseignant/registre-mensuel.js";
import officiels from "../src/calendriers-officiels.json";

const TOUTES = ["prescolaire", "primaire", "college", "lycee"];
const ANNEE = "2026-2027";
const ouvrir = (evenements = [], sections = TOUTES, annee = ANNEE) => lignesDeLAnnee({ evenements, annee, sections });
// Une base en mémoire : applique les écritures comme l'écran.
function appliquer(base, ecritures, { refuser = () => false } = {}) {
  const faites = new Map();
  for (const e of ecritures) {
    if (refuser(e)) continue;
    const id = e.id || `ev${base.size + 1}-${Math.random()}`;
    if (e.op === "supprimer") base.delete(id);
    else base.set(id, { _id: id, ...e.champs });
    faites.set(e, id);
  }
  return faites;
}
const enregistrer = (lignes, retirees = [], sections = TOUTES) => {
  const base = new Map();
  appliquer(base, ecrituresDeLAnnee(lignes, retirees, sections));
  return base;
};

test("calendrier officiel : dates dans leur année, sections et types connus", () => {
  for (const [annee, lignes] of Object.entries(officiels)) {
    for (const l of lignes) {
      assert.equal(anneeScolaireDeDate(l.date), annee, l.titre);
      assert.ok(!l.dateFin || l.dateFin > l.date, l.titre);
      assert.ok(["rentree", "fin", "conge", "exam"].includes(l.type), l.titre);
      assert.ok((l.sections || []).every((s) => TOUTES.includes(s)), l.titre);
    }
  }
});

test("première ouverture : le calendrier officiel des sections ouvertes, par date", () => {
  const lignes = ouvrir();
  assert.equal(lignes.length, 18);
  assert.equal(lignes[0].titre, "Rentrée des classes");
  assert.deepEqual(lignes.map((l) => l.date), lignes.map((l) => l.date).toSorted());
  assert.equal(erreurCalendrier(lignes, ANNEE, TOUTES), null);
  // Une école primaire ne voit ni composition semestrielle ni activités de maternelle.
  const primaire = ouvrir([], ["primaire"]);
  assert.ok(primaire.every((l) => l.sections.length === 1 && l.sections[0] === "primaire"));
  assert.ok(!primaire.some((l) => /semestrielle|culturelles/.test(l.titre)));
  assert.equal(erreurCalendrier(primaire, ANNEE, ["primaire"]), null);
});

test("enregistrer : un événement par niveau, « Tous » pour toute l'école, la rentrée et la fin en dernier", () => {
  const ecritures = ecrituresDeLAnnee(ouvrir(), [], TOUTES);
  assert.ok(ecritures.every((e) => e.op === "ajouter"));
  assert.deepEqual(ecritures.slice(-5).map((e) => e.champs.type), ["rentree", "fin", "fin", "fin", "fin"]);
  const semestre = ecritures.filter((e) => e.champs.titre === "Composition semestrielle").map((e) => e.champs);
  assert.deepEqual(semestre.map((c) => c.niveau), ["Collège", "Lycée"]);
  assert.deepEqual(semestre[0], {
    titre: "Composition semestrielle", type: "exam", niveau: "Collège", date: "2027-01-18", dateFin: "2027-01-30", description: "",
    destinataires: ["personnel", "enseignants", "parents"], joursAvant: 15,
  });
  assert.equal(ecritures.find((e) => e.champs.type === "rentree").champs.niveau, "Tous");
  // École d'une seule section : « Tous », comme un événement saisi à la main.
  assert.ok(ecrituresDeLAnnee(ouvrir([], ["primaire"]), [], ["primaire"]).every((e) => e.champs.niveau === "Tous"));
  // Les registres d'appel retirent bien ces congés.
  const noel = joursDeConge([...enregistrer(ouvrir()).values()], "Lycée");
  assert.ok(noel.has("2026-12-25") && noel.has("2027-01-02") && !noel.has("2027-01-04"));
});

test("rouvrir : les mêmes lignes, et rien à écrire si rien n'a changé", () => {
  const base = enregistrer(ouvrir());
  const evenements = [...base.values()];
  assert.equal(calendrierSaisi(evenements, ANNEE), true);
  assert.equal(calendrierSaisi(evenements, "2027-2028"), false);
  const lignes = ouvrir(evenements);
  const resume = (l) => [l.titre, l.date, l.dateFin, l.sections.join()];
  assert.deepEqual(lignes.map(resume).sort(), ouvrir().map(resume).sort());
  assert.deepEqual(ecrituresDeLAnnee(lignes, [], TOUTES), []);
});

test("corriger, changer les niveaux, retirer : seulement ce qui change", () => {
  const base = enregistrer(ouvrir());
  let lignes = ouvrir([...base.values()]);
  const trouver = (titre) => lignes.find((l) => l.titre === titre);
  const tabaski = trouver("Tabaski");
  const semestre = trouver("Composition semestrielle");
  const nationaux = trouver("Examens nationaux");
  lignes = lignes.filter((l) => l !== nationaux).map((l) => {
    if (l === tabaski) return { ...l, date: "2027-05-16" };
    if (l === semestre) return { ...l, sections: ["college"] };
    return l;
  });
  const ecritures = ecrituresDeLAnnee(lignes, [nationaux], TOUTES);
  assert.deepEqual(ecritures.map((e) => `${e.op} ${e.champs?.titre || ""}`.trim()).sort(), [
    "modifier Composition semestrielle", "modifier Tabaski", "supprimer", "supprimer", "supprimer", "supprimer",
  ]);
  appliquer(base, ecritures);
  const apres = [...base.values()];
  assert.equal(apres.find((e) => e.titre === "Tabaski").date, "2027-05-16");
  assert.deepEqual(apres.filter((e) => e.titre === "Composition semestrielle").map((e) => e.niveau), ["Collège"]);
  assert.ok(!apres.some((e) => e.titre === "Examens nationaux"));
});

test("de « toute l'école » à deux niveaux : l'événement est repris, l'autre créé", () => {
  const base = enregistrer(ouvrir());
  const lignes = ouvrir([...base.values()]);
  const ligne = lignes.find((l) => l.titre === "Fête du Travail");
  const ecritures = ecrituresDeLAnnee([{ ...ligne, sections: ["college", "lycee"] }], [], TOUTES);
  assert.deepEqual(ecritures.map((e) => [e.op, e.niveau, !!e.id]), [["modifier", "Collège", true], ["ajouter", "Lycée", false]]);
});

test("dates déjà saisies à la main : elles passent devant l'officiel, sans doublon", () => {
  const noel = { _id: "n", titre: "CONGE DE DECEMBRE", type: "conge", niveau: "Tous", date: "2026-12-25", dateFin: "2027-01-03" };
  const compo = { _id: "c", titre: "Compo collège", type: "exam", niveau: "Collège", date: "2027-01-20", dateFin: "2027-01-25" };
  const reunion = { _id: "r", titre: "Réunion", type: "reunion", niveau: "Tous", date: "2027-01-20" };
  const lignes = ouvrir([noel, compo, reunion]);
  assert.deepEqual(lignes.filter((l) => l.type === "conge" && l.date <= "2027-01-03").map((l) => l.titre), ["CONGE DE DECEMBRE"]);
  assert.deepEqual(lignes.find((l) => l.titre === "Composition semestrielle").sections, ["lycee"]);
  assert.ok(!lignes.some((l) => l.titre === "Réunion"));
  // Rien n'est réécrit pour les deux dates de l'école.
  assert.ok(!ecrituresDeLAnnee(lignes, [], TOUTES).some((e) => e.id));
});

test("année sans calendrier officiel : les mêmes lignes, sans aucune date inventée", () => {
  const lignes = ouvrir([], TOUTES, "2027-2028");
  assert.equal(lignes.length, 18);
  assert.ok(lignes.every((l) => !l.date && !l.dateFin && !ligneComptee(l)));
  assert.equal(erreurCalendrier(lignes, "2027-2028", TOUTES).cle, "rentree");
  const datees = lignes.map((l) => (l.type === "rentree" ? { ...l, date: "2027-10-04" } : l.type === "fin" ? { ...l, date: "2028-06-30" } : l));
  assert.equal(erreurCalendrier(datees, "2027-2028", TOUTES), null);
  // Les lignes restées sans date ne sont pas enregistrées.
  assert.ok(ecrituresDeLAnnee(datees, [], TOUTES).every((e) => ["rentree", "fin"].includes(e.champs.type)));
});

test("contrôles avant d'enregistrer", () => {
  const cle = (lignes) => erreurCalendrier(lignes, ANNEE, TOUTES)?.cle;
  const avec = (titre, champs) => ouvrir().map((l) => (l.titre === titre ? { ...l, ...champs } : l));
  assert.equal(cle([...ouvrir(), nouvelleLigne("conge", { date: "2027-02-01", sections: TOUTES })]), "sansNom");
  assert.equal(cle([...ouvrir(), nouvelleLigne("conge")]), undefined);
  assert.equal(cle(avec("Tabaski", { dateFin: "2027-05-01" })), "ordre");
  assert.equal(cle(avec("Tabaski", { date: "2026-05-17" })), "horsAnnee");
  assert.equal(cle(avec("Tabaski", { sections: [] })), "sansNiveau");
  assert.equal(cle(avec("Tabaski", { date: "", evs: [{ _id: "x", niveau: "Tous" }] })), "sansDate");
  assert.equal(cle(ouvrir().filter((l) => l.type !== "rentree")), "rentree");
  assert.deepEqual(erreurCalendrier(ouvrir().filter((l) => l.date !== "2027-05-31" || l.type !== "fin"), ANNEE, TOUTES), { cle: "fin", sections: ["prescolaire"] });
  assert.equal(cle(avec("Rentrée des classes", { date: "2027-06-15" })), "finAvantRentree");
});

test("coupure pendant l'enregistrement : le second essai n'écrit que le reste", () => {
  const base = new Map();
  const lignes = ouvrir();
  const ecritures = ecrituresDeLAnnee(lignes, [], TOUTES);
  const faites = appliquer(base, ecritures.filter((e) => !e.borne), { refuser: (e) => e.champs.titre === "Tabaski" || e.niveau === "Lycée" });
  const suite = lignesApresEcriture(lignes, [], ecritures, faites);
  appliquer(base, ecrituresDeLAnnee(suite.lignes, suite.retirees, TOUTES));
  const resume = (b) => [...b.values()].map((e) => `${e.titre}|${e.niveau}|${e.date}`).sort();
  assert.deepEqual(resume(base), resume(enregistrer(ouvrir())));
  // Écran fermé après la coupure : la rentrée manque, l'officiel complète encore.
  const partiel = new Map();
  appliquer(partiel, ecritures.filter((e) => !e.borne).slice(0, 3));
  assert.equal(ouvrir([...partiel.values()]).filter((l) => l.titre === "Tabaski").length, 1);
});

test("à l'écran, une composition de deux niveaux ne défile qu'une fois", () => {
  const evenements = [...enregistrer(ouvrir()).values()];
  const [compo, ...reste] = evenementsDuBandeau(evenements, "2027-01-10");
  assert.equal(reste.length, 0);
  assert.deepEqual(compo.niveau, ["Collège", "Lycée"]);
  assert.deepEqual(getProchains(evenements, "2027-01-10").map((e) => e.titre).slice(0, 2), ["Composition semestrielle", "Laylat al-Qadr"]);
});

test("rentrée et fin des cours : pas proposées pour un événement isolé, gardées si on le modifie", () => {
  assert.ok(!typesPour("exam").some((x) => ["rentree", "fin"].includes(x.id)));
  assert.equal(typesPour("rentree")[0].id, "rentree");
});
