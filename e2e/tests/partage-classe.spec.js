// Partage des élèves d'une classe entre deux enseignants (onglet Classes,
// « 👥 Partager ») — cas réel : une moyenne section sans maîtresse, tenue
// par la maîtresse de petite section et celle de grande section.
//  · les élèves cochés passent dans une nouvelle classe, chaque classe tenue
//    par UN enseignant, désigné sur la fiche de classe ;
//  · chacun ne reçoit que SA classe partagée : portail et base
//    (enseignant_classes, lue par la RLS des notes et des absences).
// Noms fictifs, tirés à chaque passage : le spec se relance sur la même base
// (et nettoie derrière lui).
import { test, expect } from "@playwright/test";
import { toRow } from "../../src/backend/collection-map.js";
import { DIRECTION, SECTION, appelerAccountManage, clientAdmin, clientConnecte, ecoleId } from "../donnees.js";
import { ouvrirModule, seConnecter } from "../parcours.js";

const SUFFIXE = String(Date.now()).slice(-6);
const SOURCE = `Partage ${SUFFIXE} A`;
const CIBLE = `Partage ${SUFFIXE} B`; // nom proposé d'office
const PROFS = [
  { prenom: "Prof", nom: `Un${SUFFIXE}`, login: `prof.un.${SUFFIXE}`, mdp: "E2e-ProfUn-2026" },
  { prenom: "Prof", nom: `Deux${SUFFIXE}`, login: `prof.deux.${SUFFIXE}`, mdp: "E2e-ProfDeux-2026" },
];
// Ordre alphabétique (NOM Prénom) : ALPHA, BETA, DELTA, GAMMA → la 2e
// moitié = DELTA et GAMMA.
const ELEVES = ["ALPHA", "BETA", "GAMMA", "DELTA"].map((nom, i) => ({
  nom, prenom: `Eleve${SUFFIXE}`, sexe: i % 2 ? "M" : "F", matricule: `E2E-PC${SUFFIXE}-${i}`,
}));
const nomComplet = (p) => `${p.prenom} ${p.nom}`;

test.describe.configure({ mode: "serial" });

let id;
const fiches = {};
const comptes = {};

test.beforeAll(async () => {
  id = await ecoleId();
  const direction = await clientConnecte(DIRECTION);
  const ligne = (table, item) => ({ ...toRow(table, item).row, ecole_id: id, section: SECTION });
  const inserer = async (table, lignes) => {
    const { data, error } = await direction.from(table).insert(lignes).select("id");
    if (error) throw new Error(`${table} : ${error.message}`);
    return data;
  };
  await inserer("classes", [ligne("classes", { nom: SOURCE })]);
  await inserer("eleves", ELEVES.map((e) => ligne("eleves", { ...e, classe: SOURCE, statut: "Actif", inscriptionPayee: true })));
  for (const p of PROFS) {
    const [f] = await inserer("enseignants", [ligne("enseignants", { prenom: p.prenom, nom: p.nom, matiere: "Mathématiques" })]);
    fiches[p.login] = f.id;
    const r = await appelerAccountManage(DIRECTION, {
      action: "create", login: p.login, mdp: p.mdp, role: "enseignant", label: "Enseignant",
      nom: nomComplet(p), enseignantId: f.id, enseignantNom: nomComplet(p),
      section: SECTION, sections: [SECTION], matiere: "Mathématiques", statut: "Actif",
    });
    if (r.status !== 200) throw new Error(`compte ${p.login} : ${JSON.stringify(r.data)}`);
    await clientAdmin().from("comptes").update({ premiere_co: false }).eq("ecole_id", id).eq("login", p.login);
    const { data: c } = await clientAdmin().from("comptes").select("id, user_id").eq("ecole_id", id).eq("login", p.login).single();
    comptes[p.login] = c;
  }
});

test.afterAll(async () => {
  const admin = clientAdmin();
  await admin.from("eleves").delete().eq("ecole_id", id).like("matricule", `E2E-PC${SUFFIXE}-%`);
  await admin.from("classes").delete().eq("ecole_id", id).in("nom", [SOURCE, CIBLE]);
  for (const c of Object.values(comptes)) {
    await admin.from("enseignant_classes").delete().eq("compte_id", c.id);
    await admin.from("comptes").delete().eq("id", c.id);
    if (c.user_id) await admin.auth.admin.deleteUser(c.user_id);
  }
  await admin.from("enseignants").delete().in("id", Object.values(fiches));
});

const lireClasse = async (nom) => {
  const { data, error } = await clientAdmin().from("classes").select("nom, enseignant_id, extra")
    .eq("ecole_id", id).eq("section", SECTION).eq("nom", nom).maybeSingle();
  if (error) throw error;
  return data;
};

