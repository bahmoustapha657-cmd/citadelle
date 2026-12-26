// Emploi du temps préparé par le titulaire, au primaire (migration
// 20261226134916) :
//  · le maître le remplit dans son portail et l'envoie ; l'emploi du temps de
//    l'école ne change pas encore ;
//  · le chef de section l'examine et le renvoie avec un motif, puis valide le
//    nouvel envoi : les cours portent le nom du titulaire ;
//  · l'heure de l'intervenante, placée par l'école, ne bouge jamais ;
//  · le maître n'écrit ni l'emploi du temps ni la décision, même par l'API.
// Noms fictifs tirés à chaque passage : le spec se relance sur la même base
// (et nettoie derrière lui).
import { test, expect } from "@playwright/test";
import { toRow } from "../../src/backend/collection-map.js";
import {
  CHEF_PRIMAIRE, DIRECTION, appelerAccountManage, clientAdmin, clientConnecte, ecoleId, preparerChefPrimaire,
} from "../donnees.js";
import { ouvrirModule, seConnecter } from "../parcours.js";

const SUFFIXE = String(Date.now()).slice(-6);
const SECTION = "primaire";
const CLASSE = `Edt ${SUFFIXE} A`;
const MATIERES = [`Lecture ${SUFFIXE}`, `Calcul ${SUFFIXE}`, `Anglais ${SUFFIXE}`];
const MAITRE = { prenom: "Maitre", nom: `Edt${SUFFIXE}`, login: `maitre.edt.${SUFFIXE}`, mdp: "E2e-MaitreEdt-2026" };
const INTERVENANTE = { prenom: "Intervenante", nom: `Edt${SUFFIXE}` };
const nomComplet = (p) => `${p.prenom} ${p.nom}`;
const MOTIF = `Ajouter le calcul ${SUFFIXE}`;

test.describe.configure({ mode: "serial" });

let id;
let compte;
const fiches = [];

test.beforeAll(async () => {
  await preparerChefPrimaire();
  id = await ecoleId();
  const direction = await clientConnecte(DIRECTION);
  const inserer = async (table, item) => {
    const { data, error } = await direction.from(table)
      .insert({ ...toRow(table, item).row, ecole_id: id, section: SECTION }).select("id").single();
    if (error) throw new Error(`${table} : ${error.message}`);
    return data.id;
  };
  await inserer("classes", { nom: CLASSE });
  for (const nom of MATIERES) await inserer("matieres", { nom, coefficient: 1, classes: [CLASSE] });
  fiches.push(await inserer("enseignants", { prenom: MAITRE.prenom, nom: MAITRE.nom, classeTitle: CLASSE }));
  fiches.push(await inserer("enseignants", { ...INTERVENANTE, matiere: MATIERES[2] }));
  await inserer("emplois", {
    classe: CLASSE, jour: "Lundi", heureDebut: "10:00", heureFin: "11:00", matiere: MATIERES[2], enseignant: nomComplet(INTERVENANTE), type: "cours",
  });
  const r = await appelerAccountManage(DIRECTION, {
    action: "create", login: MAITRE.login, mdp: MAITRE.mdp, role: "enseignant", label: "Enseignant",
    nom: nomComplet(MAITRE), enseignantId: fiches[0], enseignantNom: nomComplet(MAITRE),
    section: SECTION, sections: [SECTION], statut: "Actif",
  });
  if (r.status !== 200) throw new Error(`compte ${MAITRE.login} : ${JSON.stringify(r.data)}`);
  await clientAdmin().from("comptes").update({ premiere_co: false }).eq("ecole_id", id).eq("login", MAITRE.login);
  ({ data: compte } = await clientAdmin().from("comptes").select("id, user_id").eq("ecole_id", id).eq("login", MAITRE.login).single());
});

test.afterAll(async () => {
  const admin = clientAdmin();
  await admin.from("emplois_propositions").delete().eq("ecole_id", id).eq("classe", CLASSE);
  await admin.from("emplois").delete().eq("ecole_id", id).eq("classe", CLASSE);
  await admin.from("matieres").delete().eq("ecole_id", id).in("nom", MATIERES);
  await admin.from("classes").delete().eq("ecole_id", id).eq("nom", CLASSE);
  if (compte) {
    await admin.from("enseignant_classes").delete().eq("compte_id", compte.id);
    await admin.from("comptes").delete().eq("id", compte.id);
    if (compte.user_id) await admin.auth.admin.deleteUser(compte.user_id);
  }
  await admin.from("enseignants").delete().in("id", fiches);
});

const lireEmploi = async () => {
  const { data, error } = await clientAdmin().from("emplois").select("jour, heure_debut, matiere, enseignant")
    .eq("ecole_id", id).eq("section", SECTION).eq("classe", CLASSE);
  if (error) throw error;
  return data.map((c) => `${c.jour} ${c.heure_debut.slice(0, 5)} ${c.matiere} — ${c.enseignant}`).sort();
};
const ANGLAIS = `Lundi 10:00 ${MATIERES[2]} — ${nomComplet(INTERVENANTE)}`;

