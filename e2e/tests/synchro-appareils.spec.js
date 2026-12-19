// Appareils restés à l'écart de la synchro (migration 20261218181622) :
//  · un appareil signale son état par synchro_signaler ; la base date
//    elle-même à partir des DURÉES envoyées (horloge du téléphone ignorée) ;
//  · la Direction (Comptes & Postes) lit les appareils de l'école, un
//    comptable seulement les siens ; personne n'écrit directement dans la
//    table ; un parent ne signale rien ; au plus 8 appareils par compte ;
//  · l'onglet « 📶 Appareils » montre en tête l'appareil qui garde des
//    saisies non envoyées, avec quoi faire ;
//  · un chef de section voit les appareils des enseignants de SA section
//    (synchro_appareils_enseignants), ni le personnel ni une autre section ;
//    son module École a l'onglet « 📶 Appareils des enseignants » ;
//  · le test de l'appareil (migration 20261219084820) part avec le signal :
//    la base ne garde que les clés connues, un signal sans test garde le
//    dernier ; l'iPhone ouvert dans Safari et le téléphone plein sont « à
//    vérifier » ; EduGest pas encore rangé n'alerte que si ça dure (la base
//    date le premier constat) ;
//  · (variante hors ligne) l'appareil connecté se signale tout seul, avec
//    son test.
//
// Identifiants tirés au hasard à chaque passage : le spec se relance sur la
// même base (et nettoie derrière lui).
import { test, expect } from "@playwright/test";
import { emailFor } from "../../supabase/_brand.mjs";
import {
  CHEF_PRIMAIRE, CLASSE, COMPTABLE, DIRECTION, ECOLE, PARENT, SECTION,
  clientAdmin, clientConnecte, ecoleId, preparerChefPrimaire, preparerPaiementEnLigne,
} from "../donnees.js";
import { ouvrirModule, seConnecter } from "../parcours.js";

const SUFFIXE = String(Date.now()).slice(-6);
const APPAREIL_COMPTA = `e2e-compta-${SUFFIXE}`;
const APPAREIL_DIRECTION = `e2e-direction-${SUFFIXE}`;
const APPAREIL_IPHONE = `e2e-iphone-${SUFFIXE}`;
const JOUR = 86400;
// Deux enseignants fictifs : l'un au primaire (section du chef), l'autre au
// collège.
const PROF_PRIMAIRE = { login: `prof.appareil.p${SUFFIXE}`, mdp: "E2e-ProfAppareil-2026", nom: `Prof Primaire ${SUFFIXE}`, section: "primaire", classe: "CP A" };
const PROF_COLLEGE = { login: `prof.appareil.c${SUFFIXE}`, mdp: "E2e-ProfAppareil-2026", nom: `Prof College ${SUFFIXE}`, section: SECTION, classe: CLASSE };
const appareilDe = (prof) => `e2e-${prof.section}-${SUFFIXE}`;
const profs = [];

test.describe.configure({ mode: "serial" });

let comptable;
let direction;

const signal = (extra = {}) => ({
  p_navigateur: "Chrome 101 · Android", p_ancien: false, p_version: "e2e",
  p_age_s: null, p_panne_s: null, p_attente_s: null, p_en_attente: 0, p_etat: "ok", ...extra,
});

const lireAppareil = async (appareil) => {
  const { data, error } = await clientAdmin().from("synchro_appareils").select("*").eq("appareil", appareil).maybeSingle();
  if (error) throw error;
  return data;
};

const idCompte = async (login) => {
  const { data, error } = await clientAdmin().from("comptes").select("id")
    .eq("ecole_id", await ecoleId()).eq("login", login).single();
  if (error) throw error;
  return data.id;
};

