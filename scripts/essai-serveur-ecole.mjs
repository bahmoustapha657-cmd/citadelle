// ════════════════════════════════════════════════════════════════════════
//  EduGest — Essai du serveur d'école, sur ce PC (docs/essai-serveur-ecole.md)
// ════════════════════════════════════════════════════════════════════════
// Ce PC joue le serveur de l'école pour deux ou trois téléphones du même
// Wi-Fi, avec une COPIE des données. La production n'est jamais touchée : rien
// de ce qu'on saisit pendant l'essai n'y retourne.
//
//   node scripts/essai-serveur-ecole.mjs              préparer, puis ouvrir
//   node scripts/essai-serveur-ecole.mjs --reprendre  rouvrir, saisies gardées
//   node scripts/essai-serveur-ecole.mjs --effacer    tout supprimer du PC
//        [--fictif]        une école inventée au lieu de la copie
//        [--adresse <IP>]  si l'adresse Wi-Fi n'est pas trouvée toute seule
//
// Prérequis : Docker Desktop démarré, ports réservés à ce PC (contrôlé).
import { spawn, spawnSync } from "node:child_process";
import { cpSync, createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { homedir, networkInterfaces } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CONSEIL_PORTS, PREAMBULE_SW, adresseWifi, adressesExterieures, aiguiller, cleAcceptee, clesNeuves, configEssai,
  enTetesApplication, marquerEssai, portsOuverts,
} from "../supabase/essai-ecole.mjs";
import { lireEnv } from "../supabase/sauvegarde-sql.mjs";

const RACINE = fileURLToPath(new URL("..", import.meta.url));
const DOSSIER = join(homedir(), "edugest-essai-serveur");
const PROJET = "edugest-essai";
const CLI = "supabase@2.120.0";
const CONTENEURS_POWERSYNC = ["ps-stockage", "powersync"];
const PORT_CERTIFICAT = 8088;
const SITE = join(RACINE, "dist-remontage");
const args = process.argv.slice(2);
const option = (nom) => args.includes(nom);
const valeur = (nom) => { const i = args.indexOf(nom); return i >= 0 ? args[i + 1] : null; };

function lancer(commande, parametres, { shell = false, env, capturer = false } = {}) {
  const r = spawnSync(commande, parametres, {
    cwd: RACINE, shell, encoding: "utf8", stdio: capturer ? "pipe" : "inherit", env: { ...process.env, ...env },
  });
  if (r.error || r.status !== 0) throw new Error(`${commande} ${(parametres ?? []).slice(0, 3).join(" ")} : échec${capturer ? `\n${(r.stderr || "").trim().slice(0, 600)}` : ""}`);
  return r.stdout || "";
}
const supabase = (cmd, options) => lancer(`npx --yes ${CLI} --workdir "${DOSSIER}" ${cmd}`, undefined, { shell: true, ...options });
const conteneursEssai = () => lancer("docker", ["ps", "-a", "--format", "{{.Names}}"], { capturer: true })
  .split(/\r?\n/).filter((n) => (n.startsWith("supabase_") && n.endsWith(`_${PROJET}`)) || CONTENEURS_POWERSYNC.includes(n));

async function attendre(quoi, pret, secondes = 120) {
  for (let i = 0; i < secondes; i++) {
    if (await pret()) return;
    await new Promise((ok) => setTimeout(ok, 1000));
  }
  throw new Error(`${quoi} : toujours pas prêt après ${secondes} s`);
}
const dockerReussit = (...p) => spawnSync("docker", p, { stdio: "ignore" }).status === 0;

// Les bases d'abord, les services ensuite : lancés ensemble, la synchro et
// l'API s'arrêtent faute de base prête (constaté à la première réouverture).
async function redemarrer() {
  const bases = { [`supabase_db_${PROJET}`]: "supabase_db", "ps-stockage": "stockage de la synchro" };
  lancer("docker", ["start", ...Object.keys(bases)], { capturer: true });
  for (const [nom, quoi] of Object.entries(bases)) await attendre(quoi, () => dockerReussit("exec", nom, "pg_isready", "-U", "postgres", "-q"));
  lancer("docker", ["start", ...conteneursEssai()], { capturer: true });
}

const repond = (url) => fetch(url, { signal: AbortSignal.timeout(3000) }).then((r) => r.status < 500).catch(() => false);
async function lireCles() {
  let sortie = "";
  await attendre("Supabase", () => { try { sortie = supabase("status -o env", { capturer: true }); return true; } catch { return false; } }, 40);
  const env = lireEnv(sortie);
  await attendre("connexion des comptes", () => repond(`${env.API_URL}/auth/v1/health`));
  await attendre("synchro", () => repond("http://127.0.0.1:8080/probes/liveness"));
  return env;
}

