// Paiement d'un salaire : net à remettre, avertissements, verrou, acte imprimé.
import test from "node:test";
import assert from "node:assert/strict";
import {
  bonRetenu, bonsNonDeduits, conflitPaiement, detailBons, estPayee, fichePayeeDuBon, fichesDuPaiement,
  monthHasFifthWeek, motifObligatoire, numeroActe, pickBestSalaryFromGroup, preparerPaiement, suiviPaiements,
} from "../src/salary-utils.js";
import { annulerPaiementAction, deduireBonsAction, payerSalaireAction } from "../src/components/comptabilite/paiement-salaire.js";
import { genererSalairesPourMois } from "../src/components/comptabilite/salary-actions/salary-generation.js";
import { saveSalaireAction } from "../src/components/comptabilite/compta-saves.js";
import { acteSalaireHTML } from "../src/reports/acte-salaire.js";
import { compacterMatrice, normaliserMatrice, signatairesDocument } from "../src/reports/signatures.js";
import { categorieDe } from "../src/components/historique/historique-categories.js";

const ecole = { nom: "École Exemple", ville: "Conakry", monnaie: "GNF" };
const prof = (plus = {}) => ({
  _id: "aaaa-11bb22", nom: "Aminata Exemple", section: "Secondaire", mois: "Décembre", matiere: "Maths",
  vhPrevu: 64, cinqSem: 4, nonExecute: 2, primeHoraire: 15000, montantBrut: 990000,
  bon: 250000, retenueAbsences: 30000, detailAbsences: "2 absences", revision: 60000, revisionEdt: 60000, ...plus,
});
const admin = (plus = {}) => ({
  _id: "cccc-33dd44", nom: "Aminata EXEMPLE", section: "Personnel", mois: "Décembre", poste: "Surveillante",
  montantForfait: 800000, bon: 0, revision: 0, ...plus,
});
const bons = [
  { _id: "b1", nom: "Aminata Exemple", section: "Secondaire", mois: "Décembre", montant: 150000, date: "2026-12-05", motif: "Santé" },
  { _id: "b2", nom: "Aminata Exemple", section: "Secondaire", mois: "Décembre", montant: 100000, date: "2026-12-14", motif: "Avance" },
];
const paiement = (plus = {}) => ({ id: "p1", date: "2026-12-25", par: "Caissier Test", le: 1, netTotal: 770000, montantRemis: 770000, bons: [], ...plus });
const espace = (html) => html.replace(/[\u202f\u00a0]/g, " ").replace(/\s+/g, " ");

// Base en mémoire : ce que modifierChamp écrirait.
function base(...fiches) {
  const lignes = new Map(fiches.map((f) => [f._id, f]));
  const journal = [];
  const messages = [];
  return {
    lignes, journal, messages,
    deps: {
      canCreate: true, canEdit: true, auteur: "Caissier Test",
      lireFiche: async (id) => [lignes.get(id)].filter(Boolean),
      modChampS: async (id, champs) => { lignes.set(id, { ...lignes.get(id), ...champs }); },
      toast: (m, type) => messages.push([type, m]),
      logAction: (action, detail) => journal.push([action, detail]),
    },
  };
}

test("le salaire à payer reprend le net de la fiche et le détail de chaque bon", () => {
  const s = preparerPaiement([prof()], bons);
  assert.equal(s.net, 770000);
  assert.equal(s.attendu, 770000);
  assert.equal(s.nonDeduits, 0);
  assert.deepEqual(s.parts[0].heures, { prevues: 64, cinquieme: 4, nonFaites: 2, faites: 66 });
  assert.deepEqual(s.parts[0].bons.map((b) => [b.id, b.montant]), [["b1", 150000], ["b2", 100000]]);
  assert.equal(motifObligatoire(s, 770000), false);
  assert.equal(motifObligatoire(s, 700000), true);
});

test("le détail des bons a toujours le total de la colonne « Bon »", () => {
  const total = (f, liste) => detailBons(f, liste).reduce((n, b) => n + b.montant, 0);
  assert.equal(total(prof(), bons), 250000);
  assert.equal(total(prof({ bon: 300000 }), bons), 300000); // 50 000 tapés à la main
  assert.equal(total(prof({ bon: 150000 }), bons), 150000); // un bon pas encore déduit
  assert.deepEqual(detailBons(prof({ bon: 0 }), bons), []);
});