// Compte enseignant de l'école, avec une classe dans sa section (ce qui le
// rattache à la section, comme au portail enseignant).
async function creerEnseignant(prof) {
  const admin = clientAdmin();
  const id = await ecoleId(admin);
  const { data, error } = await admin.auth.admin.createUser({
    email: emailFor(prof.login, ECOLE.code), password: prof.mdp, email_confirm: true,
  });
  if (error) throw error;
  const { data: compte, error: e2 } = await admin.from("comptes").insert({
    user_id: data.user.id, login: prof.login, nom: prof.nom, role: "enseignant", label: "Enseignant",
    ecole_id: id, statut: "Actif", premiere_co: false,
  }).select("id").single();
  if (e2) throw e2;
  profs.push({ id: compte.id, userId: data.user.id });
  const { error: e3 } = await admin.from("enseignant_classes").insert({
    compte_id: compte.id, ecole_id: id, section: prof.section, classe: prof.classe, user_id: data.user.id,
  });
  if (e3) throw e3;
}

test.beforeAll(async () => {
  await preparerPaiementEnLigne(); // crée aussi le compte parent
  await preparerChefPrimaire();
  await creerEnseignant(PROF_PRIMAIRE);
  await creerEnseignant(PROF_COLLEGE);
  [comptable, direction] = await Promise.all([clientConnecte(COMPTABLE), clientConnecte(DIRECTION)]);
});

test.afterAll(async () => {
  const admin = clientAdmin();
  await admin.from("synchro_appareils").delete().like("appareil", `e2e-%-${SUFFIXE}%`);
  for (const p of profs) {
    await admin.from("comptes").delete().eq("id", p.id); // classes et appareils suivent (cascade)
    await admin.auth.admin.deleteUser(p.userId);
  }
});

test("un appareil signale son état : la base date d'après les durées envoyées", async () => {
  const { error } = await comptable.rpc("synchro_signaler", signal({
    p_appareil: APPAREIL_COMPTA, p_ancien: true, p_age_s: 2 * JOUR, p_attente_s: 2 * 3600, p_en_attente: 5,
  }));
  expect(error).toBeNull();
  const lu = await lireAppareil(APPAREIL_COMPTA);
  expect(lu.compte_id).toBe(await idCompte(COMPTABLE.login));
  expect(lu.ecole_id).toBe(await ecoleId());
  expect(lu.en_attente).toBe(5);
  expect(lu.navigateur_ancien).toBe(true);
  expect(lu.etat).toBe("ok");
  expect(lu.panne_depuis).toBeNull();
  const age = Date.now() - new Date(lu.derniere_synchro).getTime();
  expect(Math.abs(age - 2 * JOUR * 1000)).toBeLessThan(5 * 60_000);
  const attente = Date.now() - new Date(lu.attente_depuis).getTime();
  expect(Math.abs(attente - 2 * 3600 * 1000)).toBeLessThan(5 * 60_000);

  // Nouveau signal du même appareil : la même ligne est mise à jour.
  const { error: e2 } = await comptable.rpc("synchro_signaler", signal({
    p_appareil: APPAREIL_COMPTA, p_ancien: true, p_age_s: 2 * JOUR, p_attente_s: 2 * 3600, p_en_attente: 5, p_etat: "panne", p_panne_s: 600,
  }));
  expect(e2).toBeNull();
  const relu = await lireAppareil(APPAREIL_COMPTA);
  expect(relu.id).toBe(lu.id);
  expect(relu.etat).toBe("panne");
  expect(relu.panne_depuis).not.toBeNull();
});

