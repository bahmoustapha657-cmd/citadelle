// Service de synchro arrêté (forfait dépassé, panne) : EduGest continue, sans
// PowerSync (src/mode-secours.js). Le VRAI service local est arrêté, puis
// relancé :
//   • un appareil déjà synchronisé reçoit quand même ce que font les autres
//     postes, et ses saisies arrivent en base, une seule fois ;
//   • sans réseau, tout ce qui est arrivé ainsi reste lisible ;
//   • un appareil neuf se remplit aussi ;
//   • au retour du service, PowerSync reprend la main.
import { execFileSync } from "node:child_process";
import { test, expect } from "@playwright/test";
import {
  CLASSE_HORS_LIGNE, DIRECTION, ELEVE_HORS_LIGNE, MATIERES, SECTION, clientAdmin, clientConnecte, ecoleId, lireNotes,
} from "../donnees.js";
import { ouvrirModule, seConnecter } from "../parcours.js";

test.skip(process.env.E2E_MODE !== "hors-ligne", "PowerSync désactivé dans cette variante (mode en ligne)");

const SUFFIXE = String(Date.now()).slice(-6);
const ELEVE = { nom: `SECOURS${SUFFIXE}`, prenom: "Aissatou", matricule: `E2E-S${SUFFIXE}` };
const PORT_SYNCHRO = process.env.E2E_POWERSYNC_URL || "http://127.0.0.1:8080";
let eleveId;

const docker = (...args) => execFileSync("docker", args, { stdio: "pipe" });
const serviceRepond = () => fetch(`${PORT_SYNCHRO}/probes/liveness`).then((r) => r.ok, () => false);

// Un autre poste de la direction, en ligne.
const inscrireAilleurs = async (autre) => {
  const { data, error } = await autre.from("eleves").insert({
    ecole_id: await ecoleId(), section: SECTION, classe: CLASSE_HORS_LIGNE, sexe: "F", statut: "Actif",
    extra: { inscriptionPayee: true }, ...ELEVE,
  }).select("id").single();
  if (error) throw error;
  return data.id;
};
const corrigerAilleurs = async (autre, note) => {
  const { data, error } = await autre.from("notes").update({ note }).eq("eleve_id", eleveId).select("id");
  if (error) throw error;
  expect(data).toHaveLength(1);
};

// Grille des notes de la classe : la ligne de l'élève, et la case d'une matière.
const ouvrirGrille = async (page) => {
  await ouvrirModule(page, "Secondaire");
  await page.getByRole("button", { name: /^Notes \(\d+\)$/ }).click();
  await page.getByRole("button", { name: "⊞", exact: true }).click();
  await page.locator("select").filter({ has: page.locator("option", { hasText: /^Toutes$/ }) }).selectOption(CLASSE_HORS_LIGNE);
  return page.getByRole("row").filter({ hasText: ELEVE.nom });
};
const caseNote = async (page, ligne) => {
  const colonnes = await page.getByRole("columnheader").allTextContents();
  return ligne.getByRole("cell").nth(colonnes.findIndex((t) => t.includes(MATIERES[0].nom))).getByRole("spinbutton");
};
const bandeauDe = (page) => page.getByTestId("bandeau-secours");
// Avance l'horloge de la page (pas celle du serveur) jusqu'à ce que le secours
// prenne le relais : 3 minutes de panne, 1 minute sur un appareil neuf.
const attendreSecours = (page) => expect(async () => {
  await page.clock.fastForward(40_000);
  await expect(bandeauDe(page)).toBeVisible({ timeout: 3_000 });
}).toPass({ timeout: 90_000 });

test.describe.configure({ mode: "serial" });

// Les scénarios suivants ont besoin du service : relancé quoi qu'il arrive.
test.afterAll(async () => {
  docker("start", "powersync");
  await expect.poll(serviceRepond, { timeout: 60_000 }).toBe(true);
  if (eleveId) {
    await clientAdmin().from("notes").delete().eq("eleve_id", eleveId);
    await clientAdmin().from("eleves").delete().eq("id", eleveId);
  }
});

test("service de synchro arrêté : données et saisies passent quand même, puis PowerSync reprend", async ({ page, context, browser }) => {
  test.setTimeout(240_000);
  const autre = await clientConnecte(DIRECTION);
  await page.clock.install();
  await seConnecter(page, DIRECTION);
  const ligne = await ouvrirGrille(page);
  // Miroir rempli normalement : la classe a déjà une élève, pas encore celle-ci.
  await expect(page.getByRole("row").filter({ hasText: ELEVE_HORS_LIGNE.nom })).toHaveCount(1, { timeout: 30_000 });
  await expect(ligne).toHaveCount(0);
  const bandeau = bandeauDe(page);
  await expect(bandeau).toHaveCount(0);

  // ── Le service s'arrête ; un autre poste inscrit une élève ──
  docker("stop", "-t", "2", "powersync");
  await expect.poll(serviceRepond).toBe(false);
  eleveId = await inscrireAilleurs(autre);
  await page.waitForTimeout(3_000);
  await expect(ligne).toHaveCount(0);
  await attendreSecours(page);
  await expect(ligne).toHaveCount(1, { timeout: 30_000 });

  // ── Une note saisie ici arrive en base, une seule fois ──
  await (await caseNote(page, ligne)).fill("14");
  await page.getByRole("button", { name: "💾 Enregistrer (1 modif.)" }).click();
  await expect.poll(async () => (await lireNotes(eleveId)).map((n) => Number(n.note)), { timeout: 30_000 }).toEqual([14]);
  // Au passage suivant, la note corrigée par un autre poste arrive ici.
  await corrigerAilleurs(autre, 16);
  await page.clock.fastForward(61_000);
  await expect(await caseNote(page, ligne)).toHaveValue("16", { timeout: 30_000 });
  expect(await lireNotes(eleveId)).toHaveLength(1);

  // ── Sans réseau, tout ce qui est arrivé ainsi reste là ──
  await context.setOffline(true);
  await page.clock.fastForward(6_000);
  await expect(bandeau).toHaveCount(0);
  await expect(await caseNote(page, ligne)).toHaveValue("16");
  await context.setOffline(false);

  // ── Appareil neuf : rien dans son miroir, et le service est arrêté ──
  const neuf = await browser.newContext({ locale: "fr-FR", timezoneId: "Africa/Conakry", serviceWorkers: "block" });
  const pageNeuve = await neuf.newPage();
  await pageNeuve.clock.install();
  await seConnecter(pageNeuve, DIRECTION);
  await attendreSecours(pageNeuve);
  await expect(await ouvrirGrille(pageNeuve)).toHaveCount(1, { timeout: 30_000 });
  await neuf.close();

  // ── Le service revient : PowerSync reprend, et livre la suite lui-même ──
  docker("start", "powersync");
  await expect.poll(serviceRepond, { timeout: 60_000 }).toBe(true);
  await expect(async () => {
    await page.clock.fastForward(6_000);
    await expect(bandeau).toHaveCount(0, { timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await expect(await caseNote(page, ligne)).toHaveValue("16");
  await corrigerAilleurs(autre, 11);
  await expect(await caseNote(page, ligne)).toHaveValue("11", { timeout: 45_000 });
});