test("un bon pas encore déduit est signalé et demande un motif, même au montant du net", () => {
  const fiche = prof({ bon: 0 });
  assert.equal(bonsNonDeduits(fiche, bons), 250000);
  const s = preparerPaiement([fiche], bons);
  assert.equal(motifObligatoire(s, s.attendu), true);
});

test("des bons plus élevés que le salaire : rien à remettre", () => {
  const s = preparerPaiement([admin({ bon: 900000 })], []);
  assert.equal(s.net, -100000);
  assert.equal(s.attendu, 0);
});

test("deux fonctions le même mois : une seule paie, malgré la casse du nom", () => {
  const tous = [prof(), admin(), admin({ _id: "x", mois: "Novembre" }), admin({ _id: "y", nom: "Autre Personne" })];
  const fiches = fichesDuPaiement(tous[0], tous);
  assert.deepEqual(fiches.map((f) => f._id), ["aaaa-11bb22", "cccc-33dd44"]);
  assert.equal(preparerPaiement(fiches, bons).net, 1570000);
  // Une fonction déjà payée ne se repaie pas avec l'autre.
  const partiel = [prof({ paiement: paiement() }), admin()];
  assert.deepEqual(fichesDuPaiement(partiel[1], partiel).map((f) => f._id), ["cccc-33dd44"]);
  assert.deepEqual(fichesDuPaiement(partiel[0], partiel).map((f) => f._id), ["aaaa-11bb22"]);
});

test("payer écrit un seul paiement sur les deux fiches, fige les bons et trace au journal", async () => {
  const b = base(prof(), admin());
  const salaire = preparerPaiement([...b.lignes.values()], bons);
  assert.equal(await payerSalaireAction({ salaire, montantRemis: 1570000, date: "2026-12-25" }, b.deps), true);
  const [p1, p2] = [...b.lignes.values()].map((f) => f.paiement);
  assert.equal(p1.id, p2.id);
  assert.equal(p1.montantRemis, 1570000);
  assert.deepEqual(p1.bons.map((x) => x.id), ["b1", "b2"]);
  assert.deepEqual(p2.bons, []);
  assert.equal("motif" in p1, false);
  assert.equal(b.journal[0][0], "Salaire payé");
  assert.equal(categorieDe({ action: b.journal[0][0] }), "salaires");
});

test("un montant différent du net est refusé sans motif, accepté avec", async () => {
  const b = base(prof());
  const salaire = preparerPaiement([prof()], bons);
  assert.equal(await payerSalaireAction({ salaire, montantRemis: 700000, date: "2026-12-25" }, b.deps), false);
  assert.equal(estPayee(b.lignes.get("aaaa-11bb22")), false);
  assert.equal(await payerSalaireAction({ salaire, montantRemis: 700000, date: "2026-12-25", motif: "Caisse insuffisante" }, b.deps), true);
  assert.equal(b.lignes.get("aaaa-11bb22").paiement.motif, "Caisse insuffisante");
});

test("déjà payé ailleurs, fiche modifiée ou lecture seule : rien n'est écrit", async () => {
  const salaire = preparerPaiement([prof()], bons);
  for (const actuelle of [prof({ paiement: paiement() }), prof({ revision: 0 })]) {
    const b = base(actuelle);
    assert.equal(await payerSalaireAction({ salaire, montantRemis: 770000, date: "2026-12-25" }, b.deps), false);
    assert.deepEqual(b.lignes.get(actuelle._id), actuelle);
    assert.equal(b.messages[0][0], "error");
  }
  const b = base(prof());
  assert.equal(await payerSalaireAction({ salaire, montantRemis: 770000, date: "2026-12-25" }, { ...b.deps, canCreate: false }), false);
  assert.equal(estPayee(b.lignes.get("aaaa-11bb22")), false);
});

test("un paiement annulé que le serveur connaît encore n'empêche pas de repayer", () => {
  const annulee = prof({ paiement: null, paiementsAnnules: [{ ...paiement(), annuleLe: 2, annulePar: "x", motifAnnulation: "y" }] });
  assert.equal(conflitPaiement(annulee, [annulee, prof({ paiement: paiement() })]), null);
  assert.equal(conflitPaiement(annulee, [annulee, prof({ paiement: paiement({ id: "p2" }) })]), "paye");
  // Serveur en retard sur un bon que l'on vient de déduire ici : pas un conflit.
  assert.equal(conflitPaiement(prof(), [prof(), prof({ bon: 0 })]), null);
});

