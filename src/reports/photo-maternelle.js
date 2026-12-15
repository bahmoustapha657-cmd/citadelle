// ══════════════════════════════════════════════════════════════
//  Photo des enfants de maternelle sur les documents de la compta
// ══════════════════════════════════════════════════════════════
// Demande du 2026-12-15 : un enfant de maternelle ne se reconnaît pas à son
// nom — souvent il ne le connaît pas lui-même, et plusieurs portent le même.
// Sur les listes imprimées de la comptabilité (alerte mensualités, situation
// des paiements, liste d'un mois, élèves ayant payé, non réinscrits,
// dispenses, liste de classe) et sur le préavis de renvoi, l'enfant de
// maternelle porte donc sa photo d'identité à côté de son nom, et son surnom
// s'il en a un (identite-enfant.js). Les autres élèves restent comme avant :
// c'est une exception de la maternelle.
//
// Sur une liste, les vignettes n'apparaissent que si au moins un enfant de
// maternelle de la liste a sa photo. Alors chaque enfant de maternelle a la
// sienne : sa photo, ou ses initiales s'il n'en a pas encore (ou si elle ne
// se charge pas, hors ligne), pour que les noms restent alignés. Sans aucune
// photo, la liste reste telle qu'avant.

import { getSectionForClasse } from "../constants.js";
import { aUnePhoto, initiales, nettoyerSurnom } from "../identite-enfant.js";
import { photosEnEchecScript } from "./ornements.js";

const echapper = (valeur) => String(valeur ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// La section de la fiche d'abord ; sa classe sinon (fiche sans section).
export const estMaternelle = (eleve = {}) =>
  eleve?.section === "prescolaire" || getSectionForClasse(eleve?.classe) === "prescolaire";

// Une liste a ses vignettes dès qu'un enfant de maternelle y a sa photo.
export const photosMaternelle = (eleves = []) =>
  eleves.some((eleve) => estMaternelle(eleve) && aUnePhoto(eleve));

// Surnom de l'enfant de maternelle, sous son nom : celui auquel il répond.
export const surnomHTML = (eleve = {}) => {
  const surnom = estMaternelle(eleve) ? nettoyerSurnom(eleve.surnom) : "";
  return surnom ? `<br/><span class="surnom">« ${echapper(surnom)} »</span>` : "";
};

// Photo d'identité (4:5), les initiales dessous : elles réapparaissent si la
// photo manque ou ne se charge pas (photosEnEchecScript).
export const vignetteHTML = (eleve = {}, classe = "ph-mat") => `<span class="${classe}"><span>${echapper(initiales(eleve))}</span>${
  aUnePhoto(eleve) ? `<img crossOrigin="anonymous" src="${echapper(String(eleve.photo).trim())}" alt=""/>` : ""}</span>`;

// Cellule « Élève » d'une liste : la vignette devant le nom quand la liste a
// des photos (`photos`, de photosMaternelle) et que l'élève est en maternelle.
export const avecVignette = (eleve, contenu, photos) => (photos && estMaternelle(eleve)
  ? `<div class="eleve-ph">${vignetteHTML(eleve)}<div>${contenu}</div></div>`
  : contenu);

// À ajouter aux styles de chaque liste (sans effet quand rien ne s'en sert).
export const PHOTO_MATERNELLE_CSS = `
  .eleve-ph{display:flex;align-items:center;gap:6px}
  .ph-mat,.ph-preavis{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;
    overflow:hidden;border-radius:2px;background:#e2e8f0;border:1px solid #cbd5e1;break-inside:avoid}
  .ph-mat{width:12mm;height:15mm}
  .ph-mat>span,.ph-preavis>span{font-weight:900;color:#64748b;font-size:12px;letter-spacing:.02em}
  .ph-mat img,.ph-preavis img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .surnom{font-size:9.5px;font-style:italic;color:#334155;font-weight:700}`;

// À placer en fin de page, avant PRINT_TRIGGER.
export const PHOTO_MATERNELLE_SCRIPT = photosEnEchecScript(".ph-mat img,.ph-preavis img");
