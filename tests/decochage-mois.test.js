import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { erreurSaisieSansVerrou, motifsDecochageMois } from "../src/components/comptabilite/decochage-mois.js";

// Décocher un mois payé : autorisation de la Direction partout (canEdit),
// sauf La Citadelle, qui corrige elle-même une ERREUR DE SAISIE.
const AUTRE_ECOLE = "groupe-scolaire-du-baobab"; // école fictive

test("règle : autorisation de la Direction → les deux motifs, dans toute école", () => {
  for (const schoolId of ["citadelle", AUTRE_ECOLE]) {
    assert.deepEqual(motifsDecochageMois({ canCreate: true, canEdit: true, schoolId }), ["erreur_saisie", "remboursement"]);
  }
});

test("règle : sans autorisation, La Citadelle garde l'erreur de saisie, et elle seule", () => {
  assert.equal(erreurSaisieSansVerrou("citadelle"), true);
  assert.equal(erreurSaisieSansVerrou(AUTRE_ECOLE), false);
  assert.deepEqual(motifsDecochageMois({ canCreate: true, canEdit: false, schoolId: "citadelle" }), ["erreur_saisie"]);
  assert.deepEqual(motifsDecochageMois({ canCreate: true, canEdit: false, schoolId: AUTRE_ECOLE }), []);
  assert.deepEqual(motifsDecochageMois({ canCreate: true, canEdit: false, schoolId: undefined }), []);
});

test("règle : lecture seule ou année archivée → rien, même à La Citadelle", () => {
  assert.deepEqual(motifsDecochageMois({ canCreate: false, canEdit: false, schoolId: "citadelle" }), []);
  assert.deepEqual(motifsDecochageMois({ canCreate: false, canEdit: true, schoolId: AUTRE_ECOLE }), []);
});

// ── toggleMens : la fenêtre du motif est simulée ─────────────────────────
const ignore = typeof mock.module !== "function"
  && "mocks de modules absents : lancer avec --experimental-test-module-mocks";
const url = (chemin) => new URL(chemin, import.meta.url).href;
const etat = { demandes: [], reponse: null };
let toggleMens;

before(async () => {
  if (ignore) return;
  mock.module(url("../src/components/comptabilite/motif-annulation.jsx"), {
    namedExports: {
      demanderMotifAnnulation: async (opts) => { etat.demandes.push(opts); return etat.reponse; },
    },
  });
  mock.module(url("../src/backend/notify-supabase.js"), { namedExports: { notifierParents: () => {} } });
  ({ toggleMens } = await import("../src/components/comptabilite/payment-actions.js"));
});

// Élève fictif dont Octobre est payé (100 000).
const decocherOctobre = async ({ canEdit, motifsDecochage, reponse }) => {
  etat.demandes = [];
  etat.reponse = reponse;
  const ecrit = { fiche: null, journal: [], toasts: [], actions: [] };
  await toggleMens("e1", "Octobre", { Octobre: "Payé" }, { Octobre: "05/10/2026" }, "ESSAI Aminata", {
    readOnly: false, canCreate: true, canEdit,
    toast: (msg, type) => ecrit.toasts.push(type),
    modEleves: async (_id, champs) => { ecrit.fiche = champs; },
    envoyerPush: () => {},
    logAction: (action) => ecrit.actions.push(action),
    montantMois: 100000,
    mensMontantsActuels: { Octobre: 100000 },
    ajPaiement: async (ligne) => { ecrit.journal.push(ligne); },
    annee: "2026-2027", auteur: "Comptable",
    eleve: { _id: "e1", nom: "ESSAI", prenom: "Aminata", classe: "7ème A" },
    ...(motifsDecochage ? { motifsDecochage } : {}),
  });
  return ecrit;
};

test("autre école sans autorisation : refusé, la fenêtre ne s'ouvre même pas", { skip: ignore }, async () => {
  const r = await decocherOctobre({ canEdit: false, motifsDecochage: [], reponse: { motif: "erreur_saisie", explication: "x" } });
  assert.equal(etat.demandes.length, 0);
  assert.deepEqual(r.toasts, ["warning"]);
  assert.equal(r.fiche, null);
  assert.equal(r.journal.length, 0);
});

test("La Citadelle sans autorisation : erreur de saisie seule proposée, le mois se décoche", { skip: ignore }, async () => {
  const r = await decocherOctobre({
    canEdit: false, motifsDecochage: ["erreur_saisie"], reponse: { motif: "erreur_saisie", explication: "mauvaise ligne" },
  });
  assert.deepEqual(etat.demandes[0].motifs, ["erreur_saisie"]);
  assert.equal(r.fiche.mens.Octobre, "Impayé");
  assert.equal("Octobre" in r.fiche.mensMontants, false);
  assert.equal(r.journal.length, 1);
  assert.equal(r.journal[0].statut, "annule");
  assert.equal(r.journal[0].motif, "erreur_saisie");
  assert.equal(r.journal[0].explication, "mauvaise ligne");
  assert.deepEqual(r.actions, ["Erreur de saisie corrigée"]);
});

test("La Citadelle sans autorisation : un remboursement n'est pas écrit", { skip: ignore }, async () => {
  const r = await decocherOctobre({
    canEdit: false, motifsDecochage: ["erreur_saisie"], reponse: { motif: "remboursement", explication: "rendu" },
  });
  assert.equal(r.fiche, null);
  assert.equal(r.journal.length, 0);
});

test("autorisation de la Direction : les deux motifs, comme avant", { skip: ignore }, async () => {
  const r = await decocherOctobre({ canEdit: true, reponse: { motif: "remboursement", explication: "rendu au parent" } });
  assert.deepEqual(etat.demandes[0].motifs, ["erreur_saisie", "remboursement"]);
  assert.equal(r.fiche.mens.Octobre, "Impayé");
  assert.equal(r.journal[0].motif, "remboursement");
});
