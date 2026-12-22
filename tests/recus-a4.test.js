import assert from "node:assert/strict";
import test from "node:test";
import { imprimerRecu, imprimerRecuFamille } from "../src/reports.js";

const moisAnnee = ["Octobre", "Novembre"];
const eleve = { nom: "EXEMPLE", prenom: "Élève", classe: "6ème A", mens: { Octobre: "Payé" }, mensDates: { Octobre: "05/10/2026" } };
const schoolInfo = { nom: "École Exemple" };

// Le document écrit dans la fenêtre d'impression.
async function documentImprime(imprimer) {
  const avant = globalThis.window;
  let html = "";
  globalThis.window = { open: () => ({ document: { write: (h) => { html += h; }, close() {} } }) };
  try {
    await imprimer();
  } finally {
    if (avant === undefined) delete globalThis.window; else globalThis.window = avant;
  }
  return html;
}

// La réduction d'un reçu très chargé se calcule dans la fenêtre d'impression,
// avant la mise en page de la feuille. À la largeur d'un écran de PC, elle était
// trop faible : le bas du reçu, « Signature » comprise, était coupé sur papier.
test("reçus A4 : le document a la largeur de la feuille, quel que soit l'écran qui l'imprime", async () => {
  const documents = {
    simple: await documentImprime(() => imprimerRecu(eleve, 150000, schoolInfo, moisAnnee)),
    famille: await documentImprime(() => imprimerRecuFamille([{ eleve, montantUnit: 150000, resteAPayer: 0 }], schoolInfo, moisAnnee)),
  };
  for (const [nom, html] of Object.entries(documents)) {
    const [, styles] = html.match(/<style>([\s\S]*?)<\/style>/);
    assert.match(styles, /size:A4 portrait/, nom);
    assert.match(styles, /\bbody\{[^}]*[;\s]width:210mm/, nom);
    assert.equal(html.split('<div class="recu">').length - 1, 2, `${nom} : deux exemplaires`);
  }
});
