// ════════════════════════════════════════════════════════════════════════
//  EduGest — Essai du serveur d'école : règles de la porte d'entrée
// ════════════════════════════════════════════════════════════════════════
// Pendant l'essai (scripts/essai-serveur-ecole.mjs), une copie des données de
// l'école est servie aux téléphones du Wi-Fi. Toute la pile reste fermée au
// réseau ; SEULE cette porte (HTTPS) est ouverte, et elle ne laisse passer que
// ce dont l'application a besoin.
//
// Tout passe par UNE adresse (application, données, synchro) : Chrome
// n'impose pas son autorisation « réseau local » à une page qui parle à sa
// propre adresse.
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import net from "node:net";

// ── Routage ────────────────────────────────────────────────────────────────
const VERS_SUPABASE = /^\/(auth|rest|storage|functions)\/v1(\/|$)/;
const VERS_POWERSYNC = /^\/powersync(\/|$)/;
// Comptes d'administration, inscription libre (la production passe par la
// fonction « inscription »), accès S3 (identifiants par défaut publics) :
// jamais utiles à l'application, donc jamais ouverts au Wi-Fi.
const INTERDITS = /^\/(auth\/v1\/(admin|signup)|storage\/v1\/s3)(\/|$)/;

/** Où va cette adresse ? { vers: supabase|powersync|interdit|application, chemin } */
export function aiguiller(url) {
  const { pathname, search } = new URL(url, "http://porte");
  // Forme décodée : « /auth/v1/%61dmin » ne contourne pas l'interdiction.
  let clair;
  try { clair = decodeURIComponent(pathname).replace(/\/{2,}/g, "/"); } catch { return { vers: "interdit" }; }
  if (clair.includes("\\") || clair.split("/").includes("..")) return { vers: "interdit" };
  if (INTERDITS.test(clair)) return { vers: "interdit" };
  if (VERS_SUPABASE.test(clair)) return { vers: "supabase", chemin: pathname + search };
  if (VERS_POWERSYNC.test(clair)) return { vers: "powersync", chemin: (pathname.slice("/powersync".length) || "/") + search };
  if (/^\/(auth|rest|storage|functions|realtime|graphql|pg)(\/|$)/.test(clair)) return { vers: "interdit" };
  return { vers: "application", chemin: clair };
}

const roleDuJeton = (jeton) => {
  try { return JSON.parse(Buffer.from(jeton.split(".")[1], "base64url").toString("utf8")).role ?? null; } catch { return null; }
};

/**
 * La porte n'accepte que la clé de l'application et les sessions des comptes.
 * Sans clé, seuls passent les fichiers (une balise <img> n'en envoie pas).
 */
export function cleAcceptee(enTetes, url, cleApplication) {
  const { pathname, searchParams } = new URL(url, "http://porte");
  const cle = enTetes.apikey ?? searchParams.get("apikey");
  if (cle == null ? !pathname.startsWith("/storage/v1/") : cle !== cleApplication) return false;
  const jeton = /^Bearer\s+(.+)$/i.exec(enTetes.authorization ?? "")?.[1];
  return !jeton || jeton === cleApplication || ["authenticated", "anon"].includes(roleDuJeton(jeton));
}

// ── Application ────────────────────────────────────────────────────────────
// Ajouté EN TÊTE de sw.js, servi par la porte seulement. Le service worker
// range tout ce qui vient de sa propre adresse : sans ceci, les données,
// désormais à la même adresse, seraient servies périmées depuis le cache.
export const PREAMBULE_SW = `self.addEventListener("fetch", (e) => {
  if (/^\\/(auth|rest|storage|functions|realtime|powersync)\\//.test(new URL(e.request.url).pathname)) e.stopImmediatePropagation();
});
`;

// Rien d'autre ne distingue l'essai du vrai EduGest : un versement saisi ici
// par erreur ne serait jamais en caisse. Bandeau permanent, sur chaque écran.
const BANDEAU = `<div style="position:fixed;top:0;left:0;right:0;z-index:2147483647;pointer-events:none;background:#b91c1c;color:#fff;font:bold 12px/18px sans-serif;text-align:center">ESSAI : rien de ce qui est saisi ici ne compte</div>`;
export function marquerEssai(html) {
  if (!html.includes("</body>")) throw new Error("index.html sans </body> : bandeau ESSAI impossible");
  return html.replace("</body>", `${BANDEAU}</body>`).replace(/<title>/, "<title>ESSAI ");
}

