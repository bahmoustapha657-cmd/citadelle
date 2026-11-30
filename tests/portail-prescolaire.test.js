import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  isTitulaireSection, normalizeSection, noteBelongsToTeacherScope, teacherCollectionSlug,
} from "../src/backend/teacher-scope.js";
import { resolveCollection } from "../src/backend/collection-map.js";
import { SECTIONS_ECOLE } from "../src/constants.js";
import { peutGererRole } from "../supabase/functions/account-manage/droits.ts";
import {
  classesDuPerimetre, ecrirePerimetre, perimetrePourCompte, profilCompte, repriseMaternelle,
} from "../supabase/_comptes-enseignants.mjs";
import { classesBrutes, predicatClasse } from "../src/backend/perimetre-enseignant.js";
import { mettreAJourPerimetre } from "../supabase/functions/account-manage/perimetre.ts";

// La maternelle (« prescolaire ») de bout en bout dans le portail enseignant :
// section et collections lues (teacher-scope.js, teacher-portal-supabase.js),
// création des comptes (Edge Function account-manage), RLS
// (teacher_can_write_note) et reprise des comptes créés « primaire »
// (supabase/reprendre-comptes-prescolaire.mjs).

test("portail : un compte de maternelle lit les collections de la MATERNELLE, plus celles du collège", () => {
  assert.equal(normalizeSection("prescolaire"), "prescolaire");
  assert.equal(normalizeSection(" Prescolaire "), "prescolaire");
  assert.equal(teacherCollectionSlug("prescolaire"), "Prescolaire");
  // Sections historiques et inconnues : inchangées.
  assert.equal(normalizeSection("secondaire"), "college");
  assert.equal(normalizeSection("lycee"), "lycee");
  assert.equal(normalizeSection(""), "college");
  assert.equal(normalizeSection("inconnue"), "college");
});

test("portail : pour chaque section de l'école, les lignes lues et écrites sont celles de SA section", () => {
  // Collections de fetchTeacherPortal, saveNote(s) et saveIncident.
  const collections = (C) => [
    `classes${C}`, `classes${C}_emplois`, `classes${C}_matieres`, `ens${C}`,
    `ens${C}_enseignements`, `eleves${C}`, `eleves${C}_absences`, `notes${C}`,
  ];
  for (const section of SECTIONS_ECOLE) {
    for (const nom of collections(teacherCollectionSlug(section))) {
      assert.equal(resolveCollection(nom)?.section, section, `${section} → ${nom}`);
    }
  }
});

test("titulaire multi-matières : maternelle et primaire, pas le secondaire", () => {
  for (const s of ["prescolaire", "primaire", "Primaire"]) assert.equal(isTitulaireSection(s), true, s);
  for (const s of ["college", "lycee", "secondaire", "", undefined]) assert.equal(isTitulaireSection(s), false, String(s));
});

test("notes affichées en maternelle : toutes les matières de la classe, jamais les élèves d'ailleurs", () => {
  const ids = new Set(["e1"]);
  const noms = new Set(["awa camara"]);
  for (const matiere of ["Langage et Communication", "Graphisme et Écriture"]) {
    assert.equal(noteBelongsToTeacherScope({ eleveId: "e1", matiere }, ids, "", noms, "prescolaire"), true, matiere);
  }
  assert.equal(noteBelongsToTeacherScope({ eleveId: "e2", matiere: "Langage et Communication" }, ids, "", noms, "prescolaire"), false);
  // Traitée comme le secondaire, une titulaire sans matière de profil ne voyait rien.
  assert.equal(noteBelongsToTeacherScope({ eleveId: "e1", matiere: "Langage et Communication" }, ids, "", noms, "college"), false);
});

test("account-manage : la Direction primaire gère aussi les enseignants de maternelle", () => {
  assert.equal(peutGererRole("primaire", "enseignant", "prescolaire"), true);
  assert.equal(peutGererRole("primaire", "enseignant", "primaire"), true);
  // Ce qui reste refusé.
  assert.equal(peutGererRole("primaire", "enseignant", "college"), false);
  assert.equal(peutGererRole("primaire", "enseignant", undefined), false);
  assert.equal(peutGererRole("primaire", "parent", "prescolaire"), false);
  assert.equal(peutGererRole("primaire", "direction", "prescolaire"), false);
  assert.equal(peutGererRole("college", "enseignant", "prescolaire"), false);
  assert.equal(peutGererRole("comptable", "enseignant", "prescolaire"), false);
  // Inchangé pour les autres appelants.
  assert.equal(peutGererRole("college", "enseignant", "lycee"), true);
  assert.equal(peutGererRole("direction", "enseignant", "prescolaire"), true);
  assert.equal(peutGererRole("admin", "enseignant", "prescolaire"), true);
  assert.equal(peutGererRole("staff", "enseignant", "prescolaire", false), false);
  assert.equal(peutGererRole("staff", "enseignant", "prescolaire", true), true);
});

