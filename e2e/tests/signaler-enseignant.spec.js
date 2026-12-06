// Signaler un enseignant : le chef de section voit qu'un enseignant de sa
// section est absent (ou autre chose) et le signale depuis son module
// (onglet « 🙋 Signaler un prof ») ; la ligne entre au registre des présences
// du personnel « en attente » ; la Direction générale la voit dans
// Comptabilité → Présences (en lecture seule : elle supervise la
// comptabilité, elle n'y saisit pas) ; la comptable tranche, verrou de
// correction ouvert par la Direction ; le chef de section lit la décision et
// retire ce qui peut l'être. La base refuse au chef de section tout le
// reste. On vérifie l'écran ET la base.
//
// Précisions tirées au hasard à chaque passage ; les signalements d'un
// passage précédent sont effacés au départ (base locale jetable).
import { test, expect } from "@playwright/test";
import { toRow } from "../../src/backend/collection-map.js";
import {
  ANNEE, CHEF_PRIMAIRE, COMPTABLE, DIRECTION, ECOLE, ENSEIGNANT_PRIMAIRE, clientAdmin, clientConnecte, ecoleId, preparerChefPrimaire,
} from "../donnees.js";
import { ouvrirModule, seConnecter } from "../parcours.js";

const SUFFIXE = String(Date.now()).slice(-5);
const NOM = `${ENSEIGNANT_PRIMAIRE.prenom} ${ENSEIGNANT_PRIMAIRE.nom}`;
const DATE = "2025-11-12";
const MOTIF_ABSENCE = `Absent sans prévenir ${SUFFIXE}`;
const MOTIF_AUTRE = `Tenue non conforme ${SUFFIXE}`;

test.describe.configure({ mode: "serial" });

let ids = {};

const signalements = async () => {
  const { data, error } = await clientAdmin().from("presences").select("id, date, annee, extra")
    .eq("ecole_id", await ecoleId()).eq("extra->>origine", "chef_section");
  if (error) throw error;
  return data;
};
const parMotif = async (motif) => (await signalements()).find((p) => p.extra?.motif === motif) || null;

// Le comptable ne tranche au registre que verrou de correction ouvert
// (Administration → Verrous), comme en production. La direction l'ouvre par
// le même chemin que l'écran, puis le referme : les autres scénarios gardent
// un comptable sans droit de correction.
async function verrouComptable(ouvert) {
  const direction = await clientConnecte(DIRECTION);
  const { data, error } = await direction.rpc("fusionner_extra_ecole", {
    p_code: ECOLE.code, p_champs: { verrous: { comptable: ouvert } },
  });
  if (error || !data) throw new Error(`Verrou comptable : ${error?.message || "rien modifié"}`);
}
test.afterAll(() => verrouComptable(false));

test.beforeAll(async () => {
  const { ens1 } = await preparerChefPrimaire();
  const admin = clientAdmin();
  const id = await ecoleId(admin);
  await admin.from("presences").delete().eq("ecole_id", id).eq("extra->>origine", "chef_section");
  const { data: compte } = await admin.from("comptes").select("id").eq("ecole_id", id).eq("login", CHEF_PRIMAIRE.login).single();
  // Un enseignant du collège : hors de la section du chef du primaire.
  const direction = await clientConnecte(DIRECTION);
  const { data: college, error } = await direction.from("enseignants").insert({
    ...toRow("enseignants", { nom: "SECONDAIRE", prenom: `Prof ${SUFFIXE}`, statut: "Titulaire" }).row, ecole_id: id, section: "college",
  }).select("id").single();
  if (error) throw new Error(`enseignants : ${error.message}`);
  ids = { ecole: id, ens1, college: college.id, compteChef: compte.id };
});

