import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { collecterMouvements, totauxMouvements } from "../src/components/comptabilite/caisse/caisse-utils.js";
import { encaissementsEnTrop, montantFiche, totalEnTrop } from "../src/components/comptabilite/encaissements-doubles.js";
import { ecritureAnnulation, ecritureEncaissement } from "../src/components/comptabilite/paiements-journal.js";

const ANNEE = "2026-2027";
const TARIFS = [{ classe: "7ème A", montant: 150000, inscription: 60000, reinscription: 50000, uniforme: 40000 }];

// Une ligne du journal telle que la lit l'application.
let n = 0;
const ligne = (params, { createdAt, auteur = "Comptable", annuler = null } = {}) => {
  n += 1;
  const base = { annee: ANNEE, auteur, date: "2026-12-10", ...params };
  return {
    ...(annuler ? ecritureAnnulation({ ...base, ...annuler }) : ecritureEncaissement(base)),
    _id: `l${n}`,
    createdAt: createdAt ?? n * 1000,
  };
};
const eleve = (champs = {}) => ({ _id: "e1", nom: "ELEVE", prenom: "Exemple", classe: "7ème A", ...champs });
const enc = (e, type, mois, montant, opts) => ligne({ eleve: e, type, mois, montant }, opts);
const detecter = (paiements, eleves) => encaissementsEnTrop({ paiements, eleves, tarifsClasses: TARIFS, annee: ANNEE });
// Entrées de caisse de l'année (journal + repli sur les fiches).
const entrees = (paiements, eleves) => totauxMouvements(collecterMouvements({
  paiements, eleves, moisAnnee: ["Oct", "Nov"], tarifsClasses: TARIFS, annee: ANNEE,
})).entrees;

test("deux postes hors ligne encaissent le même mois : signalé, avec le montant en trop", () => {
  const e = eleve({ mens: { Oct: "Payé" }, mensMontants: { Oct: 150000 } });
  const journal = [
    enc(e, "mensualite", "Oct", 150000, { createdAt: 2000, auteur: "Poste B" }),
    enc(e, "mensualite", "Oct", 150000, { createdAt: 1000, auteur: "Poste A" }),
  ];
  // La caisse compte bien les deux : c'est le défaut à montrer.
  assert.equal(entrees(journal, [e]), 300000);
  const [p, ...reste] = detecter(journal, [e]);
  assert.equal(reste.length, 0);
  assert.equal(p.eleveId, "e1");
  assert.equal(p.type, "mensualite");
  assert.equal(p.mois, "Oct");
  assert.equal(p.compte, 300000);
  assert.equal(p.fiche, 150000);
  assert.equal(p.enTrop, 150000);
  assert.deepEqual(p.encaissements.map((l) => l.auteur), ["Poste A", "Poste B"]);
  assert.equal(totalEnTrop([p]), 150000);
});

test("pas d'alerte quand le journal colle à la fiche ou reste en dessous", () => {
  const e = eleve({ mens: { Oct: "Payé", Nov: "Payé" }, mensMontants: { Oct: 150000, Nov: 150000 } });
  const journal = [
    // Acompte puis solde : deux lignes, mais leur somme est le mois.
    enc(e, "mensualite", "Oct", 50000),
    enc(e, "mensualite", "Oct", 100000),
    // Nov payé avant le journal : aucune ligne, la caisse lit la fiche.
  ];
  assert.deepEqual(detecter(journal, [e]), []);
  // Un seul encaissement plus élevé que la fiche (tarif changé) : pas un double.
  const f = eleve({ _id: "e2", inscriptionPayee: true, inscriptionMontant: 50000 });
  assert.deepEqual(detecter([enc(f, "inscription", "inscription", 60000)], [f]), []);
});

