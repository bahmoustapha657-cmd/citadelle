import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  DUREE_MAX_MS, MAX_GARDEES, envoyerNotificationsGardees, garderNotification,
  notificationsGardees, reseauAbsent, retirerNotification,
} from "../src/notifications-gardees.js";
import { annoncesGardees, garderAnnonces, oublierAnnoncesGardees, quandLu } from "../src/absences-annoncees.js";
import { messageAppelEnregistre } from "../src/components/portail-enseignant/appel-logic.js";

// Stockage en mémoire, même interface que localStorage.
function stockageMemoire(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
    cles: () => [...m.keys()],
  };
}

const T0 = Date.UTC(2026, 11, 19, 7, 0);
const push = (titre) => ({ type: "push", body: { schoolId: "ecole-a", cibles: ["parent"], titre, corps: "", url: "/absences", eleveId: "e1" } });

// ── File des notifications ──────────────────────────────────────────────────

test("une notification gardée l'est au nom de son compte seulement", () => {
  const stockage = stockageMemoire();
  garderNotification("prof-1", push("Absence"), { stockage, maintenant: T0 });
  assert.equal(notificationsGardees("prof-1", { stockage, maintenant: T0 }).length, 1);
  assert.deepEqual(notificationsGardees("prof-2", { stockage, maintenant: T0 }), []);
  assert.equal(garderNotification("", push("x"), { stockage }), null);
  assert.deepEqual(notificationsGardees("", { stockage }), []);
});

test("au-delà de 3 jours, une notification gardée est oubliée", () => {
  const stockage = stockageMemoire();
  garderNotification("prof-1", push("vieille"), { stockage, maintenant: T0 });
  garderNotification("prof-1", push("récente"), { stockage, maintenant: T0 + DUREE_MAX_MS - 60000 });
  const restantes = notificationsGardees("prof-1", { stockage, maintenant: T0 + DUREE_MAX_MS });
  assert.deepEqual(restantes.map((n) => n.notif.body.titre), ["récente"]);
});

test(`au plus ${MAX_GARDEES} notifications gardées : les plus anciennes partent`, () => {
  const stockage = stockageMemoire();
  for (let i = 0; i < MAX_GARDEES + 5; i += 1) garderNotification("prof-1", push(`n${i}`), { stockage, maintenant: T0 + i });
  const liste = notificationsGardees("prof-1", { stockage, maintenant: T0 + 1000 });
  assert.equal(liste.length, MAX_GARDEES);
  assert.equal(liste[0].notif.body.titre, "n5");
});

test("un stockage illisible ne casse rien", () => {
  const stockage = stockageMemoire({ "LC_notifs_attente_prof-1": "{pas du json" });
  assert.deepEqual(notificationsGardees("prof-1", { stockage }), []);
  assert.ok(garderNotification("prof-1", push("a"), { stockage, maintenant: T0 }));
  assert.equal(notificationsGardees("prof-1", { stockage, maintenant: T0 }).length, 1);
});

test("envoi : dans l'ordre, refus oubliés, arrêt au premier « pas de réseau »", async () => {
  const stockage = stockageMemoire();
  for (const titre of ["a", "b", "c", "d"]) garderNotification("prof-1", push(titre), { stockage, maintenant: T0 });
  const vus = [];
  const reponses = { a: "ok", b: "refus", c: "reseau", d: "ok" };
  const r = await envoyerNotificationsGardees("prof-1", async (n) => { vus.push(n.body.titre); return reponses[n.body.titre]; }, { stockage, maintenant: T0 });
  assert.deepEqual(vus, ["a", "b", "c"]);
  assert.deepEqual(r, { envoyees: 1, restantes: 2 });
  assert.deepEqual(notificationsGardees("prof-1", { stockage, maintenant: T0 }).map((n) => n.notif.body.titre), ["c", "d"]);
  // Le réseau revient : le reste part.
  const r2 = await envoyerNotificationsGardees("prof-1", async () => "ok", { stockage, maintenant: T0 });
  assert.deepEqual(r2, { envoyees: 2, restantes: 0 });
  assert.equal(stockage.getItem("LC_notifs_attente_prof-1"), null);
});

