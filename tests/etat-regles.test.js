// Règles pures de la fonction Edge `etat` (supabase/functions/etat/regles.ts).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  DOMAINE_ETAT, SELECT_ELEVE, TERRITOIRE_DU_NIVEAU, codesPossibles, eleveDepuisLigne, emailAgent, memeNomEcole, motDePasseTemporaire,
  peutInscrireEcole, schoolInfoEtat, validerEcole, validerFiche, validerLogin,
} from "../supabase/functions/etat/regles.ts";
import { etatEmailFor } from "../src/backend.js";
import { GERE_SES_SECTEURS, INSCRIT_ECOLES, NIVEAUX_GERES, TERRITOIRE_DU_NIVEAU as NIVEAUX_ECRAN } from "../src/session-etat.js";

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

// ── Une DSEE inscrit une école ──
const FICHE_ECOLE = { nom: "École Test", ville: "Coyah", statut: "public", responsable: "Directeur Test", telephone: "622 00 01 11" };

test("seul un agent de DSEE au mot de passe déjà choisi inscrit une école ; l'écran suit la même règle", () => {
  const agent = (niveau, plus = {}) => ({ id: TERRITOIRE, niveau, territoire_id: TERRITOIRE, premiere_co: false, ...plus });
  for (const niveau of Object.keys(TERRITOIRE_DU_NIVEAU)) {
    assert.equal(peutInscrireEcole(agent(niveau)), niveau === "dsee", niveau);
    assert.equal(INSCRIT_ECOLES.has(niveau), niveau === "dsee", niveau);
  }
  assert.equal(peutInscrireEcole(agent("dsee", { premiere_co: true })), false, "mot de passe temporaire");
  assert.equal(peutInscrireEcole(agent("dsee", { territoire_id: null })), false, "sans secteur");
});

test("fiche d'une école : nettoyée, et jamais de territoire, de partage ni de plan venus de l'écran", () => {
  const { ecole } = validerEcole({ ...FICHE_ECOLE, nom: "  École   Test ", territoireId: TERRITOIRE, partage: true, plan: "premium" });
  assert.deepEqual(ecole, { nom: "École Test", ville: "Coyah", statut: "public", responsable: "Directeur Test", telephone: "622000111" });
  assert.equal(validerEcole({ ...FICHE_ECOLE, statut: "autre" }).ecole.statut, "prive");
});

test("fiche d'une école incomplète, ou nom qui ferait un code réservé : refusée", () => {
  for (const champ of ["nom", "ville", "responsable", "telephone"]) assert.ok("error" in validerEcole({ ...FICHE_ECOLE, [champ]: " " }), champ);
  assert.ok("error" in validerEcole({ ...FICHE_ECOLE, telephone: "622 00" }));
  // « etat » et « superadmin » ne sont pas des écoles ; un numéro est l'espace d'un enseignant.
  for (const nom of ["État", "Superadmin", "622000111", "622000111-2", "مدرسة"]) assert.ok("error" in validerEcole({ ...FICHE_ECOLE, nom }), nom);
});

test("codes d'une école : le nom, puis le nom et la ville, puis un rang, sans doublon ni dépassement", () => {
  const codes = codesPossibles("École Test", "Coyah");
  assert.deepEqual(codes.slice(0, 3), ["ecole-test", "ecole-test-coyah", "ecole-test-coyah-2"]);
  for (const liste of [codes, codesPossibles("Groupe scolaire au nom vraiment très long de la ville", "Coyah")]) {
    assert.equal(new Set(liste).size, liste.length);
    // Écrits tels quels dans un filtre : rien d'autre que ces caractères.
    for (const code of liste) assert.match(code, /^[a-z0-9-]{2,40}$/);
  }
});

test("même nom d'école malgré les accents, les majuscules et la ponctuation", () => {
  assert.ok(memeNomEcole("École Primaire  de Test", "ecole primaire de test"));
  assert.ok(!memeNomEcole("École Test 1", "École Test 2"));
});