test("écriture à moitié faite sur deux fonctions : on revient en arrière", async () => {
  const b = base(prof(), admin());
  const ecrire = b.deps.modChampS;
  const modChampS = async (id, champs) => {
    if (id === "cccc-33dd44") throw new Error("panne");
    return ecrire(id, champs);
  };
  const erreur = console.error;
  console.error = () => {};
  const salaire = preparerPaiement([...b.lignes.values()], bons);
  const ok = await payerSalaireAction({ salaire, montantRemis: 1570000, date: "2026-12-25" }, { ...b.deps, modChampS });
  console.error = erreur;
  assert.equal(ok, false);
  assert.equal([...b.lignes.values()].some(estPayee), false);
});

test("annuler : motif et autorisation obligatoires, fiche rouverte, nouveau numéro d'acte", async () => {
  const b = base(prof({ paiement: paiement({ bons: [{ id: "b1", montant: 150000 }] }) }));
  const salaire = preparerPaiement([...b.lignes.values()], bons);
  assert.equal(await annulerPaiementAction({ salaire, motif: "" }, b.deps), false);
  assert.equal(await annulerPaiementAction({ salaire, motif: "Mauvais montant" }, { ...b.deps, canEdit: false }), false);
  assert.equal(await annulerPaiementAction({ salaire, motif: "Mauvais montant" }, b.deps), true);
  const fiche = b.lignes.get("aaaa-11bb22");
  assert.equal(estPayee(fiche), false);
  assert.equal(fiche.paiementsAnnules[0].motifAnnulation, "Mauvais montant");
  assert.equal(fiche.paiementsAnnules[0].id, "p1");
  assert.equal(numeroActe(prof()), "11BB22");
  assert.equal(numeroActe(fiche), "11BB22-2");
});

test("« Déduire maintenant » ne touche que cette personne et ne baisse jamais un bon saisi à la main", async () => {
  const b = base(prof({ bon: 0 }), admin({ bon: 40000 }));
  await deduireBonsAction({ salaire: preparerPaiement([...b.lignes.values()], bons), bons }, b.deps);
  assert.equal(b.lignes.get("aaaa-11bb22").bon, 250000);
  assert.equal(b.lignes.get("cccc-33dd44").bon, 40000);
});

test("« Actualiser » et le nettoyage des doublons laissent les salaires payés intacts", async () => {
  const payee = { _id: "s1", nom: "Aminata Exemple", section: "Personnel", mois: "Décembre", montantForfait: 800000, paiement: paiement() };
  const doublon = { ...payee, _id: "s2", paiement: null, bon: 10 };
  assert.equal(pickBestSalaryFromGroup([doublon, payee])._id, "s1");
  const ecrits = [];
  const r = await genererSalairesPourMois("Décembre", {
    salaires: [doublon, payee], ensCollege: [], ensLycee: [], ensPrimaire: [],
    personnel: [{ prenom: "Aminata", nom: "Exemple", salaireBase: 999999, statut: "Actif" }],
    emploisCollege: [], emploisLycee: [], engCollege: [], engLycee: [], annee: "2026-2027", resync: true,
    modS: async (s) => ecrits.push(["mod", s._id]), ajS: async () => ecrits.push(["aj"]), supS: async (id) => ecrits.push(["sup", id]),
  });
  assert.deepEqual(ecrits, [["sup", "s2"]]);
  assert.equal(r.nbResync, 0);
});

test("une fenêtre « Modifier » restée ouverte ne réécrit pas un salaire payé", async () => {
  const ecrits = [];
  const ok = await saveSalaireAction(prof({ revision: 1 }), {
    isEdit: true, salaires: [prof({ paiement: paiement() })], toast: () => {}, modS: async (s) => ecrits.push(s),
  });
  assert.equal(ok, false);
  assert.equal(ecrits.length, 0);
});

test("5ᵉ semaine : le choix du mois se lit sur les fiches encore ouvertes", () => {
  const avec = { paramSnapshot: { primeDefaut: 0, jours5eme: ["Mardi"] } };
  assert.equal(monthHasFifthWeek([prof({ ...avec, paiement: paiement() }), prof({ _id: "z" })], "Décembre"), false);
  assert.equal(monthHasFifthWeek([prof({ ...avec, paiement: paiement() })], "Décembre"), true);
});

