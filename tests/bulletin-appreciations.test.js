import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
// Fenêtre d'impression factice : garde le document écrit.
const documents = [];
globalThis.window = {
  open: () => ({ document: { write: (html) => documents.push(html), close() {} }, close() {} }),
  location: { origin: "https://exemple.test" },
};

const { buildBulletinAppreciationsHTML } = await import("../src/reports/bulletins/bulletin-appreciations.js");
const { PERIODE_ANNEE, imprimerBulletin, imprimerBulletinsGroupes } = await import("../src/reports/bulletins.js");

const ECOLE = { nom: "École Test", notationPrescolaire: "appreciations", modeleBulletin: "prestige" };
const enfant = (n, nom) => ({ _id: `e${n}`, nom, prenom: "Enfant", classe: "Moyenne Section", matricule: `M${n}` });
const A = enfant(1, "ALPHA"), B = enfant(2, "BETA");
const MATIERES = [{ nom: "Langage" }, { nom: "Graphisme" }, { nom: "Jamais évaluée" }];
const n = (eleveId, matiere, periode, note) => ({ eleveId, matiere, periode, note, type: "Devoir" });
const NOTES = [n("e2", "Langage", "T1", 9), n("e2", "Graphisme", "T1", 9), n("e1", "Langage", "T1", 4), n("e1", "Langage", "T2", 6)];
const texte = (html) => html.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("bulletin d'une période : un niveau par matière, ni note, ni moyenne, ni rang", () => {
  const t = texte(buildBulletinAppreciationsHTML({
    eleve: B, notes: NOTES, matieres: MATIERES, periode: "T1", periodes: ["T1", "T2"], schoolInfo: ECOLE, appreciation: "Très <bien>",
  }));
  assert.match(t, /Bulletin de la maternelle/);
  assert.equal(t.split("✓").length - 1, 2);
  assert.match(t, /Jamais évaluée Non évalué/);
  assert.match(t, /Très &lt;bien&gt;/);
  assert.doesNotMatch(t, /\/ ?10|Moyenne générale|Rang|Coef|Insuffisant/i);
});

test("bilan de l'année : le niveau de chaque période puis celui de l'année", () => {
  const t = texte(buildBulletinAppreciationsHTML({
    eleve: A, notes: NOTES, matieres: [{ nom: "Langage" }], periode: PERIODE_ANNEE, periodes: ["T1", "T2", "T3"], schoolInfo: ECOLE,
  }));
  assert.match(t, /Bilan de l'année en maternelle/);
  assert.match(t, /Langage AR EC — En cours d'acquisition/);
  assert.doesNotMatch(t, /__ANNEE__/);
});

test("impression groupée : ordre alphabétique (pas de classement), matières évaluées seulement", async () => {
  documents.length = 0;
  await imprimerBulletinsGroupes([B, A], NOTES, MATIERES, "T1", "prescolaire", 10, ECOLE, "Moyenne Section", () => MATIERES, { e1: "Mot pour A" }, ["T1", "T2"]);
  assert.equal(documents.length, 1);
  const t = texte(documents[0]);
  assert.ok(t.indexOf("ALPHA") < t.indexOf("BETA"));
  assert.match(t, /Mot pour A/);
  assert.doesNotMatch(t, /Jamais évaluée|Moyenne générale/);
});

test("impression d'un élève : appréciations en maternelle seulement, chiffres ailleurs et par défaut", async () => {
  const imprimer = async (niveau, ecole) => {
    documents.length = 0;
    await imprimerBulletin(A, NOTES, MATIERES, "T1", niveau, 10, ecole, { allEleves: [A, B], allNotes: NOTES, periodes: ["T1", "T2"] });
    return texte(documents[0]);
  };
  assert.match(await imprimer("prescolaire", ECOLE), /Bulletin de la maternelle/);
  assert.doesNotMatch(await imprimer("prescolaire", { ...ECOLE, notationPrescolaire: "chiffres" }), /Bulletin de la maternelle/);
  assert.doesNotMatch(await imprimer("primaire", ECOLE), /Bulletin de la maternelle/);
});