test("la Direction voit les appareils de l'école, un comptable seulement les siens ; aucune écriture directe", async () => {
  const { error } = await direction.rpc("synchro_signaler", signal({ p_appareil: APPAREIL_DIRECTION, p_age_s: 60 }));
  expect(error).toBeNull();
  const nos = [APPAREIL_COMPTA, APPAREIL_DIRECTION];

  const { data: vusDirection } = await direction.from("synchro_appareils").select("appareil").in("appareil", nos);
  expect(vusDirection.map((r) => r.appareil).sort()).toEqual([...nos].sort());
  const { data: vusComptable } = await comptable.from("synchro_appareils").select("appareil").in("appareil", nos);
  expect(vusComptable.map((r) => r.appareil)).toEqual([APPAREIL_COMPTA]);

  // Écriture directe : refusée.
  const { error: insertion } = await comptable.from("synchro_appareils").insert({
    ecole_id: await ecoleId(), compte_id: await idCompte(COMPTABLE.login), appareil: `e2e-direct-${SUFFIXE}`,
  });
  expect(insertion).not.toBeNull();
  const { data: modifiees } = await direction.from("synchro_appareils")
    .update({ en_attente: 0 }).eq("appareil", APPAREIL_COMPTA).select("id");
  expect(modifiees ?? []).toEqual([]);
  expect((await lireAppareil(APPAREIL_COMPTA)).en_attente).toBe(5);

  // Identifiant d'appareil invalide : refusé.
  const { error: invalide } = await comptable.rpc("synchro_signaler", signal({ p_appareil: "x;drop" }));
  expect(invalide).not.toBeNull();
  // Un parent n'a pas de synchro hors ligne : rien à signaler.
  const parent = await clientConnecte(PARENT);
  const { error: refuse } = await parent.rpc("synchro_signaler", signal({ p_appareil: `e2e-parent-${SUFFIXE}` }));
  expect(refuse).not.toBeNull();
  expect(await lireAppareil(`e2e-parent-${SUFFIXE}`)).toBeNull();
});

test("Comptes & Postes → Appareils : l'appareil qui garde des saisies est en tête, avec quoi faire", async ({ page }) => {
  await seConnecter(page, DIRECTION);
  await ouvrirModule(page, "Comptes & Postes");
  await page.getByRole("button", { name: /📶 Appareils/ }).click();
  const carte = page.getByTestId("appareil-a-verifier").filter({ hasText: COMPTABLE.nom });
  await expect(carte).toBeVisible();
  await expect(carte).toContainText("5 saisie(s) pas encore arrivée(s) au serveur");
  await expect(carte).toContainText("Synchronisation interrompue depuis");
  await expect(carte).toContainText("Navigateur trop ancien");
  await expect(carte).toContainText("Chrome 101 · Android");
  // Le tableau de tous les appareils montre l'âge des données.
  const ligneTableau = page.getByRole("row").filter({ hasText: COMPTABLE.nom }).filter({ hasText: "Chrome 101" });
  await expect(ligneTableau).toContainText("Saisies bloquées");
});

test("le chef de section voit les appareils des enseignants de SA section, et rien d'autre", async () => {
  for (const [prof, n] of [[PROF_PRIMAIRE, 4], [PROF_COLLEGE, 2]]) {
    const sb = await clientConnecte(prof);
    const { error } = await sb.rpc("synchro_signaler", signal({
      p_appareil: appareilDe(prof), p_age_s: JOUR, p_en_attente: n, p_attente_s: 3 * 3600,
    }));
    expect(error).toBeNull();
  }
  const chef = await clientConnecte(CHEF_PRIMAIRE);
  const { data, error } = await chef.rpc("synchro_appareils_enseignants", { p_section: "primaire" });
  expect(error).toBeNull();
  const nos = data.filter((r) => r.appareil.endsWith(SUFFIXE));
  expect(nos.map((r) => r.appareil)).toEqual([appareilDe(PROF_PRIMAIRE)]);
  expect(nos[0]).toMatchObject({ nom: PROF_PRIMAIRE.nom, libelle: "Enseignant", en_attente: 4 });

  // Une section qu'il n'écrit pas : rien.
  const { data: college } = await chef.rpc("synchro_appareils_enseignants", { p_section: SECTION });
  expect(college ?? []).toEqual([]);
  // La table reste fermée au chef (il n'a pas Comptes & Postes).
  const { data: table } = await chef.from("synchro_appareils").select("appareil").like("appareil", `%${SUFFIXE}%`);
  expect(table).toEqual([]);
  // La Direction écrit toutes les sections : l'enseignant du collège y est.
  const { data: dirCollege } = await direction.rpc("synchro_appareils_enseignants", { p_section: SECTION });
  expect(dirCollege.map((r) => r.appareil)).toContain(appareilDe(PROF_COLLEGE));
  expect(dirCollege.map((r) => r.appareil)).not.toContain(APPAREIL_COMPTA);
  // Un comptable n'écrit aucune section : rien.
  const { data: compta } = await comptable.rpc("synchro_appareils_enseignants", { p_section: "primaire" });
  expect(compta ?? []).toEqual([]);
});

