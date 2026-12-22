// Tableau de bord de l'État : le super-admin rattache et partage une école,
// crée un agent ; l'agent choisit son mot de passe et voit les totaux de son
// territoire. La base ne lui donne AUCUNE ligne des écoles, ni nom d'élève,
// ni montant ; désactivé, il ne voit plus rien.
//
// Identifiant et territoires tirés au hasard à chaque passage : le spec se
// relance sur la même base.
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import {
  DIRECTION, ECOLE, ELEVES, SUPABASE_URL, SUPERADMIN, clientAdmin, clientConnecte, ecoleId, preparerEcole, preparerSuperadmin,
} from "../donnees.js";

const SUFFIXE = String(Date.now()).slice(-6);
const REGION = `Region E2E ${SUFFIXE}`;
const PREFECTURE = `Prefecture E2E ${SUFFIXE}`;
const AILLEURS = `Ailleurs E2E ${SUFFIXE}`;
const AGENT = { login: `dpe.e2e${SUFFIXE}`, nom: `Agent E2E ${SUFFIXE}`, mdp: `E2e-Agent-${SUFFIXE}` };

test.describe.configure({ mode: "serial" });

async function seConnecterHorsEcole(page, code, { login, mdp }) {
  await page.goto("/");
  await page.getByPlaceholder("Ex. : citadelle").fill(code);
  await page.getByPlaceholder("Identifiant, téléphone ou e-mail").fill(login);
  await page.getByPlaceholder("Votre mot de passe").fill(mdp);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
}

// Client connecté comme l'agent : la RLS s'applique, comme dans le navigateur.
async function clientAgent(mdp = AGENT.mdp) {
  const sb = createClient(SUPABASE_URL, process.env.E2E_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await sb.auth.signInWithPassword({ email: `${AGENT.login}@etat.edugest.app`, password: mdp });
  return { sb, error };
}

const ouvrirEtat = async (page) => {
  await seConnecterHorsEcole(page, "superadmin", SUPERADMIN);
  await page.getByRole("button", { name: "État", exact: true }).click({ timeout: 30_000 });
  await expect(page.getByTestId("admin-etat")).toBeVisible();
  return page.getByTestId("admin-etat");
};

let mdpTemporaire = "";

test.beforeAll(async () => {
  await preparerEcole();
  await preparerSuperadmin();
  const admin = clientAdmin();
  const { data: region, error } = await admin.from("etat_territoires").insert({ type: "region", nom: REGION }).select("id").single();
  if (error) throw error;
  const { error: e2 } = await admin.from("etat_territoires")
    .insert([PREFECTURE, AILLEURS].map((nom) => ({ parent_id: region.id, type: "prefecture", nom })));
  if (e2) throw e2;
});

test("le super-admin partage une école et crée un agent, dont l'accès ne s'affiche qu'une fois", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  const etat = await ouvrirEtat(page);

  // Le territoire d'abord : sans lui, pas de partage.
  await etat.getByLabel("Rechercher une école").fill(ECOLE.nom);
  await etat.getByLabel(`Territoire de ${ECOLE.nom}`, { exact: true }).selectOption({ label: `${REGION} › ${PREFECTURE}` });
  const partage = etat.getByRole("switch", { name: `Partager les chiffres de ${ECOLE.nom}`, exact: true });
  await expect(partage).toBeEnabled();
  if (await partage.getAttribute("aria-checked") === "true") {
    await partage.click();
    await expect(partage).toHaveAttribute("aria-checked", "false");
  }
  await partage.click();
  await expect(etat.getByRole("status")).toContainText("chiffres calculés et partagés", { timeout: 60_000 });
  await expect(partage).toHaveAttribute("aria-checked", "true");

  await etat.getByRole("button", { name: /^Agents/ }).click();
  await etat.getByLabel("Nom et prénom").fill(AGENT.nom);
  await etat.getByLabel("Identifiant").fill(AGENT.login);
  await etat.getByLabel("Préfecture").selectOption({ label: `${REGION} › ${PREFECTURE}` });
  await etat.getByRole("button", { name: "Créer le compte" }).click();
  const acces = page.getByTestId("acces-agent");
  await expect(acces).toContainText(AGENT.login, { timeout: 30_000 });
  mdpTemporaire = (await acces.innerText()).match(/Mot de passe temporaire : (\S+)/)?.[1] || "";
  expect(mdpTemporaire).toHaveLength(12);
});