test("envoi : une exception vaut « pas de réseau », rien n'est perdu", async () => {
  const stockage = stockageMemoire();
  garderNotification("prof-1", push("a"), { stockage, maintenant: T0 });
  const r = await envoyerNotificationsGardees("prof-1", async () => { throw new Error("Failed to fetch"); }, { stockage, maintenant: T0 });
  assert.deepEqual(r, { envoyees: 0, restantes: 1 });
});

test("envoi : une notification gardée pendant l'envoi n'est pas écrasée", async () => {
  const stockage = stockageMemoire();
  garderNotification("prof-1", push("a"), { stockage, maintenant: T0 });
  await envoyerNotificationsGardees("prof-1", async () => {
    garderNotification("prof-1", push("pendant"), { stockage, maintenant: T0 });
    return "ok";
  }, { stockage, maintenant: T0 });
  assert.deepEqual(notificationsGardees("prof-1", { stockage, maintenant: T0 }).map((n) => n.notif.body.titre), ["pendant"]);
  retirerNotification("prof-1", notificationsGardees("prof-1", { stockage, maintenant: T0 })[0].id, { stockage, maintenant: T0 });
  assert.equal(stockage.getItem("LC_notifs_attente_prof-1"), null);
});

test("réseau absent : seulement quand l'appareil le sait", () => {
  assert.equal(reseauAbsent({ onLine: false }), true);
  assert.equal(reseauAbsent({ onLine: true }), false);
  assert.equal(reseauAbsent(undefined), false);
});

// ── Absences annoncées gardées ──────────────────────────────────────────────

const annonce = (id, du, au, statut = "en_attente") => ({ _id: id, eleveId: `e-${id}`, du, au, motif: "maladie", statut });

test("la dernière liste lue est gardée par compte, avec l'heure de lecture", () => {
  const stockage = stockageMemoire();
  garderAnnonces("prof-1", [annonce("a", "2026-12-01", "2026-12-02"), annonce("b", "2026-12-18", "2026-12-20")], { stockage, maintenant: T0 });
  const gardees = annoncesGardees("prof-1", { depuis: "2026-12-10", stockage });
  assert.equal(gardees.lu, new Date(T0).toISOString());
  assert.deepEqual(gardees.annonces.map((a) => a._id), ["b"]);
  assert.equal(annoncesGardees("prof-2", { stockage }), null);
  assert.equal(annoncesGardees("", { stockage }), null);
  // Une liste vide lue ensuite remplace l'ancienne : rien de périmé ne reste.
  garderAnnonces("prof-1", [], { stockage, maintenant: T0 + 1000 });
  assert.deepEqual(annoncesGardees("prof-1", { stockage }).annonces, []);
});

test("la déconnexion oublie les listes gardées de tous les comptes, et rien d'autre", () => {
  const stockage = stockageMemoire({ LC_schoolId: "ecole-a" });
  garderAnnonces("prof-1", [annonce("a", "2026-12-18", "2026-12-18")], { stockage, maintenant: T0 });
  garderAnnonces("dir-1", [annonce("b", "2026-12-18", "2026-12-18")], { stockage, maintenant: T0 });
  oublierAnnoncesGardees({ stockage });
  assert.deepEqual(stockage.cles(), ["LC_schoolId"]);
});

test("une liste gardée illisible vaut « rien de gardé »", () => {
  const stockage = stockageMemoire({ "LC_annonces_prof-1": "{oups", "LC_annonces_prof-2": JSON.stringify({ annonces: "x" }) });
  assert.equal(annoncesGardees("prof-1", { stockage }), null);
  assert.equal(annoncesGardees("prof-2", { stockage }), null);
});

test("heure de lecture affichée « jj/mm hh:mm »", () => {
  assert.match(quandLu("2026-12-19T07:42:00.000Z", "fr-FR"), /^19\/12[\s,]+\d{2}:42$/);
  assert.equal(quandLu(""), "");
  assert.equal(quandLu("pas une date"), "");
});

// ── Message après l'appel ───────────────────────────────────────────────────

const t = (cle, options) => (options ? `${cle}${JSON.stringify(options)}` : cle);

