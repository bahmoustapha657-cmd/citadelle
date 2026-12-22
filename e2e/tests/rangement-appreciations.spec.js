// Changement de périodicité à l'écran, sur une vraie base : le secondaire passe
// du trimestre au semestre alors que des notes ET des appréciations sont déjà
// saisies. Elles doivent suivre dans les nouvelles périodes ; deux
// appréciations d'un élève qui arrivent au même semestre n'en font plus
// qu'une (la base refuse deux lignes pour élève + période + année).
//
// La seconde partie rejoue une coupure en plein rangement : la ligne absorbée
// est encore là. « Vérifier les notes de cette année » la retire sans répéter
// son texte.
//
// École à part : le rangement déplace toutes les notes du secondaire, celles
// des autres scénarios comprises. Nom tiré à chaque passage, pour se relancer
// sur la même base.
import { test, expect } from "@playwright/test";
import { toRow } from "../../src/backend/collection-map.js";
import { ANNEE, appelerInscription, clientAdmin, clientConnecte } from "../donnees.js";

const SUFFIXE = String(Date.now()).slice(-5);
const ECOLE = { nom: `Ecole Periodes E2E ${SUFFIXE}`, code: `ecole-periodes-e2e-${SUFFIXE}` };
const DIRECTION = { login: "direction", mdp: "E2e-Periodes-2026", code: ECOLE.code };
const CLASSE = "7ème Année A";
const MATIERE = "Mathématiques";
const ELEVES = {
  deux: { nom: "DIALLO", prenom: "Aminata", sexe: "F", matricule: `E2E-AP1${SUFFIXE}` },
  seul: { nom: "SOW", prenom: "Ibrahima", sexe: "M", matricule: `E2E-AP2${SUFFIXE}` },
  troisieme: { nom: "BAH", prenom: "Mariama", sexe: "F", matricule: `E2E-AP3${SUFFIXE}` },
};
const REUNIE = "1er trimestre : Bon début. 2e trimestre : Doit se reprendre.";

let ecoleId;
const ids = {};

test.describe.configure({ mode: "serial" });

const ligne = (table, item) => ({ ...toRow(table, item).row, ecole_id: ecoleId, section: "college" });
const inserer = async (table, items) => {
  const direction = await clientConnecte(DIRECTION);
  const { data, error } = await direction.from(table).insert(items.map((i) => ligne(table, i))).select("id");
  if (error) throw new Error(`${table} : ${error.message}`);
  return data.map((l) => l.id);
};
const appreciations = async () => {
  const { data, error } = await clientAdmin().from("appreciations")
    .select("eleve_id, periode, texte").eq("ecole_id", ecoleId).eq("annee", ANNEE);
  if (error) throw error;
  const nomDe = (id) => Object.keys(ids).find((cle) => ids[cle] === id);
  return data.map((a) => `${nomDe(a.eleve_id)} ${a.periode} ${a.texte}`).sort();
};
const periodesDesNotes = async () => {
  const { data, error } = await clientAdmin().from("notes").select("periode").eq("ecole_id", ecoleId);
  if (error) throw error;
  return data.map((n) => n.periode).sort();
};

const seConnecter = async (page) => {
  await page.goto("/");
  await page.getByPlaceholder("Ex. : citadelle").fill(ECOLE.code);
  await expect(page.getByText(ECOLE.nom).first()).toBeVisible();
  await page.getByPlaceholder("Identifiant, téléphone ou e-mail").fill(DIRECTION.login);
  await page.getByPlaceholder("Votre mot de passe").fill(DIRECTION.mdp);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  await expect(page.getByRole("button", { name: /Se déconnecter/ })).toBeVisible({ timeout: 30_000 });
};
const ouvrirMenu = (page, nom) => page.getByRole("navigation").getByRole("button", { name: nom }).click();
// Appréciation d'un élève sur l'écran Bulletins : le texte est l'infobulle du
// bouton « Modifier ».
const verifierBulletin = async (page, periode, eleve, texte) => {
  await page.locator("select").filter({ has: page.locator("option", { hasText: "🏁" }) }).selectOption(periode);
  await expect(page.getByRole("row").filter({ hasText: eleve.matricule }).getByRole("button", { name: "✏️ Modifier" }))
    .toHaveAttribute("title", texte, { timeout: 30_000 });
};

test.beforeAll(async () => {
  const r = await appelerInscription({
    nomEcole: ECOLE.nom, ville: "Mamou", pays: "Guinée", responsable: "Responsable Test",
    telephone: "620000888", email: `periodes.${SUFFIXE}@example.com`, adminLogin: DIRECTION.login, adminMdp: DIRECTION.mdp,
  });
  if (r.status !== 200) throw new Error(`inscription : HTTP ${r.status} ${JSON.stringify(r.data)}`);
  const admin = clientAdmin();
  const { data: ecole, error } = await admin.from("ecoles").select("id, extra").eq("code", ECOLE.code).single();
  if (error) throw error;
  ecoleId = ecole.id;
  await admin.from("ecoles").update({ extra: { ...(ecole.extra || {}), anneeScolaire: ANNEE } }).eq("id", ecoleId);
  await admin.from("comptes").update({ premiere_co: false }).eq("ecole_id", ecoleId).eq("login", DIRECTION.login);

  await inserer("classes", [{ nom: CLASSE }]);
  await inserer("matieres", [{ nom: MATIERE, coefficient: 2 }]);
  for (const [cle, eleve] of Object.entries(ELEVES)) {
    [ids[cle]] = await inserer("eleves", [{ ...eleve, classe: CLASSE, statut: "Actif", inscriptionPayee: true }]);
  }
  await inserer("notes", [
    { eleveId: ids.deux, matiere: MATIERE, type: "Composition", periode: "T1", note: 12, annee: ANNEE },
    { eleveId: ids.seul, matiere: MATIERE, type: "Composition", periode: "T3", note: 14, annee: ANNEE },
  ]);
  await inserer("appreciations", [
    { eleveId: ids.deux, periode: "T1", texte: "Bon début.", annee: ANNEE },
    { eleveId: ids.deux, periode: "T2", texte: "Doit se reprendre.", annee: ANNEE },
    { eleveId: ids.seul, periode: "T1", texte: "Travail régulier.", annee: ANNEE },
    { eleveId: ids.troisieme, periode: "T3", texte: "En progrès.", annee: ANNEE },
    // Année passée : jamais réécrite.
    { eleveId: ids.troisieme, periode: "T1", texte: "Année passée.", annee: "2024-2025" },
  ]);
});

