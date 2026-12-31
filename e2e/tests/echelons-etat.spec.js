// Échelons de l'État : une DPE ajoute sa DSEE et crée le compte de son
// délégué ; la direction range son école sous cette DSEE et donne son accord,
// daté et signé ; le délégué et la DPE voient l'école, la DPE voisine non.
// Personne ne crée un compte hors de son niveau ni de son territoire, et un
// agent ne lit toujours aucune table.
//
// Identifiants et territoires tirés au hasard à chaque passage : le spec se
// relance sur la même base.
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { DIRECTION, ECOLE, SUPABASE_URL, clientAdmin, clientConnecte, ecoleId, preparerEcole } from "../donnees.js";
import { ouvrirModule, seConnecter } from "../parcours.js";

const SUFFIXE = String(Date.now()).slice(-6);
const REGION = `Region Echelons ${SUFFIXE}`;
const PREFECTURE = `Prefecture Echelons ${SUFFIXE}`;
const VOISINE = `Voisine Echelons ${SUFFIXE}`;
const DSEE = `DSEE Echelons ${SUFFIXE}`;
const MDP = `E2e-Echelon-${SUFFIXE}`;
const DPE = { login: `dpe.ech${SUFFIXE}`, nom: `DPE Echelons ${SUFFIXE}` };
const VOISIN = { login: `dpe.voi${SUFFIXE}`, nom: `DPE Voisine ${SUFFIXE}` };
const DELEGUE = { login: `dsee.ech${SUFFIXE}`, nom: `Delegue Echelons ${SUFFIXE}` };

test.describe.configure({ mode: "serial" });

const ids = {};
let mdpDelegue = "";

// Agent prêt à travailler (mot de passe déjà choisi), posé comme le fait la
// fonction Edge `etat`.
async function poserAgent(admin, { login, nom }, niveau, territoireId) {
  const { data, error } = await admin.auth.admin.createUser({ email: `${login}@etat.edugest.app`, password: MDP, email_confirm: true });
  if (error) throw error;
  const { data: agent, error: e2 } = await admin.from("etat_agents")
    .insert({ user_id: data.user.id, login, nom, niveau, territoire_id: territoireId, premiere_co: false }).select("id").single();
  if (e2) throw e2;
  return agent.id;
}