test("l'agent choisit son mot de passe, puis voit les totaux de sa préfecture", async ({ page }) => {
  await seConnecterHorsEcole(page, "etat", { login: AGENT.login, mdp: mdpTemporaire });
  await page.getByPlaceholder("Minimum 8 caractères").fill(AGENT.mdp);
  await page.getByPlaceholder("Répétez le mot de passe").fill(AGENT.mdp);
  await page.getByRole("button", { name: "Changer le mot de passe" }).click();

  const tableau = page.getByTestId("tableau-bord-etat");
  await expect(tableau.getByRole("heading", { name: `Préfecture · ${PREFECTURE}` })).toBeVisible({ timeout: 30_000 });
  await expect(tableau.getByRole("heading", { name: "Effectifs par niveau" })).toBeVisible();
  await expect(tableau.getByRole("heading", { name: "Personnel enseignant" })).toBeVisible();
  await expect(tableau).not.toContainText(ELEVES[0].nom);

  await tableau.getByRole("button", { name: ECOLE.nom, exact: true }).click();
  await expect(tableau.getByRole("heading", { name: ECOLE.nom, exact: true })).toBeVisible();
});

test("la base ne donne à l'agent que des totaux : ni école, ni élève, ni caisse", async () => {
  const { sb, error } = await clientAgent();
  expect(error).toBeNull();
  for (const table of ["ecoles", "comptes", "eleves", "paiements", "notes", "absences", "enseignants", "classes", "tarifs",
    "etat_territoires", "etat_agents", "etat_ecoles", "etat_chiffres", "etat_calcul"]) {
    const { data } = await sb.from(table).select("*").limit(5);
    expect(data ?? [], table).toEqual([]);
  }
  const { data: tableau, error: e2 } = await sb.rpc("etat_tableau", { p_annee: null });
  expect(e2).toBeNull();
  const ecole = tableau.ecoles.find((e) => e.nom === ECOLE.nom);
  expect(ecole.chiffres.sections.college.niveaux.reduce((s, n) => s + n.total, 0)).toBeGreaterThan(0);
  const tout = JSON.stringify(tableau);
  for (const e of ELEVES) {
    expect(tout).not.toContain(e.nom);
    expect(tout).not.toContain(e.matricule);
  }
  expect(tout).not.toContain(ECOLE.code);
  expect(tout).not.toMatch(/montant|paiement|salaire/i);

  // École rattachée ailleurs : elle quitte son tableau tout de suite.
  const admin = clientAdmin();
  const id = await ecoleId(admin);
  const territoire = async (nom) => (await admin.from("etat_territoires").select("id").eq("nom", nom).single()).data.id;
  await admin.from("etat_ecoles").update({ territoire_id: await territoire(AILLEURS) }).eq("ecole_id", id);
  const { data: sans } = await sb.rpc("etat_tableau", { p_annee: null });
  expect(sans.ecoles).toEqual([]);
  await admin.from("etat_ecoles").update({ territoire_id: await territoire(PREFECTURE) }).eq("ecole_id", id);
});

test("un compte d'école n'ouvre pas le tableau et ne crée pas d'agent ; un agent désactivé ne voit plus rien", async () => {
  const direction = await clientConnecte(DIRECTION);
  expect((await direction.rpc("etat_tableau", { p_annee: null })).error).not.toBeNull();
  expect((await direction.rpc("etat_mon_acces")).data).toEqual([]);
  expect((await direction.from("etat_chiffres").select("ecole_id")).data ?? []).toEqual([]);
  const { error: refus } = await direction.functions.invoke("etat", {
    body: { action: "creer_agent", login: `faux${SUFFIXE}`, nom: "Faux Agent", niveau: "ministere" },
  });
  expect(refus?.context?.status).toBe(403);

  const { sb } = await clientAgent();
  const { error } = await clientAdmin().from("etat_agents").update({ actif: false }).eq("login", AGENT.login);
  expect(error).toBeNull();
  // Session déjà ouverte : coupée elle aussi.
  expect((await sb.rpc("etat_tableau", { p_annee: null })).error).not.toBeNull();
  expect((await sb.rpc("etat_mon_acces")).data).toEqual([]);
});
