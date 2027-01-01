// Revoir les notes d'une classe d'un seul coup (migration 20261229183709) :
//  · le chef de section ajoute 1 point à toute la classe, avec un motif : la
//    note de l'enseignant est gardée à côté ;
//  · l'enseignant voit « 9.5 → 10.5 » et ne peut ni l'écraser ni la supprimer,
//    même par l'API ;
//  · la Direction voit l'ajustement et l'annule : les notes d'avant reviennent ;
//  · le chef repêche le seul élève qu'il coche, au plafond de la Direction près.
// Noms fictifs tirés à chaque passage : le spec se relance sur la même base
// (et nettoie derrière lui).
import { test, expect } from "@playwright/test";
import { toRow } from "../../src/backend/collection-map.js";
import {
  DIRECTION, MATIERES, SECTION, appelerAccountManage, clientAdmin, clientConnecte, ecoleId, lireEcole, lireNotes,
} from "../donnees.js";
import { ouvrirModule, seConnecter } from "../parcours.js";

const SUFFIXE = String(Date.now()).slice(-6);
const CLASSE = `Ajuste ${SUFFIXE}`;
const PERIODE = "T1";
const [MATHS, FRANCAIS] = MATIERES.map((m) => m.nom); // coefficients 4 et 3
const MOTIF = `Epreuve trop difficile ${SUFFIXE}`;
const CHEF = { login: `chef.ajuste.${SUFFIXE}`, mdp: "E2e-ChefAjuste-2026", nom: `Chef Ajuste${SUFFIXE}` };
const PROF = { prenom: "Prof", nom: `Ajuste${SUFFIXE}`, login: `prof.ajuste.${SUFFIXE}`, mdp: "E2e-ProfAjuste-2026" };
const nomProf = `${PROF.prenom} ${PROF.nom}`;
// Moyennes : 9.29 (à repêcher), 16.29 et 5.43.
const ELEVES = [
  { nom: "ALPHA", maths: 9.5, francais: 9 },
  { nom: "BETA", maths: 19.5, francais: 12 },
  { nom: "GAMMA", maths: 5, francais: 6 },
];

test.describe.configure({ mode: "serial" });

let id;
let idFiche;
const ids = {};
const comptes = [];

const creerCompte = async (compte, champs) => {
  const r = await appelerAccountManage(DIRECTION, { action: "create", login: compte.login, mdp: compte.mdp, statut: "Actif", ...champs });
  if (r.status !== 200) throw new Error(`compte ${compte.login} : ${JSON.stringify(r.data)}`);
  const admin = clientAdmin();
  await admin.from("comptes").update({ premiere_co: false }).eq("ecole_id", id).eq("login", compte.login);
  const { data } = await admin.from("comptes").select("id, user_id").eq("ecole_id", id).eq("login", compte.login).single();
  comptes.push(data);
};

test.beforeAll(async () => {
  id = await ecoleId();
  const annee = (await lireEcole()).extra.anneeScolaire;
  const direction = await clientConnecte(DIRECTION);
  const inserer = async (table, item) => {
    const { data, error } = await direction.from(table)
      .insert({ ...toRow(table, item).row, ecole_id: id, section: SECTION }).select("id").single();
    if (error) throw new Error(`${table} : ${error.message}`);
    return data.id;
  };
  idFiche = await inserer("enseignants", { prenom: PROF.prenom, nom: PROF.nom, matiere: MATHS });
  await inserer("classes", { nom: CLASSE, enseignantId: idFiche, enseignant: nomProf });
  for (const [i, e] of ELEVES.entries()) {
    ids[e.nom] = await inserer("eleves", {
      nom: e.nom, prenom: `Eleve${SUFFIXE}`, sexe: "F", matricule: `E2E-AJ${SUFFIXE}-${i}`, classe: CLASSE, statut: "Actif", inscriptionPayee: true,
    });
    for (const [matiere, note] of [[MATHS, e.maths], [FRANCAIS, e.francais]]) {
      await inserer("notes", { eleveId: ids[e.nom], matiere, type: "Composition", periode: PERIODE, note, annee, enseignantNom: nomProf });
    }
  }
  await creerCompte(CHEF, { role: "college", nom: CHEF.nom, label: "Direction Secondaire" });
  await creerCompte(PROF, {
    role: "enseignant", label: "Enseignant", nom: nomProf, enseignantId: idFiche, enseignantNom: nomProf,
    section: SECTION, sections: [SECTION], matiere: MATHS,
  });
});

test.afterAll(async () => {
  const admin = clientAdmin();
  await admin.from("ajustements_notes").delete().eq("ecole_id", id).eq("classe", CLASSE);
  await admin.from("eleves").delete().in("id", Object.values(ids));
  await admin.from("classes").delete().eq("ecole_id", id).eq("nom", CLASSE);
  for (const c of comptes) {
    await admin.from("enseignant_classes").delete().eq("compte_id", c.id);
    await admin.from("comptes").delete().eq("id", c.id);
    if (c.user_id) await admin.auth.admin.deleteUser(c.user_id);
  }
  await admin.from("enseignants").delete().eq("id", idFiche);
});