async function ouvrirEmploiDuTempsPrimaire(page) {
  await seConnecter(page, CHEF_PRIMAIRE);
  await ouvrirModule(page, "Primaire");
  await page.getByRole("button", { name: /^Emploi du temps/ }).click();
  const carte = page.getByTestId("edt-propositions");
  const ligne = carte.locator("div").filter({ hasText: CLASSE }).filter({ has: page.getByRole("button", { name: "Examiner" }) }).last();
  await ligne.getByRole("button", { name: "Examiner" }).click();
  await expect(page.getByText(`Emploi du temps proposé — ${CLASSE}`)).toBeVisible();
}

test("le maître prépare la semaine de sa classe et l'envoie : l'emploi du temps de l'école ne change pas", async ({ page }) => {
  await seConnecter(page, MAITRE);
  await page.getByTestId("edt-invite").getByRole("button", { name: "Préparer" }).click();
  await page.getByRole("button", { name: /Commencer une semaine vide/ }).click();
  const jour = page.getByTestId("edt-jour");
  await expect(jour).toContainText(MATIERES[2]);
  await expect(jour).toContainText("heure fixée par la direction");
  // La matière de l'intervenante n'est pas proposée au maître.
  await expect(page.getByTestId("edt-matieres").getByRole("button", { name: MATIERES[2] })).toHaveCount(0);
  await page.getByTestId("edt-matieres").getByRole("button", { name: MATIERES[0] }).click();
  await expect(jour).toContainText(MATIERES[0]);
  await expect(page.getByTestId("edt-bilan")).toContainText(`Sans aucune heure : ${MATIERES[1]}`);
  await page.getByRole("button", { name: /Envoyer à la direction/ }).click();
  await expect(page.getByText("En attente de la direction.")).toBeVisible();
  expect(await lireEmploi()).toEqual([ANGLAIS]);
});

test("par l'API, le maître n'écrit ni l'emploi du temps ni la décision", async () => {
  const maitre = await clientConnecte(MAITRE);
  const { error: refus } = await maitre.from("emplois").insert({ ecole_id: id, section: SECTION, classe: CLASSE, jour: "Mardi", heure_debut: "08:00", heure_fin: "09:00" });
  expect(refus).not.toBeNull();
  const { data: [p], error } = await maitre.from("emplois_propositions").select("*").eq("classe", CLASSE);
  expect(error).toBeNull();
  expect(p.statut).toBe("envoyee");
  expect((await maitre.from("emplois_propositions").update({ statut: "validee" }).eq("id", p.id)).error).not.toBeNull();
  const valide = await maitre.rpc("edt_proposition_valider", { p_id: p.id, p_version: p.version, p_creneaux: p.creneaux, p_remplacer: [] });
  expect(valide.error?.message).toContain("Accès refusé");
  expect(await lireEmploi()).toEqual([ANGLAIS]);
});

test("le chef de section renvoie avec un motif, le maître corrige et renvoie", async ({ browser }) => {
  const chef = await (await browser.newContext()).newPage();
  await ouvrirEmploiDuTempsPrimaire(chef);
  await chef.getByRole("button", { name: "↩️ Renvoyer à l'enseignant" }).click();
  await chef.getByPlaceholder("Ex. : il manque deux heures de calcul.").fill(MOTIF);
  await chef.getByRole("button", { name: "↩️ Renvoyer", exact: true }).click();
  await expect(chef.getByText(`Renvoyé à ${nomComplet(MAITRE)}.`)).toBeVisible();
  await chef.context().close();

  const maitre = await (await browser.newContext()).newPage();
  await seConnecter(maitre, MAITRE);
  await maitre.getByTestId("edt-invite").getByRole("button", { name: "Corriger" }).click();
  await expect(maitre.getByText(MOTIF)).toBeVisible();
  await maitre.getByRole("button", { name: /Corriger mon envoi/ }).click();
  await maitre.getByTestId("edt-matieres").getByRole("button", { name: MATIERES[1] }).click();
  await maitre.getByRole("button", { name: /Envoyer à la direction/ }).click();
  await expect(maitre.getByText("En attente de la direction.")).toBeVisible();
  await maitre.context().close();
});

test("le chef de section valide : les cours sont en place au nom du titulaire, l'anglais n'a pas bougé", async ({ page }) => {
  await ouvrirEmploiDuTempsPrimaire(page);
  await page.getByRole("button", { name: "✅ Valider" }).click();
  await expect(page.getByText(`Emploi du temps validé : ${CLASSE}.`)).toBeVisible();
  expect(await lireEmploi()).toEqual([
    `Lundi 08:00 ${MATIERES[0]} — ${nomComplet(MAITRE)}`,
    `Lundi 09:00 ${MATIERES[1]} — ${nomComplet(MAITRE)}`,
    ANGLAIS,
  ]);
});
