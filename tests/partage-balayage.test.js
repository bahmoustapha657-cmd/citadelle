// Équipes de balayage partagées entre le maître et le bureau du chef de
// section : une fausse base qui tient les versions comme la vraie
// (service_balayage_enregistrer). Identifiants inventés.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

import { DISPENSE } from "../src/documents-classe.js";
import { creerPartageBalayage, garderService, lireService } from "../src/partage-balayage.js";
import { isTitulaireSection } from "../src/backend/teacher-scope.js";

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];
const memoire = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m };
};
const CLE = { ownerId: "u1", annee: "2026-2027", classe: "CM2" };

function fausseBase() {
  const base = { ligne: null, panne: null, envois: 0 };
  base.pour = (nom) => ({
    lire: async () => { if (base.panne) throw new Error(base.panne); return base.ligne && { ...base.ligne }; },
    enregistrer: async ({ semaines, jours, affectations, version }) => {
      if (base.panne) throw new Error(base.panne);
      base.envois += 1;
      if (base.ligne && base.ligne.version !== version) return { ...base.ligne, conflit: true };
      base.ligne = { semaines, jours, affectations, version: (base.ligne?.version || 0) + 1, modifiePar: nom, modifieLe: "2026-12-29T10:00:00Z" };
      return { ...base.ligne, conflit: false };
    },
  });
  return base;
}
const appareil = (base, nom, stockage = memoire(), jours = JOURS) =>
  creerPartageBalayage({ contexte: { ...CLE, ownerId: nom }, jours, stockage, ...base.pour(nom) });

test("copie de l'appareil : relue telle quelle, refaite si les jours de classe changent", () => {
  const stockage = memoire();
  const vide = { semaines: 1, affectations: {}, version: 0, aEnvoyer: false };
  assert.deepEqual(lireService(CLE, JOURS, stockage), vide);
  const service = { semaines: 2, affectations: { a: 3, b: DISPENSE }, version: 4, aEnvoyer: false };
  assert.equal(garderService(CLE, JOURS, service, stockage), true);
  assert.deepEqual(lireService(CLE, JOURS, stockage), service);
  assert.deepEqual(lireService(CLE, [...JOURS, "Samedi"], stockage).affectations, { b: DISPENSE });
  assert.deepEqual(lireService({ ...CLE, classe: "CM1" }, JOURS, stockage), vide);
  assert.deepEqual(lireService({ ...CLE, ownerId: "u2" }, JOURS, stockage), vide);
  stockage.m.set([...stockage.m.keys()][0], "{abîmé");
  assert.deepEqual(lireService(CLE, JOURS, stockage), vide);
  assert.equal(garderService(CLE, JOURS, service, { setItem() { throw new Error("plein"); } }), false);
});

test("le maître change, le bureau voit les mêmes équipes, et l'inverse", async () => {
  const base = fausseBase();
  const maitre = appareil(base, "maitre");
  assert.equal(maitre.etat().statut, "lecture");
  await maitre.synchroniser();
  assert.equal(maitre.etat().statut, "aucun");
  await maitre.changer({ semaines: 1, affectations: { a: 2 } });
  assert.equal(maitre.etat().statut, "partage");

  const bureau = appareil(base, "bureau");
  await bureau.synchroniser();
  assert.deepEqual(bureau.etat().service.affectations, { a: 2 });
  assert.equal(bureau.etat().par, "maitre");
  await bureau.changer({ semaines: 1, affectations: { a: DISPENSE } });
  await maitre.synchroniser();
  assert.deepEqual([maitre.etat().service.affectations, maitre.etat().par, maitre.etat().statut], [{ a: DISPENSE }, "bureau", "partage"]);
});

test("sans réseau : gardé sur l'appareil, partagé à la réouverture", async () => {
  const base = fausseBase();
  const stockage = memoire();
  const maitre = appareil(base, "maitre", stockage);
  await maitre.synchroniser();
  base.panne = "Failed to fetch";
  await maitre.changer({ semaines: 1, affectations: { a: 1 } });
  assert.equal(maitre.etat().statut, "horsLigne");
  assert.equal(base.ligne, null);
  base.panne = null;
  const rouvert = appareil(base, "maitre", stockage);
  await rouvert.synchroniser();
  assert.deepEqual([base.ligne.affectations, rouvert.etat().statut], [{ a: 1 }, "partage"]);
});