test("la Direction partage les élèves d'une classe entre deux enseignants", async ({ page }) => {
  const [un, deux] = PROFS;
  await seConnecter(page, DIRECTION);
  await ouvrirModule(page, "Secondaire");
  await page.getByRole("button", { name: /^Classes \(\d+\)$/ }).click();
  await page.getByRole("row").filter({ hasText: SOURCE }).getByRole("button", { name: /Partager/ }).click();
  await expect(page.getByText(`👥 Partager les élèves de « ${SOURCE} »`)).toBeVisible();

  // Champ sous son libellé (Champ : <label> puis <select> ou <input>).
  const champ = (libelle, balise) => page.locator("div").filter({ has: page.locator("label", { hasText: libelle }) }).last().locator(balise);
  const choix = (libelle) => champ(libelle, "select");
  await choix(`Enseignant de « ${SOURCE} »`).selectOption({ label: nomComplet(un) });
  await expect(champ("Nom de la nouvelle classe", "input")).toHaveValue(CIBLE);
  await choix(`Enseignant de « ${CIBLE} »`).selectOption({ label: nomComplet(deux) });
  await page.getByRole("button", { name: "La 2e moitié" }).click();
  await expect(page.getByText(`2 élève(s) coché(s) sur 4 → « ${CIBLE} »`)).toBeVisible();
  // Nouvelle classe sans tarif : le comptable est prévenu.
  await expect(page.getByText(/n'a pas encore de tarif/)).toBeVisible();
  await page.getByRole("button", { name: `Partager : 2 élève(s) vers « ${CIBLE} »` }).click();
  await expect(page.getByText(`2 élève(s) passé(s) en « ${CIBLE} ».`)).toBeVisible();

  // En base : la nouvelle classe tenue par le second, la classe d'origine
  // par le premier (fiche de classe), les élèves répartis.
  await expect.poll(async () => (await lireClasse(CIBLE))?.enseignant_id, { timeout: 20_000 }).toBe(fiches[deux.login]);
  expect((await lireClasse(CIBLE)).extra?.enseignant).toBe(nomComplet(deux));
  await expect.poll(async () => (await lireClasse(SOURCE))?.enseignant_id, { timeout: 20_000 }).toBe(fiches[un.login]);
  await expect.poll(async () => {
    const { data } = await clientAdmin().from("eleves").select("nom, classe").eq("ecole_id", id).like("matricule", `E2E-PC${SUFFIXE}-%`);
    return Object.fromEntries((data || []).map((e) => [e.nom, e.classe]));
  }, { timeout: 20_000 }).toEqual({ ALPHA: SOURCE, BETA: SOURCE, DELTA: CIBLE, GAMMA: CIBLE });
  // Le journal part par la même file que les écritures : hors ligne
  // (PowerSync), il arrive après les élèves.
  await expect.poll(async () => {
    const { data: journal } = await clientAdmin().from("historique").select("extra")
      .eq("ecole_id", id).eq("extra->>action", "Élèves partagés entre deux classes");
    return (journal || []).some((h) => String(h.extra.details).includes(CIBLE));
  }, { timeout: 20_000 }).toBe(true);
});

test("chaque enseignant ne reçoit que sa classe : portail et base", async () => {
  const classesDe = async (p) => {
    const r = await appelerAccountManage(p, { action: "perimetre" });
    expect(r.status).toBe(200);
    expect(r.data).toMatchObject({ ok: true, enseignant: true });
    const { data } = await clientAdmin().from("enseignant_classes").select("classe").eq("compte_id", comptes[p.login].id);
    return (data || []).map((l) => l.classe);
  };
  const [un, deux] = PROFS;
  const deUn = await classesDe(un);
  expect(deUn).toContain(SOURCE);
  expect(deUn).not.toContain(CIBLE);
  const deDeux = await classesDe(deux);
  expect(deDeux).toContain(CIBLE);
  expect(deDeux).not.toContain(SOURCE);

  // La base suit : ses élèves (my_teacher_eleve_ids, lue par la RLS des
  // absences) sont ceux de sa classe, pas ceux de l'autre.
  const elevesDe = async (p) => {
    const { data: ids, error } = await (await clientConnecte(p)).rpc("my_teacher_eleve_ids");
    expect(error).toBeNull();
    const { data } = await clientAdmin().from("eleves").select("nom")
      .in("id", (ids || []).map((x) => (typeof x === "string" ? x : Object.values(x)[0])))
      .like("matricule", `E2E-PC${SUFFIXE}-%`);
    return (data || []).map((e) => e.nom).sort();
  };
  expect(await elevesDe(un)).toEqual(["ALPHA", "BETA"]);
  expect(await elevesDe(deux)).toEqual(["DELTA", "GAMMA"]);
});
