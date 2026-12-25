// Bulletin de paie annuel REMPLI : seuls les mois payés, totaux justes, partis
// compris ; et complément d'un salaire payé en partie.
import test from "node:test";
import assert from "node:assert/strict";
import {
  complementPerime, numeroActeSalaire, premierVersement, preparerPaiement, resteDu,
} from "../src/salary-utils.js";
import { completerPaiementAction, payerSalaireAction } from "../src/components/comptabilite/paiement-salaire.js";
import { acteComplementHTML, acteSalaireHTML } from "../src/reports/acte-salaire.js";
import { fichesBulletinsPaie, htmlBulletinsPaie } from "../src/reports/bulletins-paie-annuels.js";
import { fichesBulletinsRemplis, moisDuBulletin, totalAnnuel } from "../src/reports/bulletins-paie-remplis.js";
import { categorieDe } from "../src/components/historique/historique-categories.js";

const MOIS = ["Octobre", "Novembre", "Décembre", "Janvier", "Février", "Mars", "Avril", "Mai", "Juin"];
const schoolInfo = { nom: "École Exemple", ville: "Conakry", monnaie: "GNF" };
const paye = (id, date, netTotal, plus = {}) => ({ id, date, par: "Caissier Test", le: 1, netTotal, montantRemis: netTotal, bons: [], acte: id.toUpperCase(), ...plus });
const cours = (mois, plus = {}) => ({
  _id: `h-${mois}`, nom: "Paul ESSAI", section: "Secondaire", mois, matiere: "Maths", vhPrevu: 40, cinqSem: 0, nonExecute: 0,
  primeHoraire: 10000, montantBrut: 400000, bon: 0, revision: 0, ...plus,
});
const forfait = (section, nom, mois, montantForfait, plus = {}) => ({ _id: `${section}-${nom}-${mois}`, nom, section, mois, montantForfait, bon: 0, revision: 0, ...plus });

const ensCollege = [{ _id: "c1", prenom: "Paul", nom: "ESSAI", matiere: "Maths", primeHoraire: 10000 }, { _id: "c2", prenom: "Jean", nom: "VIDE" }];
const ensPrimaire = [{ _id: "p1", prenom: "Awa", nom: "EXEMPLE", classeTitle: "CM2 A", montantForfait: 900000 }];
const personnel = [
  { _id: "a1", prenom: "Ancien", nom: "AGENT", poste: "Gardien", categorie: "Sécurité", salaireBase: 500000, statut: "Inactif" },
  { _id: "a2", prenom: "Paul", nom: "Essai", poste: "Surveillant", salaireBase: 300000, statut: "Actif" },
];
const salaires = [
  cours("Octobre", { cinqSem: 4, nonExecute: 2, montantBrut: 420000, bon: 50000, retenueAbsences: 10000, revision: 20000, paiement: paye("oct", "2026-10-30", 380000) }),
  // Deux fonctions en novembre : une seule remise, incomplète.
  cours("Novembre", { paiement: paye("nov", "2026-11-30", 700000, { montantRemis: 650000, motif: "Caisse" }) }),
  forfait("Personnel", "Paul Essai", "Novembre", 300000, { poste: "Surveillant", paiement: paye("nov", "2026-11-30", 700000, { montantRemis: 650000, motif: "Caisse" }) }),
  cours("Décembre"),
  forfait("Personnel", "Ancien AGENT", "Octobre", 500000, { paiement: paye("anc", "2026-10-30", 500000) }),
  // Enseignant supprimé de la liste depuis, payé en octobre.
  forfait("Primaire", "Marie Partie", "Octobre", 800000, { niveau: "CE1", paiement: paye("mar", "2026-10-30", 800000) }),
  forfait("Primaire", "Awa EXEMPLE", "Octobre", 900000),
];
const options = { ensCollege, ensPrimaire, personnel, avecPartis: true };
const remplis = (liste = salaires) => fichesBulletinsRemplis(fichesBulletinsPaie(options), liste);
const de = (fiches, nom, type) => fiches.find((f) => f.nom === nom && f.type === type);
const espace = (html) => html.replace(/[\u202f\u00a0]/g, " ").replace(/\s+/g, " ");
const imprimer = (fiches, plus = {}) => espace(htmlBulletinsPaie({ fiches, schoolInfo, annee: "2026-2027", mois: MOIS, rempli: true, date: "2026-12-25", ...plus }));

test("un feuillet par personne payée au moins une fois, partis et supprimés compris", () => {
  const fiches = remplis();
  assert.deepEqual(fiches.map((f) => [f.numero, f.type, f.nom]), [
    [1, "heures", "ESSAI Paul"], [2, "forfait", "Marie Partie"], [3, "personnel", "AGENT Ancien"], [4, "personnel", "Essai Paul"],
  ]);
  // Le registre à la main, lui, ne prend toujours que les actifs.
  assert.equal(fichesBulletinsPaie({ ...options, avecPartis: false }).some((f) => f.nom === "AGENT Ancien"), false);
  assert.deepEqual(remplis([]), []);
});