// « ALPHA maths 10.5 (9.5) » : note, et note de l'enseignant si elle est ajustée.
const enBase = async () => {
  const lignes = [];
  for (const e of ELEVES) {
    for (const n of await lireNotes(ids[e.nom])) {
      lignes.push(`${e.nom} ${n.matiere === MATHS ? "maths" : "francais"} ${Number(n.note)}${n.note_origine == null ? "" : ` (${Number(n.note_origine)})`}`);
    }
  }
  return lignes.sort();
};
const DEPART = ["ALPHA francais 9", "ALPHA maths 9.5", "BETA francais 12", "BETA maths 19.5", "GAMMA francais 6", "GAMMA maths 5"];

async function ouvrirAjustement(page, compte) {
  await seConnecter(page, compte);
  await ouvrirModule(page, "Secondaire");
  await page.getByRole("button", { name: /^Notes \(\d+\)$/ }).click();
  await page.getByRole("button", { name: /Ajuster \/ repêcher/ }).click();
}
const champ = (page, libelle, balise) => page.locator("div").filter({ has: page.locator("label", { hasText: libelle }) }).last().locator(balise);
async function choisirClasse(page) {
  await page.locator("select").filter({ has: page.locator("option", { hasText: "— Choisir —" }) }).selectOption(CLASSE);
  await champ(page, /^Période$/, "select").selectOption(PERIODE);
}

test("le chef de section ajoute 1 point à toute la classe, après l'aperçu et avec un motif", async ({ page }) => {
  await ouvrirAjustement(page, CHEF);
  await choisirClasse(page);
  const bilan = page.getByTestId("ajustement-bilan");
  await expect(bilan).toContainText("1 → 2"); // ALPHA passe la moyenne
  await expect(page.getByText("passe la moyenne", { exact: true })).toHaveCount(1);
  const valider = page.getByRole("button", { name: "Ajuster 6 note(s)" });
  await expect(valider).toBeDisabled(); // pas encore de motif
  await page.getByPlaceholder(/épreuve de mathématiques/).fill(MOTIF);
  await valider.click();
  await expect(page.getByTestId("ajustements-historique")).toContainText(MOTIF);
  expect(await enBase()).toEqual([
    "ALPHA francais 10 (9)", "ALPHA maths 10.5 (9.5)", "BETA francais 13 (12)", "BETA maths 20 (19.5)", "GAMMA francais 7 (6)", "GAMMA maths 6 (5)",
  ]);
});

test("l'enseignant voit la note d'origine et la note ajustée, sans pouvoir l'écraser", async ({ page }) => {
  await seConnecter(page, PROF);
  await page.getByRole("button", { name: /Saisir des notes/ }).click();
  // La liste s'ouvre sur la période du jour : on choisit celle de l'essai.
  await page.locator("select").filter({ has: page.locator("option", { hasText: /^T1$/ }) }).first().selectOption(PERIODE);
  const ligne = page.getByRole("row").filter({ hasText: "ALPHA" });
  await expect(ligne).toContainText("9.5 → 10.5", { timeout: 30_000 });
  await expect(ligne).toContainText("Ajustée par le chef de section ou la Direction");
  await expect(ligne.getByRole("button")).toHaveCount(0);

  const prof = await clientConnecte(PROF);
  const [maths] = (await lireNotes(ids.ALPHA)).filter((n) => n.matiere === MATHS);
  const { data, error } = await prof.from("notes").update({ note: 9.5 }).eq("id", maths.id).select("note");
  expect(error).toBeNull();
  expect(Number(data[0].note)).toBe(10.5);
  expect((await prof.from("notes").delete().eq("id", maths.id)).error?.message).toContain("lui seul peut la supprimer");
  const essai = await prof.rpc("ajuster_notes", {
    p_section: SECTION, p_classe: CLASSE, p_annee: maths.annee, p_periode: PERIODE, p_genre: "classe",
    p_lignes: [{ id: maths.id, avant: 10.5, apres: 11.5 }], p_motif: "essai", p_points: 1,
  });
  expect(essai.error?.message).toContain("Accès refusé");
});

test("la Direction voit l'ajustement et l'annule : les notes de l'enseignant reviennent", async ({ page }) => {
  await ouvrirAjustement(page, DIRECTION);
  await page.getByRole("tab", { name: "Historique" }).click();
  const carte = page.getByTestId("ajustements-historique").locator("> div").filter({ hasText: MOTIF });
  await expect(carte).toContainText(CHEF.nom);
  await expect(carte).toContainText("+1 point(s) à la classe");
  page.once("dialog", (d) => d.accept());
  await carte.getByRole("button", { name: /Annuler/ }).click();
  await expect(carte).toContainText(/Annulé par/);
  expect(await enBase()).toEqual(DEPART);
});

test("le chef repêche le seul élève coché : il atteint 10, les autres ne bougent pas", async ({ page }) => {
  await ouvrirAjustement(page, CHEF);
  await page.getByRole("tab", { name: "Repêcher" }).click();
  await choisirClasse(page);
  const liste = page.getByTestId("repechage-liste");
  await expect(liste.getByRole("checkbox")).toHaveCount(1); // ALPHA seul est entre 9 et 10
  await liste.getByText("ALPHA").click();
  await page.getByPlaceholder(/épreuve de mathématiques/).fill(MOTIF);
  await page.getByRole("button", { name: "Repêcher 1 élève(s)" }).click();
  await expect(page.getByTestId("ajustements-historique")).toContainText("1 élève(s) repêché(s) à 10");
  // 9.5 × 4 + 9 × 3 = 65 : il manque 5 / 7 = 0,72 point par note.
  expect(await enBase()).toEqual(["ALPHA francais 9.72 (9)", "ALPHA maths 10.22 (9.5)", ...DEPART.slice(2)]);
});
