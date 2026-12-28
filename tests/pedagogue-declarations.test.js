// Leçons déclarées dans Pédagogue (Guinée Éducation) : l'envoi signé, le
// contrôle par l'emploi du temps, et ce qui est rangé dans declarations_lecons.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { lireEnvoi, rapprocher, refusDeclaration } from "../supabase/functions/pedagogue-declarations/envoi.ts";
import { recevoir } from "../supabase/functions/pedagogue-declarations/serveur.ts";
import { creerTicket } from "../supabase/functions/pedagogue-ticket/ticket.ts";

const SECRET = "secret-commun-de-test";
const COMPTE = "7f3c1a52-4b1e-4c8a-9d21-3e6f0a9b1c44";
const JTI = "0c9e6b1a-52d4-4f7e-8a31-b7d2c4e5f601";
const IAT = 1_800_000_000;

// Même exemple dans tests/envoi-ecole.test.ts de Pédagogue : il fixe le format.
const EXEMPLE_COMMUN =
  "eyJ2IjoxLCJpc3MiOiJwZWRhZ29ndWUiLCJhdWQiOiJlZHVnZXN0Iiwic3ViIjoiN2YzYzFhNTItNGIxZS00YzhhLTlkMjEtM2U2ZjBhOWIxYzQ0IiwianRpIjoiMGM5ZTZiMWEtNTJkNC00ZjdlLThhMzEtYjdkMmM0ZTVmNjAxIiwiaWF0IjoxODAwMDAwMDAwLCJleHAiOjE4MDAwMDAxMjAsInNlYW5jZXMiOlt7ImRhdGUiOiIyMDI2LTEwLTE5IiwiaGV1cmUiOiIwODowMCIsImNsYXNzZSI6IjnDqG1lIEFubsOpZSBBIiwidGl0cmUiOiJOb3Rpb24gZOKAmWFwcGxpY2F0aW9uIiwiZXRhdCI6ImZhaXRlIiwibGUiOiIyMDI2LTEwLTE5VDA5OjAwOjAwLjAwMFoifV19.iid9y_5tx2D3eUoQzJgN9_fAoRSR34iecer7Pn8jRdU";

// Lundi 19 octobre 2026 ; les essais se passent le mardi 20 à midi.
const MARDI = Date.UTC(2026, 9, 20, 12) / 1000;
const SEANCE = { date: "2026-10-19", heure: "08:00", classe: "9ème Année A", titre: "Notion d’application", etat: "faite", le: "2026-10-19T09:00:00.000Z" };
const signer = (donnees, secret = SECRET) => {
  const corps = Buffer.from(JSON.stringify(donnees)).toString("base64url");
  return `${corps}.${createHmac("sha256", secret).update(corps).digest("base64url")}`;
};
const envoi = (extra = {}) => ({ v: 1, iss: "pedagogue", aud: "edugest", sub: COMPTE, jti: JTI, iat: MARDI, exp: MARDI + 120, seances: [SEANCE], ...extra });
const compte = (extra = {}) => ({ id: COMPTE, role: "enseignant", statut: "Actif", nom: "M. Diallo", enseignant_nom: "Diallo Mamadou", section: "college", ecole_id: "e1", extra: null, ...extra });
const ecole = (extra = {}) => ({ actif: true, supprime: false, plan: "gratuit", plan_expiry: null, ...extra });
const EMPLOIS = [
  { classe: "9ème Année A", jour: "Lundi", heure_debut: "08:00", heure_fin: "10:00", matiere: "Mathématiques", enseignant: "Diallo Mamadou" },
  { classe: "9ème Année B", jour: "Lundi", heure_debut: "10h", heure_fin: "12h", matiere: "Mathématiques", enseignant: "Diallo Mamadou" },
  { classe: "9ème Année A", jour: "Lundi", heure_debut: "10:00", heure_fin: "12:00", matiere: "Français", enseignant: "Camara Fatou" },
];
const comparer = (seances, extra = {}) => rapprocher({ compte: compte(), emplois: EMPLOIS, seances, maintenant: MARDI, ...extra });

test("envoi : l'exemple signé par Pédagogue se lit", async () => {
  assert.deepEqual(await lireEnvoi(EXEMPLE_COMMUN, SECRET, IAT), { compte: COMPTE, seances: [SEANCE] });
});

test("envoi : signature, durée et destinataire", async () => {
  assert.ok(await lireEnvoi(signer(envoi()), SECRET, MARDI));
  const refuses = [
    signer(envoi(), "autre-secret"), signer(envoi({ iss: "edugest" })), signer(envoi({ aud: "pedagogue" })),
    signer(envoi({ exp: MARDI })), signer(envoi({ exp: MARDI + 3600 })), signer(envoi({ sub: "x" })),
    signer(envoi({ seances: [] })), signer(envoi({ seances: [{ ...SEANCE, etat: "Absent" }] })),
    signer(envoi({ seances: Array(101).fill(SEANCE) })), "a.b", "", null, `${signer(envoi())}.c`,
  ];
  for (const m of refuses) assert.equal(await lireEnvoi(m, SECRET, MARDI), null);
});

