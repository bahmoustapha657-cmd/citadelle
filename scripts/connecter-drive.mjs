// ════════════════════════════════════════════════════════════════════════
//  EduGest — Brancher la sauvegarde de la nuit sur Google Drive
// ════════════════════════════════════════════════════════════════════════
// À lancer UNE fois, à la main (docs/sauvegarde-hors-pc.md). Ouvre la page
// d'autorisation de Google, contrôle que l'accès est durable, puis range les
// quatre secrets dans GitHub (environnement « production »). Aucun secret
// n'est affiché ni écrit sur le disque.
//
//   node scripts/connecter-drive.mjs [client_secret_….json]
//        (sans fichier : le plus récent du dossier Téléchargements)
//   … --essai   tout faire, sauf écrire dans GitHub
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  demande, echangerCode, ecouterRetour, jetonRclone, lireClient, placeLibre,
} from "../supabase/acces-drive.mjs";

const RACINE = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const essai = args.includes("--essai");

function fichierClient() {
  const donne = args.find((a) => !a.startsWith("--"));
  if (donne) {
    if (!existsSync(donne)) throw new Error(`fichier introuvable : ${donne}`);
    return donne;
  }
  const dossier = join(homedir(), "Downloads");
  const trouves = (existsSync(dossier) ? readdirSync(dossier) : [])
    .filter((n) => /^client_secret.*\.json$/i.test(n))
    .map((n) => join(dossier, n))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  if (!trouves.length) throw new Error(`aucun fichier client_secret_….json dans ${dossier} : le télécharger depuis la console Google`);
  return trouves[0];
}

async function cleService() {
  const config = join(RACINE, "supabase", "config.local.mjs");
  if (!existsSync(config)) throw new Error("supabase/config.local.mjs absent : lancer la commande depuis C:\\Users\\ADMIN\\citadelle");
  const { serviceRole } = (await import(pathToFileURL(config).href)).default ?? {};
  if (!serviceRole) throw new Error("« serviceRole » absent de supabase/config.local.mjs");
  return serviceRole;
}

function gh(parametres, entree) {
  // Valeur passée par l'entrée standard : jamais dans la ligne de commande.
  const r = spawnSync("gh", parametres, { cwd: RACINE, input: entree, encoding: "utf8" });
  if (r.error) throw new Error("GitHub CLI (gh) introuvable");
  if (r.status !== 0) throw new Error(`gh ${parametres.slice(0, 2).join(" ")} : ${r.stderr.trim()}`);
}

function ouvrirNavigateur(url) {
  // rundll32 : pas de shell, donc les « & » de l'adresse passent tels quels.
  if (process.platform === "win32") {
    spawn("rundll32", ["url.dll,FileProtocolHandler", url], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  }
  console.log(`🌐 Autorisation à donner dans le navigateur. S'il ne s'ouvre pas, coller cette adresse :\n\n${url}\n`);
}

async function connecter() {
  // Tout ce qui peut manquer est contrôlé AVANT de déranger l'utilisateur.
  const chemin = fichierClient();
  const client = lireClient(readFileSync(chemin, "utf8"));
  const service = await cleService();
  if (!essai) gh(["secret", "list", "--env", "production"]);
  console.log(`🔑 Identifiant Google lu : ${chemin}`);

  const retour = await ecouterRetour();
  let reponse;
  try {
    const { url, etat, verifieur } = demande(client, retour.adresse);
    const attente = retour.attendre(etat);
    ouvrirNavigateur(url);
    reponse = await echangerCode({ client, code: await attente, verifieur, retour: retour.adresse });
  } finally {
    retour.fermer();
  }
  const jeton = jetonRclone(reponse);
  const libre = await placeLibre(reponse.access_token);
  console.log(`✅ Google Drive répond, accès durable. Place libre : ${libre === null ? "illimitée" : `${(libre / 1e9).toFixed(1)} Go`}`);

  const secrets = {
    RCLONE_DRIVE_CLIENT_ID: client.id,
    RCLONE_DRIVE_CLIENT_SECRET: client.secret,
    RCLONE_DRIVE_TOKEN: jeton,
    SUPABASE_SERVICE_ROLE: service,
  };
  for (const [nom, contenu] of Object.entries(secrets)) {
    if (!essai) gh(["secret", "set", nom, "--env", "production"], contenu);
    console.log(`   ${essai ? "(essai, non écrit)" : "✅ rangé dans GitHub :"} ${nom}`);
  }
  console.log("\n👉 Première copie : gh workflow run sauvegarde-hors-pc.yml --ref master");
  console.log(`👉 Ranger ${chemin} à côté de la clé privée (il resservira s'il faut refaire l'accès).`);
}

try {
  await connecter();
} catch (e) {
  console.error(`❌ ${e.message}`);
  process.exitCode = 1;
}