// Client connecté comme l'agent : la RLS s'applique, comme dans le navigateur.
async function clientAgent(login, mdp = MDP) {
  const sb = createClient(SUPABASE_URL, process.env.E2E_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await sb.auth.signInWithPassword({ email: `${login}@etat.edugest.app`, password: mdp });
  if (error) throw new Error(`Connexion ${login} impossible : ${error.message}`);
  return sb;
}

const statut = async (sb, corps) => (await sb.functions.invoke("etat", { body: corps })).error?.context?.status ?? 200;
const ecolesVues = async (sb) => {
  const { data, error } = await sb.rpc("etat_tableau", { p_annee: null });
  expect(error).toBeNull();
  return data.ecoles.map((e) => e.nom);
};

test.beforeAll(async () => {
  await preparerEcole();
  const admin = clientAdmin();
  const { data: region, error } = await admin.from("etat_territoires").insert({ type: "region", nom: REGION }).select("id").single();
  if (error) throw error;
  ids.region = region.id;
  const { data: prefectures, error: e2 } = await admin.from("etat_territoires")
    .insert([PREFECTURE, VOISINE].map((nom) => ({ parent_id: region.id, type: "prefecture", nom }))).select("id, nom");
  if (e2) throw e2;
  ids.prefecture = prefectures.find((p) => p.nom === PREFECTURE).id;
  ids.voisine = prefectures.find((p) => p.nom === VOISINE).id;
  ids.dpe = await poserAgent(admin, DPE, "dpe", ids.prefecture);
  ids.voisin = await poserAgent(admin, VOISIN, "dpe", ids.voisine);
});

test("la DPE ajoute sa DSEE puis crée le compte de son délégué", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await page.goto("/");
  await page.getByPlaceholder("Ex. : citadelle").fill("etat");
  await page.getByPlaceholder("Identifiant, téléphone ou e-mail").fill(DPE.login);
  await page.getByPlaceholder("Votre mot de passe").fill(MDP);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  const tableau = page.getByTestId("tableau-bord-etat");
  await expect(tableau).toBeVisible({ timeout: 30_000 });

  await tableau.getByRole("button", { name: "Mes DSEE", exact: true }).click();
  await tableau.getByLabel("Nom de la DSEE").fill(DSEE);
  await tableau.getByRole("button", { name: "Ajouter", exact: true }).click();
  await expect(tableau.getByRole("status")).toContainText(`${DSEE} ajoutée`, { timeout: 30_000 });

  await tableau.getByRole("button", { name: "Mes agents", exact: true }).click();
  await tableau.getByLabel("Nom et prénom").fill(DELEGUE.nom);
  await tableau.getByLabel("Identifiant").fill(DELEGUE.login);
  // Une DPE ne crée que des DSEE, dans sa préfecture.
  await expect(tableau.getByLabel("Niveau").locator("option")).toHaveText(["Délégation scolaire (DSEE)"]);
  await tableau.getByLabel("Secteur (DSEE)").selectOption({ label: DSEE });
  await tableau.getByRole("button", { name: "Créer le compte" }).click();
  const acces = page.getByTestId("acces-agent");
  await expect(acces).toContainText(DELEGUE.login, { timeout: 30_000 });
  mdpDelegue = (await acces.innerText()).match(/Mot de passe temporaire : (\S+)/)?.[1] || "";
  expect(mdpDelegue).toHaveLength(12);
  await expect(tableau.getByRole("cell", { name: new RegExp(DELEGUE.nom) })).toBeVisible();

  const admin = clientAdmin();
  const { data: delegue } = await admin.from("etat_agents").select("id, niveau, territoire_id, cree_par").eq("login", DELEGUE.login).single();
  ids.delegue = delegue.id;
  ids.dsee = delegue.territoire_id;
  expect(delegue.niveau).toBe("dsee");
  expect(delegue.cree_par).toBe(ids.dpe);
  const { data: dsee } = await admin.from("etat_territoires").select("parent_id, type").eq("id", ids.dsee).single();
  expect(dsee).toEqual({ parent_id: ids.prefecture, type: "secteur" });

  // Occupée par son délégué, elle ne se retire pas, et l'écran dit pourquoi ;
  // un nom déjà pris est refusé avec une phrase claire aussi.
  await tableau.getByRole("button", { name: "Mes DSEE", exact: true }).click();
  await tableau.getByRole("button", { name: "Retirer", exact: true }).click();
  await expect(tableau.getByRole("alert")).toContainText("a encore des écoles ou un agent", { timeout: 30_000 });
  await tableau.getByLabel("Nom de la DSEE").fill(DSEE);
  await tableau.getByRole("button", { name: "Ajouter", exact: true }).click();
  await expect(tableau.getByRole("alert")).toContainText("Ce nom existe déjà", { timeout: 30_000 });
  await expect(tableau.getByText(DSEE, { exact: true })).toBeVisible();
});

test("aucun agent ne crée ni ne touche un compte hors de son niveau ou de son territoire", async () => {
  const dpe = await clientAgent(DPE.login);
  const voisin = await clientAgent(VOISIN.login);
  const fiche = (niveau, territoireId) => ({ action: "creer_agent", login: `faux${niveau}${SUFFIXE}`, nom: "Faux Agent", niveau, territoireId });

  // Ni au-dessus de soi, ni à son propre niveau, ni chez la voisine.
  expect(await statut(dpe, fiche("ire", ids.region))).toBe(403);
  expect(await statut(dpe, fiche("dpe", ids.voisine))).toBe(403);
  expect(await statut(dpe, fiche("ministere", null))).toBe(403);
  expect(await statut(voisin, fiche("dsee", ids.dsee))).toBe(403);
  for (const action of ["modifier_agent", "activer_agent", "reinitialiser_agent"]) {
    expect(await statut(voisin, { action, agentId: ids.delegue, nom: "Pris", niveau: "dsee", territoireId: ids.dsee, actif: false }), action).toBe(403);
  }
  // Sa propre DSEE ne s'emmène pas chez la voisine.
  expect(await statut(dpe, { action: "modifier_agent", agentId: ids.delegue, nom: DELEGUE.nom, niveau: "dpe", territoireId: ids.voisine })).toBe(403);
  // Le calcul des chiffres reste à EduGest.
  expect(await statut(dpe, { action: "calculer", ecoleId: await ecoleId(clientAdmin()) })).toBe(403);
  const { count } = await clientAdmin().from("etat_agents").select("id", { count: "exact", head: true }).like("login", `faux%${SUFFIXE}`);
  expect(count).toBe(0);

  // Chacun ne voit que les comptes qu'il gère.
  const { data: siens } = await dpe.rpc("etat_mes_agents");
  expect(siens.niveaux).toEqual(["dsee"]);
  expect(siens.agents.map((a) => a.login)).toEqual([DELEGUE.login]);
  const { data: rien } = await voisin.rpc("etat_mes_agents");
  expect(rien.agents).toEqual([]);
  // Une DSEE qui a un agent ne se retire pas.
  expect((await dpe.rpc("etat_secteur_supprimer", { p_id: ids.dsee })).error).not.toBeNull();
});

