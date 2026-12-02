// Note refusée DÉFINITIVEMENT par le serveur (droits, périmètre) : elle ne
// disparaît plus. Elle reste sur l'appareil de son auteur, un bandeau la
// montre, et elle repart toute seule (ou par « Renvoyer maintenant ») dès que
// la cause est réglée. Incident d'origine : les notes d'un professeur d'ECM,
// refusées puis perdues sans trace (novembre 2026).
//
// Modifie la note de Mathématiques de CAMARA posée par hors-ligne.spec.js
// (qui passe avant) ; saisies-de-cote.spec.js ne compte que le Français.
import { test, expect } from "@playwright/test";
import { CLASSE_HORS_LIGNE, DIRECTION, ELEVE_HORS_LIGNE, MATIERES, clientAdmin, ecoleId, lireEleve, lireNotes } from "../donnees.js";
import { ouvrirModule, seConnecter } from "../parcours.js";

test.skip(process.env.E2E_MODE !== "hors-ligne", "PowerSync désactivé dans cette variante (mode en ligne)");

const MATIERE = MATIERES[0].nom;
const BANDEAU = /Saisies refusées par le serveur, gardées sur cet appareil : 1/;

// Écritures de notes vers le serveur (PostgREST), pas les lectures.
const ecritureNotes = (url) => url.pathname.endsWith("/rest/v1/notes");
// Réponse de PostgREST quand la RLS refuse l'écriture : un refus définitif.
const REFUS_RLS = {
  status: 403,
  contentType: "application/json",
  body: JSON.stringify({ code: "42501", message: "new row violates row-level security policy for table \"notes\"", details: null, hint: null }),
};

const saisiesGardees = (page) => page.evaluate(() => {
  const tout = JSON.parse(localStorage.getItem("LC_saisies_a_renvoyer") || "{}");
  return Object.values(tout).flat();
});

async function journal(action) {
  const admin = clientAdmin();
  const { data, error } = await admin.from("historique").select("extra").eq("ecole_id", await ecoleId(admin));
  if (error) throw error;
  return data.map((l) => l.extra || {}).filter((e) => e.action === action);
}

test("note refusée par le serveur : gardée, montrée, puis renvoyée et enregistrée", async ({ page, context }) => {
  const { id } = await lireEleve(ELEVE_HORS_LIGNE.matricule);
  const noteMaths = async () => (await lireNotes(id)).filter((n) => n.matiere === MATIERE).map((n) => Number(n.note));
  const avant = await noteMaths();
  expect(avant).toHaveLength(1);

  await seConnecter(page, DIRECTION);
  await ouvrirModule(page, "Secondaire");
  await page.getByRole("button", { name: /^Notes \(\d+\)$/ }).click();
  await page.getByRole("button", { name: "⊞", exact: true }).click();
  await page.locator("select").filter({ has: page.locator("option", { hasText: /^Toutes$/ }) }).selectOption(CLASSE_HORS_LIGNE);
  const ligne = page.getByRole("row").filter({ hasText: ELEVE_HORS_LIGNE.nom });
  await expect(ligne).toHaveCount(1, { timeout: 30_000 });
  const colonnes = await page.getByRole("columnheader").allTextContents();
  const colonne = colonnes.findIndex((t) => t.includes(MATIERE));

  // ── Le serveur REFUSE les écritures de notes (refus définitif, pas une coupure) ──
  await context.route(ecritureNotes, (route) => (route.request().method() === "GET" ? route.continue() : route.fulfill(REFUS_RLS)));
  await ligne.getByRole("cell").nth(colonne).getByRole("spinbutton").fill("18");
  await page.getByRole("button", { name: "💾 Enregistrer (1 modif.)" }).click();

  // La note n'est pas perdue : gardée sur l'appareil, montrée par le bandeau…
  await expect(page.getByText(BANDEAU)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Motif du serveur : .*row-level security/)).toBeVisible();
  const gardees = await saisiesGardees(page);
  expect(gardees.map((e) => e.table)).toEqual(["notes"]);
  // …mais la base, elle, ne l'a pas.
  expect(await noteMaths()).toEqual(avant);
  // Le journal de l'école le dit, lisiblement, à la Direction.
  await expect.poll(async () => (await journal(gardees[0].op === "PATCH" ? "Modification de note refusée par le serveur" : "Note refusée par le serveur"))
    .map((e) => e.details).join("\n"), { timeout: 30_000 }).toMatch(/Gardée sur l'appareil de son auteur/);

  // ── La cause est réglée : la note repart et s'enregistre ──
  await context.unroute(ecritureNotes);
  await page.getByRole("button", { name: /Renvoyer maintenant/ }).click();
  await expect.poll(noteMaths, { timeout: 30_000 }).toEqual([18]);
  await expect(page.getByText(BANDEAU)).toBeHidden({ timeout: 15_000 });
  expect(await saisiesGardees(page)).toEqual([]);
  await expect.poll(async () => (await journal(gardees[0].op === "PATCH" ? "Modification de note renvoyée et enregistrée" : "Note renvoyée et enregistrée")).length,
    { timeout: 30_000 }).toBe(1);

  // Une seule note de Mathématiques : rien n'est reparti en double.
  await page.waitForTimeout(3_000);
  expect(await noteMaths()).toEqual([18]);
});