test("changement hors ligne sur des équipes dépassées : les dernières gagnent, et c'est dit", async () => {
  const base = fausseBase();
  const maitre = appareil(base, "maitre");
  const bureau = appareil(base, "bureau");
  await maitre.changer({ semaines: 1, affectations: { a: 0 } });
  await bureau.synchroniser();
  base.panne = "timeout";
  await maitre.changer({ semaines: 1, affectations: { a: 1 } });
  base.panne = null;
  await bureau.changer({ semaines: 1, affectations: { a: 4 } });
  await maitre.synchroniser();
  assert.deepEqual([maitre.etat().statut, maitre.etat().par, maitre.etat().service.affectations], ["remplace", "bureau", { a: 4 }]);
  assert.deepEqual(base.ligne.affectations, { a: 4 });
  // Et son prochain changement passe.
  await maitre.changer({ semaines: 1, affectations: { a: 2 } });
  assert.deepEqual([maitre.etat().statut, base.ligne.affectations], ["partage", { a: 2 }]);
});

test("envoi arrivé dont la réponse s'est perdue : pas un conflit", async () => {
  const base = fausseBase();
  const vrai = base.pour("maitre");
  let perdue = true;
  const partage = creerPartageBalayage({
    contexte: CLE, jours: JOURS, stockage: memoire(), lire: vrai.lire,
    enregistrer: async (s) => { const r = await vrai.enregistrer(s); if (perdue) { perdue = false; throw new Error("timeout"); } return r; },
  });
  await partage.changer({ semaines: 1, affectations: { a: 1 } });
  assert.equal(partage.etat().statut, "horsLigne");
  await partage.synchroniser();
  assert.deepEqual([partage.etat().statut, partage.etat().service.version, base.envois], ["partage", 1, 1]);
});

test("changements rapprochés : le dernier arrive en base, avec la bonne version", async () => {
  const base = fausseBase();
  const maitre = appareil(base, "maitre");
  const premier = maitre.changer({ semaines: 1, affectations: { a: 0 } });
  maitre.changer({ semaines: 1, affectations: { a: 1 } });
  maitre.changer({ semaines: 1, affectations: { a: 2 } });
  await premier;
  assert.deepEqual([base.ligne.affectations, base.ligne.version, maitre.etat().service.aEnvoyer, maitre.etat().statut], [{ a: 2 }, 2, false, "partage"]);
});

test("refus de l'école : dit, et gardé sur l'appareil ; équipes d'avant le partage : envoyées", async () => {
  const base = fausseBase();
  const maitre = appareil(base, "maitre");
  await maitre.synchroniser();
  base.panne = "Accès refusé.";
  await maitre.changer({ semaines: 1, affectations: { a: 3 } });
  assert.deepEqual([maitre.etat().statut, maitre.etat().service.affectations], ["refus", { a: 3 }]);
  base.panne = null;

  const stockage = memoire();
  stockage.setItem("lc-balayage:ancien|2026-2027|CM2", JSON.stringify({ jours: JOURS, semaines: 1, affectations: { a: 1 } }));
  const ancien = appareil(base, "ancien", stockage);
  await ancien.synchroniser();
  assert.deepEqual(base.ligne.affectations, { a: 1 });
});

test("au secondaire, réservé au bureau : même règle au portail et en base", () => {
  assert.deepEqual(["prescolaire", "primaire", "college", "lycee", "secondaire", ""].filter(isTitulaireSection), ["prescolaire", "primaire"]);
  const dossier = new URL("../supabase/migrations/", import.meta.url);
  const sql = readFileSync(new URL(readdirSync(dossier).find((f) => f.endsWith("_services_balayage_partages.sql")), dossier), "utf8");
  assert.match(sql, /function public\.maitre_de_classe[^]*?p_section::text in \('prescolaire', 'primaire'\) and exists/);
});
