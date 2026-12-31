// Règles pures de la fonction Edge `etat` (supabase/functions/etat/regles.ts).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  DOMAINE_ETAT, SELECT_ELEVE, TERRITOIRE_DU_NIVEAU, eleveDepuisLigne, emailAgent, motDePasseTemporaire, schoolInfoEtat, validerFiche, validerLogin,
} from "../supabase/functions/etat/regles.ts";
import { etatEmailFor } from "../src/backend.js";
import { GERE_SES_SECTEURS, NIVEAUX_GERES, TERRITOIRE_DU_NIVEAU as NIVEAUX_ECRAN } from "../src/session-etat.js";

const TERRITOIRE = "10000000-0000-4000-8000-000000000001";

test("l'adresse technique d'un agent est la même côté serveur et côté connexion", () => {
  assert.equal(emailAgent("agent.test"), `agent.test@${DOMAINE_ETAT}`);
  assert.equal(etatEmailFor(" Agent.Test "), emailAgent("agent.test"));
});

test("un agent sans territoire n'est jamais pris pour le ministère par oubli", () => {
  for (const niveau of ["ire", "dpe", "dce", "dsee"]) {
    assert.ok("error" in validerFiche({ nom: "Agent Test", niveau }), niveau);
    assert.ok("error" in validerFiche({ nom: "Agent Test", niveau, territoireId: "Boké" }), niveau);
    assert.equal(validerFiche({ nom: "Agent Test", niveau, territoireId: TERRITOIRE }).fiche.territoire_id, TERRITOIRE);
  }
  // Le ministère n'a pas de territoire, même si l'écran en envoie un.
  assert.equal(validerFiche({ nom: "Agent Test", niveau: "ministere", territoireId: TERRITOIRE }).fiche.territoire_id, null);
});

test("niveau inconnu, hérité d'Object, ou nom vide : refusés", () => {
  for (const niveau of ["", "superadmin", "constructor", "toString"]) assert.ok("error" in validerFiche({ nom: "Agent Test", niveau, territoireId: TERRITOIRE }), niveau);
  assert.ok("error" in validerFiche({ nom: " ", niveau: "ministere" }));
});

test("les niveaux sont ceux de la base", () => {
  const sql = fs.readFileSync(new URL("../supabase/migrations/20261219165400_tableau_bord_etat.sql", import.meta.url), "utf8");
  const liste = /niveau in \(([^)]*)\)/.exec(sql)[1].match(/'(\w+)'/g).map((x) => x.slice(1, -1));
  assert.deepEqual(Object.keys(TERRITOIRE_DU_NIVEAU), liste);
  assert.deepEqual(NIVEAUX_ECRAN, TERRITOIRE_DU_NIVEAU, "l'écran du superadmin propose les mêmes territoires");
});

test("identifiant : même règle qu'en base", () => {
  assert.equal(validerLogin(" DPE.Boke ").login, "dpe.boke");
  for (const mauvais of ["ab", "é.test", "a b c", "-abc", "x@y.z", "a".repeat(41)]) assert.ok("error" in validerLogin(mauvais), mauvais);
});

test("mot de passe temporaire : 12 caractères qui ne se confondent pas, tirage sans biais", () => {
  const vus = new Set();
  for (let i = 0; i < 200; i++) {
    const mdp = motDePasseTemporaire();
    assert.match(mdp, /^[a-zA-Z2-9]{12}$/);
    assert.doesNotMatch(mdp, /[lIO01]/);
    vus.add(mdp);
  }
  assert.equal(vus.size, 200);
  // Les octets hors du plus grand multiple de l'alphabet sont rejetés.
  const suites = [new Uint8Array(24).fill(255), new Uint8Array(24).fill(0)];
  assert.equal(motDePasseTemporaire(() => suites.shift()), "a".repeat(12));
});

test("élèves : ni nom, ni matricule, ni contact ne sont lus", () => {
  const colonnes = SELECT_ELEVE.split(",");
  for (const interdit of ["nom", "prenom", "matricule", "ien", "filiation", "tuteur", "contact_tuteur", "photo", "domicile", "date_naissance", "extra", "*"]) {
    assert.ok(!colonnes.includes(interdit), interdit);
  }
  const e = eleveDepuisLigne({ id: "1", section: "primaire", classe: "1ère Année", sexe: "F", statut: "Actif", inscriptionPayee: true, dateDepart: null });
  assert.deepEqual([e._id, e.section, e.sexe, e.inscriptionPayee], ["1", "primaire", "F", true]);
});

test("école sans année réglée : l'année du jour, rentrée en octobre", () => {
  const info = schoolInfoEtat({ periodicitePrimaire: "mensuel" }, new Date(Date.UTC(2026, 11, 19)));
  assert.deepEqual([info.anneeScolaire, info.moisDebut, info.periodicitePrimaire], ["2026-2027", "Octobre", "mensuel"]);
});

test("chaque niveau gère celui juste en dessous : l'écran suit la base (etat_droit_sur)", () => {
  const sql = fs.readFileSync(new URL("../supabase/migrations/20261231150249_echelons_etat.sql", import.meta.url), "utf8");
  const fonction = sql.slice(sql.indexOf("function public.etat_droit_sur"), sql.indexOf("function public.etat_agent_connecte"));
  const base = {};
  for (const [, gestionnaire, regle] of fonction.matchAll(/when '(\w+)' then (p_niveau [^\n]*?) and t\./g)) {
    base[gestionnaire] = (regle.match(/'(\w+)'/g) || []).map((x) => x.slice(1, -1));
  }
  const geres = Object.fromEntries(Object.entries(NIVEAUX_GERES).filter(([, n]) => n.length));
  assert.deepEqual(base, geres);
  // Toujours un niveau plus bas, jamais le sien ni un plus haut.
  const rang = Object.keys(TERRITOIRE_DU_NIVEAU);
  for (const [g, liste] of Object.entries(NIVEAUX_GERES)) {
    for (const n of liste) assert.ok(rang.indexOf(n) > rang.indexOf(g), `${g} → ${n}`);
  }
  assert.deepEqual(Object.keys(NIVEAUX_GERES), rang);
  assert.deepEqual([...GERE_SES_SECTEURS].sort(), ["dce", "dpe"]);
});