test("la ligne du mois reprend la fiche payée ; un mois non payé n'entre ni dans les lignes ni dans le total", () => {
  const f = de(remplis(), "ESSAI Paul", "heures");
  const { dates, actes, ...oct } = f.paies.Octobre;
  assert.deepEqual(oct, { prevues: 40, cinquieme: 4, nonFaites: 2, faites: 42, brut: 420000, bon: 50000, retenue: 10000, revision: 20000, net: 380000, ecart: 0, complements: 0, partage: false });
  assert.deepEqual([dates, actes], [["2026-10-30"], ["OCT"]]);
  assert.deepEqual(Object.keys(f.paies), ["Octobre", "Novembre"]);
  assert.deepEqual(f.enAttente, ["Décembre"]);
  assert.equal(totalAnnuel(f.paies).net, 780000);
  assert.equal(totalAnnuel(f.paies).faites, 82);
});

test("deux fonctions réglées en une fois : chaque feuillet a SON net, le reste dû vaut pour l'ensemble", () => {
  const fiches = remplis();
  const [a, b] = [de(fiches, "ESSAI Paul", "heures"), de(fiches, "Essai Paul", "personnel")].map((f) => f.paies.Novembre);
  assert.deepEqual([a.net, b.net], [400000, 300000]);
  assert.deepEqual([a.ecart, b.ecart, a.partage, b.partage], [-50000, -50000, true, true]);
  assert.deepEqual([a.actes, b.actes], [["NOV"], ["NOV"]]);
});

test("un ancien doublon payé ensemble compte ses deux nets et une seule remise", () => {
  const p = paye("dbl", "2026-10-30", 800000);
  const [f] = remplis([cours("Octobre", { _id: "x1", paiement: p }), cours("Octobre", { _id: "x2", paiement: p })]);
  assert.equal(f.paies.Octobre.net, 800000);
  assert.deepEqual([f.paies.Octobre.ecart, f.paies.Octobre.partage, f.paies.Octobre.dates.length], [0, false, 1]);
});

test("un mois payé hors du calendrier actuel de l'école reste imprimé", () => {
  const [f] = remplis([cours("Septembre", { paiement: paye("sep", "2026-09-30", 400000) })]);
  assert.deepEqual(moisDuBulletin(MOIS, [f]), ["Septembre", ...MOIS]);
  assert.equal(moisDuBulletin(MOIS, []), MOIS);
  assert.match(imprimer([f]), /Septembre<small>2026/);
});

