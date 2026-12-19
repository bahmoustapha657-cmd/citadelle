// Calendrier → bandeau défilant : destinataires, période d'affichage,
// échéances, formulaire, liste gardée sans réseau.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DES_MAINTENANT, JOURS_AVANT_DEFAUT, champsEvenement, destinatairesDe, dureeDefilement, erreurEvenement,
  evenementsDuBandeau, evenementsGardes, garderEvenements, jourIso, momentEvenement, oublierEvenementsGardes,
  periodeBandeau,
} from "../src/evenements-calendrier.js";
import { getEvParMois, getProchains } from "../src/components/calendrier/calendrier-data.js";
import { joursDeConge } from "../src/components/portail-enseignant/registre-mensuel.js";
import { transformRow, toRow } from "../src/backend/collection-map.js";

const COMPO = { _id: "c", titre: "Compositions", type: "exam", date: "2027-01-11", dateFin: "2027-01-15", joursAvant: 7 };
const NOEL = { _id: "n", titre: "Congés de Noël", type: "conge", date: "2026-12-23", dateFin: "2027-01-03", joursAvant: 15 };
const REUNION = { _id: "r", titre: "Réunion", type: "reunion", date: "2026-12-20", joursAvant: DES_MAINTENANT };

const stockage = () => {
  const m = new Map();
  return {
    get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
  };
};

test("période du bandeau : N jours avant le début, jusqu'au dernier jour inclus", () => {
  assert.deepEqual(periodeBandeau(COMPO), { du: "2027-01-04", au: "2027-01-15", desMaintenant: false });
  assert.equal(periodeBandeau(REUNION).desMaintenant, true);
  assert.equal(periodeBandeau({ titre: "Sans date" }), null);
  // Réglage absent ou illisible : la durée par défaut.
  assert.equal(JOURS_AVANT_DEFAUT, 15);
  assert.equal(periodeBandeau({ date: "2027-01-20" }).du, "2027-01-05");
  assert.equal(periodeBandeau({ date: "2027-01-20", joursAvant: "x" }).du, "2027-01-05");
  assert.equal(periodeBandeau({ date: "2027-01-20", joursAvant: 0 }).du, "2027-01-20");
});

test("bandeau : seulement les événements en période d'affichage, le plus proche d'abord", () => {
  const titres = (jour) => evenementsDuBandeau([COMPO, NOEL, REUNION], jour).map((e) => e._id);
  assert.deepEqual(titres("2026-12-07"), ["r"]);
  assert.deepEqual(titres("2026-12-19"), ["r", "n"]);
  assert.deepEqual(titres("2026-12-21"), ["n"]);
  assert.deepEqual(titres("2027-01-03"), ["n"]);
  assert.deepEqual(titres("2027-01-04"), ["c"]);
  assert.deepEqual(titres("2027-01-15"), ["c"]);
  assert.deepEqual(titres("2027-01-16"), []);
  assert.deepEqual(evenementsDuBandeau([{ date: "2027-01-01" }, null], "2027-01-01"), []);
});

test("échéance : dans N jours, demain, en cours, dernier jour, terminé", () => {
  assert.deepEqual(momentEvenement(NOEL, "2026-12-19"), { cle: "dansJours", count: 4 });
  assert.deepEqual(momentEvenement(NOEL, "2026-12-22"), { cle: "demain" });
  assert.deepEqual(momentEvenement(NOEL, "2026-12-23"), { cle: "enCours" });
  assert.deepEqual(momentEvenement(NOEL, "2027-01-03"), { cle: "dernierJour" });
  assert.deepEqual(momentEvenement(NOEL, "2027-01-04"), { cle: "passe" });
  assert.deepEqual(momentEvenement(REUNION, "2026-12-20"), { cle: "aujourdhui" });
});

test("destinataires : choix enregistrés ; ancien événement = personnel seulement", () => {
  assert.deepEqual(destinatairesDe({}), ["personnel"]);
  assert.deepEqual(destinatairesDe({ destinataires: ["parents", "enseignants", "inconnu"] }), ["enseignants", "parents"]);
  assert.deepEqual(destinatairesDe({ destinataires: [] }), []);
});

