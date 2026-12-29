// Documents de classe (migration services_balayage_partages) :
//  · le maître du primaire prépare les équipes de balayage dans son portail ;
//  · le bureau du chef de section retrouve les mêmes, les change et les
//    imprime ; un élève dispensé n'est jamais écrit sur la feuille ;
//  · au collège, le professeur n'a ni l'onglet ni l'accès en base.
// Noms fictifs tirés à chaque passage : le spec se relance sur la même base
// (et nettoie derrière lui).
import { test, expect } from "@playwright/test";
import { toRow } from "../../src/backend/collection-map.js";
import {
  CHEF_PRIMAIRE, DIRECTION, appelerAccountManage, clientAdmin, clientConnecte, ecoleId, preparerChefPrimaire,
} from "../donnees.js";
import { ouvrirModule, seConnecter } from "../parcours.js";

const SUFFIXE = String(Date.now()).slice(-6);
const CLASSE = `Doc ${SUFFIXE} A`;
const CLASSE_COLLEGE = `Doc ${SUFFIXE} C`;
const MATIERE = `Essai ${SUFFIXE}`;
const MAITRE = { prenom: "Maitre", nom: `Doc${SUFFIXE}`, login: `maitre.doc.${SUFFIXE}`, mdp: "E2e-MaitreDoc-2026", section: "primaire" };
const PROF = { prenom: "Prof", nom: `Doc${SUFFIXE}`, login: `prof.doc.${SUFFIXE}`, mdp: "E2e-ProfDoc-2026", section: "college" };
const ELEVES = ["Alpha", "Bravo", "Charlie"].map((prenom, i) => ({
  nom: `ESSAI${SUFFIXE}`, prenom, sexe: i % 2 ? "F" : "M", matricule: `E2E-DOC${SUFFIXE}${i}`,
}));
const nomComplet = (p) => `${p.prenom} ${p.nom}`;
const jourDe = (page, i) => page.getByLabel(`Jour de ${ELEVES[i].nom} ${ELEVES[i].prenom}`);
const statut = (page) => page.getByTestId("balayage-statut");

test.describe.configure({ mode: "serial" });

let id;
const fiches = [];
const comptes = [];

test.beforeAll(async () => {
  await preparerChefPrimaire();
  id = await ecoleId();
  const admin = clientAdmin();
  const direction = await clientConnecte(DIRECTION);
  const inserer = async (table, section, item) => {
    const { data, error } = await direction.from(table)
      .insert({ ...toRow(table, item).row, ecole_id: id, section }).select("id").single();
    if (error) throw new Error(`${table} : ${error.message}`);
    return data.id;
  };
  const creerCompte = async (p, fiche, matiere) => {
    const r = await appelerAccountManage(DIRECTION, {
      action: "create", login: p.login, mdp: p.mdp, role: "enseignant", label: "Enseignant",
      nom: nomComplet(p), enseignantId: fiche, enseignantNom: nomComplet(p),
      section: p.section, sections: [p.section], ...(matiere ? { matiere } : {}), statut: "Actif",
    });
    if (r.status !== 200) throw new Error(`compte ${p.login} : ${JSON.stringify(r.data)}`);
    const { data, error } = await admin.from("comptes").update({ premiere_co: false })
      .eq("ecole_id", id).eq("login", p.login).select("id, user_id").single();
    if (error) throw new Error(`compte ${p.login} : ${error.message}`);
    comptes.push(data);
    return data;
  };
  await inserer("classes", "primaire", { nom: CLASSE });
  for (const eleve of ELEVES) await inserer("eleves", "primaire", { ...eleve, classe: CLASSE, statut: "Actif", inscriptionPayee: true });
  fiches.push(await inserer("enseignants", "primaire", { prenom: MAITRE.prenom, nom: MAITRE.nom, classeTitle: CLASSE }));
  await creerCompte(MAITRE, fiches[0]);

  fiches.push(await inserer("enseignants", "college", { prenom: PROF.prenom, nom: PROF.nom, matiere: MATIERE }));
  await inserer("classes", "college", { nom: CLASSE_COLLEGE });
  const prof = await creerCompte(PROF, fiches[1], MATIERE);
  // Il enseigne bien dans cette classe : c'est la section qui le tient à l'écart.
  const { error } = await admin.from("enseignant_classes")
    .upsert({ compte_id: prof.id, ecole_id: id, section: "college", classe: CLASSE_COLLEGE, user_id: prof.user_id });
  if (error) throw new Error(`enseignant_classes : ${error.message}`);
});