test("la direction range son école sous sa DSEE et donne son accord, daté et signé", async ({ page }) => {
  await seConnecter(page, DIRECTION);
  await ouvrirModule(page, "Paramètres");
  await page.getByRole("button", { name: /Suivi par l'État/ }).click();
  const onglet = page.getByTestId("parametres-etat");
  await onglet.getByLabel("Région").selectOption({ label: REGION });
  await onglet.getByLabel("Préfecture ou commune").selectOption({ label: PREFECTURE });
  await onglet.getByLabel("Secteur (DSEE)").selectOption({ label: DSEE });
  await expect(onglet).toContainText("ne voit jamais");
  await onglet.getByLabel(/L'école accepte/).check();
  await onglet.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(onglet.getByRole("status")).toContainText("accord donné par", { timeout: 30_000 });

  const admin = clientAdmin();
  const { data: ligne } = await admin.from("etat_ecoles").select("territoire_id, partage, accord_le, accord_par").eq("ecole_id", await ecoleId(admin)).single();
  expect(ligne.territoire_id).toBe(ids.dsee);
  expect(ligne.partage).toBe(true);
  expect(ligne.accord_le).not.toBeNull();
  expect(ligne.accord_par).toBeTruthy();
});

test("le délégué et sa DPE voient l'école, la voisine non ; l'accord retiré, plus personne", async () => {
  // Le délégué remplace d'abord son mot de passe temporaire.
  const delegue = await clientAgent(DELEGUE.login, mdpDelegue);
  expect((await delegue.auth.updateUser({ password: MDP })).error).toBeNull();
  expect((await delegue.rpc("etat_mot_de_passe_change")).error).toBeNull();

  const dpe = await clientAgent(DPE.login);
  const voisin = await clientAgent(VOISIN.login);
  expect(await ecolesVues(delegue)).toContain(ECOLE.nom);
  expect(await ecolesVues(dpe)).toContain(ECOLE.nom);
  expect(await ecolesVues(voisin)).not.toContain(ECOLE.nom);
  // La DSEE ne gère personne ; aucun agent ne lit les tables.
  expect((await delegue.rpc("etat_mes_agents")).data.niveaux).toEqual([]);
  for (const table of ["etat_territoires", "etat_agents", "etat_ecoles", "etat_chiffres", "ecoles", "comptes"]) {
    const { data } = await delegue.from(table).select("*").limit(5);
    expect(data ?? [], table).toEqual([]);
  }
  // L'école ne lit pas les tables de l'État non plus : elle passe par ses fonctions.
  const direction = await clientConnecte(DIRECTION);
  expect((await direction.from("etat_ecoles").select("*")).data ?? []).toEqual([]);

  const { data: retire, error } = await direction.rpc("etat_ecole_declarer", { p_territoire: ids.dsee, p_partage: false });
  expect(error).toBeNull();
  expect(retire).toMatchObject({ partage: false, accordLe: null, accordPar: null });
  expect(await ecolesVues(delegue)).not.toContain(ECOLE.nom);
  expect(await ecolesVues(dpe)).not.toContain(ECOLE.nom);
});