test("envoi : un ticket d'ouverture, signé avec le même secret, n'est pas une déclaration", async () => {
  const ticket = await creerTicket({ compteId: COMPTE, nom: "Diallo", jti: JTI, iat: MARDI }, SECRET);
  assert.equal(await lireEnvoi(ticket, SECRET, MARDI), null);
});

test("séance : classe, matière et heures viennent de l'emploi du temps de l'école", () => {
  const { lignes, refusees } = comparer([{ ...SEANCE, classe: " 9EME ANNEE A " }]);
  assert.deepEqual(refusees, []);
  assert.deepEqual(lignes, [{
    enseignant: "Diallo Mamadou", classe: "9ème Année A", matiere: "Mathématiques", date: "2026-10-19",
    heure_debut: "08:00", heure_fin: "10:00", heure_emploi: "08:00",
    titre: "Notion d’application", etat: "faite", rattrapee_le: null, declare_le: SEANCE.le,
  }]);
  // Heure écrite à la main dans l'emploi du temps : reconnue, et gardée telle quelle pour la paie.
  const [aLaMain] = comparer([{ ...SEANCE, classe: "9ème Année B", heure: "10:00" }]).lignes;
  assert.deepEqual([aLaMain.heure_debut, aLaMain.heure_emploi], ["10:00", "10h"]);
});

test("séance : le cours d'un collègue, une autre heure ou un autre jour sont refusés, sans arrêter les autres", () => {
  const { lignes, refusees } = comparer([
    { ...SEANCE, heure: "10:00" },
    { ...SEANCE, heure: "09:00" },
    { ...SEANCE, date: "2026-10-20" },
    { ...SEANCE, classe: "10ème Année" },
    SEANCE,
  ]);
  assert.equal(lignes.length, 1);
  assert.deepEqual(refusees, [0, 1, 2, 3].map((rang) => ({ rang, raison: "hors_emploi" })));
});

test("séance : ni à venir, ni d'une autre année, ni une date impossible", () => {
  const { lignes, refusees } = comparer([{ ...SEANCE, date: "2026-10-26" }, { ...SEANCE, date: "2025-09-01" }, { ...SEANCE, date: "2026-13-45" }]);
  assert.equal(lignes.length, 0);
  assert.deepEqual(refusees.map((r) => r.raison), ["date", "date", "date"]);
});

test("séance : la dernière réponse compte quand elle est donnée deux fois", () => {
  const apres = { ...SEANCE, etat: "pas_faite", le: "2026-10-19T10:00:00.000Z" };
  for (const seances of [[SEANCE, apres], [apres, SEANCE]]) assert.deepEqual(comparer(seances).lignes.map((l) => l.etat), ["pas_faite"]);
});

test("refus : enseignant en poste, école qui peut écrire", () => {
  assert.equal(refusDeclaration(compte(), ecole(), MARDI), null);
  assert.ok(refusDeclaration(null, null, MARDI));
  assert.ok(refusDeclaration(compte({ role: "college" }), ecole(), MARDI));
  assert.ok(refusDeclaration(compte({ statut: "Inactif" }), ecole(), MARDI));
  assert.ok(refusDeclaration(compte(), ecole({ actif: false }), MARDI));
  const jour = 86_400_000;
  assert.equal(refusDeclaration(compte(), ecole({ plan: "premium", plan_expiry: MARDI * 1000 - 2 * jour }), MARDI), null);
  assert.match(refusDeclaration(compte(), ecole({ plan: "premium", plan_expiry: MARDI * 1000 - 4 * jour }), MARDI), /lecture seule/);
});

test("fonction : range les séances reconnues au nom du compte, et dit lesquelles ne le sont pas", async () => {
  const enregistrer = mock.fn(async () => {});
  const deps = {
    secret: SECRET, maintenant: () => MARDI, enregistrer,
    compte: async (id) => (id === COMPTE ? compte() : null), ecole: async () => ecole(), emplois: async () => EMPLOIS,
  };
  const appeler = (message, d = deps) => recevoir(new Request("https://essai.test", { method: "POST", body: JSON.stringify({ message }) }), d);

  const reponse = await appeler(signer(envoi({ seances: [{ ...SEANCE, heure: "09:00" }, SEANCE] })));
  assert.equal(reponse.status, 200);
  assert.deepEqual(await reponse.json(), { ok: true, refusees: [{ rang: 0, raison: "hors_emploi" }] });
  assert.equal(enregistrer.mock.callCount(), 1);
  const [id, section, lignes] = enregistrer.mock.calls[0].arguments;
  assert.deepEqual([id, section, lignes.length], [COMPTE, "college", 1]);

  assert.equal((await appeler("faux.message")).status, 401);
  assert.equal((await appeler(signer(envoi({ sub: JTI })))).status, 403);
  assert.equal((await appeler(signer(envoi()), { ...deps, secret: "" })).status, 503);
  assert.equal((await appeler(signer(envoi({ seances: [{ ...SEANCE, heure: "09:00" }] })))).status, 200);
  assert.equal(enregistrer.mock.callCount(), 1);
});