test("une erreur de saisie déjà corrigée, puis le mois ré-encaissé : pas d'alerte", () => {
  const e = eleve({ mens: { Oct: "Payé" }, mensMontants: { Oct: 150000 } });
  const journal = [
    enc(e, "mensualite", "Oct", 150000),
    ligne({ eleve: e, type: "mensualite", mois: "Oct", montant: 150000 }, { annuler: { motif: "erreur_saisie", explication: "case cochée par erreur" } }),
    enc(e, "mensualite", "Oct", 150000),
  ];
  assert.deepEqual(detecter(journal, [e]), []);
  // Remboursé puis payé de nouveau : 300 000 entrés, 150 000 sortis.
  const r = [
    enc(e, "mensualite", "Oct", 150000),
    ligne({ eleve: e, type: "mensualite", mois: "Oct", montant: 150000 }, { annuler: { motif: "remboursement", explication: "rendu" } }),
    enc(e, "mensualite", "Oct", 150000),
  ];
  assert.deepEqual(detecter(r, [e]), []);
});

test("la correction « erreur de saisie » du montant en trop remet la caisse sur la fiche", () => {
  const e = eleve({ mens: { Oct: "Payé" }, mensMontants: { Oct: 150000 } });
  const journal = [enc(e, "mensualite", "Oct", 150000), enc(e, "mensualite", "Oct", 150000)];
  const [p] = detecter(journal, [e]);
  // Ce qu'écrit corrigerEncaissementEnTrop (payment-actions).
  const correction = ligne({ eleve: p.eleve, type: p.type, mois: p.mois, libelle: p.libelle, montant: p.enTrop },
    { annuler: { motif: "erreur_saisie", explication: "encaissé sur deux postes" } });
  const apres = [...journal, correction];
  assert.deepEqual(detecter(apres, [e]), []);
  assert.equal(entrees(apres, [e]), 150000);
  // Rien n'est effacé : les trois lignes restent dans la caisse (deux neutres).
  const mvts = collecterMouvements({ paiements: apres, eleves: [e], moisAnnee: ["Oct"], tarifsClasses: TARIFS, annee: ANNEE });
  assert.equal(mvts.length, 3);
  assert.equal(mvts.filter((m) => m.sens === "neutre").length, 2);
});

test("la correction « remboursement » : l'alerte disparaît, l'argent rendu sort de la caisse", () => {
  const e = eleve({ mens: { Oct: "Payé" }, mensMontants: { Oct: 150000 } });
  const journal = [enc(e, "mensualite", "Oct", 150000), enc(e, "mensualite", "Oct", 150000)];
  const [p] = detecter(journal, [e]);
  const apres = [...journal, ligne({ eleve: e, type: "mensualite", mois: "Oct", montant: p.enTrop },
    { annuler: { motif: "remboursement", explication: "payé deux fois, rendu au parent" } })];
  assert.deepEqual(detecter(apres, [e]), []);
  const totaux = totauxMouvements(collecterMouvements({ paiements: apres, eleves: [e], moisAnnee: ["Oct"], tarifsClasses: TARIFS, annee: ANNEE }));
  assert.equal(totaux.entrees, 300000);
  assert.equal(totaux.sorties, 150000);
});

test("deux acomptes différents sur deux postes : l'écart est signalé, puis corrigé", () => {
  // La fiche ne garde qu'un acompte (même case écrite deux fois) : 50 000.
  const e = eleve({ mensAcomptes: { Oct: 50000 } });
  const journal = [enc(e, "mensualite", "Oct", 30000, { createdAt: 1 }), enc(e, "mensualite", "Oct", 50000, { createdAt: 2 })];
  const [p] = detecter(journal, [e]);
  assert.equal(p.fiche, 50000);
  assert.equal(p.enTrop, 30000);
  const apres = [...journal, ligne({ eleve: e, type: "mensualite", mois: "Oct", montant: 30000 }, { createdAt: 3, annuler: { motif: "erreur_saisie", explication: "x" } })];
  assert.deepEqual(detecter(apres, [e]), []);
  assert.equal(entrees(apres, [e]), 50000);
});

