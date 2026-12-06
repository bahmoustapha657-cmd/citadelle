// Absences annoncées par les parents et renvoi temporaire (migration
// 20261206173734) :
//  · le parent signale une absence depuis son portail ; la Direction
//    l'accepte depuis la Discipline ;
//  · acceptée, les absences de ces jours deviennent justifiées — celles déjà
//    saisies comme celles saisies ensuite ;
//  · seuls un parent de l'élève annonce, seuls la Direction ou le chef de
//    section acceptent ;
//  · un renvoi de plusieurs jours est écrit au journal de l'école ;
//  · une note envoyée sous « Mathématiques 2 » est rangée sous
//    « Mathématiques ».
//
// Texte tiré au hasard à chaque passage : le spec se relance sur la même base
// (et nettoie derrière lui).
import { test, expect } from "@playwright/test";
import { toRow } from "../../src/backend/collection-map.js";
import {
  ANNEE, CLASSE, COMPTABLE, DIRECTION, ECOLE, ELEVES, ELEVE_JOURNAL, PARENT, SECTION,
  clientAdmin, clientConnecte, ecoleId, lireEleve, preparerPaiementEnLigne,
} from "../donnees.js";
import { ouvrirModule, seConnecter } from "../parcours.js";

const SUFFIXE = String(Date.now()).slice(-6);
const PRECISION = `fièvre (e2e ${SUFFIXE})`;
// Jour J+n en AAAA-MM-JJ (UTC, comme current_date de la base).
const jour = (n = 0) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const [BAH, DIALLO] = [ELEVES[1], ELEVES[0]];

test.describe.configure({ mode: "serial" });

let idBah;
let idDiallo;
let parent;
let direction;
let comptable;

test.beforeAll(async () => {
  await preparerPaiementEnLigne(); // crée le compte parent de BAH
  idBah = (await lireEleve(BAH.matricule)).id;
  idDiallo = (await lireEleve(DIALLO.matricule)).id;
  [parent, direction, comptable] = await Promise.all([clientConnecte(PARENT), clientConnecte(DIRECTION), clientConnecte(COMPTABLE)]);
});

test.afterAll(async () => {
  const admin = clientAdmin();
  await admin.from("absences_annoncees").delete().eq("eleve_id", idBah).like("precision", `%e2e ${SUFFIXE}%`);
  await admin.from("absences").delete().eq("eleve_id", idBah).like("motif", `%e2e ${SUFFIXE}%`);
  await admin.from("absences").delete().eq("eleve_id", idBah).like("motif", "%annoncée par le parent%");
});

const lireAnnonce = async (id) => {
  const { data, error } = await clientAdmin().from("absences_annoncees").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
};
const saisirAbsence = async (date, extra = {}) => {
  const { data, error } = await direction.from("absences").insert({
    ...toRow("absences", { eleveId: idBah, type: "Absence", date, justifie: "Non", motif: "", ...extra }).row,
    ecole_id: await ecoleId(), section: SECTION,
  }).select("id, justifie, motif").single();
  if (error) throw new Error(`absences : ${error.message}`);
  return data;
};
const lireAbsence = async (id) => {
  const { data, error } = await clientAdmin().from("absences").select("justifie, motif").eq("id", id).single();
  if (error) throw error;
  return data;
};

let annonceUi;

