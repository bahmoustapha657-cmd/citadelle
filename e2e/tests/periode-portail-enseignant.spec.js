// Période d'une note saisie au portail enseignant, école réglée en SEMESTRES.
//
// Incident du 2026-12-14 : le portail s'ouvrait avant d'avoir reçu les réglages
// de l'école et gardait « T1 » (trimestres par défaut). Le sélecteur montrait
// « S1 », la note partait en « T1 » : absente de tous les bulletins, sans que
// rien ne le dise au professeur. On rouvre le portail comme lui (session
// gardée), réglages ralentis, et on lit la période EN BASE.
//
// Noms fictifs, tirés à chaque passage : le spec se relance sur la même base
// (et nettoie derrière lui).
import { test, expect } from "@playwright/test";
import { toRow } from "../../src/backend/collection-map.js";
import { DIRECTION, ECOLE, MATIERES, SECTION, appelerAccountManage, clientAdmin, clientConnecte, ecoleId, lireNotes } from "../donnees.js";
import { seConnecter } from "../parcours.js";

const SUFFIXE = String(Date.now()).slice(-6);
const CLASSE = `Semestre ${SUFFIXE}`;
const MATIERE = MATIERES[0].nom;
const PROF = { prenom: "Prof", nom: `Periode${SUFFIXE}`, login: `prof.periode.${SUFFIXE}`, mdp: "E2e-ProfPeriode-2026" };
const ELEVE = { nom: "ESSAI", prenom: `Periode${SUFFIXE}`, sexe: "F", matricule: `E2E-PP${SUFFIXE}` };

let id;
let idEleve;
let idFiche;
let compte;

async function periodiciteSecondaire(valeur) {
  const direction = await clientConnecte(DIRECTION);
  const { data, error } = await direction.rpc("fusionner_extra_ecole", {
    p_code: ECOLE.code, p_champs: { periodiciteSecondaire: valeur },
  });
  if (error || !data) throw new Error(`Périodicité : ${error?.message || "rien modifié"}`);
}

test.beforeAll(async () => {
  id = await ecoleId();
  await periodiciteSecondaire("semestre");
  const direction = await clientConnecte(DIRECTION);
  const inserer = async (table, item) => {
    const { data, error } = await direction.from(table)
      .insert({ ...toRow(table, item).row, ecole_id: id, section: SECTION }).select("id").single();
    if (error) throw new Error(`${table} : ${error.message}`);
    return data.id;
  };
  const nom = `${PROF.prenom} ${PROF.nom}`;
  idFiche = await inserer("enseignants", { prenom: PROF.prenom, nom: PROF.nom, matiere: MATIERE });
  await inserer("classes", { nom: CLASSE, enseignantId: idFiche, enseignant: nom });
  idEleve = await inserer("eleves", { ...ELEVE, classe: CLASSE, statut: "Actif", inscriptionPayee: true });
  const r = await appelerAccountManage(DIRECTION, {
    action: "create", login: PROF.login, mdp: PROF.mdp, role: "enseignant", label: "Enseignant",
    nom, enseignantId: idFiche, enseignantNom: nom,
    section: SECTION, sections: [SECTION], matiere: MATIERE, statut: "Actif",
  });
  if (r.status !== 200) throw new Error(`compte ${PROF.login} : ${JSON.stringify(r.data)}`);
  const admin = clientAdmin();
  await admin.from("comptes").update({ premiere_co: false }).eq("ecole_id", id).eq("login", PROF.login);
  ({ data: compte } = await admin.from("comptes").select("id, user_id").eq("ecole_id", id).eq("login", PROF.login).single());
});

test.afterAll(async () => {
  await periodiciteSecondaire(null); // les autres scénarios sont en trimestres
  const admin = clientAdmin();
  await admin.from("notes").delete().eq("eleve_id", idEleve);
  await admin.from("eleves").delete().eq("id", idEleve);
  await admin.from("classes").delete().eq("ecole_id", id).eq("nom", CLASSE);
  if (compte) {
    await admin.from("enseignant_classes").delete().eq("compte_id", compte.id);
    await admin.from("comptes").delete().eq("id", compte.id);
    if (compte.user_id) await admin.auth.admin.deleteUser(compte.user_id);
  }
  await admin.from("enseignants").delete().eq("id", idFiche);
});

test("portail rouvert avant les réglages de l'école : la note part sous la période affichée", async ({ page }) => {
  await seConnecter(page, PROF);

  // Réseau lent : les réglages arrivent nettement après l'écran.
  await page.route(/\/rest\/v1\/ecoles\?/, async (route) => {
    await new Promise((fini) => { setTimeout(fini, 1500); });
    await route.continue();
  });
  await page.reload();
  await page.getByRole("button", { name: /Saisir des notes/ }).click();
  const periodeListe = page.locator("select").filter({ has: page.locator("option", { hasText: /^S1$/ }) }).first();
  // Période du jour : S1 ou S2 selon la date où tourne l'essai, jamais « T… ».
  await expect(periodeListe).toHaveValue(/^S[12]$/, { timeout: 30_000 });
  const affichee = await periodeListe.inputValue();

  // Champ sous son libellé (<label> puis <select> ou <input>).
  const champ = (libelle, balise) => page.locator("div").filter({ has: page.locator("label", { hasText: libelle }) }).last().locator(balise);
  await page.getByRole("button", { name: "Nouvelle note", exact: true }).click();
  await expect(champ("Élève", "select").locator("option", { hasText: ELEVE.prenom })).toHaveCount(1, { timeout: 30_000 });
  await champ("Élève", "select").selectOption(idEleve);
  await expect(champ("Période", "select")).toHaveValue(affichee);
  await champ("Mois", "select").selectOption("Fév"); // le mois commun aux deux semestres
  await page.getByRole("spinbutton").fill("14");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Note enregistrée.")).toBeVisible();

  await expect.poll(async () => (await lireNotes(idEleve)).map((n) => [n.periode, n.mois, Number(n.note), n.matiere]), { timeout: 30_000 })
    .toEqual([[affichee, "Fév", 14, MATIERE]]);
});