// ── Préparation ────────────────────────────────────────────────────────────
function preparerDossier() {
  const cible = join(DOSSIER, "supabase");
  rmSync(cible, { recursive: true, force: true });
  mkdirSync(cible, { recursive: true });
  for (const d of ["migrations", "functions"]) cpSync(join(RACINE, "supabase", d), join(cible, d), { recursive: true });
  const cles = clesNeuves();
  writeFileSync(join(cible, "signing_keys.json"), JSON.stringify([cles.signature]), { mode: 0o600 });
  writeFileSync(join(cible, "config.toml"), configEssai(readFileSync(join(RACINE, "supabase", "config.toml"), "utf8"), cles, PROJET), { mode: 0o600 });
}

// Certificat reconnu par les téléphones une fois l'autorité installée. Sa clé
// privée est DÉTRUITE aussitôt : elle ne signera jamais rien d'autre.
function preparerCertificat(ip) {
  const d = join(DOSSIER, "certificat");
  rmSync(d, { recursive: true, force: true });
  mkdirSync(d, { recursive: true });
  const openssl = ["C:/Program Files/Git/usr/bin/openssl.exe", "C:/Program Files/Git/mingw64/bin/openssl.exe"].find(existsSync) ?? "openssl";
  const f = (nom) => join(d, nom);
  const ssl = (...p) => lancer(openssl, p, { capturer: true, env: { MSYS2_ARG_CONV_EXCL: "*" } });
  writeFileSync(f("autorite.cnf"), `[req]\nprompt=no\ndistinguished_name=n\nx509_extensions=v\n[n]\nCN=EduGest essai ${ip}\n[v]\nbasicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n`);
  writeFileSync(f("serveur.cnf"), `[req]\nprompt=no\ndistinguished_name=n\n[n]\nCN=${ip}\n`);
  writeFileSync(f("serveur.ext"), `basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=IP:${ip}\nauthorityKeyIdentifier=keyid\n`);
  const courbe = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"];
  ssl("req", "-x509", ...courbe, "-days", "30", "-config", f("autorite.cnf"), "-keyout", f("autorite.key"), "-out", f("autorite.crt"));
  ssl("req", ...courbe, "-config", f("serveur.cnf"), "-keyout", f("serveur.key"), "-out", f("serveur.csr"));
  ssl("x509", "-req", "-in", f("serveur.csr"), "-CA", f("autorite.crt"), "-CAkey", f("autorite.key"), "-CAcreateserial", "-days", "30", "-extfile", f("serveur.ext"), "-out", f("serveur.crt"));
  for (const n of ["autorite.key", "autorite.cnf", "autorite.srl", "serveur.csr", "serveur.cnf", "serveur.ext"]) rmSync(f(n), { force: true });
}

async function ecoleFictive(env) {
  // Même école inventée que les tests de bout en bout (e2e/donnees.js).
  Object.assign(process.env, { E2E_SUPABASE_URL: env.API_URL, E2E_ANON_KEY: env.ANON_KEY, E2E_SERVICE_ROLE_KEY: env.SERVICE_ROLE_KEY });
  const { preparerEcole, ECOLE, DIRECTION, COMPTABLE } = await import("../e2e/donnees.js");
  await preparerEcole();
  console.log(`  ✔ école fictive « ${ECOLE.code} » : comptes ${DIRECTION.login} et ${COMPTABLE.login} (mots de passe dans e2e/donnees.js)`);
}

// ── Porte d'entrée (HTTPS) ─────────────────────────────────────────────────
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".wasm": "application/wasm", ".woff2": "font/woff2",
  ".mp3": "audio/mpeg", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml",
};

function servirApplication(chemin, res, enTetes) {
  const racine = resolve(SITE);
  let fichier = resolve(join(racine, chemin));
  if (fichier !== racine && !fichier.startsWith(racine + sep)) { res.writeHead(404).end(); return; }
  if (!existsSync(fichier) || statSync(fichier).isDirectory()) {
    if (extname(chemin)) { res.writeHead(404, enTetes).end(); return; }
    fichier = join(racine, "index.html");
  }
  const immuable = chemin.startsWith("/assets/");
  res.writeHead(200, {
    ...enTetes, "Content-Type": TYPES[extname(fichier)] ?? "application/octet-stream",
    "Cache-Control": immuable ? "public, max-age=31536000, immutable" : "no-cache",
  });
  if (fichier === join(racine, "index.html")) res.end(marquerEssai(readFileSync(fichier, "utf8")));
  else if (chemin === "/sw.js") res.end(PREAMBULE_SW + readFileSync(fichier, "utf8"));
  else createReadStream(fichier).on("error", () => res.destroy()).pipe(res);
}