test("bon d'un mois payé : retenu = verrouillé, laissé de côté = libre, nouveau = refusé", () => {
  const salaires = [prof({ paiement: paiement({ bons: [{ id: "b1", montant: 150000 }] }) })];
  assert.equal(bonRetenu(bons[0], salaires), true);
  assert.equal(bonRetenu(bons[1], salaires), false);
  assert.equal(fichePayeeDuBon(bons[1], salaires)?._id, "aaaa-11bb22");
  assert.equal(fichePayeeDuBon({ ...bons[1], mois: "Janvier" }, salaires), null);
  assert.equal(fichePayeeDuBon({ ...bons[1], section: "Personnel" }, salaires), null);
});

test("le suivi du mois compte des personnes, et la somme remise une seule fois", () => {
  const p = paiement({ montantRemis: 1570000, netTotal: 1570000 });
  const s = suiviPaiements([prof({ paiement: p }), admin({ paiement: p }), admin({ _id: "y", nom: "Autre Personne" })]);
  assert.deepEqual(s, { personnes: 2, payees: 1, aPayer: 1, resteNet: 800000, remis: 1570000 });
});

test("l'acte sort en deux exemplaires, détaillé, avec le net en chiffres et en lettres", () => {
  const html = espace(acteSalaireHTML({ salaire: preparerPaiement([prof()], bons), date: "2026-12-25", schoolInfo: ecole, annee: "2026-2027" }));
  assert.equal((html.match(/<section class="recu acte">/g) || []).length, 2);
  for (const attendu of [
    /Exemplaire de l'école/, /Exemplaire du bénéficiaire/, /ACTE DE PAIEMENT DE SALAIRE N° 11BB22/,
    /Prévues : 64 h/, /66 h × 15 000/, /Bon du 05\/12\/2026/, /Santé/, /− 150 000/, /Absences retenues/, /2 absences/,
    /NET À PAYER<\/td><td class="m">770 000/, /Sept cent soixante-dix mille francs guinéens/, /Lu et approuvé/, /Le Comptable/,
  ]) assert.match(html, attendu);
  assert.doesNotMatch(html, /Le Directeur/);
  assert.doesNotMatch(html, /Reste dû/);
});

test("l'acte montre l'écart et son motif, n'affiche pas de multiplication fausse, échappe les saisies", () => {
  const salaire = preparerPaiement([prof({ primesVariables: true }), admin({ poste: "<b>Garde</b>" })], bons);
  const html = espace(acteSalaireHTML({ salaire, montantRemis: 1500000, motif: "Caisse & coffre vides", date: "2026-12-25", schoolInfo: ecole }));
  assert.match(html, /prime différente selon la classe/);
  assert.doesNotMatch(html, /66 h × /);
  assert.match(html, /Reste dû à l'agent<\/td><td><\/td><td class="m">70 000/);
  assert.match(html, /Caisse &amp; coffre vides/);
  assert.match(html, /Un million cinq cent mille/);
  assert.doesNotMatch(html, /<b>Garde/);
  assert.match(html, /Net de cette fonction/);
});

test("un acte réimprimé reprend le paiement figé, pas la saisie ni les bons d'aujourd'hui", () => {
  const p = paiement({ date: "2026-12-20", bons: [{ id: "b1", date: "2026-12-05", motif: "Santé", montant: 250000 }] });
  const html = espace(acteSalaireHTML({ salaire: preparerPaiement([prof({ paiement: p })], []), montantRemis: 1, date: "2027-01-01", schoolInfo: ecole }));
  assert.match(html, /20\/12\/2026/);
  assert.doesNotMatch(html, /01\/01\/2027/);
  assert.match(html, /Bon du 05\/12\/2026/);
  assert.match(html, /Sept cent soixante-dix mille/);
});

test("l'acte est signé par le bénéficiaire et le comptable, sauf si l'école ajoute un visa", () => {
  const postes = (signatures) => signatairesDocument({ ...ecole, signatures }, "acteSalaire", { signataire: null }).map((s) => s.cle);
  const blocs = (signatures) => (acteSalaireHTML({ salaire: preparerPaiement([prof()], bons), date: "2026-12-25", schoolInfo: { ...ecole, signatures } })
    .match(/<div class="sig">/g) || []).length;
  assert.deepEqual(postes(undefined), ["comptable"]);
  assert.equal(blocs(undefined), 4); // deux signatures sur chacun des deux exemplaires
  const visa = { acteSalaire: { principal: "comptable", visa: "direction" } };
  assert.deepEqual(postes(visa), ["comptable", "direction"]);
  assert.equal(blocs(visa), 6);
  // Le choix de l'école est bien enregistré : il s'écarte de la règle d'origine.
  assert.deepEqual(compacterMatrice(normaliserMatrice(visa)), visa);
});
