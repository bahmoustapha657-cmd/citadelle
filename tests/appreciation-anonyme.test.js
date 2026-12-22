// Appréciations IA : ni le nom ni le prénom de l'élève ne partent chez le
// prestataire (src/appreciation-anonyme.js, src/backend/ia.js).
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { demandeSansNom, sansNom } from "../src/appreciation-anonyme.js";

test("le nom est retiré de la consigne, quels que soient accents et majuscules", () => {
  assert.equal(sansNom("Sékou progresse en maths.", "TOURE Sekou"), "l'élève progresse en maths.");
  assert.equal(sansNom("Encourager Mamadou Aliou BAH, bon trimestre.", "BAH Mamadou Aliou"), "Encourager l'élève, bon trimestre.");
  assert.equal(sansNom("Mamadou-Aliou doit relire.", "Bah Mamadou Aliou"), "l'élève doit relire.");
});

test("seuls les mots entiers du nom sont remplacés", () => {
  assert.equal(sansNom("Le bahut est loin.", "BAH Fatou"), "Le bahut est loin.");
  assert.equal(sansNom("Très bon travail.", ""), "Très bon travail.");
  assert.equal(sansNom(undefined, "BAH Fatou"), "");
});

test("la demande garde les résultats et perd le nom", () => {
  const demande = demandeSansNom({
    nom: "BAH Fatou", classe: "CM1", periode: "T1", moyenne: "14.20",
    notesMatieres: [{ matiere: "Calcul", moyenne: 15 }], consigne: "Fatou participe bien.",
  });
  assert.deepEqual(demande, {
    classe: "CM1", periode: "T1", moyenne: "14.20",
    notesMatieres: [{ matiere: "Calcul", moyenne: 15 }], consigne: "l'élève participe bien.",
  });
});

test("ce qui est réellement envoyé à la fonction ia ne contient pas le nom", async () => {
  const envois = [];
  mock.module(new URL("../src/supabaseClient.js", import.meta.url).href, {
    namedExports: {
      getSupabase: () => ({ functions: { invoke: async (nom, { body }) => { envois.push({ nom, body }); return { data: { ok: true, result: "Bien." } }; } } }),
    },
  });
  const { genererAppreciation } = await import("../src/backend/ia.js");
  const r = await genererAppreciation({ nom: "KABA Mariama", classe: "7ème A", periode: "S1", consigne: "Mariama KABA est sérieuse." });
  assert.equal(r.result, "Bien.");
  assert.equal(envois[0].nom, "ia");
  assert.equal(envois[0].body.action, "assistant_appreciation");
  assert.doesNotMatch(JSON.stringify(envois[0].body), /kaba|mariama/i);
});
