import assert from "node:assert/strict";
import test from "node:test";
import { estComptableSeul, reglagesComptableOuverts } from "../src/components/parametres/reglages-comptable.js";

test("le comptable garde son écran Paramètres réduit, hors carte de permissions", () => {
  // Poste système Comptable (clé du poste) ou compte historique (rôle enum).
  assert.ok(reglagesComptableOuverts("parametres", { role: "personnel", posteCle: "comptable" }));
  assert.ok(reglagesComptableOuverts("parametres", { role: "comptable" }));
  // Rien d'autre ne passe : autre page, autre poste.
  assert.ok(!reglagesComptableOuverts("admin_panel", { role: "comptable" }));
  assert.ok(!reglagesComptableOuverts("parametres", { role: "comptable", posteCle: "caissier" }));
  assert.ok(!reglagesComptableOuverts("parametres", { role: "enseignant" }));
  assert.ok(!reglagesComptableOuverts("parametres", null));
});

test("même règle que l'écran : seul le comptable voit la vue réduite", () => {
  assert.ok(estComptableSeul("comptable"));
  assert.ok(!estComptableSeul("direction"));
  assert.ok(!estComptableSeul(""));
});
