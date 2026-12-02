// Notes et absences refusées par le serveur : gardées sur l'appareil de leur
// auteur et renvoyées seules, au lieu de disparaître (incident du professeur
// d'ECM, novembre 2026).
//   - garde et renvoi      : src/backend/powersync/a-renvoyer.js
//   - journal de l'école   : src/backend/refus-ecriture.js, powersync/garde-refus.js
//   - branchements         : powersync/connector.js, powersync/client.js
//   - bandeau              : src/components/app/BandeauARenvoyer.jsx
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EVENEMENT_A_RENVOYER, PLAFOND_PAR_COMPTE, cleSaisie, compterARenvoyer, estARenvoyer,
  garderARenvoyer, renvoyerARenvoyer, retirerARenvoyer, saisiesARenvoyer, verifierSaisie,
} from "../src/backend/powersync/a-renvoyer.js";
import { libelleSaisie, ligneJournalRefus, ligneJournalRenvoi, resumeRefus } from "../src/backend/refus-ecriture.js";
import { _reinitialiserGardeRefus, garderRefus } from "../src/backend/powersync/garde-refus.js";

const lire = (chemin) => readFileSync(new URL(chemin, import.meta.url), "utf8");
const stockageMemoire = () => {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
  };
};
const ouvrir = () => {
  const cible = new EventTarget();
  let annonces = 0;
  cible.addEventListener(EVENEMENT_A_RENVOYER, () => { annonces += 1; });
  return { o: { stockage: stockageMemoire(), cible }, annonces: () => annonces };
};

const ECOLE = "ecole-test";
const PROF = "uid-prof";
const ELEVE = { id: "el-1", ecole_id: ECOLE, nom: "ÉLÈVE", prenom: "Test", classe: "7ème Année A" };
const noteSaisie = (id, extra = {}) => ({
  ecole_id: ECOLE, section: "college", eleve_id: "el-1", matiere: "Éducation Civique & Morale",
  type: "Devoir", periode: "S1", mois: "Oct", note: 14.5, annee: "2026-2027", ...extra, id,
});
const opNote = (id, extra = {}, op = "PUT") => ({ op, table: "notes", id, opData: noteSaisie(id, extra) });
const garder = (uid, op, o, motif = "hors périmètre") =>
  garderARenvoyer(uid, op, { donnees: op.opData, resume: { nom: "ÉLÈVE Test" }, motif }, o);

test("seules les notes et les absences sont gardées, et seulement au nom d'un auteur connu", () => {
  const { o, annonces } = ouvrir();
  assert.equal(estARenvoyer("notes"), true);
  assert.equal(estARenvoyer("absences"), true);
  assert.equal(estARenvoyer("paiements"), false);
  assert.equal(garder(PROF, { op: "PUT", table: "paiements", id: "p1", opData: {} }, o), false);
  assert.equal(garder(null, opNote("n1"), o), false);
  assert.equal(garder(PROF, opNote("n1"), o), true);
  assert.equal(compterARenvoyer(PROF, o), 1);
  assert.equal(compterARenvoyer("autre-compte", o), 0, "chaque compte ne voit que ses saisies");
  assert.equal(annonces(), 1, "le bandeau est prévenu");
  const [e] = saisiesARenvoyer(PROF, o);
  assert.equal(e.op, "PUT");
  assert.equal(e.motif, "hors périmètre");
  assert.equal(e.essais, 1);
  assert.equal(e.opData.note, 14.5, "la saisie complète est gardée");
});

test("clé de remplacement : même élève, même évaluation, sans tenir compte de la casse ni des accents", () => {
  const a = cleSaisie("notes", noteSaisie("x"));
  assert.equal(a, cleSaisie("notes", noteSaisie("y", { matiere: " ÉDUCATION CIVIQUE & MORALE ", type: "devoir" })));
  assert.notEqual(a, cleSaisie("notes", noteSaisie("z", { periode: "S2" })));
  assert.notEqual(a, cleSaisie("notes", noteSaisie("z", { mois: "Nov" })));
  assert.equal(cleSaisie("notes", { matiere: "ECM" }), "", "sans élève, pas de clé");
  assert.equal(
    cleSaisie("absences", { eleve_id: "el-1", type: "Absence", date: "2026-11-12", heure_debut: "08:00" }),
    "absences|el-1|absence|2026-11-12|08:00|");
});

