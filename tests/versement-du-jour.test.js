import assert from "node:assert/strict";
import test from "node:test";
import { versementDuJour, versementPourRecu } from "../src/components/comptabilite/versement-du-jour.js";

// 15 décembre 2026, 10 h (heure locale) : « aujourd'hui » des tests.
const maintenant = new Date(2026, 11, 15, 10, 0, 0);
let n = 0;
const ligne = (champs) => ({
  _id: `l${(n += 1)}`, annee: "2026-2027", eleveId: "e1", type: "mensualite", statut: "encaisse",
  date: "2026-12-15", createdAt: n, ...champs,
});

test("additionne les encaissements du jour de l'élève, et eux seuls", () => {
  const lignes = [
    ligne({ mois: "Novembre", libelle: "Novembre (solde)", montant: 50000 }),
    ligne({ type: "inscription", mois: "inscription", libelle: "Inscription", montant: 200000 }),
    // Hier, un autre élève : ignorés.
    ligne({ mois: "Octobre", libelle: "Octobre", montant: 150000, date: "2026-12-14" }),
    ligne({ eleveId: "e2", mois: "Octobre", libelle: "Octobre", montant: 150000 }),
    // Ancienne forme de date (JJ/MM/AAAA) : reconnue.
    ligne({ type: "frais", mois: "uniforme", libelle: "Uniforme", montant: 75000, date: "15/12/2026" }),
  ];
  assert.deepEqual(versementDuJour(lignes, "e1", maintenant), {
    date: "15/12/2026",
    total: 325000,
    lignes: [
      { libelle: "Novembre (solde)", montant: 50000 },
      { libelle: "Inscription", montant: 200000 },
      { libelle: "Uniforme", montant: 75000 },
    ],
  });
});

test("rien payé aujourd'hui : null", () => {
  assert.equal(versementDuJour([ligne({ mois: "Octobre", libelle: "Octobre", montant: 1, date: "2026-12-01" })], "e1", maintenant), null);
  assert.equal(versementDuJour([], "e1", maintenant), null);
  assert.equal(versementDuJour([ligne({ montant: 1 })], "", maintenant), null);
});

test("une saisie corrigée (erreur de saisie) ne compte pas", () => {
  const lignes = [
    ligne({ mois: "Décembre", libelle: "Décembre", montant: 150000 }),
    ligne({ mois: "Décembre", libelle: "Décembre", montant: 150000, statut: "annule", motif: "erreur_saisie" }),
    ligne({ mois: "Janvier", libelle: "Janvier", montant: 150000 }),
  ];
  assert.deepEqual(versementDuJour(lignes, "e1", maintenant).lignes, [{ libelle: "Janvier", montant: 150000 }]);
});

test("corriger aujourd'hui une saisie d'hier puis encaisser pour de vrai : le vrai paiement compte", () => {
  const lignes = [
    ligne({ mois: "Décembre", libelle: "Décembre", montant: 150000, date: "2026-12-14" }),
    ligne({ mois: "Décembre", libelle: "Décembre", montant: 150000, statut: "annule", motif: "erreur_saisie" }),
    ligne({ mois: "Décembre", libelle: "Décembre", montant: 150000 }),
  ];
  assert.equal(versementDuJour(lignes, "e1", maintenant).total, 150000);
});

test("un remboursement du jour retire son montant du même mois", () => {
  const lignes = [
    ligne({ mois: "Décembre", libelle: "Décembre", montant: 150000 }),
    ligne({ mois: "Janvier", libelle: "Janvier (acompte)", montant: 50000 }),
    ligne({ mois: "Décembre", libelle: "Décembre", montant: 150000, statut: "annule", motif: "remboursement" }),
  ];
  assert.deepEqual(versementDuJour(lignes, "e1", maintenant), {
    date: "15/12/2026", total: 50000, lignes: [{ libelle: "Janvier (acompte)", montant: 50000 }],
  });
});

test("une ligne à la fois au journal et en attente sur l'appareil ne compte qu'une fois", () => {
  const l = ligne({ mois: "Décembre", libelle: "Décembre", montant: 150000 });
  assert.equal(versementDuJour([l, { ...l }], "e1", maintenant).total, 150000);
});

test("reçu de l'encaissement : le journal du jour, plus ce versement s'il n'y est pas encore", () => {
  const duJour = { date: "15/12/2026", total: 200000, lignes: [{ libelle: "Inscription", montant: 200000 }] };
  const ceVersement = { date: "15/12/2026", total: 150000, lignes: [{ libelle: "Octobre", montant: 150000 }] };
  // Journal en retard : les deux paiements du jour figurent.
  assert.deepEqual(versementPourRecu(duJour, ceVersement), {
    date: "15/12/2026", total: 350000,
    lignes: [{ libelle: "Inscription", montant: 200000 }, { libelle: "Octobre", montant: 150000 }],
  });
  // Journal à jour : pas de doublon.
  const aJour = { ...duJour, total: 350000, lignes: [...duJour.lignes, ...ceVersement.lignes] };
  assert.deepEqual(versementPourRecu(aJour, ceVersement), aJour);
  // Pas de journal : le versement seul.
  assert.equal(versementPourRecu(null, ceVersement), ceVersement);
  assert.equal(versementPourRecu(null, null), null);
});