test("le parent signale une absence depuis son portail : la Direction est prévenue", async ({ page }) => {
  // Raccourci du tableau de bord : le formulaire s'ouvre directement.
  await page.goto("/");
  await page.getByPlaceholder("Ex. : citadelle").fill(ECOLE.code);
  await expect(page.getByText(ECOLE.nom).first()).toBeVisible();
  await page.getByPlaceholder("Identifiant, téléphone ou e-mail").fill(PARENT.login);
  await page.getByPlaceholder("Votre mot de passe").fill(PARENT.mdp);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  await expect(page.getByRole("button", { name: "Déconnexion", exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "📩 Signaler une absence" }).click();
  await page.getByPlaceholder("Ex : fièvre, rendez-vous à l'hôpital…").fill(PRECISION);
  await page.getByRole("button", { name: "📩 Prévenir l'école" }).click();
  await expect(page.getByText("Absence signalée : la Direction et les professeurs sont prévenus.")).toBeVisible();
  const mienne = page.locator("div").filter({ hasText: PRECISION }).last();
  await expect(mienne).toContainText("Maladie");
  await expect(mienne).toContainText("En attente");

  // En base : école, section et parent viennent du compte.
  const { data: lignes } = await clientAdmin().from("absences_annoncees").select("*").eq("eleve_id", idBah).eq("precision", PRECISION);
  expect(lignes).toHaveLength(1);
  const [a] = lignes;
  expect(a).toMatchObject({ ecole_id: await ecoleId(), section: SECTION, motif: "maladie", statut: "en_attente", parent_nom: "Parent Bah" });
  expect(a.au).toBe(a.du);
  // Le journal de l'école le dit (cloche de la Direction).
  const { data: journal } = await clientAdmin().from("historique").select("extra")
    .eq("ecole_id", await ecoleId()).eq("extra->>action", "Absence annoncée par un parent").eq("extra->>eleveId", idBah);
  expect(journal.some((h) => h.extra.details.includes(PRECISION))).toBe(true);
  annonceUi = a.id;
});

test("la Direction l'accepte depuis la Discipline", async ({ page }) => {
  // Secondaire → Discipline : carte des absences annoncées par les parents.
  await seConnecter(page, DIRECTION);
  await ouvrirModule(page, "Secondaire");
  await page.getByRole("button", { name: "Discipline", exact: true }).click();
  await expect(page.getByText("📩 Absences annoncées par les parents")).toBeVisible();
  const ligne = page.locator("div").filter({ hasText: PRECISION }).filter({ has: page.getByRole("button", { name: "✓ Accepter" }) }).last();
  await expect(ligne).toContainText(`${BAH.nom} ${BAH.prenom}`);
  await expect(ligne).toContainText("par Parent Bah");
  await ligne.getByRole("button", { name: "✓ Accepter" }).click();
  await expect(page.getByText(/Annonce acceptée : absences déjà saisies devenues justifiées : \d+/)).toBeVisible();
  expect((await lireAnnonce(annonceUi)).statut).toBe("acceptee");
});

test("acceptée, les absences de ces jours sont justifiées : déjà saisies et saisies ensuite", async () => {
  const { data: id, error } = await parent.rpc("absence_annoncer", {
    p_eleve: idBah, p_du: jour(2), p_au: jour(3), p_motif: "rdv", p_precision: `hôpital (e2e ${SUFFIXE})`,
  });
  expect(error).toBeNull();
  const avant = await saisirAbsence(jour(2));
  expect(avant.justifie).toBe("Non");

  // Le comptable ne tranche pas (il lit, comme tout le personnel).
  const refus = await comptable.rpc("absence_annonce_traiter", { p_id: id, p_acceptee: true, p_reponse: "" });
  expect(refus.error?.message).toMatch(/Accès refusé/);
  const { data: vue } = await comptable.from("absences_annoncees").select("id").eq("id", id);
  expect(vue).toHaveLength(1);

  const { data: n, error: e2 } = await direction.rpc("absence_annonce_traiter", { p_id: id, p_acceptee: true, p_reponse: "Bon rétablissement." });
  expect(e2).toBeNull();
  expect(n).toBe(1);
  expect(await lireAbsence(avant.id)).toEqual({ justifie: "Oui", motif: `Rendez-vous médical : hôpital (e2e ${SUFFIXE}) (annoncée par le parent)` });
  expect(await lireAnnonce(id)).toMatchObject({ statut: "acceptee", traite_par: DIRECTION.nom, reponse: "Bon rétablissement." });

  // Saisie après l'acceptation (appel du lendemain) : justifiée d'office,
  // le motif du professeur gardé s'il en donne un.
  const apres = await saisirAbsence(jour(3), { motif: `vu au portail (e2e ${SUFFIXE})` });
  expect(apres).toMatchObject({ justifie: "Oui", motif: `vu au portail (e2e ${SUFFIXE})` });
  // Un retard devenu absence l'est aussi ; hors de la période, rien ne change.
  const retard = await saisirAbsence(jour(3), { type: "Retard", motif: `retard (e2e ${SUFFIXE})` });
  await clientAdmin().from("absences").update({ type: "Absence" }).eq("id", retard.id);
  expect((await lireAbsence(retard.id)).justifie).toBe("Oui");
  const dehors = await saisirAbsence(jour(4), { motif: `hors période (e2e ${SUFFIXE})` });
  expect(dehors.justifie).toBe("Non");

  // Déjà traitée : ni retirée par le parent, ni traitée deux fois.
  expect((await parent.rpc("absence_annonce_annuler", { p_id: id })).error?.message).toMatch(/introuvable ou déjà traitée/);
  expect((await direction.rpc("absence_annonce_traiter", { p_id: id, p_acceptee: false })).error?.message).toMatch(/déjà traitée/);
});

test("seul un parent de l'élève annonce, dans les bornes ; il retire ce qui n'est pas traité", async () => {
  const annoncer = (client, params) => client.rpc("absence_annoncer", {
    p_eleve: idBah, p_du: jour(1), p_au: jour(1), p_motif: "famille", p_precision: `(e2e ${SUFFIXE})`, ...params,
  });
  // Un autre enfant que le sien, ou un compte du personnel : refusé.
  expect((await annoncer(parent, { p_eleve: idDiallo })).error?.message).toMatch(/Seul un parent/);
  expect((await annoncer(direction, {})).error?.message).toMatch(/Seul un parent/);
  // Bornes de la base (mêmes que le formulaire).
  expect((await annoncer(parent, { p_au: jour(40) })).error?.message).toMatch(/trop longue ou trop éloignée/);
  expect((await annoncer(parent, { p_du: jour(-20), p_au: jour(-20) })).error?.message).toMatch(/trop longue ou trop éloignée/);
  expect((await annoncer(parent, { p_du: jour(3), p_au: jour(2) })).error?.message).toMatch(/précède/);
  expect((await annoncer(parent, { p_motif: "fete" })).error).not.toBeNull();
  // Écriture directe dans la table : fermée.
  const direct = await parent.from("absences_annoncees").insert({
    ecole_id: await ecoleId(), section: SECTION, eleve_id: idBah, du: jour(1), au: jour(1), motif: "maladie", statut: "acceptee",
  });
  expect(direct.error).not.toBeNull();

  const { data: id, error } = await annoncer(parent, {});
  expect(error).toBeNull();
  expect((await parent.rpc("absence_annonce_annuler", { p_id: id })).error).toBeNull();
  expect((await lireAnnonce(id)).statut).toBe("annulee");
});

test("notifications : la Direction est prévenue, pas le comptable ni l'auteur", async () => {
  const admin = clientAdmin();
  const { data: comptes } = await admin.from("comptes").select("login, user_id").eq("ecole_id", await ecoleId())
    .in("login", [DIRECTION.login, COMPTABLE.login, PARENT.login]);
  const uid = Object.fromEntries(comptes.map((c) => [c.login, c.user_id]));
  const { data, error } = await parent.rpc("vie_scolaire_destinataires", { p_eleve: idBah, p_enseignants: true });
  expect(error).toBeNull();
  const ids = data.map((x) => (typeof x === "string" ? x : Object.values(x)[0]));
  expect(ids).toContain(uid[DIRECTION.login]);
  expect(ids).not.toContain(uid[COMPTABLE.login]);
  expect(ids).not.toContain(uid[PARENT.login]);
  // Un parent ne questionne pas la base sur l'enfant d'un autre.
  const autre = await parent.rpc("vie_scolaire_destinataires", { p_eleve: idDiallo, p_enseignants: true });
  expect(autre.data || []).toEqual([]);
});

test("renvoi de plusieurs jours : écrit au journal ; date de fin au format AAAA-MM-JJ", async () => {
  const motif = `bagarre (e2e ${SUFFIXE})`;
  const renvoi = await saisirAbsence(jour(1), { type: "Renvoi temporaire", dateFin: jour(3), motif });
  expect(renvoi.justifie).toBe("Non"); // un renvoi n'est jamais justifié par une annonce
  const { data: journal } = await clientAdmin().from("historique").select("extra")
    .eq("ecole_id", await ecoleId()).eq("extra->>action", "Renvoi temporaire").eq("extra->>eleveId", idBah);
  const ligne = journal.find((h) => h.extra.details.includes(motif));
  expect(ligne.extra.details).toBe(`${BAH.nom} ${BAH.prenom} (${CLASSE}) — du ${jour(1)} au ${jour(3)} : ${motif}`);
  expect(ligne.extra.auteur).not.toBe("");

  const { error } = await direction.from("absences").insert({
    ...toRow("absences", { eleveId: idBah, type: "Renvoi temporaire", date: jour(1), dateFin: "12/12/2026", motif }).row,
    ecole_id: await ecoleId(), section: SECTION,
  });
  expect(error?.message).toMatch(/absences_date_fin_check/);
});

test("note envoyée sous « Mathématiques 2 » : rangée sous « Mathématiques »", async () => {
  const eleve = await lireEleve(ELEVE_JOURNAL.matricule);
  const { data, error } = await direction.from("notes").insert({
    ...toRow("notes", { eleveId: eleve.id, matiere: "Mathématiques 2", type: "Devoir", periode: "T3", note: 13, annee: ANNEE }).row,
    ecole_id: await ecoleId(), section: SECTION,
  }).select("id, matiere").single();
  expect(error).toBeNull();
  try {
    expect(data.matiere).toBe("Mathématiques");
    // Une matière qui existe telle quelle n'est pas touchée.
    const { data: maj } = await direction.from("notes").update({ matiere: "Français" }).eq("id", data.id).select("matiere").single();
    expect(maj.matiere).toBe("Français");
  } finally {
    await clientAdmin().from("notes").delete().eq("id", data.id);
  }
});