/** En-têtes du site lus dans public/_headers (bloc « /* »), moins HSTS. */
export function enTetesApplication(texte) {
  const enTetes = {};
  let dansBloc = false;
  for (const ligne of texte.split(/\r?\n/)) {
    if (/^\S/.test(ligne)) dansBloc = ligne.trim() === "/*";
    else if (dansBloc) {
      const m = /^\s+([A-Za-z-]+):\s*(.+)$/.exec(ligne);
      if (m && m[1] !== "Strict-Transport-Security") enTetes[m[1]] = m[2].trim();
    }
  }
  return enTetes;
}

// ── Adresse du PC sur le Wi-Fi ─────────────────────────────────────────────
const privee = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);

/** Adresse du Wi-Fi d'abord ; ni 4G, ni Docker, ni machine virtuelle. */
export function adresseWifi(interfaces) {
  const candidates = Object.entries(interfaces)
    .flatMap(([nom, liste]) => (liste ?? []).filter((a) => a.family === "IPv4" && !a.internal && privee(a.address)).map((a) => ({ nom, ip: a.address })))
    .filter(({ nom, ip }) => !/cellular|cellulaire|vethernet|wsl|docker|virtual|vmware|bluetooth/i.test(nom) && !ip.startsWith("192.168.56."));
  const rang = ({ nom }) => (/wi-?fi|wlan|sans fil/i.test(nom) ? 0 : 1);
  return candidates.sort((a, b) => rang(a) - rang(b))[0]?.ip ?? null;
}

/** Toutes les adresses de ce PC joignables par d'autres appareils. */
export const adressesExterieures = (interfaces) => Object.values(interfaces).flat()
  .filter((a) => a && a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254."))
  .map((a) => a.address);

/** Ports de la pile ouverts au-delà du PC lui-même (il ne doit y en avoir aucun). */
export async function portsOuverts(adresses, ports, delaiMs = 1500) {
  const essayer = (hote, port) => new Promise((ok) => {
    const s = net.connect({ host: hote, port });
    const finir = (ouvert) => { s.destroy(); ok(ouvert ? `${hote}:${port}` : null); };
    s.setTimeout(delaiMs, () => finir(false));
    s.once("connect", () => finir(true)).once("error", () => finir(false));
  });
  return (await Promise.all(adresses.flatMap((h) => ports.map((p) => essayer(h, p))))).filter(Boolean);
}

export const CONSEIL_PORTS = `Docker ouvre la base au réseau Wi-Fi, avec un mot de passe connu de tous.
   Dans Docker Desktop : roue dentée (Settings) → Resources → Network →
   « Port binding behavior » → « Localhost only » → Apply, puis relancer.`;

// ── Clés propres à l'essai ─────────────────────────────────────────────────
// Celles de la pile de développement de Supabase sont publiques : avec elles,
// n'importe qui sur le Wi-Fi se fabriquerait un accès total.
export function clesNeuves() {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return {
    jwtSecret: randomBytes(32).toString("hex"),
    signature: { ...privateKey.export({ format: "jwk" }), kid: randomUUID(), use: "sig", key_ops: ["sign", "verify"], alg: "ES256", ext: true },
    publishable: `sb_publishable_${randomBytes(16).toString("hex")}`,
    secret: `sb_secret_${randomBytes(16).toString("hex")}`,
  };
}

/** Configuration de la pile de l'essai : celle du dépôt, un autre nom, nos clés. */
export function configEssai(configDepot, cles, projet) {
  if (/^\s*\[auth\]/m.test(configDepot)) throw new Error("supabase/config.toml a désormais une section [auth] : adapter configEssai");
  const texte = configDepot.replace(/^project_id\s*=.*$/m, `project_id = "${projet}"`);
  if (!texte.includes(`"${projet}"`)) throw new Error("project_id introuvable dans supabase/config.toml");
  return `${texte.trimEnd()}

[auth]
jwt_secret = "${cles.jwtSecret}"
signing_keys_path = "./signing_keys.json"
publishable_key = "${cles.publishable}"
secret_key = "${cles.secret}"
`;
}
