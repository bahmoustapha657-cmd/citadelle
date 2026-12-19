import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LIBRE_FAIBLE_MO, LIBRE_GRAVE_MO, estIphone, faitsDeLaBase, lignesControles, parametreControles,
  sonderAppareil, texteControle, verdictControles,
} from "../src/controles-appareil.js";
import { DELAI_APPLI_MS, classerAppareils, parametresSignal, problemesAppareil, versAppareil } from "../src/synchro-appareils.js";

const MO = 1024 * 1024;
const UA_ANDROID = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36";
const UA_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1";

// Faux navigateur : chaque mesure se règle à part.
function env({
  ua = UA_ANDROID, controller = true, caches = { "edugest-app-v11": ["/precache.json", "/"] },
  persisted = true, quota = 2000 * MO, usage = 100 * MO, permission = "granted",
  standalone = false, displayMode = null, stockage = {}, maxTouchPoints = 5,
} = {}) {
  const magasin = { ...stockage };
  const storage = persisted === undefined ? undefined : {
    persisted: async () => persisted,
    estimate: async () => ({ quota, usage }),
  };
  return {
    navigator: {
      userAgent: ua, maxTouchPoints, standalone,
      serviceWorker: { controller: controller ? {} : null },
      ...(storage ? { storage } : {}),
    },
    caches: caches && {
      keys: async () => Object.keys(caches),
      open: async (nom) => ({ match: async (url) => (caches[nom].includes(url) ? {} : undefined) }),
    },
    PushManager: function PushManager() {},
    Notification: { permission },
    matchMedia: (q) => ({ matches: displayMode ? q === `(display-mode: ${displayMode})` : false }),
    localStorage: { getItem: (k) => magasin[k] ?? null },
  };
}

test("un téléphone Android prêt : tout est vert", async () => {
  const faits = await sonderAppareil(env());
  assert.deepEqual(faits, {
    appli: "ok", stockage: "ok", libreMo: 1900, iphone: false, installee: false, notifications: "ok",
  });
  const lignes = lignesControles(faits);
  assert.deepEqual(lignes.map((l) => l.cle), ["navigateur", "appli", "stockage", "espace", "notifications"]);
  assert.equal(verdictControles(lignes), "pret");
});

test("EduGest pas encore rangé sur l'appareil : sans contrôleur, ou sans /precache.json", async () => {
  assert.equal((await sonderAppareil(env({ controller: false }))).appli, "non");
  assert.equal((await sonderAppareil(env({ caches: { "edugest-app-v11": ["/"] } }))).appli, "non");
  // Le cache d'une autre application ne compte pas.
  assert.equal((await sonderAppareil(env({ caches: { "autre-v1": ["/precache.json"] } }))).appli, "non");
  // Navigateur sans Cache Storage (navigation privée) : il ne s'ouvrira pas sans réseau.
  assert.equal((await sonderAppareil(env({ caches: null }))).appli, "non");
  const lignes = lignesControles({ appli: "non", stockage: "ok", libreMo: 900, notifications: "ok" });
  // Sans réseau, il ne s'ouvrirait pas du tout : grave.
  assert.equal(lignes.find((l) => l.cle === "appli").niveau, "grave");
  assert.equal(verdictControles(lignes), "grave");
  // Seuls des réglages de confort manquent : attention.
  assert.equal(verdictControles(lignesControles({ appli: "ok", stockage: "non", libreMo: 900, notifications: "non" })), "attention");
});

