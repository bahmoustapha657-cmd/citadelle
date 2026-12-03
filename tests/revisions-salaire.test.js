import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSecondarySalaryRecord,
  getRevisionManuelle,
  getSalaryNet,
  mergeSalaryWithManualFields,
  pickBestSalaryFromGroup,
  splitTeachingEntriesByRevision,
  summarizeSalaryTotals,
} from "../src/salary-utils.js";
import { genererSalairesPourMois } from "../src/components/comptabilite/salary-actions/salary-generation.js";

// Les créneaux « 📝 Révision » de l'emploi du temps du secondaire étaient
// payés, mais fondus dans le « Montant » : la colonne « Révision » de l'état
// de salaire restait à 0. Ils vont maintenant dans cette colonne.
const MOIS = "Octobre";
const prof = { _id: "e1", prenom: "Awa", nom: "Sow", primeHoraire: 10000, statut: "Actif" };
const cours = [
  { enseignant: "Awa Sow", jour: "Lundi", classe: "7A", heureDebut: "08:00", heureFin: "10:00" },
  { enseignant: "Awa Sow", jour: "Mardi", classe: "7A", heureDebut: "08:00", heureFin: "10:00" },
];
const revision = { enseignant: "Awa Sow", jour: "Samedi", classe: "7A", heureDebut: "10:00", heureFin: "12:00", type: "revision", primeRevision: 15000 };
const emplois = [...cours, revision];
const fiche = (opts = {}) => buildSecondarySalaryRecord(prof, { mois: MOIS, emplois, ...opts });

test("révision : les créneaux de révision de l'EDT sortent dans la colonne Révision", () => {
  const f = fiche();
  // Cours seuls dans le volume horaire et le montant.
  assert.equal(f.vhHebdo, 4);
  assert.equal(f.vhPrevu, 16);
  assert.equal(f.montantBrut, 160000);
  assert.equal(f.primeHoraire, 10000);
  // 2 h × 15 000 × 4 semaines.
  assert.equal(f.revisionEdt, 120000);
  assert.match(f.observation, /Révisions : 2 h\/sem/);
  // Le total payé est celui d'avant (tout était dans le montant) : 280 000.
  assert.equal(getSalaryNet({ ...f, revision: f.revisionEdt }), 280000);
});

test("révision : sans prime de révision, le créneau est payé à la prime de l'enseignant", () => {
  const f = buildSecondarySalaryRecord(prof, { mois: MOIS, emplois: [...cours, { ...revision, primeRevision: null }] });
  assert.equal(f.revisionEdt, 80000);
  assert.equal(f.montantBrut, 160000);
});

test("révision : une heure « Absent » sur un créneau de révision se retire de la révision", () => {
  const absRevision = { enseignantNom: "Awa Sow", classe: "7A", heure: "10:00", statut: "Absent" };
  const absCours = { enseignantNom: "Awa Sow", classe: "7A", heure: "08:00", statut: "Absent" };
  const parts = splitTeachingEntriesByRevision([absRevision, absCours], emplois);
  assert.deepEqual(parts, { cours: [absCours], revision: [absRevision] });

  const f = fiche({ enseignements: [absRevision, absCours] });
  assert.equal(f.nonExecute, 2);
  assert.equal(f.montantBrut, 140000);
  assert.equal(f.revisionEdt, 90000);
});

test("révision : la 5ᵉ semaine d'un jour de révision va dans la révision", () => {
  const f = fiche({ jours5eme: ["Samedi"] });
  assert.equal(f.cinqSem, 0);
  assert.equal(f.montantBrut, 160000);
  assert.equal(f.revisionEdt, 150000);
});

test("révision : un enseignant qui n'a que des révisions", () => {
  const f = buildSecondarySalaryRecord(prof, { mois: MOIS, emplois: [revision] });
  assert.equal(f.vhHebdo, 0);
  assert.equal(f.montantBrut, 0);
  assert.equal(f.revisionEdt, 120000);
  assert.equal(getSalaryNet({ ...f, revision: f.revisionEdt }), 120000);
});

