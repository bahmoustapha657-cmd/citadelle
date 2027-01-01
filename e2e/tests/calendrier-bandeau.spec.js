// Calendrier → bandeau défilant (migration 20261219105841) :
//  · la Direction programme une évaluation et choisit à qui elle s'adresse ;
//    elle défile dans son compte, puis dans le portail du parent ;
//  · la base ne rend à chacun que ce qui lui est adressé : destinataires,
//    section, école, événements pas encore terminés ;
//  · sans le module Calendrier, la table elle-même reste fermée ;
//  · en lecture seule, l'écran montre les dates et dit qui les saisit, sans
//    bouton que la base refuserait.
//
// Titres tirés au hasard à chaque passage : le spec se relance sur la même
// base (et nettoie derrière lui).
import { test, expect } from "@playwright/test";
import {
  COMPTABLE, DIRECTION, ECOLE, LECTEUR, PARENT, clientAdmin, clientConnecte, ecoleId, preparerPaiementEnLigne,
  preparerLecteurCalendrier, retirerLecteurCalendrier,
} from "../donnees.js";
import { ouvrirModule, seConnecter } from "../parcours.js";

const SUFFIXE = String(Date.now()).slice(-6);
const TITRE = `Compositions e2e ${SUFFIXE}`;
const CONSIGNE = `Carte scolaire obligatoire (e2e ${SUFFIXE})`;
const jour = (n = 0) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

test.describe.configure({ mode: "serial" });

const lireEvenement = async (titre) => {
  const { data, error } = await clientAdmin().from("evenements").select("*")
    .eq("ecole_id", await ecoleId()).eq("extra->>titre", titre).maybeSingle();
  if (error) throw error;
  return data;
};

test.beforeAll(async () => {
  await preparerPaiementEnLigne(); // crée le compte parent de BAH (collège)
});

test.afterAll(async () => {
  await retirerLecteurCalendrier();
  await clientAdmin().from("evenements").delete().eq("ecole_id", await ecoleId()).like("extra->>titre", `%e2e ${SUFFIXE}%`);
});

test("la Direction programme une évaluation : enregistrée, et affichée en bandeau", async ({ page }) => {
  await seConnecter(page, DIRECTION);
  await ouvrirModule(page, "Calendrier");
  await page.getByRole("button", { name: "+ Ajouter" }).click();
  await page.getByPlaceholder("Ex : Compositions du 1er trimestre").fill(TITRE);
  await page.getByPlaceholder("Ex : se présenter à 7 h 30 avec la carte scolaire").fill(CONSIGNE);
  const dates = page.locator('.lc-modal-box input[type="date"]');
  // Le jour même est proposé d'office.
  await expect(dates.nth(0)).not.toHaveValue("");
  await dates.nth(0).fill(jour(3));
  await dates.nth(1).fill(jour(5));
  const listes = page.locator(".lc-modal-box select");
  await listes.nth(0).selectOption({ label: "Évaluation / Composition" });
  await listes.nth(1).selectOption({ label: "Collège" });
  await page.getByRole("checkbox", { name: "Les enseignants" }).uncheck();
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Événement enregistré : il défilera chez les personnes choisies")).toBeVisible();

  await expect.poll(async () => (await lireEvenement(TITRE))?.extra ?? null, { timeout: 30_000 }).toMatchObject({
    titre: TITRE, type: "exam", niveau: "Collège", date: jour(3), dateFin: jour(5),
    description: CONSIGNE, destinataires: ["personnel", "parents"], joursAvant: 15,
  });
  const bandeau = page.getByRole("region", { name: "Calendrier de l'école" });
  await expect(bandeau).toContainText(TITRE, { timeout: 30_000 });
  await expect(bandeau).toContainText("dans 3 jours");
  // Il ne se ferme pas : son seul bouton ouvre la liste.
  await expect(bandeau.getByRole("button")).toHaveCount(1);
});

test("en lecture seule : les dates et qui les saisit, sans aucun bouton pour écrire", async ({ page }) => {
  await preparerLecteurCalendrier();
  await seConnecter(page, LECTEUR);
  await ouvrirModule(page, "Calendrier");
  await expect(page.getByText("Le calendrier est saisi par la Direction ou le chef de section.")).toBeVisible();
  const contenu = page.getByRole("main");
  await expect(contenu.getByText(TITRE).first()).toBeVisible({ timeout: 30_000 });
  await expect(contenu.getByRole("button", { name: /Ajouter|Modifier|Supprimer|Saisir le calendrier/ })).toHaveCount(0);

  // Ces boutons ne serviraient à rien : la base refuse l'écriture.
  const { error } = await (await clientConnecte(LECTEUR)).from("evenements")
    .insert({ ecole_id: await ecoleId(), extra: { titre: `Refusé e2e ${SUFFIXE}`, type: "autre", date: jour(1) } });
  expect(error).not.toBeNull();
});

test("le parent la voit défiler dans son portail, et ouvre le détail", async ({ page }) => {
  await page.goto("/");
  await page.getByPlaceholder("Ex. : citadelle").fill(ECOLE.code);
  await expect(page.getByText(ECOLE.nom).first()).toBeVisible();
  await page.getByPlaceholder("Identifiant, téléphone ou e-mail").fill(PARENT.login);
  await page.getByPlaceholder("Votre mot de passe").fill(PARENT.mdp);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  const bandeau = page.getByRole("region", { name: "Calendrier de l'école" });
  await expect(bandeau).toContainText(TITRE, { timeout: 30_000 });
  await bandeau.getByRole("button", { name: /voir les événements/ }).click();
  await expect(page.locator(".lc-modal-box")).toContainText(CONSIGNE);
});

test("la base ne rend à chacun que ce qui lui est adressé", async () => {
  const admin = clientAdmin();
  const ecole_id = await ecoleId();
  const poser = async (nom, extra) => {
    const titre = `${nom} e2e ${SUFFIXE}`;
    const { error } = await admin.from("evenements").insert({
      ecole_id, extra: { titre, type: "reunion", niveau: "Tous", date: jour(2), dateFin: "", joursAvant: 15, ...extra },
    });
    if (error) throw error;
  };
  await poser("Personnel", { destinataires: ["personnel"] });
  await poser("Parents primaire", { destinataires: ["parents"], niveau: "Primaire" });
  await poser("En cours", { destinataires: ["parents"], date: jour(-4), dateFin: jour(1) });
  await poser("Fini", { destinataires: ["personnel", "parents"], date: jour(-4), dateFin: jour(-2) });
  await poser("Ancien", {}); // sans destinataires : ceux qui lisent le Calendrier

  const recus = async (compte) => {
    const client = await clientConnecte(compte);
    const { data, error } = await client.rpc("evenements_me_concernant");
    expect(error).toBeNull();
    return data.map((r) => r.evenement.titre).filter((t) => t.endsWith(`e2e ${SUFFIXE}`))
      .map((t) => t.replace(` e2e ${SUFFIXE}`, "")).sort();
  };
  expect(await recus(DIRECTION)).toEqual(["Ancien", "Compositions", "Personnel"]);
  expect(await recus(COMPTABLE)).toEqual(["Compositions", "Personnel"]);
  expect(await recus(PARENT)).toEqual(["Compositions", "En cours"]);

  // Ni le parent ni le comptable ne lisent la table du Calendrier.
  for (const compte of [PARENT, COMPTABLE]) {
    const { data } = await (await clientConnecte(compte)).from("evenements").select("id").eq("ecole_id", ecole_id);
    expect(data || []).toEqual([]);
  }
});