test("module Primaire → 📶 Appareils des enseignants : le chef voit qui relancer", async ({ page }) => {
  await seConnecter(page, CHEF_PRIMAIRE);
  await ouvrirModule(page, "Primaire");
  await page.getByRole("button", { name: /📶 Appareils des enseignants/ }).click();
  const carte = page.getByTestId("appareil-a-verifier").filter({ hasText: PROF_PRIMAIRE.nom });
  await expect(carte).toContainText("4 saisie(s) pas encore arrivée(s) au serveur");
  await expect(carte).toContainText("Enseignant");
  // Ni l'enseignant du collège, ni le comptable.
  await expect(page.getByRole("row").filter({ hasText: PROF_COLLEGE.nom })).toHaveCount(0);
  await expect(page.getByRole("row").filter({ hasText: COMPTABLE.nom })).toHaveCount(0);
});

test("test de l'appareil : la base garde les clés connues, et le dernier test quand un signal n'en a pas", async () => {
  const { error } = await comptable.rpc("synchro_signaler", signal({
    p_appareil: APPAREIL_IPHONE, p_navigateur: "Safari 17 · iPhone", p_age_s: 600,
    p_controles: {
      appli: "ok", stockage: "non", notifications: "peut-etre", libre_mo: 30.6,
      iphone: true, installee: false, inconnue: "à jeter",
    },
  }));
  expect(error).toBeNull();
  const lu = await lireAppareil(APPAREIL_IPHONE);
  expect(lu.controles).toEqual({ appli: "ok", stockage: "non", libre_mo: 31, iphone: true, installee: false });

  // Signal d'un front plus ancien (sans p_controles) : le test reste.
  const { error: e2 } = await comptable.rpc("synchro_signaler", signal({ p_appareil: APPAREIL_IPHONE, p_navigateur: "Safari 17 · iPhone", p_age_s: 60 }));
  expect(e2).toBeNull();
  expect((await lireAppareil(APPAREIL_IPHONE)).controles).toEqual(lu.controles);
  // Autre chose qu'un objet : ignoré de même.
  const { error: e3 } = await comptable.rpc("synchro_signaler", signal({ p_appareil: APPAREIL_IPHONE, p_navigateur: "Safari 17 · iPhone", p_controles: ["ok"] }));
  expect(e3).toBeNull();
  expect((await lireAppareil(APPAREIL_IPHONE)).controles).toEqual(lu.controles);

  // Le chef de section lit le test des appareils de ses enseignants.
  const prof = await clientConnecte(PROF_PRIMAIRE);
  const { error: e4 } = await prof.rpc("synchro_signaler", signal({
    p_appareil: appareilDe(PROF_PRIMAIRE), p_age_s: JOUR, p_en_attente: 4, p_attente_s: 3 * 3600,
    p_controles: { appli: "non", stockage: "ok", notifications: "ok", libre_mo: 900, iphone: false, installee: true },
  }));
  expect(e4).toBeNull();
  const chef = await clientConnecte(CHEF_PRIMAIRE);
  const { data } = await chef.rpc("synchro_appareils_enseignants", { p_section: "primaire" });
  const deProf = data.find((r) => r.appareil === appareilDe(PROF_PRIMAIRE));
  expect(deProf?.controles).toMatchObject({ appli: "non", libre_mo: 900 });
  // EduGest pas rangé : la base date le premier « non »…
  expect(deProf.appli_absente_depuis).not.toBeNull();
});