test("formulaire : titre et date requis, fin après début, champs enregistrés", () => {
  assert.equal(erreurEvenement({ titre: " ", date: "2027-01-11" }), "requis");
  assert.equal(erreurEvenement({ titre: "Compo" }), "requis");
  assert.equal(erreurEvenement({ titre: "Compo", date: "2027-01-11", dateFin: "2027-01-10" }), "ordre");
  assert.equal(erreurEvenement({ titre: "Compo", date: "2027-01-11", dateFin: "" }), "");
  const champs = champsEvenement({ titre: " Compo ", date: "2027-01-11", niveau: "Collège", destinataires: ["parents"], joursAvant: 3 });
  assert.deepEqual(champs, {
    titre: "Compo", type: "evenement", niveau: "Collège", date: "2027-01-11", dateFin: "", description: "",
    destinataires: ["parents"], joursAvant: 3,
  });
  // Aller-retour par la table : tout vit dans `extra`.
  const { row } = toRow("evenements", champs);
  assert.deepEqual(transformRow("evenements", { id: "x", ...row }), { _id: "x", ...champs });
});

test("ancienne date JJ/MM/AAAA : l'événement apparaît, et le formulaire la remet au bon format", () => {
  // Le formulaire proposait « 19/12/2026 » : le champ date restait vide, et
  // l'événement enregistré n'apparaissait dans aucun mois.
  const ancien = { _id: "a", titre: "Fête", date: "19/12/2026" };
  assert.deepEqual(getEvParMois([ancien]).map((m) => m.mois), ["Décembre"]);
  assert.equal(champsEvenement(ancien).date, "2026-12-19");
  assert.match(jourIso(new Date(2026, 11, 9)), /^2026-12-09$/);
});

test("prochains événements : justes aussi en fin de mois, ceux en cours compris", () => {
  // Comparée à « 21/12/2026 », toute date de 2026 passait pour passée.
  const ids = (jour) => getProchains([COMPO, NOEL, REUNION], jour).map((e) => e._id);
  assert.deepEqual(ids("2026-12-21"), ["n", "c"]);
  assert.deepEqual(ids("2026-12-31"), ["n", "c"]);
  assert.deepEqual(ids("2027-02-01"), []);
});

test("le niveau garde le libellé lu par les registres d'appel", () => {
  const conge = champsEvenement({ ...NOEL, dateFin: "2026-12-24", niveau: "Collège" });
  assert.deepEqual([...joursDeConge([conge], "Collège")], ["2026-12-23", "2026-12-24"]);
  assert.equal(joursDeConge([conge], "Primaire").size, 0);
});

test("liste gardée sur l'appareil : par compte, oubliée à la déconnexion", () => {
  const s = stockage();
  garderEvenements("u1", [COMPO], { stockage: s });
  assert.deepEqual(evenementsGardes("u1", { stockage: s }), [COMPO]);
  assert.deepEqual(evenementsGardes("u2", { stockage: s }), []);
  s.setItem("LC_calendrier_u3", "{abîmé");
  assert.deepEqual(evenementsGardes("u3", { stockage: s }), []);
  s.setItem("LC_lang", "fr");
  oublierEvenementsGardes({ stockage: s });
  assert.deepEqual(evenementsGardes("u1", { stockage: s }), []);
  assert.equal(s.getItem("LC_lang"), "fr");
  assert.match(readFileSync("src/backend/auth-supabase.js", "utf8"), /oublierEvenementsGardes\(\);/);
});

test("défilement : durée proportionnelle à la longueur, jamais trop rapide", () => {
  assert.equal(dureeDefilement(0), 10);
  assert.equal(dureeDefilement(3000), 40);
});

test("le bandeau est dans les trois espaces", () => {
  for (const f of ["app/AppShell.jsx", "PortailEnseignant.jsx", "PortailParent.jsx"]) {
    assert.match(readFileSync(`src/components/${f}`, "utf8"), /<BandeauCalendrier \/>/, f);
  }
});
