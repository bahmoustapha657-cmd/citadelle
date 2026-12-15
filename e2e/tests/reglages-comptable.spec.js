// Le comptable règle son numéro imprimé sur les reçus depuis « Paramètres
// école » de son menu profil. Son poste n'a pas le module Paramètres : la page
// le renvoyait aussitôt sur la Comptabilité, et le réglage restait
// introuvable (retour terrain du 2026-12-15). On vérifie l'écran ET la base
// (RPC maj_reglages_compta, migration 20261215132943_telephone_comptable).
import { test, expect } from "@playwright/test";
import { COMPTABLE, lireEcole } from "../donnees.js";
import { seConnecter } from "../parcours.js";

const NUMERO = "622 12 34 56";

test("le comptable ouvre ses réglages et enregistre son numéro pour les reçus", async ({ page }) => {
  await seConnecter(page, COMPTABLE);
  await page.getByTitle("Mon profil").click();
  await page.getByRole("button", { name: /Paramètres école/ }).click();

  // Son écran de réglages s'ouvre — et RESTE ouvert (pas de renvoi).
  const champ = page.getByLabel(/Numéro du comptable sur les reçus/);
  await expect(champ).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(champ).toBeVisible();

  await champ.fill(NUMERO);
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Réglages enregistrés.")).toBeVisible();

  await expect.poll(async () => (await lireEcole()).extra?.telephoneComptable).toBe(NUMERO);
});
