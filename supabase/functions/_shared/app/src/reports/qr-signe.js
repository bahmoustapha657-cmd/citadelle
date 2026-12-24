// GÉNÉRÉ par scripts/partager-edge.mjs depuis src/reports/qr-signe.js — ne pas modifier ici.
// ── QR SIGNÉ des documents (jeton EQR3) ─────────────────────────────────────
// Le serveur signe le contenu du QR (fonction Edge signer-documents) ; ce
// module sait le ranger, le lire et VÉRIFIER la signature. Il ne sait pas
// signer : la clé qui signe n'existe que sur le serveur, l'application ne
// porte que la clé publique (qr-cles-publiques.js).
//
// Partagé avec la fonction Edge (npm run partager:edge) : ce que le serveur
// signe est rangé et relu par le même code.
//
// Jeton : "EQR3." + base45( signature 64 o | contenu rangé puis masqué ).
// - Signature ECDSA P-256 / SHA-256, reconnue par tous les navigateurs visés
//   (Ed25519 manque aux anciens Chrome).
// - Elle porte aussi sur le CODE DE L'ÉCOLE, qui n'est pas dans le jeton : le
//   document d'une école ne passe pas pour celui d'une autre.
// - Contenu masqué (AES-CTR) : un lecteur QR ordinaire n'affiche pas le nom
//   de l'élève. Le vecteur vient de la signature, unique : rien à transporter.
//
// Une signature pèse 64 octets : sans rangement compact, le QR dépasserait la
// version 9 (53 modules) et beaucoup de téléphones ne le liraient plus une
// fois imprimé (cf. qr.js).
import { b45Decode, b45Encode, deriveKey } from "./qr-crypto.js";

export const PREFIXE_SIGNE = "EQR3.";
export const TAILLE_SIGNATURE = 64;
const DOMAINE = "EduGest-document-v3";
export const ALGO_CLE = { name: "ECDSA", namedCurve: "P-256" };
export const ALGO_SIGNATURE = { name: "ECDSA", hash: "SHA-256" };

const enc = new TextEncoder();
const JOUR_MS = 86400000;

// ── Rangement compact, SANS PERTE ───────────────────────────────────────────
// Entrée : le texte de qrPayload (« T:B|E:… »), clés d'UNE lettre. Chaque
// champ = 1 octet (lettre + forme) puis sa valeur. Une valeur ne prend une
// forme courte que si elle se relit À L'IDENTIQUE ; sinon elle reste en texte.
//
// Ne jamais modifier une forme, ni l'ordre de EXPRESSIONS : les documents
// imprimés en dépendent (ajouter à la fin est permis).
const TEXTE = 0, ANNEE = 1, DATE = 2, MONTANT = 3, MOYENNE = 4, MOIS = 5;

// i18n-ignore : les mois tels qu'ils sont enregistrés (constants.js)
const LISTE_MOIS = ["Sep", "Oct", "Nov", "Déc", "Jan", "Fév", "Mar", "Avr", "Mai", "Jun", "Jul", "Aoû"];

// Expressions fréquentes → un caractère de contrôle (jamais présent dans une
// valeur : nettoyer() les retire).
const EXPRESSIONS = [
  // i18n-ignore : morceaux de noms de classe, à remettre à l'identique
  ["\u0001", "ème Année"], ["\u0002", "ère Année"], ["\u0003", "Terminale"],
  ["\u0004", "Petite Section"], ["\u0005", "Moyenne Section"], ["\u0006", "Grande Section"],
  ["\u0007", "Mamadou"], ["\u0008", "Trimestre"], ["\u000B", "Semestre"],
  ["\u000C", "Année"], // i18n-ignore
];
const REF_MATRICULE = "\u000E"; // « même texte que le champ Matricule »
const REF_ANNEE = "\u000F"; // « (2025-2026) » : suivi d'un caractère, l'année − 2000

// Caractères de contrôle et séparateurs : jamais dans une valeur.
// eslint-disable-next-line no-control-regex
const INTERDITS = /[\u0000-\u001F\u007F|]/g;
const nettoyer = (v) => v.replace(INTERDITS, " ").trim();

const varint = (n) => {
  const out = [];
  let r = n;
  while (r > 127) { out.push((r % 128) + 128); r = Math.floor(r / 128); }
  return [...out, r];
};