test("EduGest pas rangé : premier constat daté par la base, gardé tant que ça dure, effacé au premier « ok »", async () => {
  const admin = clientAdmin();
  const appareil = appareilDe(PROF_PRIMAIRE);
  const prof = await clientConnecte(PROF_PRIMAIRE);
  const signaler = async (appli) => {
    const { error } = await prof.rpc("synchro_signaler", signal({
      p_appareil: appareil, p_age_s: 60, ...(appli ? { p_controles: { appli } } : {}),
    }));
    expect(error).toBeNull();
    return (await lireAppareil(appareil)).appli_absente_depuis;
  };
  const hier = new Date(Date.now() - JOUR * 1000).toISOString();
  const { error } = await admin.from("synchro_appareils").update({ appli_absente_depuis: hier }).eq("appareil", appareil);
  expect(error).toBeNull();
  for (const appli of ["non", "inconnu", null]) {
    expect(new Date(await signaler(appli)).getTime()).toBe(new Date(hier).getTime());
  }
  expect(await signaler("ok")).toBeNull();
  const depuis = new Date(await signaler("non")).getTime();
  expect(Math.abs(Date.now() - depuis)).toBeLessThan(5 * 60_000);
});

test("Comptes & Postes → Appareils : l'iPhone ouvert dans Safari et le téléphone plein sont à vérifier", async ({ page }) => {
  await seConnecter(page, DIRECTION);
  await ouvrirModule(page, "Comptes & Postes");
  await page.getByRole("button", { name: /📶 Appareils/ }).click();
  const carte = page.getByTestId("appareil-a-verifier").filter({ hasText: "Safari 17 · iPhone" });
  await expect(carte).toContainText("iPhone ouvert dans Safari, pas ajouté à l'écran d'accueil");
  await expect(carte).toContainText("Presque plus de place : 31 Mo libres");
  const ligne = page.getByRole("row").filter({ hasText: "Safari 17 · iPhone" });
  await expect(ligne).toContainText("2 à régler");
});

test("variante hors ligne : l'appareil connecté se signale tout seul", async ({ page }) => {
  test.skip(process.env.E2E_MODE !== "hors-ligne", "PowerSync désactivé dans cette variante (mode en ligne)");
  const compte = await idCompte(DIRECTION.login);
  const depuis = new Date(Date.now() - 1000).toISOString();
  await seConnecter(page, DIRECTION);
  await expect.poll(async () => {
    const { data } = await clientAdmin().from("synchro_appareils").select("navigateur, version, etat, derniere_synchro, controles")
      .eq("compte_id", compte).neq("version", "e2e").gte("vu_le", depuis);
    return data?.[0] || null;
  }, { timeout: 60_000 }).toMatchObject({
    etat: "ok", navigateur: expect.stringContaining("Chrome"),
    // Le test de l'appareil est parti avec le signal.
    controles: expect.objectContaining({ iphone: false, appli: expect.stringMatching(/^(ok|non|inconnu)$/) }),
  });
});

test("au plus 8 appareils gardés par compte : les plus anciennement vus partent", async () => {
  for (let i = 0; i < 9; i += 1) {
    const { error } = await comptable.rpc("synchro_signaler", signal({ p_appareil: `e2e-plafond-${SUFFIXE}-${i}` }));
    expect(error).toBeNull();
  }
  const { data } = await clientAdmin().from("synchro_appareils").select("appareil")
    .eq("compte_id", await idCompte(COMPTABLE.login));
  expect(data.length).toBeLessThanOrEqual(8);
  expect(data.map((r) => r.appareil)).toContain(`e2e-plafond-${SUFFIXE}-8`);
  expect(data.map((r) => r.appareil)).not.toContain(APPAREIL_COMPTA);
});
