// ════════════════════════════════════════════════════════════════════════
//  EduGest — Accès à Google Drive pour la sauvegarde hors du PC
// ════════════════════════════════════════════════════════════════════════
// Autorisation Google (OAuth, application de bureau, PKCE) menée sans rclone :
// l'identifiant Google PARTAGÉ de rclone est retiré par Google en 2026, il
// faut le sien (docs/sauvegarde-hors-pc.md). Le résultat est un jeton au
// format de rclone, que la tâche GitHub de la nuit renouvelle toute seule.
//
// Aucun secret n'est affiché ici : voir scripts/connecter-drive.mjs.
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";

// rclone ne voit et ne touche que ce qu'il a créé lui-même.
export const PORTEE = "https://www.googleapis.com/auth/drive.file";
const CONSENTEMENT = "https://accounts.google.com/o/oauth2/v2/auth";
const JETON = "https://oauth2.googleapis.com/token";
const A_PROPOS = "https://www.googleapis.com/drive/v3/about?fields=storageQuota";

const enBase64Url = (octets) => Buffer.from(octets).toString("base64url");

/** Identifiant téléchargé depuis la console Google (client_secret_….json). */
export function lireClient(texte) {
  let json;
  try { json = JSON.parse(texte.replace(/^\uFEFF/, "")); } catch { throw new Error("ce fichier n'est pas celui de Google (JSON illisible)"); }
  if (json.web) throw new Error("identifiant de type « Application Web » : en créer un de type « Application de bureau »");
  const { client_id: id, client_secret: secret } = json.installed ?? {};
  if (!id || !secret) throw new Error("ce fichier n'est pas un identifiant OAuth de type « Application de bureau »");
  return { id, secret };
}

/** Demande d'autorisation : l'adresse à ouvrir, et de quoi contrôler le retour. */
export function demande(client, retour) {
  const verifieur = enBase64Url(randomBytes(48));
  const etat = enBase64Url(randomBytes(24));
  const url = new URL(CONSENTEMENT);
  url.search = new URLSearchParams({
    client_id: client.id,
    redirect_uri: retour,
    response_type: "code",
    scope: PORTEE,
    // « offline » + « consent » : sans eux, Google ne donne pas le jeton de
    // renouvellement, et la sauvegarde s'arrêterait au bout d'une heure.
    access_type: "offline",
    prompt: "consent",
    state: etat,
    code_challenge: enBase64Url(createHash("sha256").update(verifieur).digest()),
    code_challenge_method: "S256",
  }).toString();
  return { url: url.href, etat, verifieur };
}

/** Réponse de Google → jeton au format de rclone. Refuse ce qui ne durerait pas. */
export function jetonRclone(reponse, maintenant = Date.now()) {
  if (!reponse.refresh_token) {
    throw new Error("Google n'a pas donné d'accès durable : relancer la commande et accepter de nouveau");
  }
  if (!String(reponse.scope ?? "").split(" ").includes(PORTEE)) {
    throw new Error("l'accès à Drive n'a pas été accordé : relancer, et COCHER la case Google Drive si Google l'affiche");
  }
  // Application restée « en test » : Google coupe l'accès au bout de 7 jours.
  if (reponse.refresh_token_expires_in) {
    const jours = Math.round(reponse.refresh_token_expires_in / 86400);
    throw new Error(`cet accès s'arrêterait dans ${jours} jour(s) : dans la console Google, « Audience » → « Publier l'application », puis relancer`);
  }
  return JSON.stringify({
    access_token: reponse.access_token,
    token_type: reponse.token_type ?? "Bearer",
    refresh_token: reponse.refresh_token,
    expiry: new Date(maintenant + (reponse.expires_in ?? 0) * 1000).toISOString(),
  });
}

/** Attend le retour du navigateur sur 127.0.0.1 (jamais ouvert au réseau). */
export async function ecouterRetour(delaiMs = 10 * 60_000) {
  let resoudre, refuser, etatAttendu;
  const code = new Promise((ok, ko) => { resoudre = ok; refuser = ko; });
  code.catch(() => {}); // traité par l'appelant : pas de rejet « non géré » d'ici là
  const serveur = createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url, "http://127.0.0.1");
    const etatRecu = searchParams.get("state");
    if (pathname !== "/" || !etatAttendu || etatRecu !== etatAttendu) { res.writeHead(404).end(); return; }
    const erreur = searchParams.get("error");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", Connection: "close" });
    res.end(`<meta charset="utf-8"><p style="font:18px sans-serif;margin:3em">${erreur
      ? "Accès refusé. Vous pouvez fermer cette page et relancer la commande."
      : "C'est bon. Vous pouvez fermer cette page et revenir à la fenêtre PowerShell."}</p>`);
    if (erreur) refuser(new Error("accès refusé dans la page de Google"));
    else resoudre(searchParams.get("code"));
  });
  await new Promise((ok, ko) => { serveur.once("error", ko); serveur.listen(0, "127.0.0.1", ok); });
  const minuteur = setTimeout(() => refuser(new Error("aucune réponse de Google au bout de 10 minutes : relancer")), delaiMs);
  return {
    adresse: `http://127.0.0.1:${serveur.address().port}`,
    attendre: (etat) => { etatAttendu = etat; return code; },
    fermer: () => { clearTimeout(minuteur); serveur.close(); serveur.closeAllConnections(); },
  };
}

/** Échange le code contre le jeton. */
export async function echangerCode({ client, code, verifieur, retour }, chercher = fetch) {
  const rep = await chercher(JETON, {
    method: "POST",
    body: new URLSearchParams({
      client_id: client.id, client_secret: client.secret, code,
      code_verifier: verifieur, grant_type: "authorization_code", redirect_uri: retour,
    }),
  });
  const json = await rep.json().catch(() => ({}));
  if (!rep.ok) throw new Error(`Google a refusé l'échange (${json.error ?? rep.status})`);
  return json;
}

/** L'API Drive répond-elle vraiment ? Renvoie la place libre en octets (null = illimitée). */
export async function placeLibre(accessToken, chercher = fetch) {
  const rep = await chercher(A_PROPOS, { headers: { Authorization: `Bearer ${accessToken}` } });
  const json = await rep.json().catch(() => ({}));
  if (!rep.ok) {
    const raisons = JSON.stringify(json.error ?? {});
    if (/accessNotConfigured|SERVICE_DISABLED/.test(raisons)) {
      throw new Error("l'API Google Drive n'est pas activée dans le projet Google : l'activer, attendre 2 minutes, puis relancer");
    }
    throw new Error(`Google Drive ne répond pas (${rep.status})`);
  }
  const { limit, usage } = json.storageQuota ?? {};
  return limit ? Number(limit) - Number(usage ?? 0) : null;
}