test.afterAll(async () => {
  const admin = clientAdmin();
  await admin.from("services_balayage").delete().eq("ecole_id", id).in("classe", [CLASSE, CLASSE_COLLEGE]);
  await admin.from("eleves").delete().eq("ecole_id", id).eq("classe", CLASSE);
  await admin.from("classes").delete().eq("ecole_id", id).in("nom", [CLASSE, CLASSE_COLLEGE]);
  for (const compte of comptes) {
    await admin.from("enseignant_classes").delete().eq("compte_id", compte.id);
    await admin.from("comptes").delete().eq("id", compte.id);
    if (compte.user_id) await admin.auth.admin.deleteUser(compte.user_id);
  }
  await admin.from("enseignants").delete().in("id", fiches);
});

test("le maître du primaire prépare les équipes de sa classe", async ({ page }) => {
  await seConnecter(page, MAITRE);
  await page.getByRole("navigation").getByRole("button", { name: /Documents de classe/ }).click();
  await expect(statut(page)).toHaveAttribute("data-statut", "aucun");
  await jourDe(page, 0).selectOption({ label: "Vendredi" });
  await expect(statut(page)).toHaveAttribute("data-statut", "partage");
});

test("le bureau du chef de section voit les mêmes équipes, dispense un élève et imprime", async ({ page }) => {
  await seConnecter(page, CHEF_PRIMAIRE);
  await ouvrirModule(page, "Primaire");
  await page.getByRole("button", { name: /Documents de classe/ }).click();
  await page.getByRole("combobox", { name: "Classe", exact: true }).selectOption(CLASSE);
  await expect(statut(page)).toContainText(nomComplet(MAITRE));
  await expect(jourDe(page, 0).locator("option:checked")).toHaveText("Vendredi");
  await jourDe(page, 1).selectOption({ label: "Dispensé" });
  await expect(statut(page)).toContainText(CHEF_PRIMAIRE.nom);

  const [feuille] = await Promise.all([
    page.waitForEvent("popup"),
    page.getByRole("button", { name: /Imprimer/ }).last().click(),
  ]);
  await expect(feuille.locator("table.service")).toContainText(ELEVES[0].prenom);
  await expect(feuille.locator("body")).not.toContainText(ELEVES[1].prenom);
  await expect(feuille.locator("body")).toContainText(nomComplet(MAITRE));
});

test("le maître retrouve ce que le bureau a changé", async ({ page }) => {
  await seConnecter(page, MAITRE);
  await page.getByRole("navigation").getByRole("button", { name: /Documents de classe/ }).click();
  await expect(statut(page)).toContainText(CHEF_PRIMAIRE.nom);
  await expect(jourDe(page, 1).locator("option:checked")).toHaveText("Dispensé");
  await expect(jourDe(page, 0).locator("option:checked")).toHaveText("Vendredi");
});

test("au collège, le professeur n'a ni l'onglet ni l'accès en base", async ({ page }) => {
  await seConnecter(page, PROF);
  const menu = page.getByRole("navigation");
  await expect(menu.getByRole("button", { name: /Registre d'appel/ })).toBeVisible();
  await expect(menu.getByRole("button", { name: /Documents de classe/ })).toHaveCount(0);

  const corps = { p_section: "college", p_classe: CLASSE_COLLEGE, p_annee: "", p_semaines: 1, p_jours: ["Lundi"], p_affectations: {}, p_version: 0 };
  const direction = await clientConnecte(DIRECTION);
  expect((await direction.rpc("service_balayage_enregistrer", corps)).error).toBeNull();
  const prof = await clientConnecte(PROF);
  expect((await prof.rpc("service_balayage_enregistrer", { ...corps, p_version: 1 })).error?.message).toContain("Accès refusé");
  expect((await prof.from("services_balayage").select("classe")).data).toEqual([]);
});
