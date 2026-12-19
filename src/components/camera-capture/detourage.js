// Détourage de la photo d'élève : MediaPipe Selfie Segmenter (licence
// Apache-2.0, modèle compris) sépare l'enfant du décor pour en changer le
// fond (fond-photo.js).
//
// Même organisation que face-detector.js : chargé À LA DEMANDE (import
// dynamique depuis CameraCapture, au premier fond choisi), même WebAssembly
// auto-hébergé — ni CDN ni domaine tiers, aucune photo ne quitte l'appareil,
// et le détourage marche hors ligne une fois l'app en cache.
import { FilesetResolver, ImageSegmenter } from "@mediapipe/tasks-vision";
import chargeur from "@mediapipe/tasks-vision/vision_wasm_internal.js?url";
import binaire from "@mediapipe/tasks-vision/vision_wasm_internal.wasm?url";
// Source : storage.googleapis.com/mediapipe-models/image_segmenter/
// selfie_segmenter/float16/latest/selfie_segmenter.tflite (244 Ko)
import modele from "../../assets/models/selfie_segmenter.tflite?url";
import { fusionnerVues, nettoyerBords, niveauxContour, zoneTete } from "./contour-photo";
import { composerFond, fenetreContour, hexVersRgb, redimensionnerMasque } from "./fond-photo";
import { libererCanvas } from "./photo-capture";
import { QUALITE_JPEG } from "./photo-framing";
import { trouverVisage } from "./recherche-visage";

let chargement = null;

async function creerDetoureur() {
  // Sans SIMD WebAssembly (Safari < 16.4, vieux Android) : pas de détourage,
  // la photo garde son fond d'origine.
  if (!(await FilesetResolver.isSimdSupported())) {
    throw new Error("WebAssembly SIMD non pris en charge : détourage indisponible");
  }
  return ImageSegmenter.createFromOptions({ wasmLoaderPath: chargeur, wasmBinaryPath: binaire }, {
    baseOptions: { modelAssetPath: modele, delegate: "CPU" },
    runningMode: "IMAGE",
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  });
}

// Un seul détoureur pour la session ; un échec n'est pas mémorisé.
function chargerDetoureur() {
  if (!chargement) {
    chargement = creerDetoureur().catch((e) => {
      chargement = null;
      throw e;
    });
  }
  return chargement;
}

function chargerImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image illisible"));
    img.src = url;
  });
}

// Le modèle travaille en 256 × 256 : autant lui donner l'image à cette
// taille, réduite avec soin par le canvas.
const COTE_MODELE = 256;

// Masque « personne » (confiance 0 → 1) d'une partie `zone` de l'image,
// éventuellement vue en miroir (le masque est remis à l'endroit).
function masqueVue(detoureur, image, zone, miroir = false) {
  const vue = document.createElement("canvas");
  vue.width = COTE_MODELE;
  vue.height = COTE_MODELE;
  const ctx = vue.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  if (miroir) {
    ctx.translate(COTE_MODELE, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(image, zone.x, zone.y, zone.w, zone.h, 0, 0, COTE_MODELE, COTE_MODELE);
  const resultat = detoureur.segment(vue);
  try {
    // Le modèle n'a qu'une sortie (sigmoïde) : selon la version, MediaPipe
    // rend un masque « personne » seul, ou [fond, personne]. Le dernier est
    // toujours celui de la personne.
    const masques = resultat.confidenceMasks || [];
    const personne = masques[masques.length - 1];
    if (!personne) throw new Error("Détourage sans résultat");
    const masque = Float32Array.from(personne.getAsFloat32Array());
    const { width: largeur, height: hauteur } = personne;
    if (miroir) for (let y = 0; y < hauteur; y++) masque.subarray(y * largeur, (y + 1) * largeur).reverse();
    return { masque, largeur, hauteur, zone };
  } finally {
    resultat.close?.();
    libererCanvas(vue);
  }
}

// Laisse l'écran se rafraîchir (« détourage… ») entre deux longs calculs.
const respirer = () => new Promise((resolve) => { setTimeout(resolve, 0); });

// Enfant séparé du décor, pour une image déjà dessinée dans un canvas (photo
// prise, ou photo enregistrée à retoucher). → { niveaux, propre }
// - niveaux : le masque, à la taille de l'image (contour-photo.js) ;
// - propre : copie de l'image dont les bords de l'enfant n'ont plus la
//   teinte de l'ancien décor. C'est elle qui se pose sur le nouveau fond.
// Le modèle regarde la photo entière, puis la tête de près, à l'endroit et
// en miroir : c'est là que se jouent les oreilles et les cheveux.
export async function detourer(image) {
  const detoureur = await chargerDetoureur();
  // Sans visage trouvé (ou détecteur indisponible), la photo entière suffit.
  const visage = await trouverVisage(image).catch(() => null);
  const { width: largeur, height: hauteur } = image;
  // Canvas rendu à la mémoire pendant le chargement du modèle (retouche
  // fermée, photo tournée) : rien à détourer.
  if (!largeur || !hauteur) throw new Error("Image vide");
  const entiere = masqueVue(detoureur, image, { x: 0, y: 0, w: largeur, h: hauteur });
  let tete = null;
  if (visage) {
    const zone = zoneTete(visage, largeur, hauteur);
    tete = masqueVue(detoureur, image, zone);
    const miroir = masqueVue(detoureur, image, zone, true).masque;
    for (let i = 0; i < miroir.length; i++) tete.masque[i] = (tete.masque[i] + miroir[i]) / 2;
  }
  const donnees = image.getContext("2d").getImageData(0, 0, largeur, hauteur);
  await respirer();
  const brut = fusionnerVues(
    redimensionnerMasque(entiere.masque, entiere.largeur, entiere.hauteur, largeur, hauteur), tete, largeur, hauteur);
  const niveaux = niveauxContour(brut, donnees.data, largeur, hauteur, visage);
  await respirer();
  nettoyerBords(donnees.data, niveaux, largeur, hauteur);
  const propre = document.createElement("canvas");
  propre.width = largeur;
  propre.height = hauteur;
  propre.getContext("2d").putImageData(donnees, 0, 0);
  return { niveaux, propre };
}

// Photo (data URL) → { niveaux, propre }. Calculé une fois par photo ;
// changer de couleur ou de réglage de contour ne refait que la fusion.
export async function detourerPhoto(dataUrl) {
  const [, img] = await Promise.all([chargerDetoureur(), chargerImage(dataUrl)]);
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  canvas.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0);
  try {
    return await detourer(canvas);
  } finally {
    libererCanvas(canvas);
  }
}

// Photo détourée + couleur + réglage « Contour » → nouvelle photo JPEG.
export function appliquerFond({ niveaux, propre }, couleur, reglage = 0) {
  const sortie = document.createElement("canvas");
  sortie.width = propre.width;
  sortie.height = propre.height;
  const ctx = sortie.getContext("2d");
  ctx.drawImage(propre, 0, 0);
  const image = ctx.getImageData(0, 0, sortie.width, sortie.height);
  composerFond(image.data, niveaux, hexVersRgb(couleur), fenetreContour(reglage));
  ctx.putImageData(image, 0, 0);
  const dataUrl = sortie.toDataURL("image/jpeg", QUALITE_JPEG);
  libererCanvas(sortie);
  return dataUrl;
}