const jours = (an, mois, jour) => Math.round((Date.UTC(an, mois - 1, jour) - Date.UTC(1900, 0, 1)) / JOUR_MS);
const deux = (n) => String(n).padStart(2, "0");
const dateDepuis1900 = (n) => {
  const d = new Date(Date.UTC(1900, 0, 1) + n * JOUR_MS);
  return `${deux(d.getUTCDate())}/${deux(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
};

// Mois payés : mois de départ + un bit par mois, dans l'ordre de l'année.
const moisDepuis = (depart, bits) =>
  LISTE_MOIS.map((_, i) => LISTE_MOIS[(depart + i) % 12]).filter((_, i) => bits & (1 << i)).join(",");
const moisVers = (v) => {
  const liste = v.split(",").map((m) => LISTE_MOIS.indexOf(m));
  if (liste.includes(-1)) return null;
  const bits = liste.reduce((b, m) => b | (1 << ((m - liste[0] + 12) % 12)), 0);
  return [liste[0], bits];
};

const abreger = (v, matricule) => {
  let s = v;
  if (matricule) s = s.replaceAll(matricule, REF_MATRICULE);
  s = s.replace(/\((20\d\d)-(20\d\d)\)/g, (tout, a, b) => (Number(b) === Number(a) + 1
    ? REF_ANNEE + String.fromCharCode(32 + (Number(a) - 2000)) : tout));
  for (const [code, mot] of EXPRESSIONS) s = s.replaceAll(mot, code);
  return s;
};
const developper = (s, matricule) => {
  let v = s;
  for (const [code, mot] of EXPRESSIONS) v = v.replaceAll(code, mot);
  v = v.replace(new RegExp(`${REF_ANNEE}([\\s\\S])`, "g"), (_, c) => {
    const a = 2000 + c.charCodeAt(0) - 32;
    return `(${a}-${a + 1})`;
  });
  return v.replaceAll(REF_MATRICULE, () => matricule || "");
};

// Valeur → [forme, octets].
function rangerValeur(v, matricule) {
  let m = /^(\d{4})-(\d{4})$/.exec(v);
  if (m && Number(m[2]) === Number(m[1]) + 1 && m[1] >= "2000" && m[1] <= "2255") return [ANNEE, [Number(m[1]) - 2000]];
  m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);
  if (m) {
    const n = jours(Number(m[3]), Number(m[2]), Number(m[1]));
    if (n >= 0 && n <= 0xffff && dateDepuis1900(n) === v) return [DATE, [n >> 8, n & 0xff]];
  }
  m = /^(0|[1-9]\d{0,14}) GNF$/.exec(v);
  if (m) return [MONTANT, varint(Number(m[1]))];
  m = /^(0|[1-9]\d{0,2})\.(\d\d)\/([1-9]\d{0,2})$/.exec(v);
  if (m) {
    const n = Number(m[1]) * 100 + Number(m[2]);
    if (n <= 0xffff && Number(m[3]) <= 255) return [MOYENNE, [n >> 8, n & 0xff, Number(m[3])]];
  }
  const mois = moisVers(v);
  if (mois && moisDepuis(...mois) === v) return [MOIS, [(mois[0] << 4) | (mois[1] >> 8), mois[1] & 0xff]];
  const court = abreger(v, matricule);
  const octets = enc.encode(developper(court, matricule) === v ? court : v);
  return [TEXTE, [...varint(octets.length), ...octets]];
}

// Texte de qrPayload → champs [[lettre, valeur]], ou null si ce n'en est pas un.
export function lireTexteQr(texte) {
  const champs = String(texte ?? "").split("|").map((paire) => /^([A-Z]):([\s\S]*)$/.exec(paire));
  if (!champs.length || champs.includes(null)) return null;
  const vus = new Set(champs.map((c) => c[1]));
  if (vus.size !== champs.length) return null;
  return champs.map((c) => [c[1], nettoyer(c[2])]).filter(([, v]) => v);
}

// Le texte tel qu'il se relira une fois signé (null si le contenu est refusé).
export const normaliserTexte = (texte) => lireTexteQr(texte)?.map(([k, v]) => `${k}:${v}`).join("|") || null;

const JOUR_ZERO = Date.UTC(2020, 0, 1);

// Range le texte et la date d'émission. `emisLe` : Date (horloge du serveur).
export function rangerContenu(texte, emisLe) {
  const champs = lireTexteQr(texte);
  if (!champs?.length) throw new Error("QR_CONTENU_INVALIDE");
  const jour = Math.floor((emisLe.getTime() - JOUR_ZERO) / JOUR_MS);
  if (!(jour >= 0 && jour <= 0xffff)) throw new Error("QR_DATE_INVALIDE");
  const matricule = champs.find(([k]) => k === "I")?.[1] || "";
  const out = [jour >> 8, jour & 0xff];
  for (const [cle, valeur] of champs) {
    // Le matricule lui-même ne peut pas se citer.
    const [forme, octets] = rangerValeur(valeur, cle === "I" ? "" : matricule);
    out.push(((cle.charCodeAt(0) - 65) << 3) | forme, ...octets);
  }
  return Uint8Array.from(out);
}

// Inverse de rangerContenu → { texte, emisLe: "AAAA-MM-JJ" }. Lève une erreur
// sur un contenu mal formé.
export function lireContenu(octets) {
  let i = 0;
  const lire = () => {
    if (i >= octets.length) throw new Error("QR_CONTENU_TRONQUE");
    return octets[i++];
  };
  const lireVarint = () => {
    let n = 0, poids = 1, o;
    do { o = lire(); n += (o & 127) * poids; poids *= 128; } while (o > 127);
    return n;
  };
  const jour = lire() * 256 + lire();
  const bruts = [];
  while (i < octets.length) {
    const tete = lire();
    const cle = String.fromCharCode(65 + (tete >> 3));
    const forme = tete & 7;
    let valeur;
    if (forme === ANNEE) { const a = 2000 + lire(); valeur = `${a}-${a + 1}`; }
    else if (forme === DATE) valeur = dateDepuis1900(lire() * 256 + lire());
    else if (forme === MONTANT) valeur = `${lireVarint()} GNF`;
    else if (forme === MOYENNE) { const n = lire() * 256 + lire(); valeur = `${Math.floor(n / 100)}.${deux(n % 100)}/${lire()}`; }
    else if (forme === MOIS) { const a = lire(); valeur = moisDepuis(a >> 4, ((a & 15) << 8) | lire()); }
    else if (forme === TEXTE) {
      const n = lireVarint();
      if (i + n > octets.length) throw new Error("QR_CONTENU_TRONQUE");
      valeur = new TextDecoder("utf-8", { fatal: true }).decode(octets.slice(i, i + n));
      i += n;
    } else throw new Error("QR_FORME_INCONNUE");
    bruts.push([cle, forme, valeur]);
  }
  const matricule = bruts.find(([k]) => k === "I")?.[2] || "";
  return {
    texte: bruts.map(([k, forme, v]) => `${k}:${forme === TEXTE ? developper(v, k === "I" ? "" : matricule) : v}`).join("|"),
    emisLe: new Date(JOUR_ZERO + jour * JOUR_MS).toISOString().slice(0, 10),
  };
}

// ── Signature ───────────────────────────────────────────────────────────────

// Ce qui est signé : l'usage, l'école, puis le contenu rangé.
export function messageASigner(codeEcole, contenu) {
  const tete = enc.encode(`${DOMAINE}\n${codeEcole}\n`);
  const message = new Uint8Array(tete.length + contenu.length);
  message.set(tete);
  message.set(contenu, tete.length);
  return message;
}

// Masque ou démasque (opération symétrique).
async function masquer(octets, codeEcole, signature) {
  const cle = await deriveKey(codeEcole, "AES-CTR");
  return new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-CTR", counter: signature.slice(0, 16), length: 64 }, cle, octets,
  ));
}

export async function assemblerJeton(signature, contenu, codeEcole) {
  if (signature.length !== TAILLE_SIGNATURE) throw new Error("QR_SIGNATURE_INVALIDE");
  const masque = await masquer(contenu, codeEcole, signature);
  const tout = new Uint8Array(signature.length + masque.length);
  tout.set(signature);
  tout.set(masque, signature.length);
  return PREFIXE_SIGNE + b45Encode(tout);
}

// Retrouve une signature dans le registre (documents_signes.empreinte).
export const empreinteSignature = (signature) =>
  [...signature.slice(0, 16)].map((o) => o.toString(16).padStart(2, "0")).join("");

export const estJetonSigne = (jeton) => typeof jeton === "string" && jeton.startsWith(PREFIXE_SIGNE);

// Vérifie un jeton signé pour CETTE école → { texte, emisLe, empreinte }, ou
// null : contenu modifié, autre école, signature faite avec une autre clé.
// `clesPubliques` : clés au format JWK (celle en service, et les précédentes
// pour les documents déjà imprimés).
export async function ouvrirJetonSigne(jeton, codeEcole, clesPubliques) {
  if (!estJetonSigne(jeton) || !codeEcole) return null;
  let octets;
  try { octets = b45Decode(jeton.slice(PREFIXE_SIGNE.length)); } catch { return null; }
  if (octets.length <= TAILLE_SIGNATURE) return null;
  const signature = octets.slice(0, TAILLE_SIGNATURE);
  const contenu = await masquer(octets.slice(TAILLE_SIGNATURE), codeEcole, signature);
  const message = messageASigner(codeEcole, contenu);
  for (const jwk of clesPubliques) {
    try {
      const cle = await crypto.subtle.importKey("jwk", jwk, ALGO_CLE, false, ["verify"]);
      if (await crypto.subtle.verify(ALGO_SIGNATURE, cle, signature, message)) {
        return { ...lireContenu(contenu), empreinte: empreinteSignature(signature) };
      }
    } catch { /* clé inutilisable ici ou contenu illisible : non vérifié */ }
  }
  return null;
}