test("révision : 🔄 Actualiser garde l'ajout à la main et remplace la part de l'EDT", () => {
  const calcule = fiche();
  // Fiche d'avant le correctif : révision 0, tout dans le montant.
  assert.equal(mergeSalaryWithManualFields({ montantBrut: 280000, revision: 0 }, calcule).revision, 120000);
  // Fiche d'avant avec 10 000 saisis à la main : gardés en plus.
  assert.equal(mergeSalaryWithManualFields({ revision: 10000 }, calcule).revision, 130000);
  // Fiche récente : 120 000 de l'EDT + 30 000 à la main ; l'EDT passe à 60 000.
  const recente = { revision: 150000, revisionEdt: 120000 };
  assert.equal(getRevisionManuelle(recente), 30000);
  assert.equal(mergeSalaryWithManualFields(recente, { ...calcule, revisionEdt: 60000 }).revision, 90000);
  // Baisse à la main puis créneaux retirés de l'EDT : jamais négatif.
  assert.equal(mergeSalaryWithManualFields({ revision: 50000, revisionEdt: 120000 }, { ...calcule, revisionEdt: 0 }).revision, 0);
  // Pas de révision dans l'EDT, ni avant ni maintenant : la saisie reste telle quelle.
  assert.equal(mergeSalaryWithManualFields({ revision: -5000 }, { ...calcule, revisionEdt: 0 }).revision, -5000);
  // Primaire / personnel : pas de revisionEdt calculé, la révision reste.
  assert.equal(mergeSalaryWithManualFields({ revision: 25000 }, { section: "Primaire", montantForfait: 900000 }).revision, 25000);
});

test("révision : la part venue de l'EDT n'est pas une saisie manuelle pour le dédoublonnage", () => {
  const auto = { _id: "a", nom: "X", bon: 0, revision: 120000, revisionEdt: 120000, updatedAt: 100 };
  const recente = { _id: "b", nom: "X", bon: 0, revision: 0, updatedAt: 200 };
  assert.equal(pickBestSalaryFromGroup([auto, recente])?._id, "b");
  const saisie = { _id: "c", nom: "X", bon: 0, revision: 130000, revisionEdt: 120000, updatedAt: 50 };
  assert.equal(pickBestSalaryFromGroup([auto, recente, saisie])?._id, "c");
});

async function generer(salaires, opts = {}) {
  const base = [...salaires];
  await genererSalairesPourMois(MOIS, {
    salaires: base, ensCollege: [prof], ensLycee: [], ensPrimaire: [], personnel: [],
    emploisCollege: emplois, emploisLycee: [], engCollege: [], engLycee: [], primeDefaut: 0, annee: "2026-2027",
    ajS: async (r) => { const _id = `s${base.length + 1}`; base.push({ ...r, _id }); return { id: _id }; },
    modS: async (r) => { base.splice(base.findIndex((s) => s._id === r._id), 1, r); },
    supS: async () => {},
    ...opts,
  });
  return base;
}

test("révision : une fiche générée a sa révision, l'état de salaire la totalise", async () => {
  const [f] = await generer([]);
  assert.equal(f.revision, 120000);
  assert.equal(f.revisionEdt, 120000);
  assert.equal(f.montantBrut, 160000);
  assert.deepEqual(summarizeSalaryTotals([f]), { montant: 160000, bon: 0, retenue: 0, revision: 120000, net: 280000 });
});

test("révision : 🔄 Actualiser répartit une ancienne fiche sans changer le net", async () => {
  const ancienne = {
    _id: "s1", nom: "Awa Sow", section: "Secondaire", mois: MOIS,
    vhHebdo: 6, vhPrevu: 24, cinqSem: 0, nonExecute: 0, primeHoraire: 11667, montantBrut: 280000,
    bon: 20000, revision: 0, paramSnapshot: { primeDefaut: 0, jours5eme: [] },
  };
  const [f] = await generer([ancienne], { resync: true });
  assert.equal(f.montantBrut, 160000);
  assert.equal(f.revision, 120000);
  assert.equal(f.bon, 20000);
  assert.equal(getSalaryNet(f), getSalaryNet(ancienne));
});