test("en ligne : le message de l'appel ne change pas", () => {
  assert.equal(messageAppelEnregistre(t, { bilan: { absents: 0, retards: 0 }, creations: 0 }), 'teacher.rollCall.allPresent{"absents":0,"retards":0}');
  assert.equal(messageAppelEnregistre(t, { bilan: { absents: 2, retards: 1 }, creations: 3 }), 'teacher.rollCall.savedNotified{"absents":2,"retards":1}');
  assert.equal(messageAppelEnregistre(t, { bilan: { absents: 2, retards: 0 }, creations: 0 }), 'teacher.rollCall.saved{"absents":2,"retards":0}');
  assert.equal(
    messageAppelEnregistre(t, { bilan: { absents: 0, retards: 0, renvoyes: 1 }, creations: 1, renvois: 1 }),
    'teacher.rollCall.savedNotified{"absents":0,"retards":0} teacher.rollCall.sentOutNotified{"count":1}',
  );
});

test("sans réseau : le message dit que parents et Direction seront prévenus plus tard", () => {
  assert.equal(
    messageAppelEnregistre(t, { bilan: { absents: 2, retards: 1 }, creations: 3, plusTard: true }),
    'teacher.rollCall.saved{"absents":2,"retards":1} teacher.rollCall.notifyLater',
  );
  assert.equal(
    messageAppelEnregistre(t, { bilan: { absents: 0, retards: 0, renvoyes: 2 }, creations: 2, renvois: 2, plusTard: true }),
    'teacher.rollCall.saved{"absents":0,"retards":0} teacher.rollCall.notifyLater teacher.rollCall.sentOutLater{"count":2}',
  );
  // Rien de nouveau à annoncer : rien à promettre.
  assert.equal(messageAppelEnregistre(t, { bilan: { absents: 0, retards: 0 }, creations: 0, plusTard: true }), 'teacher.rollCall.allPresent{"absents":0,"retards":0}');
  assert.equal(messageAppelEnregistre(t, { bilan: { absents: 1, retards: 0 }, creations: 0, plusTard: true }), 'teacher.rollCall.saved{"absents":1,"retards":0}');
});

// ── Branchements ────────────────────────────────────────────────────────────

const source = (chemin) => readFileSync(new URL(`../src/${chemin}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const corpsDe = (src, debut) => {
  const i = src.indexOf(debut);
  assert.ok(i >= 0, `${debut} introuvable`);
  return src.slice(i, src.indexOf("\n}\n", i) + 2);
};

test("parents et Direction : notifications gardées faute de réseau", () => {
  const push = source("backend/push-supabase.js");
  assert.match(corpsDe(push, "export async function envoyerPush("), /return envoyerOuGarder\(\{\s*type: "push"/);
  const vie = source("backend/vie-scolaire-supabase.js");
  assert.match(corpsDe(vie, "export function notifierVieScolaire("), /return envoyerOuGarder\(\{\s*type: "vieScolaire"/);
});

test("les appels et la messagerie individuelle ne sont jamais différés", () => {
  const push = source("backend/push-supabase.js");
  const corps = corpsDe(push, "export async function envoyerPushUtilisateurs(");
  assert.doesNotMatch(corps, /envoyerOuGarder/);
  assert.match(corps, /functions\.invoke\("push"/);
});

test("connexion et déconnexion envoient ce qui attendait ; la déconnexion oublie les annonces", () => {
  assert.match(source("hooks/use-auth-session.js"), /demarrerEnvoiDiffere\(\);/);
  const auth = corpsDe(source("backend/auth-supabase.js"), "async function deconnecterSession(");
  assert.match(auth, /oublierAnnoncesGardees\(\);/);
  assert.match(auth, /envoyerNotificationsEnAttente\(\)/);
  // Avant la révocation : il faut encore la session pour envoyer.
  assert.ok(auth.indexOf("envoyerNotificationsEnAttente()") < auth.indexOf("sb.auth.signOut("));
});

test("l'appel et la carte de la Direction lisent la liste gardée sans réseau", () => {
  assert.match(source("components/portail-enseignant/use-portail-enseignant.js"), /lireAnnoncesOuGardees\(/);
  const carte = source("components/ecole/discipline-tab/AnnoncesParentsCard.jsx");
  assert.match(carte, /lireAnnoncesOuGardees\(/);
  // Liste de l'appareil : ni accepter ni refuser (il faut le réseau).
  assert.match(carte, /peutTraiter && !lu && a\.statut === "en_attente"/);
});