test("account-manage : index.ts applique droits.ts, sans copie locale des règles", () => {
  const source = readFileSync(new URL("../supabase/functions/account-manage/index.ts", import.meta.url), "utf8");
  assert.match(source, /import \{[^}]*\bpeutGererRole\b[^}]*\} from "\.\/droits\.ts";/);
  assert.doesNotMatch(source, /function peutGererRole/);
});

test("RLS : teacher_can_write_note dispense la maternelle du filtre matière, à l'identique dans les deux fichiers", () => {
  const sql = (fichier) => readFileSync(new URL(`../supabase/historique/${fichier}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const definition = (texte) => texte.match(/create or replace function teacher_can_write_note\([\s\S]*?\n\$\$;/)?.[0];
  const canonique = definition(sql("teacher-security.sql"));
  const correctif = definition(sql("prescolaire-3-enseignants.sql"));
  const rattachement = definition(sql("matieres-rattachement.sql"));
  assert.ok(canonique && correctif && rattachement, "définition présente dans les trois fichiers");
  assert.equal(correctif, canonique, "prescolaire-3-enseignants.sql reprend teacher-security.sql tel quel");
  assert.equal(rattachement, canonique, "matieres-rattachement.sql reprend teacher-security.sql tel quel");
  // Secondaire : la matière du profil, ou une matière qui lui est rattachée.
  assert.match(canonique, /m\.extra->>'rattachement'/);
  // Comparaison en ::text : sur une base neuve, 'prescolaire' n'est pas encore
  // dans l'enum quand teacher-security.sql s'applique.
  assert.match(canonique, /ec\.section::text in \('primaire', 'prescolaire'\)/);
});

// ── Reprise des comptes de maternelle créés « primaire » ────────────────────

test("reprise : seuls les comptes « primaire » rattachés à une fiche de maternelle sont repris", () => {
  const ficheMaternelle = { id: "f1", section: "prescolaire" };
  const compte = (champs = {}) => ({
    role: "enseignant", section: "primaire", sections: ["primaire"], enseignant_id: "f1", ...champs,
  });
  const attendu = { section: "prescolaire", sections: ["prescolaire"] };
  assert.deepEqual(repriseMaternelle(compte(), ficheMaternelle), attendu);
  assert.deepEqual(repriseMaternelle(compte({ sections: null }), ficheMaternelle), attendu);
  // Pas concernés.
  assert.equal(repriseMaternelle(compte(), { id: "f2", section: "primaire" }), null, "enseignant du primaire");
  assert.equal(repriseMaternelle(compte(), null), null, "fiche introuvable");
  assert.equal(repriseMaternelle(compte({ section: "prescolaire" }), ficheMaternelle), null, "déjà repris");
  assert.equal(repriseMaternelle(compte({ role: "parent" }), ficheMaternelle), null);
  // Sections mêlées : signalé, jamais modifié.
  const mele = repriseMaternelle(compte({ sections: ["primaire", "college"] }), ficheMaternelle);
  assert.ok(mele.aExaminer, "cas à examiner");
  assert.equal(mele.section, undefined);
});

// Client Supabase simulé : filtres eq, pagination range, lecture simple,
// upsert et delete appliqués aux tables (l'écriture suivante les voit).
function faussebase(tables) {
  const lectures = [];
  const ecritures = [];
  const correspond = (filtres) => (r) => Object.entries(filtres).every(([k, v]) => r[k] === v);
  return {
    lectures,
    ecritures,
    tables,
    from(table) {
      const filtres = {};
      let suppression = false;
      const q = {
        select: () => q,
        order: () => q,
        eq: (colonne, valeur) => { filtres[colonne] = valeur; return q; },
        range: (de, a) => {
          lectures.push({ table, ...filtres, de });
          const lignes = (tables[table] || []).filter(correspond(filtres));
          return Promise.resolve({ data: lignes.slice(de, a + 1), error: null });
        },
        delete: () => { suppression = true; return q; },
        upsert: (lignes, options) => {
          ecritures.push({ table, upsert: lignes, options });
          const cles = options.onConflict.split(",");
          const cle = (r) => cles.map((k) => r[k]).join("|");
          const nouvelles = new Map(lignes.map((l) => [cle(l), l]));
          tables[table] = [...(tables[table] || []).filter((r) => !nouvelles.has(cle(r))), ...lignes];
          return Promise.resolve({ error: null });
        },
        then: (resoudre, rejeter) => {
          if (suppression) {
            ecritures.push({ table, delete: { ...filtres } });
            tables[table] = (tables[table] || []).filter((r) => !correspond(filtres)(r));
            return Promise.resolve({ error: null }).then(resoudre, rejeter);
          }
          const lignes = (tables[table] || []).filter(correspond(filtres));
          return Promise.resolve({ data: lignes, error: null }).then(resoudre, rejeter);
        },
      };
      return q;
    },
  };
}

test("reprise : le nouveau périmètre est lu dans la maternelle, pages au-delà de 1000 élèves comprises", async () => {
  const ecoleId = "ec1";
  const eleve = (i, section, classe) => ({ id: `e${String(i).padStart(5, "0")}`, ecole_id: ecoleId, section, classe, nom: "X", prenom: "Y" });
  const eleves = [
    eleve(1, "prescolaire", "Petite Section A"),
    ...Array.from({ length: 1000 }, (_, i) => eleve(i + 2, "prescolaire", "Moyenne Section A")),
    // Au-delà de la première page de 1000 : perdue sans pagination.
    eleve(2000, "prescolaire", "Petite Section B"),
    eleve(3000, "primaire", "1ère Année A"),
  ];
  const sb = faussebase({
    eleves,
    enseignants: [{ id: "f1", ecole_id: ecoleId, section: "prescolaire", nom: "Camara", prenom: "Awa", extra: { classeTitle: "Petite Section" } }],
  });
  const compte = {
    id: "c1", user_id: "u1", role: "enseignant", nom: "awa.camara",
    enseignant_id: "f1", enseignant_nom: "Awa Camara", section: "primaire", sections: ["primaire"], extra: {},
  };

  // Tel que créé jusqu'ici : lu dans le primaire, périmètre vide.
  assert.deepEqual(await perimetrePourCompte(sb, ecoleId, compte), { section: "primaire", classes: [] });

  const repris = { ...compte, ...repriseMaternelle(compte, { id: "f1", section: "prescolaire" }) };
  sb.lectures.length = 0;
  const perimetre = await perimetrePourCompte(sb, ecoleId, repris);
  assert.equal(perimetre.section, "prescolaire");
  assert.deepEqual(perimetre.classes.sort(), ["Petite Section A", "Petite Section B"]);
  assert.ok(sb.lectures.every((l) => l.section === "prescolaire"), "uniquement des lignes de la maternelle");
  assert.ok(sb.lectures.some((l) => l.table === "eleves" && l.de === 1000), "deuxième page lue");

  assert.deepEqual(await ecrirePerimetre(sb, ecoleId, repris, perimetre), { classes: 2, ajouts: 2, retraits: 0 });
  const [ajout, ...reste] = sb.ecritures;
  assert.deepEqual(reste, [], "rien à retirer : aucune ligne avant");
  assert.deepEqual(ajout.options, { onConflict: "compte_id,section,classe" });
  assert.deepEqual(ajout.upsert.map((l) => l.classe).sort(), ["Petite Section A", "Petite Section B"]);
  for (const ligne of ajout.upsert) {
    assert.deepEqual({ ...ligne, classe: undefined }, {
      compte_id: "c1", ecole_id: ecoleId, section: "prescolaire", classe: undefined, user_id: "u1",
    });
  }
});

test("périmètre : la fiche titulaire se résout en classes réelles d'élèves (logique pure)", () => {
  const u = profilCompte({ nom: "awa.camara", enseignant_id: "f1", enseignant_nom: "Awa Camara", section: "prescolaire" });
  const classes = classesDuPerimetre(u, {
    roster: [{ _id: "f1", nom: "Camara", prenom: "Awa", classeTitle: "Grande Section" }],
    eleves: [{ classe: "Grande Section A" }, { classe: "Grande Section B" }, { classe: "Moyenne Section A" }],
  });
  assert.deepEqual(classes.sort(), ["Grande Section A", "Grande Section B"]);
});

// ── Périmètre tenu à jour par le serveur (account-manage, action « perimetre ») ──

test("périmètre : ajoute d'abord ce qui manque, retire ensuite ce qui n'y est plus", async () => {
  const ecoleId = "ec1";
  const compte = { id: "c1", user_id: "u1", role: "enseignant" };
  const sb = faussebase({
    enseignant_classes: [
      { compte_id: "c1", ecole_id: ecoleId, section: "college", classe: "7ème A", user_id: "u1" },
      // Ligne écrite avant que user_id ne soit dupliqué : réécrite.
      { compte_id: "c1", ecole_id: ecoleId, section: "college", classe: "7ème B", user_id: null },
      { compte_id: "c1", ecole_id: ecoleId, section: "college", classe: "9ème A", user_id: "u1" },
      // Un autre compte : jamais touché.
      { compte_id: "c2", ecole_id: ecoleId, section: "college", classe: "9ème A", user_id: "u2" },
    ],
  });
  const r = await ecrirePerimetre(sb, ecoleId, compte, { section: "college", classes: ["7ème A", "7ème B", "8ème A"] });
  assert.deepEqual(r, { classes: 3, ajouts: 2, retraits: 1 });
  assert.deepEqual(sb.ecritures.map((e) => (e.upsert ? "upsert" : "delete")), ["upsert", "delete"],
    "ajout AVANT retrait : une note envoyée entre-temps n'est jamais refusée");
  assert.deepEqual(sb.ecritures[0].upsert.map((l) => l.classe), ["7ème B", "8ème A"]);
  assert.deepEqual(sb.ecritures[1].delete, { compte_id: "c1", section: "college", classe: "9ème A" });
  const lignes = (id) => sb.tables.enseignant_classes.filter((l) => l.compte_id === id).map((l) => l.classe).sort();
  assert.deepEqual(lignes("c1"), ["7ème A", "7ème B", "8ème A"]);
  assert.deepEqual(lignes("c2"), ["9ème A"]);

  // Déjà à jour : aucune écriture.
  sb.ecritures.length = 0;
  assert.deepEqual(await ecrirePerimetre(sb, ecoleId, compte, { section: "college", classes: ["7ème A", "7ème B", "8ème A"] }),
    { classes: 3, ajouts: 0, retraits: 0 });
  assert.deepEqual(sb.ecritures, []);
});

test("périmètre : emploi du temps, fiche, fiche de classe et rattachement comptent tous", () => {
  const u = profilCompte({
    nom: "prof.x", enseignant_id: "f1", enseignant_nom: "Prof X", section: "college", matiere: "Mathématiques 1",
    extra: { classesRattachees: ["10ème A"] },
  });
  const brutes = classesBrutes(u, {
    emplois: [{ enseignant: "Prof X", classe: "7ème A" }, { enseignant: "Autre Prof", classe: "7ème B" }],
    enseignements: [{ enseignantNom: "Prof X", classe: "8ème A" }],
    roster: [{ _id: "f1", nom: "X", prenom: "Prof", classe: "9ème A" }],
    classes: [{ nom: "11ème A", enseignantId: "f1" }, { nom: "11ème B", enseignantId: "f2" }],
  });
  assert.deepEqual(brutes.sort(), ["10ème A", "11ème A", "7ème A", "8ème A", "9ème A"]);
});

test("périmètre : une classe saisie couvre ses divisions, jamais une autre classe", () => {
  const dans = predicatClasse(["4ème Année", "7ème A"]);
  for (const classe of ["4ème Année", "4ème année A", " 4ème Année B ", "7ème A"]) assert.equal(dans(classe), true, classe);
  for (const classe of ["4ème Années", "14ème Année A", "3ème Année A", "7ème AB", "7ème", ""]) assert.equal(dans(classe), false, classe);
});

test("Edge account-manage : le périmètre du compte enseignant est recalculé côté serveur", async () => {
  const ecoleId = "ec1";
  const sb = faussebase({
    eleves: [
      { id: "e1", ecole_id: ecoleId, section: "college", classe: "7ème A", nom: "N", prenom: "P" },
      { id: "e2", ecole_id: ecoleId, section: "college", classe: "8ème A", nom: "N", prenom: "P" },
    ],
    emplois: [{ id: "x1", ecole_id: ecoleId, section: "college", classe: "7ème A", enseignant: "Prof X" }],
  });
  const compte = {
    id: "c1", user_id: "u1", ecole_id: ecoleId, role: "enseignant",
    nom: "prof.x", enseignant_nom: "Prof X", section: "college", matiere: "Mathématiques", extra: {},
  };
  assert.equal(await mettreAJourPerimetre(sb, { ...compte, role: "comptable" }), null, "pas un enseignant");
  assert.equal(await mettreAJourPerimetre(sb, { ...compte, ecole_id: null }), null, "sans école");
  assert.deepEqual(await mettreAJourPerimetre(sb, compte), { section: "college", classes: 1, ajouts: 1, retraits: 0 });
  assert.deepEqual(sb.tables.enseignant_classes.map((l) => l.classe), ["7ème A"]);
});
