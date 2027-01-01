// Gestes communs aux scénarios, par les libellés que voit l'utilisateur
// (pas de sélecteurs CSS : un test qui casse doit signaler un vrai
// changement d'écran, pas un renommage de classe).
import { expect } from "@playwright/test";
import { ECOLE } from "./donnees.js";

export async function seConnecter(page, { login, mdp }) {
  await page.goto("/");
  await page.getByPlaceholder("Ex. : citadelle").fill(ECOLE.code);
  // La fiche de l'école est cherchée 600 ms après la frappe : on attend que
  // son nom s'affiche, comme l'utilisateur le voit.
  await expect(page.getByText(ECOLE.nom).first()).toBeVisible();
  await page.getByPlaceholder("Identifiant, téléphone ou e-mail").fill(login);
  await page.getByPlaceholder("Votre mot de passe").fill(mdp);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  // Connecté = le bouton de déconnexion de la barre latérale est là (le portail
  // enseignant en a un second dans son en-tête).
  await expect(page.getByRole("button", { name: /Se déconnecter/ }).first()).toBeVisible({ timeout: 30_000 });
}

export async function ouvrirModule(page, libelle) {
  await page.getByRole("navigation").getByRole("button", { name: new RegExp(libelle) }).click();
}

// Grille des notes d'une classe du collège, mode « Par période ». Le mois n'est
// proposé d'office que s'il appartient à la période affichée (T1 : octobre à
// décembre) : on le choisit, sinon la grille reste vide dès le 1er janvier.
export async function ouvrirGrilleNotes(page, classe) {
  await ouvrirModule(page, "Secondaire");
  await page.getByRole("button", { name: /^Notes \(\d+\)$/ }).click();
  await page.getByRole("button", { name: "⊞", exact: true }).click();
  await page.locator("select").filter({ has: page.locator("option", { hasText: /^Toutes$/ }) }).selectOption(classe);
  await page.getByTitle("Mois", { exact: true }).selectOption({ index: 1 });
}