function relayer(req, res, port, chemin) {
  const amont = http.request({ host: "127.0.0.1", port, method: req.method, path: chemin, headers: { ...req.headers, host: `127.0.0.1:${port}` } }, (rep) => {
    res.writeHead(rep.statusCode, { ...rep.headers, "cross-origin-resource-policy": "same-origin" });
    rep.pipe(res);
    rep.on("error", () => res.destroy());
  });
  // La synchro garde sa réponse ouverte des heures : aucune limite de durée.
  amont.on("error", () => { if (res.headersSent) res.destroy(); else res.writeHead(502).end("serveur en cours de démarrage"); });
  res.on("close", () => amont.destroy());
  req.pipe(amont);
}

function ouvrirPorte(ip, env) {
  const enTetes = enTetesApplication(readFileSync(join(RACINE, "public", "_headers"), "utf8"));
  const portSupabase = Number(new URL(env.API_URL).port);
  const cleApplication = readFileSync(join(DOSSIER, "cle-application.txt"), "utf8");
  const d = join(DOSSIER, "certificat");
  const appareils = new Map();
  const porte = https.createServer({ key: readFileSync(join(d, "serveur.key")), cert: readFileSync(join(d, "serveur.crt")) }, (req, res) => {
    const { vers, chemin } = aiguiller(req.url);
    const qui = req.socket.remoteAddress ?? "?";
    if (!appareils.has(qui)) console.log(`📱 nouvel appareil : ${qui.replace("::ffff:", "")}`);
    appareils.set(qui, Date.now());
    if (vers === "interdit") { res.writeHead(404).end(); return; }
    if (vers === "application") { servirApplication(chemin, res, enTetes); return; }
    if (vers === "supabase" && !cleAcceptee(req.headers, req.url, cleApplication)) { res.writeHead(403).end(); return; }
    relayer(req, res, vers === "powersync" ? 8080 : portSupabase, chemin);
  });
  porte.requestTimeout = 0;
  // La synchro peut aussi passer par une WebSocket.
  porte.on("upgrade", (req, socket, tete) => {
    const { vers, chemin } = aiguiller(req.url);
    if (vers !== "powersync") { socket.destroy(); return; }
    const amont = http.request({ host: "127.0.0.1", port: 8080, path: chemin, headers: { ...req.headers, host: "127.0.0.1:8080" } });
    amont.on("upgrade", (rep, s2, tete2) => {
      const lignes = Object.entries(rep.headers).map(([k, v]) => `${k}: ${v}`).join("\r\n");
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${lignes}\r\n\r\n`);
      if (tete2.length) socket.write(tete2);
      if (tete.length) s2.write(tete);
      s2.pipe(socket).pipe(s2);
      s2.on("error", () => socket.destroy());
      socket.on("error", () => s2.destroy());
    });
    amont.on("response", () => socket.destroy()).on("error", () => socket.destroy());
    amont.end();
  });

  // Page d'installation du certificat : en HTTP, forcément (le téléphone ne
  // fait pas encore confiance à la porte). Ne sert que ce certificat public.
  const aide = http.createServer((req, res) => {
    if (req.url === "/edugest-essai.crt") {
      res.writeHead(200, { "Content-Type": "application/x-x509-ca-cert", "Content-Disposition": "attachment; filename=edugest-essai.crt" });
      res.end(readFileSync(join(d, "autorite.crt")));
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Essai EduGest</title>
<body style="font:18px/1.6 sans-serif;margin:1.5em;max-width:36em"><h1>Essai EduGest</h1>
<p><b>1.</b> <a href="/edugest-essai.crt">Télécharger le certificat de l'essai</a></p>
<p><b>2. Android :</b> Paramètres → chercher « certificat CA » → Installer quand même → choisir <i>edugest-essai.crt</i>.<br>
<b>iPhone :</b> Réglages → Profil téléchargé → Installer, puis Général → Informations → Réglages des certificats → activer « EduGest essai ».</p>
<p><b>3.</b> <a href="https://${ip}/">Ouvrir EduGest (essai)</a></p>
<p>À la fin de l'essai, retirer ce certificat au même endroit. Il expire de toute façon au bout de 30 jours.</p>`);
  });
  const ecouter = (serveur, port) => new Promise((ok, ko) => { serveur.once("error", ko); serveur.listen(port, ip, ok); });
  return Promise.all([ecouter(porte, 443), ecouter(aide, PORT_CERTIFICAT)]);
}

// ── Fermeture ──────────────────────────────────────────────────────────────
// La copie des données ne reste jamais en marche sans surveillance : ni après
// Ctrl+C, ni après un échec, ni si l'on ferme la fenêtre.
let pileLancee = false;
function arreterPile() {
  if (!pileLancee) return;
  pileLancee = false;
  try { const noms = conteneursEssai(); if (noms.length) lancer("docker", ["stop", ...noms], { capturer: true }); } catch { console.error("⚠️  arrêt incomplet : fermer Docker Desktop"); }
}
// Posé AVANT de commencer : la préparation bloque le programme, un Ctrl+C y
// tuerait le lanceur en laissant la base allumée (constaté le 2026-12-14).
process.on("SIGINT", () => {
  console.log("\n⏹  Fermeture de l'essai…");
  arreterPile();
  console.log("   Fermé. Pour rouvrir : --reprendre. Pour tout supprimer : --effacer.");
  process.exit(0);
});
// Fenêtre fermée : Windows ne laisse que quelques secondes. L'arrêt part donc
// dans un programme détaché, qui survit à la fenêtre.
process.on("SIGHUP", () => {
  if (pileLancee) spawn("docker", ["stop", ...nomsEnMarche], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  process.exit(0);
});
let nomsEnMarche = [];

// ── Déroulé ────────────────────────────────────────────────────────────────
async function main() {
  try { lancer("docker", ["info", "--format", "{{.ServerVersion}}"], { capturer: true }); } catch { throw new Error("Docker ne répond pas : ouvrir Docker Desktop, attendre « Engine running », puis relancer"); }

  if (option("--effacer")) {
    const noms = conteneursEssai();
    if (noms.length) lancer("docker", ["rm", "-f", "-v", ...noms], { capturer: true });
    const volumes = lancer("docker", ["volume", "ls", "--format", "{{.Name}}"], { capturer: true }).split(/\r?\n/).filter((v) => v.startsWith("supabase_") && v.endsWith(`_${PROJET}`));
    if (volumes.length) lancer("docker", ["volume", "rm", ...volumes], { capturer: true });
    rmSync(DOSSIER, { recursive: true, force: true });
    console.log(`🧹 Essai effacé : ${noms.length} conteneurs, ${volumes.length} volumes de données, clés et certificat.`);
    console.log("   Retirer aussi le certificat « EduGest essai » de chaque téléphone.");
    return;
  }

  const ip = valeur("--adresse") || adresseWifi(networkInterfaces());
  if (!ip) throw new Error("aucune adresse Wi-Fi trouvée : connecter ce PC au Wi-Fi, ou préciser --adresse <IP>");
  // Préparer repart de zéro : jamais par-dessus un essai en cours.
  const pris = await portsOuverts([ip], [443, PORT_CERTIFICAT]);
  if (pris.length) throw new Error(`l'essai est déjà ouvert dans une autre fenêtre, ou un autre programme occupe ${pris.join(" et ")} : le fermer d'abord`);
  const fiche = join(DOSSIER, "essai.json");

  if (option("--reprendre")) {
    if (!existsSync(fiche)) throw new Error("rien à reprendre : lancer d'abord sans --reprendre");
    const avant = JSON.parse(readFileSync(fiche, "utf8"));
    if (avant.ip !== ip) throw new Error(`l'adresse du PC a changé (${avant.ip} → ${ip}) : relancer sans --reprendre (les saisies de l'essai seront perdues)`);
    pileLancee = true;
    await redemarrer();
  } else {
    preparerDossier();
    preparerCertificat(ip);
    pileLancee = true;
    lancer(process.execPath, ["scripts/remonter-edugest.mjs", "--projet", DOSSIER, "--adresse", `https://${ip}`, ...(option("--fictif") ? ["--sans-donnees"] : [])]);
    writeFileSync(fiche, JSON.stringify({ ip, fictif: option("--fictif"), date: new Date().toISOString() }));
  }
  nomsEnMarche = conteneursEssai();
  const env = await lireCles();
  if (option("--fictif") && !option("--reprendre")) await ecoleFictive(env);

  // Recontrôlé à CHAQUE ouverture : le réglage de Docker a pu changer.
  if (!JSON.parse(readFileSync(fiche, "utf8")).fictif) {
    const ouverts = await portsOuverts(adressesExterieures(networkInterfaces()), [Number(new URL(env.API_URL).port), Number(new URL(env.DB_URL).port), 8080]);
    if (ouverts.length) {
      throw new Error(`essai refusé : joignable depuis d'autres appareils (${ouverts.join(", ")}).\n   ${CONSEIL_PORTS}`);
    }
  }
  await ouvrirPorte(ip, env);
  console.log(`
════════════════════════════════════════════════════════
  ESSAI OUVERT, pour les appareils du même Wi-Fi

  1. Sur chaque téléphone, une seule fois :  http://${ip}:${PORT_CERTIFICAT}
  2. Puis EduGest :                          https://${ip}

  Laisser cette fenêtre ouverte. Ctrl+C pour fermer.
════════════════════════════════════════════════════════`);
}

main().catch((e) => {
  console.error(`\n❌ ${e.message}`);
  arreterPile();
  process.exit(1);
});
