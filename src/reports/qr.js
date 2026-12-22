// Génération de QR codes pour les documents imprimés (bulletins, reçus, fiches
// de paie). Le QR porte les champs clés du document, signés par le serveur : au
// scan, on voit ce que l'école a émis, à comparer avec le papier.
import QRCode from "qrcode";
import { CLES_QR, TYPES_QR, encryptQrPayload, schoolSecret } from "./qr-crypto.js";
import { MOTIFS, demanderSignature } from "./qr-signature.js";
import { tr } from "./print-helpers.js";

// Construit une charge utile compacte « clé:valeur » séparée par « | ».
// Les champs vides sont ignorés. Les clés connues (et le type de document)
// sont réduites à une lettre (cf. CLES_QR) ; le scanner les rétablit.
export function qrPayload(champs = {}) {
  return Object.entries(champs)
    .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== "")
    .map(([k, v]) => {
      const valeur = k === "EduGest" ? (TYPES_QR[v] || v) : v;
      return `${CLES_QR[k] || k}:${String(valeur).replace(/[|\n]/g, " ").trim()}`;
    })
    .join("|");
}

// Renvoie un fragment HTML <img crossOrigin="anonymous"> avec le QR en data URL (ou "" si échec).
// À générer APRÈS window.open (await) pour ne pas casser l'ouverture liée au
// geste utilisateur.
//
// Ce qui décide de la lecture à la caméra, c'est la taille IMPRIMÉE d'un
// module (le petit carré élémentaire) : sous ~0,35 mm, beaucoup de téléphones
// n'y arrivent plus. Elle vaut taille du QR ÷ nombre de modules, d'où :
// - un contenu court (clés d'une lettre, base45 → mode alphanumérique) :
//   49 à 53 modules de côté au lieu de 77 à 85 ;
// - la correction d'erreur M (15 %) plutôt que Q (25 %) : à taille égale,
//   des modules plus gros valent mieux que plus de redondance ;
// - un rendu VECTORIEL (SVG) : bords nets à la résolution de l'imprimante,
//   là où une image PNG agrandie à l'impression floutait chaque module ;
// - `size`, la taille imprimée en px CSS (≈ 3,8 px par mm) : 88 à 104 px
//   (≈ 23 à 27 mm, ≥ 0,4 mm par module) ; 68 px seulement sur le bulletin
//   compact, dont la demi-page coupe tout dépassement (overflow:hidden).
export async function qrImgHtml(payload, { size = 92, alt = "QR de vérification" } = {}) {
  const texte = String(payload || "").trim();
  if (!texte) return "";
  try {
    const svg = await QRCode.toString(texte, {
      type: "svg",
      margin: 2, // zone de silence : en dessous de 2 modules, la détection souffre
      errorCorrectionLevel: "M",
    });
    const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    return `<img crossOrigin="anonymous" src="${src}" width="${size}" height="${size}" alt="${alt}" style="display:block"/>`;
  } catch {
    return "";
  }
}

// Bandeau de la fenêtre d'impression : dit à l'écran, jamais sur le papier,
// pourquoi le QR n'est pas signé et quoi faire. Un parent ou un enseignant n'y
// peut rien : pas de bandeau, la mention sous le QR suffit.
const AVIS = {
  [MOTIFS.HORS_LIGNE]: "reports.qrUnsignedOffline",
  [MOTIFS.INDISPONIBLE]: "reports.qrUnsignedServer",
};
// Rattaché à <body> : une impression groupée n'en garde qu'un.
const PLACER_AVIS = '(function(a){document.querySelector("body>.qr-avis")?a.remove():document.body.appendChild(a)})(document.currentScript.previousElementSibling)';
const bandeauNonSigne = (motif) => (AVIS[motif]
  ? `<style>@media print{.qr-avis{display:none!important}}</style><div class="qr-avis" style="position:fixed;bottom:8px;left:8px;right:8px;z-index:99999;background:#fffbeb;border:1px solid #f59e0b;border-radius:8px;padding:8px 12px;font:12px/1.5 Arial,sans-serif;color:#92400e;text-align:start">${tr(AVIS[motif])}</div><script>${PLACER_AVIS}</script>`
  : "");

// Le QR d'un document imprimé sans signature : les gabarits le disent sur le
// papier (legendeQr) au lieu d'annoncer une vérification.
export const estNonSigne = (qrHtml) => String(qrHtml || "").includes("data-non-signe");
export const legendeQr = (qrHtml) => tr(estNonSigne(qrHtml) ? "reports.qrUnsigned" : "reports.qrVerify");
// Gabarits sans légende sous le QR : la mention suit le numéro du bulletin.
export const mentionNonSigne = (qrHtml) => (estNonSigne(qrHtml) ? `<br/>${legendeQr(qrHtml)}` : "");

// QR d'un document, SIGNÉ par le serveur (qr-signature.js). Sans signature
// possible, l'impression continue avec l'ancien format, que le scanner annonce
// « non garanti ». Dans les deux cas un lecteur QR grand public n'affiche que
// du charabia. Renvoie un fragment <img crossOrigin="anonymous"> (ou "").
export async function qrSecuriseImgHtml(payload, schoolInfo = {}, opts = {}) {
  const { jeton, motif } = await demanderSignature(payload, schoolInfo.code);
  if (jeton) return qrImgHtml(jeton, opts);
  const img = await qrImgHtml(await encryptQrPayload(payload, schoolSecret(schoolInfo)), opts);
  // Signature pas encore en service : rien ne change sur le papier.
  if (!img || motif === MOTIFS.INACTIVE) return img;
  return img.replace("<img ", '<img data-non-signe="1" ') + bandeauNonSigne(motif);
}