test("place libre : seuils de 200 Mo (attention) et 50 Mo (grave)", async () => {
  const espace = (mo) => lignesControles({ libreMo: mo }).find((l) => l.cle === "espace");
  assert.equal(espace(LIBRE_FAIBLE_MO).niveau, "ok");
  assert.equal(espace(LIBRE_FAIBLE_MO - 1).niveau, "attention");
  assert.equal(espace(LIBRE_GRAVE_MO).niveau, "attention");
  assert.equal(espace(LIBRE_GRAVE_MO - 1).niveau, "grave");
  assert.equal(espace(null).niveau, "inconnu");
  assert.deepEqual(espace(30), { cle: "espace", mo: 30, niveau: "grave" });
  // Mesure par le navigateur : quota − usage, arrondi au Mo inférieur.
  assert.equal((await sonderAppareil(env({ quota: 80.7 * MO, usage: 40 * MO }))).libreMo, 40);
  assert.equal((await sonderAppareil(env({ quota: 0 }))).libreMo, null);
  // Usage au-delà du quota (cache gonflé) : 0, pas un nombre négatif.
  assert.equal((await sonderAppareil(env({ quota: 10 * MO, usage: 20 * MO }))).libreMo, 0);
});

test("iPhone dans Safari : grave (données effacées après 7 jours) ; ajouté à l'écran d'accueil : prêt", async () => {
  const safari = await sonderAppareil(env({ ua: UA_IPHONE, persisted: false, permission: "default" }));
  assert.equal(safari.iphone, true);
  assert.equal(safari.installee, false);
  const lignes = lignesControles(safari);
  assert.equal(lignes.find((l) => l.cle === "iphone").niveau, "grave");
  // La ligne « iphone » dit déjà le risque d'effacement : pas de doublon.
  assert.equal(lignes.some((l) => l.cle === "stockage"), false);
  assert.equal(verdictControles(lignes), "grave");

  const accueil = await sonderAppareil(env({ ua: UA_IPHONE, standalone: true }));
  assert.equal(accueil.installee, true);
  const lignesAccueil = lignesControles(accueil);
  assert.equal(lignesAccueil.find((l) => l.cle === "iphone").niveau, "ok");
  assert.equal(lignesAccueil.some((l) => l.cle === "stockage"), true);
  assert.equal(verdictControles(lignesAccueil), "pret");
  // Les iPad récents se présentent comme un Mac tactile.
  assert.equal(estIphone({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15", maxTouchPoints: 5 }), true);
  assert.equal(estIphone({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15", maxTouchPoints: 0 }), false);
});

test("application installée (écran d'accueil Android, ou appli du Play Store) et notifications", async () => {
  assert.equal((await sonderAppareil(env({ displayMode: "standalone" }))).installee, true);
  const appli = env({ permission: "denied", stockage: { LC_jeton_android: "jeton" } });
  const faits = await sonderAppareil(appli);
  // L'application Android reçoit ses notifications par Firebase.
  assert.equal(faits.installee, true);
  assert.equal(faits.notifications, "ok");
  assert.equal((await sonderAppareil(env({ permission: "denied" }))).notifications, "non");
  assert.equal((await sonderAppareil(env({ permission: "default" }))).notifications, "non");
  const sansPush = env();
  delete sansPush.PushManager;
  assert.equal((await sonderAppareil(sansPush)).notifications, "inconnu");
});

test("navigateur trop ancien : grave, en tête", () => {
  const lignes = lignesControles({ appli: "ok", stockage: "ok", libreMo: 900, notifications: "ok" }, { ancien: true });
  assert.deepEqual(lignes[0], { cle: "navigateur", niveau: "grave" });
  assert.equal(verdictControles(lignes), "grave");
});

test("une mesure qui échoue ou ne répond pas ne bloque pas le test", async () => {
  const casse = env();
  casse.navigator.storage = {
    persisted: async () => { throw new Error("refus"); },
    estimate: () => new Promise(() => {}), // ne répond jamais
  };
  casse.caches.keys = async () => { throw new Error("SecurityError"); };
  const debut = Date.now();
  const faits = await sonderAppareil(casse);
  assert.ok(Date.now() - debut < 4000);
  assert.equal(faits.appli, "inconnu");
  assert.equal(faits.stockage, "inconnu");
  assert.equal(faits.libreMo, null);
  // Rien de mesuré : pas de fausse alerte.
  assert.equal(verdictControles(lignesControles(faits)), "pret");
  // Navigateur nu (sans service worker ni caches) : EduGest ne s'y ouvre pas sans réseau.
  const nu = await sonderAppareil({ navigator: { userAgent: UA_ANDROID } });
  assert.deepEqual(nu, {
    appli: "non", stockage: "inconnu", libreMo: null, iphone: false, installee: false, notifications: "inconnu",
  });
  assert.equal(verdictControles(lignesControles(nu)), "grave");
});

test("aller-retour avec la base : paramètre envoyé, colonne relue", () => {
  const faits = { appli: "ok", stockage: "non", libreMo: 30.6, iphone: true, installee: false, notifications: "bizarre" };
  const p = parametreControles(faits);
  assert.deepEqual(p, { appli: "ok", stockage: "non", notifications: "inconnu", libre_mo: 31, iphone: true, installee: false });
  assert.deepEqual(faitsDeLaBase(p), { appli: "ok", stockage: "non", notifications: "inconnu", libreMo: 31, iphone: true, installee: false });
  assert.equal(parametreControles(null), null);
  // {} : appareil pas encore testé (version d'EduGest plus ancienne).
  assert.equal(faitsDeLaBase({}), null);
  assert.equal(faitsDeLaBase(null), null);
  assert.equal(faitsDeLaBase(["ok"]), null);
  assert.equal(faitsDeLaBase({ libre_mo: "beaucoup" }).libreMo, null);
});

test("le signal emporte le test ; sans test, il part sans (la base garde le dernier)", () => {
  const base = { appareil: "abcdefgh-1234", navigateur: "Chrome 131 · Android", maintenant: 1_000_000 };
  const avec = parametresSignal({ ...base, controles: { appli: "ok", stockage: "ok", libreMo: 500, iphone: false, installee: true, notifications: "ok" } });
  assert.deepEqual(avec.p_controles, { appli: "ok", stockage: "ok", notifications: "ok", libre_mo: 500, iphone: false, installee: true });
  assert.equal("p_controles" in parametresSignal(base), false);
  assert.equal("p_controles" in parametresSignal({ ...base, controles: null }), false);
});

test("Direction : iPhone dans Safari et téléphone plein sont à vérifier ; l'appareil pas testé ne l'est pas", () => {
  const ligne = (id, controles) => versAppareil({ id, compte_id: "c", appareil: id, vu_le: "2026-12-19T08:00:00Z", controles });
  const iphone = ligne("iphone", { appli: "ok", stockage: "non", libre_mo: 900, iphone: true, installee: false });
  const plein = ligne("plein", { appli: "ok", stockage: "ok", libre_mo: 12, iphone: false, installee: true });
  const accueil = ligne("accueil", { appli: "ok", stockage: "ok", libre_mo: 900, iphone: true, installee: true });
  const ancien = ligne("ancien", {});
  assert.deepEqual(problemesAppareil(iphone), [{ type: "iphone" }]);
  assert.deepEqual(problemesAppareil(plein), [{ type: "espace", mo: 12 }]);
  assert.deepEqual(problemesAppareil(accueil), []);
  assert.equal(ancien.controles, null);
  assert.deepEqual(problemesAppareil(ancien), []);
  const classes = classerAppareils([accueil, ancien, plein, iphone], 1_000_000);
  assert.deepEqual(classes.slice(0, 2).map((a) => a._id).sort(), ["iphone", "plein"]);
});

test("EduGest pas rangé : la Direction n'est alertée que si ça dure d'un signal à l'autre", () => {
  const vuLe = Date.parse("2026-12-19T08:00:00Z");
  const appareil = (depuisMs, appli = "non") => versAppareil({
    id: "a", compte_id: "c", appareil: "a", vu_le: new Date(vuLe).toISOString(),
    controles: { appli, stockage: "ok", libre_mo: 900, iphone: false, installee: true },
    appli_absente_depuis: depuisMs === null ? null : new Date(vuLe - depuisMs).toISOString(),
  });
  // Premier signal, téléchargement en cours : rien, même relu des jours après.
  assert.deepEqual(problemesAppareil(appareil(0), vuLe), []);
  assert.deepEqual(problemesAppareil(appareil(0), vuLe + 10 * 86400_000), []);
  assert.deepEqual(problemesAppareil(appareil(DELAI_APPLI_MS - 1000), vuLe), []);
  // Toujours « non » une demi-heure (ou un jour) plus tard : à vérifier.
  assert.deepEqual(problemesAppareil(appareil(DELAI_APPLI_MS), vuLe), [{ type: "appli", depuis: vuLe - DELAI_APPLI_MS }]);
  assert.deepEqual(problemesAppareil(appareil(86400_000), vuLe), [{ type: "appli", depuis: vuLe - 86400_000 }]);
  // Rangé depuis, ou mesure impossible : rien.
  assert.deepEqual(problemesAppareil(appareil(null, "ok"), vuLe), []);
  assert.deepEqual(problemesAppareil(appareil(86400_000, "inconnu"), vuLe), []);
});

const lireJson = (langue) => JSON.parse(readFileSync(new URL(`../src/i18n/locales/${langue}.json`, import.meta.url), "utf8"));

test("texte d'une ligne : la clé dit le niveau ; la place libre passe en Mo", () => {
  const t = (cle, vars) => (vars ? `${cle}|${JSON.stringify(vars)}` : cle);
  assert.equal(texteControle(t, { cle: "appli", niveau: "ok" }), "appareilsSynchro.ctrl.appli.ok");
  assert.equal(texteControle(t, { cle: "appli", niveau: "attention" }), "appareilsSynchro.ctrl.appli.non");
  assert.equal(texteControle(t, { cle: "navigateur", niveau: "grave" }), "appareilsSynchro.ctrl.navigateur.non");
  assert.equal(texteControle(t, { cle: "notifications", niveau: "inconnu" }), "appareilsSynchro.ctrl.notifications.inconnu");
  assert.equal(texteControle(t, { cle: "espace", niveau: "attention", mo: 120 }), 'appareilsSynchro.ctrl.espace.faible|{"mo":120}');
  assert.equal(texteControle(t, { cle: "espace", niveau: "grave", mo: 30 }), 'appareilsSynchro.ctrl.espace.grave|{"mo":30}');
});

test("chaque ligne du test a son texte, dans les trois langues, avec ses variables", () => {
  const cles = ["navigateur", "appli", "iphone", "stockage", "notifications"];
  for (const langue of ["fr", "en", "ar"]) {
    const a = lireJson(langue).appareilsSynchro;
    for (const cle of cles) for (const n of ["ok", "non", "inconnu"]) assert.ok(a.ctrl[cle][n], `${langue} ${cle}.${n}`);
    for (const n of ["ok", "faible", "grave"]) assert.match(a.ctrl.espace[n], /\{\{mo\}\}/, `${langue} espace.${n}`);
    for (const v of ["pret", "attention", "grave"]) assert.ok(a.verdict[v], `${langue} verdict.${v}`);
    assert.match(a.probEspace, /\{\{mo\}\}/);
    assert.match(a.probAppli, /\{\{moment\}\}/);
    assert.match(a.testARegler, /\{\{n\}\}/);
    for (const k of ["etatAppli", "probAppli", "probAppliConseil", "etatIphone", "etatEspace", "probIphone", "probIphoneConseil", "probEspaceConseil", "colTest", "testAucun", "testPret", "cetAppareil", "cetAppareilTitre", "testEnCours", "testEnvoye", "refaireTest"]) {
      assert.ok(a[k], `${langue} ${k}`);
    }
  }
});