test("une saisie plus récente de la même note remplace l'ancienne ; une modification complète la création", () => {
  const { o } = ouvrir();
  garder(PROF, opNote("n1"), o);
  garder(PROF, opNote("n2", { note: 16 }), o, "toujours hors périmètre");
  let liste = saisiesARenvoyer(PROF, o);
  assert.deepEqual(liste.map((e) => e.id), ["n2"], "la note ressaisie remplace la première");

  garder(PROF, { op: "PATCH", table: "notes", id: "n2", opData: { note: 17 } }, o);
  liste = saisiesARenvoyer(PROF, o);
  assert.equal(liste.length, 1);
  assert.equal(liste[0].op, "PUT", "la création reste une création");
  assert.equal(liste[0].opData.note, 17, "avec la dernière valeur");
  assert.equal(liste[0].essais, 2);

  garder(PROF, { op: "DELETE", table: "notes", id: "n2" }, o);
  assert.equal(compterARenvoyer(PROF, o), 0, "créée puis supprimée sans jamais atteindre le serveur : plus rien à envoyer");
});

test("plafond par compte : au-delà, la saisie n'est plus gardée ici (le journal la garde)", () => {
  const { o } = ouvrir();
  const tout = { [PROF]: Array.from({ length: PLAFOND_PAR_COMPTE }, (_, i) => ({ op: "PUT", table: "notes", id: `n${i}`, cle: `c${i}` })) };
  o.stockage.setItem("LC_saisies_a_renvoyer", JSON.stringify(tout));
  assert.equal(garder(PROF, opNote("une-de-trop", { periode: "S9" }), o), false);
  assert.equal(compterARenvoyer(PROF, o), PLAFOND_PAR_COMPTE);
});

test("renvoi : acceptée → retirée ; refusée encore → gardée avec le nouveau motif ; remplacée → retirée sans envoi", async () => {
  const { o } = ouvrir();
  garder(PROF, opNote("acceptee", { periode: "S1" }), o);
  garder(PROF, opNote("refusee", { periode: "S2" }), o);
  garder(PROF, opNote("remplacee", { periode: "T3" }), o);
  const envoyees = [];
  const r = await renvoyerARenvoyer(PROF, {
    verifier: async (e) => (e.id === "remplacee" ? "remplacee" : null),
    envoyer: async (e) => {
      envoyees.push(e.id);
      if (e.id === "refusee") throw Object.assign(new Error("refus RLS"), { code: "42501" });
    },
    estPassagere: () => false,
    motifDe: (err) => `nouveau motif : ${err.message}`,
  }, o);
  assert.deepEqual(envoyees, ["acceptee", "refusee"], "la remplacée ne part pas");
  assert.deepEqual(r.acceptees.map((e) => e.id), ["acceptee"]);
  assert.deepEqual(r.remplacees.map((e) => e.id), ["remplacee"]);
  assert.equal(r.refusees, 1);
  assert.equal(r.restantes, 1);
  const [reste] = saisiesARenvoyer(PROF, o);
  assert.equal(reste.id, "refusee");
  assert.equal(reste.essais, 2);
  assert.equal(reste.motif, "nouveau motif : refus RLS");
});

test("renvoi : un incident passager (réseau) arrête tout, rien n'est perdu", async () => {
  const { o } = ouvrir();
  garder(PROF, opNote("a", { periode: "S1" }), o);
  garder(PROF, opNote("b", { periode: "S2" }), o);
  const r = await renvoyerARenvoyer(PROF, {
    envoyer: async () => { throw Object.assign(new Error("Failed to fetch"), { status: 0 }); },
    estPassagere: () => true,
  }, o);
  assert.equal(r.restantes, 2);
  assert.deepEqual(saisiesARenvoyer(PROF, o).map((e) => [e.id, e.essais]), [["a", 1], ["b", 1]]);
});

test("retirer : la saisie n'est plus renvoyée", () => {
  const { o } = ouvrir();
  garder(PROF, opNote("a", { periode: "S1" }), o);
  garder(PROF, opNote("b", { periode: "S2" }), o);
  retirerARenvoyer(PROF, ["a"], o);
  assert.deepEqual(saisiesARenvoyer(PROF, o).map((e) => e.id), ["b"]);
  retirerARenvoyer(PROF, ["b"], o);
  assert.equal(o.stockage.getItem("LC_saisies_a_renvoyer"), null, "stockage nettoyé");
});

// Miroir factice : getAll / getOptional sur des lignes en mémoire.
function miroir(lignes = {}) {
  return {
    async getAll(sql, params) {
      const table = sql.match(/FROM (\w+)/)?.[1];
      return (lignes[table] || []).filter((l) => l.eleve_id === params[0] && l.id !== params[1]);
    },
    async getOptional(sql, params) {
      if (/FROM ecoles/.test(sql)) return lignes.ecoles?.[0] || null;
      const table = sql.match(/FROM (\w+)/)?.[1];
      return (lignes[table] || []).find((l) => l.id === params[0]) || null;
    },
  };
}