test("feuillet rempli : montants, acte, solde, mois en attente, total en lettres", () => {
  const html = imprimer([de(remplis(), "ESSAI Paul", "heures")]);
  for (const attendu of [
    /Situation au 25\/12\/2026 · Mois payés : 2 sur 9/, /Acte signé n°/, />30\/10\/2026</, />OCT</, />Soldé</,
    /<b class="reste">50 000 \*<\/b><small>reste dû/, /porte sur l'ensemble/, /Non payé à ce jour/,
    /Sept cent quatre-vingt mille francs guinéens \(780 000 GNF\)<\/strong><span>dont 50 000 GNF restant dus \*/,
  ]) assert.match(html, attendu);
  assert.equal((html.match(/Non payé à ce jour/g) || []).length, 1, "un mois sans fiche de paie reste neutre");
  assert.doesNotMatch(html, /Signature de l'enseignant|class="pre"|class="folio"/);
});

test("feuillet rempli au forfait : ni heures, ni total prévu, ni rubrique vide", () => {
  const html = imprimer([de(remplis(), "Marie Partie", "forfait")]);
  assert.match(html, /CE1/);
  assert.match(html, /Huit cent mille francs guinéens/);
  assert.doesNotMatch(html, /restant dus/);
  assert.doesNotMatch(html, /5e semaine|Total prévu|Téléphone/);
});

// ── Complément d'un salaire payé en partie ──────────────────────
function base(...fiches) {
  const lignes = new Map(fiches.map((f) => [f._id, f]));
  const journal = [];
  return { lignes, journal, deps: {
    canCreate: true, canEdit: true, auteur: "Caissier Test", toast: () => {},
    lireFiche: async (id) => [lignes.get(id)].filter(Boolean),
    modChampS: async (id, champs) => { lignes.set(id, { ...lignes.get(id), ...champs }); },
    logAction: (action, detail) => journal.push([action, detail]),
  } };
}
const partiel = () => [salaires[1], salaires[2]];

test("payer retient le n° de l'acte, le même pour les deux fonctions", async () => {
  const b = base(cours("Octobre", { _id: "zz-11bb22" }), forfait("Personnel", "Paul Essai", "Octobre", 300000));
  await payerSalaireAction({ salaire: preparerPaiement([...b.lignes.values()]), montantRemis: 700000, date: "2026-10-30" }, b.deps);
  assert.deepEqual([...b.lignes.values()].map((f) => f.paiement.acte), ["11BB22", "11BB22"]);
  assert.equal(numeroActeSalaire(preparerPaiement([...b.lignes.values()].reverse())), "11BB22", "quel que soit l'ordre de lecture");
});

test("le complément solde le salaire sur les deux fiches et passe au journal des salaires", async () => {
  const b = base(...partiel());
  const lire = () => preparerPaiement([...b.lignes.values()]);
  assert.equal(resteDu(lire()), 50000);
  for (const montant of [0, -5, 50001, "abc"]) assert.equal(await completerPaiementAction({ salaire: lire(), montant, date: "2027-01-05" }, b.deps), false);
  assert.equal(await completerPaiementAction({ salaire: lire(), montant: 20000, date: "2027-01-05" }, b.deps), true);
  assert.equal(await completerPaiementAction({ salaire: lire(), montant: 30000, date: "2027-01-12" }, b.deps), true);
  const s = lire();
  assert.deepEqual([resteDu(s), s.paiement.montantRemis, premierVersement(s.paiement), s.paiement.complements.length], [0, 700000, 650000, 2]);
  assert.deepEqual(s.parts.map((p) => p.fiche.paiement.montantRemis), [700000, 700000]);
  assert.equal(await completerPaiementAction({ salaire: s, montant: 1, date: "2027-01-13" }, b.deps), false, "déjà soldé");
  assert.equal(categorieDe({ action: b.journal[0][0] }), "salaires");
  assert.match(b.journal[1][1], /soldé/);
  // Le bulletin suit : soldé, avec les trois dates.
  const f = de(remplis([...b.lignes.values()]), "ESSAI Paul", "heures").paies.Novembre;
  assert.deepEqual([f.ecart, f.complements, f.dates], [0, 2, ["2026-11-30", "2027-01-05", "2027-01-12"]]);
});

test("complément refusé si un autre appareil a complété, annulé ou refait le paiement", async () => {
  const [fiche] = partiel();
  const avec = (p) => ({ ...fiche, paiement: { ...fiche.paiement, ...p } });
  assert.equal(complementPerime(fiche, [fiche, fiche]), false);
  assert.equal(complementPerime(fiche, [fiche, { ...fiche, paiement: null }]), false, "serveur en retard");
  assert.equal(complementPerime(fiche, [fiche, avec({ complements: [{ id: "k", montant: 1 }] })]), true);
  assert.equal(complementPerime(fiche, [fiche, avec({ id: "autre" })]), true);
  assert.equal(complementPerime(fiche, [{ ...fiche, paiement: null, paiementsAnnules: [fiche.paiement] }]), true);
  const b = base(avec({ complements: [{ id: "k", montant: 1 }] }));
  assert.equal(await completerPaiementAction({ salaire: preparerPaiement([fiche]), montant: 10, date: "2027-01-05" }, b.deps), false);
  assert.equal(b.journal.length, 0);
});

test("panne sur la seconde fonction : le complément est retiré de la première", async () => {
  const b = base(...partiel());
  const erreur = console.error;
  console.error = () => {};
  const modChampS = async (id, champs) => {
    if (id !== "h-Novembre") throw new Error("panne");
    return b.deps.modChampS(id, champs);
  };
  assert.equal(await completerPaiementAction({ salaire: preparerPaiement(partiel()), montant: 50000, date: "2027-01-05" }, { ...b.deps, modChampS }), false);
  console.error = erreur;
  assert.deepEqual([...b.lignes.values()], partiel());
});

test("actes : le complément a le sien, et le premier acte se réimprime comme il a été signé", () => {
  const p = paye("nov", "2026-11-30", 400000, { montantRemis: 390000, motif: "Caisse", complements: [{ id: "k1", date: "2027-01-05", montant: 40000 }] });
  const salaire = preparerPaiement([cours("Novembre", { paiement: p })]);
  const premier = espace(acteSalaireHTML({ salaire, schoolInfo }));
  assert.match(premier, /Trois cent cinquante mille francs guinéens/);
  assert.match(premier, /Reste dû à l'agent<\/td><td><\/td><td class="m">50 000/);
  const un = espace(acteComplementHTML({ salaire, complement: p.complements[0], rang: 1, schoolInfo }));
  for (const attendu of [/COMPLÉMENT DE SALAIRE N° NOV \/ C1/, /Déjà remis<\/td><td>Le 30\/11\/2026<\/td><td class="m">− 350 000/,
    /COMPLÉMENT REMIS<\/td><td class="m">40 000/, /Reste dû à l'agent<\/td><td><\/td><td class="m">10 000/, /Quarante mille francs guinéens/, /en complément de mon salaire du mois de <strong>Novembre/]) assert.match(un, attendu);
  const deux = espace(acteComplementHTML({ salaire, complement: { montant: 10000, date: "2027-01-12" }, rang: 2, schoolInfo }));
  assert.match(deux, /\/ C2/);
  assert.match(deux, /Le 05\/01\/2027<\/td><td class="m">− 40 000/);
  assert.match(deux, /Salaire du mois soldé/);
  assert.equal((deux.match(/<div class="sig">/g) || []).length, 4);
});