test("le chef de section signale une absence et une remarque", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await seConnecter(page, CHEF_PRIMAIRE);
  await ouvrirModule(page, "Primaire");
  await page.getByRole("button", { name: "🙋 Signaler un prof", exact: true }).click();

  await page.getByRole("combobox", { name: "Enseignant", exact: true }).selectOption({ label: NOM });
  await page.getByLabel("Date", { exact: true }).fill(DATE);
  await page.getByRole("combobox", { name: "Type de signalement" }).selectOption("absence");
  await page.getByRole("combobox", { name: "Durée" }).selectOption("demi");
  await page.getByLabel("Précision (facultatif)").fill(MOTIF_ABSENCE);
  await page.getByRole("button", { name: /Signaler à la Direction/ }).click();
  await expect(page.getByText(`Signalement de ${NOM} envoyé à la Direction et à la comptabilité.`)).toBeVisible();
  const absence = page.getByTestId("signalement-enseignant").filter({ hasText: MOTIF_ABSENCE });
  await expect(absence).toContainText("En attente");
  await expect(absence).toContainText("Absence (½ j) · 12/11/2025");
  await expect(absence).toContainText(`Signalé par ${CHEF_PRIMAIRE.nom}`);

  // « Autre » exige une précision ; il est pour information.
  await page.getByRole("combobox", { name: "Enseignant", exact: true }).selectOption({ label: NOM });
  await page.getByRole("combobox", { name: "Type de signalement" }).selectOption("autre");
  await page.getByRole("button", { name: /Signaler à la Direction/ }).click();
  await expect(page.getByText("Précisez ce qui s'est passé.")).toBeVisible();
  await page.getByLabel("Précision (obligatoire)").fill(MOTIF_AUTRE);
  await page.getByRole("button", { name: /Signaler à la Direction/ }).click();
  await expect(page.getByTestId("signalement-enseignant").filter({ hasText: MOTIF_AUTRE })).toContainText("Pour information");

  // Base : au registre, sans décision, au nom de la fiche et du chef.
  const ligne = await parMotif(MOTIF_ABSENCE);
  expect(ligne).toMatchObject({ date: DATE, annee: ANNEE });
  expect(ligne.extra).toMatchObject({
    origine: "chef_section", type: "absence", duree: "demi", statut: "en_attente", section: "Primaire",
    agentNom: NOM, enseignantId: ids.ens1, signalePar: CHEF_PRIMAIRE.nom, signaleParCompte: ids.compteChef,
  });
  expect((await parMotif(MOTIF_AUTRE)).extra).toMatchObject({ type: "autre", statut: "information" });
});

test("la base refuse au chef de section de décider, de viser hors de sa section ou au nom d'un autre", async () => {
  const chef = await clientConnecte(CHEF_PRIMAIRE);
  const base = {
    origine: "chef_section", type: "retard", statut: "en_attente", section: "Primaire", agentNom: NOM,
    enseignantId: ids.ens1, signaleParCompte: ids.compteChef, motif: `RLS ${SUFFIXE}`,
  };
  const essai = async (extra, colonnes = {}) => (await chef.from("presences")
    .insert({ ecole_id: ids.ecole, annee: ANNEE, date: "2025-11-13", extra: { ...base, ...extra }, ...colonnes })).error;

  expect(await essai({ statut: "injustifiee" })).toBeTruthy();
  expect(await essai({ statut: "justifiee" })).toBeTruthy();
  expect(await essai({ decidePar: "Chef" })).toBeTruthy();
  expect(await essai({ type: "conge", statut: "autorise" })).toBeTruthy();
  expect(await essai({ section: "Secondaire" })).toBeTruthy();
  expect(await essai({ section: "Personnel" })).toBeTruthy();
  expect(await essai({ agentNom: "Quelqu'un d'autre" })).toBeTruthy();
  expect(await essai({ enseignantId: ids.college, agentNom: `Prof ${SUFFIXE} SECONDAIRE` })).toBeTruthy();
  expect(await essai({ enseignantId: "pas-un-uuid" })).toBeTruthy();
  expect(await essai({ signaleParCompte: "00000000-0000-4000-8000-000000000000" })).toBeTruthy();
  expect(await essai({ origine: undefined })).toBeTruthy();
  expect(await essai({}, { date: "13/11/2025" })).toBeTruthy();
  expect(await parMotif(`RLS ${SUFFIXE}`)).toBeNull();

  // Il ne lit pas le reste du registre (saisie de la comptabilité).
  const comptable = await clientConnecte(COMPTABLE);
  const { error } = await comptable.from("presences").insert({
    ecole_id: ids.ecole, annee: ANNEE, date: "2025-11-14",
    extra: { agentNom: NOM, section: "Primaire", type: "absence", statut: "en_attente", motif: `Compta ${SUFFIXE}` },
  });
  expect(error).toBeNull();
  const { data: lus } = await chef.from("presences").select("id, extra").eq("ecole_id", ids.ecole);
  expect(lus.length).toBeGreaterThan(0);
  expect(lus.every((p) => p.extra?.origine === "chef_section")).toBe(true);
  await clientAdmin().from("presences").delete().eq("ecole_id", ids.ecole).eq("extra->>motif", `Compta ${SUFFIXE}`);
});