test("du trimestre au semestre : les appréciations suivent les notes, réunies quand il y en a deux", async ({ page }) => {
  await seConnecter(page);
  // Avant : au trimestre, chacune à sa place. (Mode hors ligne : les saisies de
  // l'école sont donc bien arrivées sur l'appareil.)
  await ouvrirMenu(page, /Secondaire/);
  await page.getByRole("button", { name: "Bulletins", exact: true }).click();
  await verifierBulletin(page, "T1", ELEVES.deux, "Bon début.");
  await verifierBulletin(page, "T2", ELEVES.deux, "Doit se reprendre.");
  await verifierBulletin(page, "T3", ELEVES.troisieme, "En progrès.");

  await ouvrirMenu(page, /Paramètres/);
  const secondaire = page.locator("div").filter({ has: page.locator("label", { hasText: "Secondaire (collège + lycée)" }) }).last().locator("select");
  await expect(secondaire).toHaveValue("trimestre");
  await secondaire.selectOption("semestre");
  await page.getByRole("button", { name: "💾 Enregistrer les paramètres" }).click();
  await expect(page.locator('[data-rangement="secondaire/T2"]')).toContainText("1 appréciation(s)");
  await expect(page.locator('[data-rangement="secondaire/T1"]')).toContainText("1 note(s) · 2 appréciation(s)");
  await expect(page.locator('[data-rangement="secondaire/T3"]')).toContainText("1 note(s) · 1 appréciation(s)");
  await expect(page.getByText(/elles sont réunies en une seule, chaque texte précédé de sa période/)).toBeVisible();
  await expect(page.getByText(/Les années passées \(2024-2025\) gardent leur ancienne périodicité/)).toBeVisible();

  // T2 est à cheval : la direction tranche.
  const ranger = page.getByRole("button", { name: "Enregistrer et ranger les notes" });
  await expect(ranger).toBeDisabled();
  await page.locator('[data-rangement="secondaire/T2"]').getByRole("button", { name: "1er semestre" }).click();
  await ranger.click();
  await expect(page.getByText("Rangement terminé : 2 note(s) et 4 appréciation(s).")).toBeVisible({ timeout: 30_000 });

  await expect.poll(appreciations, { timeout: 30_000 }).toEqual([
    `deux S1 ${REUNIE}`,
    "seul S1 Travail régulier.",
    "troisieme S2 En progrès.",
  ]);
  await expect.poll(periodesDesNotes, { timeout: 30_000 }).toEqual(["S1", "S2"]);
  const { data: passee } = await clientAdmin().from("appreciations").select("periode, texte").eq("ecole_id", ecoleId).eq("annee", "2024-2025");
  expect(passee).toEqual([{ periode: "T1", texte: "Année passée." }]);

  // Et les bulletins du semestre les montrent.
  await ouvrirMenu(page, /Secondaire/);
  await page.getByRole("button", { name: "Bulletins", exact: true }).click();
  await verifierBulletin(page, "S1", ELEVES.deux, REUNIE);
  await verifierBulletin(page, "S2", ELEVES.troisieme, "En progrès.");
});

test("rangement coupé en route puis repris : la ligne en trop disparaît, le texte n'est pas répété", async ({ page }) => {
  // La fusion est écrite, la suppression du 2e trimestre n'est pas passée.
  await inserer("appreciations", [{ eleveId: ids.deux, periode: "T2", texte: "Doit se reprendre.", annee: ANNEE }]);

  await seConnecter(page);
  await ouvrirMenu(page, /Paramètres/);
  const ligneT2 = page.locator('[data-rangement="secondaire/T2"]');
  await expect(async () => {
    await page.getByRole("button", { name: "🔎 Vérifier les notes de cette année" }).click();
    await expect(ligneT2).toContainText("1 appréciation(s)", { timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  await ligneT2.getByRole("button", { name: "1er semestre" }).click();
  await page.getByRole("button", { name: "Ranger les notes", exact: true }).click();
  await expect(page.getByText("Rangement terminé : 0 note(s) et 1 appréciation(s).")).toBeVisible({ timeout: 30_000 });

  await expect.poll(appreciations, { timeout: 30_000 }).toEqual([
    `deux S1 ${REUNIE}`,
    "seul S1 Travail régulier.",
    "troisieme S2 En progrès.",
  ]);
});