test("inscription et frais annexes, ancien nom « autrePayee » compris", () => {
  const e = eleve({
    inscriptionPayee: true, inscriptionMontant: 60000,
    fraisPayes: { autre: true }, fraisMontants: { autre: 25000 },
  });
  const journal = [
    enc(e, "inscription", "inscription", 60000),
    enc(e, "inscription", "inscription", 60000),
    enc(e, "frais", "autrePayee", 25000),
    enc(e, "frais", "autre", 25000),
  ];
  const postes = detecter(journal, [e]);
  assert.deepEqual(postes.map((p) => [p.type, p.enTrop]).sort(), [["frais", 25000], ["inscription", 60000]]);
  assert.equal(montantFiche(e, { type: "frais", mois: "autrePayee" }, TARIFS), 25000);
});

test("ni autre année, ni fiche supprimée ; le plus récent en tête", () => {
  const e = eleve({ mens: { Oct: "Payé", Nov: "Payé" }, mensMontants: { Oct: 150000, Nov: 150000 } });
  const journal = [
    enc(e, "mensualite", "Oct", 150000, { createdAt: 10 }),
    enc(e, "mensualite", "Oct", 150000, { createdAt: 11 }),
    enc(e, "mensualite", "Nov", 150000, { createdAt: 20 }),
    enc(e, "mensualite", "Nov", 150000, { createdAt: 21 }),
    { ...enc(e, "mensualite", "Dec", 150000), annee: "2025-2026" },
    { ...enc(e, "mensualite", "Dec", 150000), annee: "2025-2026" },
    enc(eleve({ _id: "supprime" }), "mensualite", "Oct", 150000),
    enc(eleve({ _id: "supprime" }), "mensualite", "Oct", 150000),
  ];
  assert.deepEqual(detecter(journal, [e]).map((p) => p.mois), ["Nov", "Oct"]);
});

test("la correction a les mêmes droits que décocher un mois payé", () => {
  const actions = readFileSync(new URL("../src/components/comptabilite/payment-actions.js", import.meta.url), "utf8");
  const corps = /export async function corrigerEncaissementEnTrop[\s\S]*?\n}\n/.exec(actions.replace(/\r\n/g, "\n"))?.[0];
  assert.ok(corps, "corrigerEncaissementEnTrop introuvable");
  // N'écrit qu'au journal : jamais la fiche de l'élève.
  assert.doesNotMatch(corps, /modEleves/);
  assert.match(corps, /ecritureAnnulation\(/);
  assert.match(corps, /montant: poste\.enTrop/);
  const hook = readFileSync(new URL("../src/components/comptabilite/use-comptabilite.js", import.meta.url), "utf8");
  assert.match(hook, /corrigerEncaissementEnTrop = motifsDecochage\.length\s*\n?\s*\? \(poste\) => corrigerEncaissementEnTropAction\(poste, \{\s*\n?\s*motifs: motifsDecochage/);
});

test("le message de correction reçoit chacune de ses variables", () => {
  const actions = readFileSync(new URL("../src/components/comptabilite/payment-actions.js", import.meta.url), "utf8");
  const appel = /i18n\.t\("accounting\.doubles\.fixMessage", \{([\s\S]*?)\}\)/.exec(actions)?.[1];
  assert.ok(appel, "appel à fixMessage introuvable");
  const fournies = new Set([...appel.matchAll(/(\w+):/g)].map((m) => m[1]));
  for(const langue of ["fr", "en", "ar"]){
    const textes = JSON.parse(readFileSync(new URL(`../src/i18n/locales/${langue}.json`, import.meta.url), "utf8"));
    const message = textes.accounting.doubles.fixMessage;
    for(const [, nom] of message.matchAll(/\{\{(\w+)\}\}/g)){
      assert.ok(fournies.has(nom), `${langue} : {{${nom}}} jamais fourni à fixMessage`);
    }
  }
});