// Comptabilité → Présences : le signalement compté sur l'onglet, marqué dans
// le registre du mois.
async function ouvrirSignalements(page) {
  await ouvrirModule(page, "Comptabilité");
  await page.getByRole("button", { name: "🕘 Présences (🙋 1)" }).click();
  await expect(page.getByTestId("signalements-a-decider")).toContainText("1 signalement(s) des chefs de section à décider");
  await page.getByRole("combobox", { name: "Mois", exact: true }).selectOption("Novembre");
  const ligne = page.locator("tr").filter({ hasText: MOTIF_ABSENCE });
  await expect(ligne.getByTestId("presence-signalee")).toContainText(`Signalé par ${CHEF_PRIMAIRE.nom}`);
  await expect(page.locator("tr").filter({ hasText: MOTIF_AUTRE })).toContainText("Pour information");
  return ligne;
}

test("la Direction générale voit le signalement au registre, en lecture seule", async ({ page }) => {
  await seConnecter(page, DIRECTION);
  const ligne = await ouvrirSignalements(page);
  await expect(ligne).toContainText("En attente");
  await expect(ligne.getByRole("button", { name: "✖ Injustifiée" })).toHaveCount(0);
});

test("verrou ouvert, la comptable le déclare injustifié", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await verrouComptable(true);
  await seConnecter(page, COMPTABLE);
  const ligne = await ouvrirSignalements(page);
  await expect(ligne).toContainText("En attente");
  await ligne.getByRole("button", { name: "✖ Injustifiée" }).click();

  await expect.poll(async () => (await parMotif(MOTIF_ABSENCE))?.extra?.statut, { timeout: 30_000 }).toBe("injustifiee");
  expect((await parMotif(MOTIF_ABSENCE)).extra).toMatchObject({ decidePar: COMPTABLE.nom, origine: "chef_section" });
  await verrouComptable(false);
});

test("le chef de section lit la décision ; il retire sa remarque, pas ce qui est tranché", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await seConnecter(page, CHEF_PRIMAIRE);
  await ouvrirModule(page, "Primaire");
  await page.getByRole("button", { name: "🙋 Signaler un prof", exact: true }).click();

  const absence = page.getByTestId("signalement-enseignant").filter({ hasText: MOTIF_ABSENCE });
  await expect(absence).toContainText("Injustifiée");
  await expect(absence).toContainText(`Décidé par ${COMPTABLE.nom}`);
  await expect(absence.getByRole("button", { name: "Retirer" })).toHaveCount(0);

  const autre = page.getByTestId("signalement-enseignant").filter({ hasText: MOTIF_AUTRE });
  await autre.getByRole("button", { name: "Retirer" }).click();
  await expect(page.getByText("Signalement retiré.")).toBeVisible();
  await expect(autre).toHaveCount(0);
  expect(await parMotif(MOTIF_AUTRE)).toBeNull();

  // La base non plus ne le laisse pas retirer ce qui est tranché.
  const chef = await clientConnecte(CHEF_PRIMAIRE);
  const ligne = await parMotif(MOTIF_ABSENCE);
  const { count } = await chef.from("presences").delete({ count: "exact" }).eq("id", ligne.id);
  expect(count).toBe(0);
  expect(await parMotif(MOTIF_ABSENCE)).not.toBeNull();
});
