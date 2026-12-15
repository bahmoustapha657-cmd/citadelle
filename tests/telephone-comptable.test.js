import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { getRecuTotals } from "../src/reports.js";
import { blocRecu } from "../src/reports/recus/recu-blocs.js";
import {
  LONGUEUR_TELEPHONE_COMPTABLE, normaliserTelephoneComptable, telephoneComptableValide,
} from "../src/components/parametres/use-parametres/telephone-comptable.js";

test("numéro du comptable : chiffres, espaces et + ( ) . / , - ; 40 caractères au plus ; vide permis", () => {
  for (const ok of ["", "622 12 34 56", "+224 622 12 34 56", "622.12.34.56 / 655-00-00-00", "(+224) 622123456, 655000000"]) {
    assert.ok(telephoneComptableValide(ok), ok);
  }
  for (const refuse of ["<b>622</b>", "appeler 622", "6".repeat(LONGUEUR_TELEPHONE_COMPTABLE + 1)]) {
    assert.ok(!telephoneComptableValide(refuse), refuse);
  }
  assert.equal(normaliserTelephoneComptable("  622   12 34  56 "), "622 12 34 56");
});

test("le serveur applique les mêmes bornes que l'écran", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261215132943_telephone_comptable.sql", import.meta.url), "utf8");
  assert.ok(sql.includes("when 'telephoneComptable' then"));
  assert.ok(sql.includes(`> ${LONGUEUR_TELEPHONE_COMPTABLE}`));
  assert.ok(sql.includes("'^[0-9+ ()./,-]*$'"));
});

test("le reçu A4 imprime le numéro du comptable en tête, s'il est renseigné", () => {
  const eleve = { nom: "ESSAI", prenom: "Aminata", classe: "6e A", mens: { Octobre: "Payé" }, mensDates: { Octobre: "05/10/2026" } };
  const moisAnnee = ["Octobre", "Novembre"];
  const ctx = (schoolInfo) => ({
    schoolInfo, lf: {}, eleve, moisAnnee, mens: eleve.mens, mensDates: eleve.mensDates,
    ...getRecuTotals(eleve, 150000, moisAnnee, {}), qr: "",
  });
  const avec = blocRecu("Exemplaire — Payant", ctx({ nom: "École Essai", telephoneComptable: "622 12 34 56" }));
  assert.ok(avec.includes("Tél. du comptable : <strong>622 12 34 56</strong>"));
  assert.ok(avec.indexOf("Tél. du comptable") < avec.indexOf("REÇU DE PAIEMENT"));
  assert.ok(!blocRecu("Exemplaire — Payant", ctx({ nom: "École Essai" })).includes("Tél. du comptable"));
});