test("vérification avant renvoi : note ressaisie depuis, ligne disparue, ou rien de neuf", async () => {
  const entree = { op: "PUT", table: "notes", id: "n1", cle: cleSaisie("notes", noteSaisie("n1")) };
  assert.equal(await verifierSaisie(miroir({ notes: [] }), entree), null, "rien sur l'appareil : on renvoie");
  assert.equal(await verifierSaisie(miroir({ notes: [noteSaisie("n9", { matiere: "éducation civique & morale" })] }), entree),
    "remplacee", "ressaisie depuis (même sans majuscule) : la plus récente l'emporte");
  assert.equal(await verifierSaisie(miroir({ notes: [noteSaisie("n9", { periode: "S2" })] }), entree), null,
    "une autre évaluation ne remplace rien");
  const patch = { op: "PATCH", table: "notes", id: "n5", opData: { note: 12 } };
  assert.equal(await verifierSaisie(miroir({ notes: [] }), patch), "remplacee", "note supprimée entre-temps");
  assert.equal(await verifierSaisie(miroir({ notes: [noteSaisie("n5")] }), patch), null);
});

test("journal : une note refusée est lisible et dit si elle est gardée sur l'appareil", () => {
  const resume = resumeRefus({ table: "notes", operation: "PUT", donnees: noteSaisie("n1"), eleve: ELEVE });
  assert.deepEqual(resume, {
    genre: "note", sorte: "ajout", eleveId: "el-1", nom: "ÉLÈVE Test", classe: "7ème Année A",
    matiere: "Éducation Civique & Morale", type: "Devoir", periode: "S1", mois: "Oct", note: "14.5",
  });
  assert.equal(libelleSaisie(resume), "ÉLÈVE Test (7ème Année A) · Éducation Civique & Morale · Devoir S1 Oct : 14,5");
  const gardee = ligneJournalRefus({ table: "notes", operation: "PUT", id: "n1", donnees: noteSaisie("n1"), motif: "hors périmètre.", eleve: ELEVE, garde: true });
  assert.equal(gardee.action, "Note refusée par le serveur");
  assert.match(gardee.details, /^ÉLÈVE Test \(7ème Année A\) · .* — hors périmètre\. Gardée sur l'appareil de son auteur/);
  assert.equal(gardee.refus.donnees.note, 14.5, "la donnée reste au journal");
  const perdue = ligneJournalRefus({ table: "notes", operation: "PATCH", id: "n1", donnees: noteSaisie("n1"), motif: "x", eleve: ELEVE });
  assert.equal(perdue.action, "Modification de note refusée par le serveur");
  assert.match(perdue.details, /Non gardée sur l'appareil : à ressaisir\.$/);
  const absence = resumeRefus({ table: "absences", operation: "DELETE", donnees: { eleve_id: "el-1", type: "Retard", date: "2026-11-12", heure_debut: "08:00" }, eleve: ELEVE });
  assert.equal(libelleSaisie(absence), "ÉLÈVE Test (7ème Année A) · Retard du 12/11/2026 à 08:00");
  assert.equal(ligneJournalRefus({ table: "absences", operation: "DELETE", donnees: {}, motif: "x" }).action,
    "Suppression d'absence refusée par le serveur");
});

test("journal : l'issue d'une saisie gardée (acceptée ou retirée) garde un objet `refus`, seule ligne qu'un enseignant peut écrire", () => {
  const resume = resumeRefus({ table: "notes", operation: "PUT", donnees: noteSaisie("n1"), eleve: ELEVE });
  const ok = ligneJournalRenvoi({ table: "notes", operation: "PUT", id: "n1", resume, issue: "acceptee" });
  assert.equal(ok.action, "Note renvoyée et enregistrée");
  assert.equal(ok.details, libelleSaisie(resume));
  assert.deepEqual(ok.refus, { table: "notes", operation: "PUT", id: "n1", renvoi: "acceptee" });
  const remplacee = ligneJournalRenvoi({ table: "notes", operation: "PUT", id: "n1", resume, issue: "remplacee" });
  assert.equal(remplacee.action, "Note refusée, remplacée par une saisie plus récente");
  assert.equal(remplacee.refus.renvoi, "remplacee");
  const retiree = ligneJournalRenvoi({ table: "absences", operation: "PUT", id: "a1", resume: {}, issue: "retiree" });
  assert.equal(retiree.action, "Absence refusée, retirée de l'appareil");
  assert.match(retiree.details, /N'EST PAS dans la base/);
  assert.equal(typeof retiree.refus, "object");
});

test("garde du connecteur : la note refusée est confiée à l'appareil, et le journal le dit", async () => {
  _reinitialiserGardeRefus();
  const executees = [];
  const db = { ...miroir({ eleves: [ELEVE], ecoles: [{ id: ECOLE }] }), async execute(sql, params) { executees.push({ sql, params }); } };
  const confiees = [];
  const op = opNote("n1");
  const motif = await garderRefus(db, op, Object.assign(new Error("new row violates row-level security policy"), { code: "42501" }), {
    stockage: stockageMemoire(),
    aRenvoyer: (saisie) => { confiees.push(saisie); return true; },
  });
  assert.match(motif, /row-level security/);
  assert.equal(confiees.length, 1);
  assert.equal(confiees[0].resume.nom, "ÉLÈVE Test", "le nom de l'élève est lu sur l'appareil");
  assert.equal(confiees[0].donnees.note, 14.5);
  assert.equal(executees.length, 1);
  const ligne = JSON.parse(executees[0].params[2]);
  assert.equal(ligne.action, "Note refusée par le serveur");
  assert.match(ligne.details, /Gardée sur l'appareil de son auteur/);

  // Sans garde possible : le journal dit de ressaisir.
  const executees2 = [];
  const db2 = { ...db, async execute(sql, params) { executees2.push({ sql, params }); } };
  await garderRefus(db2, opNote("n2"), new Error("refus"), { stockage: stockageMemoire(), aRenvoyer: () => false });
  assert.match(JSON.parse(executees2[0].params[2]).details, /Non gardée sur l'appareil : à ressaisir\./);
});

test("branchements : le connecteur garde au nom de l'auteur, le client renvoie, le bandeau est affiché partout", () => {
  const connecteur = lire("../src/backend/powersync/connector.js");
  assert.match(connecteur, /surRefus: \(op, err\) => signalerRefus\(database, op, err, uid\)/, "saisies mises de côté");
  assert.match(connecteur, /surRefus: \(op, err\) => signalerRefus\(database, op, err, this\.uid\)/, "file d'envoi");
  assert.match(connecteur, /aRenvoyer: \(\{ donnees, resume, motif: m \}\) => garderARenvoyer\(uid, op,/);
  assert.match(connecteur, /session\.user\?\.id !== uid\) return null;\s+await rafraichirPerimetre\(\{ force: true \}\)/,
    "renvoi avec la session de l'auteur seulement, après remise à jour de ses classes");
  const client = lire("../src/backend/powersync/client.js");
  assert.match(client, /programmerRenvoi\(uid\);\s+programmerRenvoiRefus\(uid\);/);
  assert.match(client, /INTERVALLE_RENVOI_REFUS = 15 \* 60_000/);
  assert.match(client, /addEventListener\("online", ecouteReseau\)/);
  assert.match(lire("../src/components/app/AppShell.jsx"), /<BandeauARenvoyer t=\{p\.t\} \/>/);
  assert.match(lire("../src/components/PortailEnseignant.jsx"), /<BandeauARenvoyer t=\{t\} \/>/);
  // Journal : la catégorie « Saisies refusées » regroupe toutes les lignes qui portent un `refus`.
  assert.match(lire("../src/components/historique/historique-categories.js"), /h\.refus && typeof h\.refus === "object"/);
});

test("textes : le bandeau et le filtre du journal existent dans les trois langues", () => {
  const cles = ["titre", "consigne", "renvoyer", "enCours", "retirer", "retirerAide", "confirmRetirer", "note",
    "absence", "absenceHeure", "modification", "suppression", "motif", "essais", "resultat", "resultatRien", "masquer", "afficher"];
  for (const langue of ["fr", "en", "ar"]) {
    const l = JSON.parse(lire(`../src/i18n/locales/${langue}.json`));
    for (const k of cles) assert.ok(l.aRenvoyer?.[k], `${langue} : aRenvoyer.${k}`);
    assert.ok(l.historiqueActions?.categories?.refus, `${langue} : historiqueActions.categories.refus`);
    assert.match(l.aRenvoyer.titre, /\{\{nombre\}\}/);
    assert.match(l.aRenvoyer.note, /\{\{eleve\}\}.*\{\{note\}\}/);
  }
});
