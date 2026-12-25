// ══════════════════════════════════════════════════════════════
//  Qui signe quoi — matrice des signatures des documents imprimés
// ══════════════════════════════════════════════════════════════
// Chaque document demandait son signataire en dur : « comptable » pour les
// reçus, « direction » pour le livret… Une école ne pouvait ni confier ses
// bulletins au Censeur, ni faire signer un poste qu'elle avait créé — ce
// poste et son responsable n'apparaissaient sur aucun papier, alors que
// Comptes & Postes promettait l'inverse.
//
// La matrice vit dans ecoles.extra.signatures (réglée dans Comptes & Postes) :
//   { [typeDocument]: { principal: <poste>, visa: <poste> | null } }
// <poste> est la clé d'un poste de l'école, ou SECTION : « le chef de la
// section de l'élève » (Direction primaire / Bureau collège), repli direction.
//
// Seules les lignes qui s'écartent des valeurs d'origine sont stockées : sans
// réglage, chaque document imprime EXACTEMENT ce qu'il imprimait avant la
// matrice (titres compris).
import { getRoleLabelForSchool } from "../constants.js";
import { getDefaultPoste } from "../../shared/postes-config.js";
import { tr } from "./print-helpers.js";
import { normaliserDecalageCachet, normaliserTailleCachet, partDessusCachet, signataireSession } from "./signataire-session.js";

export const SECTION = "section";

// Catalogue des documents signés, dans l'ordre de la matrice.
//  - `section` : le document concerne un élève ou une classe, le choix
//    « chef de la section » y a donc un sens ;
//  - `defaut` : signataires d'origine ;
//  - `titres` : ce que chaque bloc imprimait avant la matrice. Ils ne valent
//    que pour le poste d'origine de l'emplacement : un reçu confié à la
//    Direction ne peut pas continuer à s'intituler « Comptable ».
export const DOCUMENTS_SIGNES = [
  { id: "recu", label: "Reçu de paiement", groupe: "Comptabilité", section: true,
    defaut: { principal: "comptable", visa: null },
    titres: { principal: () => tr("reports.accountant") } },
  { id: "etatSalaires", label: "États de salaires", groupe: "Comptabilité", section: false,
    defaut: { principal: "comptable", visa: "direction" },
    titres: { principal: () => "Le Comptable", visa: () => "Le Directeur" } },
  // Argent de la caisse remis à la banque ou à la Fondation : le comptable
  // qui verse, la Direction qui vise — comme les états de salaires.
  { id: "versements", label: "Situation des versements", groupe: "Comptabilité", section: false,
    defaut: { principal: "comptable", visa: "direction" },
    titres: { principal: () => "Le Comptable", visa: () => "Le Directeur" } },
  // Bon (avance sur salaire) remis à un agent : le comptable qui paie, la
  // Direction qui vise ; le bénéficiaire signe en plus sur la fiche.
  { id: "bon", label: "Fiche de bon", groupe: "Comptabilité", section: false,
    defaut: { principal: "comptable", visa: "direction" },
    titres: { principal: () => "Le Comptable", visa: () => "Le Directeur" } },
  // Salaire remis à un agent : mêmes signataires que son bon, et l'agent signe
  // en plus sur l'acte.
  { id: "acteSalaire", label: "Acte de paiement de salaire", groupe: "Comptabilité", section: false,
    defaut: { principal: "comptable", visa: "direction" },
    titres: { principal: () => "Le Comptable", visa: () => "Le Directeur" } },
  // Préavis de renvoi pour impayés remis à la famille : le comptable qui
  // constate la dette, la Direction qui décide du renvoi.
  { id: "preavis", label: "Préavis de renvoi", groupe: "Comptabilité", section: true,
    defaut: { principal: "comptable", visa: "direction" },
    titres: { principal: () => "Le Comptable", visa: () => "Le Directeur" } },
  { id: "depenses", label: "État des dépenses", groupe: "Comptabilité", section: false,
    defaut: { principal: "comptable", visa: "direction" },
    titres: { principal: () => "Le Comptable", visa: () => "Le Directeur" } },
  { id: "bulletin", label: "Bulletin", groupe: "Pédagogie", section: true,
    defaut: { principal: SECTION, visa: null },
    titres: { principal: () => tr("reports.director") } },
  { id: "ficheCompositions", label: "Fiche de compositions", groupe: "Pédagogie", section: true,
    defaut: { principal: SECTION, visa: null },
    titres: { principal: () => tr("reports.director") } },
  { id: "livret", label: "Livret scolaire", groupe: "Pédagogie", section: true,
    defaut: { principal: "direction", visa: null },
    titres: { principal: () => tr("reports.livret.directorSignature") } },
  { id: "attestation", label: "Attestation / Certificat de niveau", groupe: "Scolarité", section: true,
    defaut: { principal: SECTION, visa: null },
    titres: { principal: () => tr("reports.director") } },
  { id: "ordreMutation", label: "Ordre de mutation", groupe: "Scolarité", section: true,
    defaut: { principal: "direction", visa: null },
    titres: { principal: () => tr("reports.ordreMutation.originDirector") } },
  { id: "radiation", label: "Certificat de radiation", groupe: "Scolarité", section: true,
    defaut: { principal: "direction", visa: null },
    titres: { principal: () => tr("reports.livret.directorSignature") } },
  { id: "rapportAnnuel", label: "Rapport annuel", groupe: "Direction", section: false,
    defaut: { principal: "direction", visa: null },
    titres: { principal: () => "Directeur Général" } },
];

const DOCUMENT = Object.fromEntries(DOCUMENTS_SIGNES.map((d) => [d.id, d]));

// Poste qui signe les documents D'UNE SECTION. Le préscolaire relève de la
// direction primaire, le lycée du bureau collège — mêmes regroupements que
// les modules de menu.
const POSTE_SECTION = {
  prescolaire: "primaire", maternelle: "primaire", primaire: "primaire",
  college: "college", lycee: "college", secondaire: "college",
};

// ── Ce que l'école a saisi dans Comptes & Postes ────────────────
// Prénom + nom du responsable d'un poste, dénormalisé dans
// ecoles.extra.responsables. Absent : le bloc sort avec le titre seul.
export const responsableNom = (schoolInfo = {}, cle) =>
  String(schoolInfo?.responsables?.[cle] || "").trim();

// Nom imprimé pour un poste : celui du compte qui imprime, s'il occupe ce poste
// et s'est donné un nom (poste à plusieurs comptes) ; sinon le responsable.
// `signataire` : { cle, nom } (voir signataire-session.js).
const nomPourPoste = (schoolInfo, cle, signataire) =>
  (signataire?.cle === cle && signataire.nom) || responsableNom(schoolInfo, cle);

// Images personnelles apposées pour un poste — le cachet (tampon) et la
// signature déposée à part, chacun avec la taille et la position réglées par
// son titulaire : seulement celles du compte qui imprime, s'il occupe ce
// poste. Un autre compte — même la Direction, même un second comptable —
// imprime le bloc sans image, à signer à la main (taille 1, centré).
function imagesPourPoste(cle, signataire) {
  const moi = signataire?.cle === cle;
  const cachet = (moi && signataire.cachet) || "";
  const signature = (moi && signataire.signature) || "";
  return {
    cachet,
    cachetTaille: cachet ? normaliserTailleCachet(signataire.taille) : 1,
    cachetDecalage: normaliserDecalageCachet(cachet ? signataire.decalage : null),
    signature,
    signatureTaille: signature ? normaliserTailleCachet(signataire.signatureTaille) : 1,
    signatureDecalage: normaliserDecalageCachet(signature ? signataire.signatureDecalage : null),
  };
}

// Nom que l'école a DONNÉ au poste (ecoles.extra.libellesPostes, recopié par
// sauverPoste et par la matrice). Les libellés d'origine des postes système
// nomment des BUREAUX (« Comptabilite », « Bureau College »), pas des
// personnes : tant que l'école ne les a pas renommés, ils ne remplacent pas le
// titre habituel du document. Un poste créé par l'école, lui, n'a que son nom.
export const libelleChoisiParEcole = (schoolInfo = {}, cle) => {
  const label = String(schoolInfo?.libellesPostes?.[cle] || "").trim();
  if (!label) return "";
  return label === getDefaultPoste(cle)?.label ? "" : label;
};

// Titre imprimable d'un poste système confié à un autre document que le sien
// et jamais renommé : le nom du bureau, accentué et traduit (neutre en genre,
// là où « Le Directeur » ne l'est pas).
const titrePosteSysteme = (cle) => (getDefaultPoste(cle) ? tr(`reports.posteTitles.${cle}`) : "");

// Libellé personnalisé dans l'ancien réglage des rôles (role_settings, écoles
// venues de Firebase) — seulement s'il diffère du libellé d'origine.
const libelleRolePersonnalise = (schoolInfo, cle) => {
  const label = getRoleLabelForSchool(cle, schoolInfo);
  return label && label !== getDefaultPoste(cle)?.label ? label : "";
};

// Un poste encore existant : système (indélébile) ou présent dans les
// libellés recopiés. Un poste supprimé depuis le réglage retombe sur le
// signataire d'origine plutôt que d'imprimer un fantôme.
const posteConnu = (schoolInfo, cle) =>
  !!getDefaultPoste(cle) || !!String(schoolInfo?.libellesPostes?.[cle] || "").trim();

// ── Matrice ─────────────────────────────────────────────────────
// Matrice complète : réglages de l'école par-dessus les valeurs d'origine.
// `visa: null` explicite (visa d'origine retiré) est un choix, il est gardé.
export function normaliserMatrice(signatures = {}) {
  return Object.fromEntries(DOCUMENTS_SIGNES.map((doc) => {
    const reglage = signatures?.[doc.id] || {};
    return [doc.id, {
      principal: reglage.principal || doc.defaut.principal,
      visa: "visa" in reglage ? (reglage.visa || null) : doc.defaut.visa,
    }];
  }));
}

// Ce qu'on stocke : les seules lignes modifiées. Les documents non touchés
// suivent ainsi les valeurs d'origine, y compris si elles évoluent un jour.
export function compacterMatrice(matrice = {}) {
  const sortie = {};
  for (const doc of DOCUMENTS_SIGNES) {
    const ligne = matrice[doc.id];
    if (!ligne) continue;
    const visa = ligne.visa || null;
    if (ligne.principal !== doc.defaut.principal || visa !== doc.defaut.visa) {
      sortie[doc.id] = { principal: ligne.principal, visa };
    }
  }
  return sortie;
}

// Valeur réellement utilisée pour un emplacement : un poste supprimé, ou
// « chef de section » sur un document sans élève, retombe sur l'origine.
function valeurValide(schoolInfo, doc, emplacement, valeur) {
  if (!valeur) return null;
  if (valeur === SECTION) return doc.section ? SECTION : doc.defaut[emplacement];
  return posteConnu(schoolInfo, valeur) ? valeur : doc.defaut[emplacement];
}

function resoudre(schoolInfo, doc, emplacement, valeur, section, signataire) {
  // Le titre habituel n'appartient qu'au réglage d'ORIGINE de l'emplacement.
  const titreHabituel = valeur === doc.defaut[emplacement] ? (doc.titres[emplacement]?.() || "") : "";

  if (valeur === SECTION) {
    // Chef de la section de l'élève : Direction primaire (préscolaire compris)
    // ou Bureau collège (lycée compris). Il signait autrefois à la place du DG
    // seulement s'il avait un nom — sinon le DG prenait sa place, nom et titre
    // compris : l'école choisissait « chef de la section » et c'est le DG qui
    // signait. Désormais le chef de section reste le signataire ; sans nom
    // connu, le bloc sort sous le titre habituel et l'aperçu de Qui signe quoi
    // signale « ⚠️ sans nom ». Titres avec nom inchangés (libellé du poste).
    const cleSection = POSTE_SECTION[String(section || "").toLowerCase()] || "";
    if (cleSection) {
      const nom = nomPourPoste(schoolInfo, cleSection, signataire);
      return {
        cle: cleSection,
        titre: libelleChoisiParEcole(schoolInfo, cleSection)
          || (nom ? getRoleLabelForSchool(cleSection, schoolInfo) : libelleRolePersonnalise(schoolInfo, cleSection))
          || titreHabituel || titrePosteSysteme(cleSection),
        nom,
        ...imagesPourPoste(cleSection, signataire),
      };
    }
    // Section inconnue (document sans élève rattaché) : la direction.
    const nomDirection = nomPourPoste(schoolInfo, "direction", signataire);
    return {
      cle: "direction",
      titre: libelleChoisiParEcole(schoolInfo, "direction")
        || (nomDirection && getRoleLabelForSchool("direction", schoolInfo))
        || titreHabituel || titrePosteSysteme("direction"),
      nom: nomDirection,
      ...imagesPourPoste("direction", signataire),
    };
  }

  return {
    cle: valeur,
    titre: libelleChoisiParEcole(schoolInfo, valeur)
      || titreHabituel
      || libelleRolePersonnalise(schoolInfo, valeur)
      || titrePosteSysteme(valeur)
      || String(schoolInfo?.libellesPostes?.[valeur] || valeur),
    nom: nomPourPoste(schoolInfo, valeur, signataire),
    ...imagesPourPoste(valeur, signataire),
  };
}

// Signataires d'un document, dans l'ordre : principal, puis visa éventuel.
// Chaque entrée : { role: "principal" | "visa", cle, titre, nom, cachet,
// cachetTaille, cachetDecalage, signature, signatureTaille, signatureDecalage }.
// `cachet` : URL du cachet personnel du compte qui imprime, s'il occupe ce
// poste ; vide sinon. `cachetTaille` : sa taille réglée (1 sans cachet) ;
// `cachetDecalage` : sa position { x, y } (centré sans cachet). Les mêmes
// pour `signature`, sa signature déposée à part (voir imagesSignataire).
// `section` : section de l'élève ou de la classe (documents « section »).
// `signataire` : compte qui imprime, { cle, nom, cachet, taille, decalage,
// signature, signatureTaille, signatureDecalage } — par défaut celui de
// la session ; null pour ignorer ce qui est propre aux comptes (aperçu
// générique).
export function signatairesDocument(schoolInfo = {}, typeDocument, { section = "", signataire = signataireSession() } = {}) {
  const doc = DOCUMENT[typeDocument];
  if (!doc) throw new Error(`Document inconnu de la matrice des signatures : ${typeDocument}`);
  const reglage = normaliserMatrice(schoolInfo?.signatures)[doc.id];

  const principal = { role: "principal",
    ...resoudre(schoolInfo, doc, "principal", valeurValide(schoolInfo, doc, "principal", reglage.principal), section, signataire) };
  const valeurVisa = valeurValide(schoolInfo, doc, "visa", reglage.visa);
  if (!valeurVisa) return [principal];

  const visa = { role: "visa", ...resoudre(schoolInfo, doc, "visa", valeurVisa, section, signataire) };
  // Même poste aux deux places (ex. chef de section en principal et Bureau
  // collège en visa, pour un élève du collège) : un seul bloc.
  return visa.cle === principal.cle ? [principal] : [principal, visa];
}

// ── Rendu ───────────────────────────────────────────────────────
// Titre, puis nom du responsable en gras dessous — le rendu historique des
// blocs de signature.
export const identiteHTML = ({ titre, nom } = {}) => (nom
  ? `${titre}<br/><span style="font-size:1.05em;font-weight:800">${nom}</span>`
  : titre);

// Cachet personnel du signataire, à la place de l'espace laissé pour signer à
// la main. Il n'occupe dans la mise en page que la hauteur de cet espace
// (`lignes` lignes de texte) et déborde au-dessus et en dessous, sur le nom et
// la mention « Signature », comme un vrai tampon : les pages déjà pleines
// (reçus en double exemplaire, bulletins) ne s'allongent pas. Il déborde
// surtout vers le bas, pour laisser le nom lisible. Le blanc de la photo se
// fond dans le papier (multiply), qui laisse lire le texte dessous.
// `taille` : facteur réglé par le titulaire (comptes.cachet_taille) sur la
// `hauteur` prévue par le document. Plus grand, le cachet déborde davantage
// SANS allonger la page, et se recentre peu à peu sur l'espace à signer
// (partDessusCachet).
// `decalage` : position choisie par le titulaire, { x, y } en fraction de la
// hauteur du cachet (vers la droite, vers le bas). Un simple déplacement à
// l'écran (transform) : la place réservée dans la page, elle, ne bouge pas.
const echapperAttr = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Géométrie d'une image dans l'espace à signer : hauteur, débordement
// au-dessus (marge négative) et en dessous, déplacement réglé.
function geometrie(hauteur, lignes, taille, decalage) {
  const t = normaliserTailleCachet(taille);
  const h = t === 1 ? hauteur : `calc(${hauteur} * ${t})`;
  const surplus = `(${(lignes * 1.2).toFixed(1)}em - ${h})`; // négatif
  const dessus = partDessusCachet(t);
  const { x, y } = normaliserDecalageCachet(decalage);
  return {
    h,
    haut: `calc(${surplus} * ${dessus})`,
    bas: `calc(${surplus} * ${Math.round((1 - dessus) * 100) / 100})`,
    deplacement: x || y ? `;transform:translate(calc(${h} * ${x}), calc(${h} * ${y}))` : "",
  };
}

export const cachetHTML = (url, { hauteur = "18mm", lignes = 2, taille = 1, decalage = null } = {}) => {
  if (!url) return "";
  const g = geometrie(hauteur, lignes, taille, decalage);
  return `<img crossOrigin="anonymous" src="${echapperAttr(url)}" alt="" style="display:block;height:${g.h};max-width:100%;object-fit:contain;margin:${g.haut} auto ${g.bas};mix-blend-mode:multiply${g.deplacement}"/>`;
};

// Images personnelles d'un signataire (entrée de signatairesDocument) :
// le cachet, puis la signature déposée à part — [{ url, taille, decalage }].
export const imagesSignataire = (s) => [
  { url: s?.cachet, taille: s?.cachetTaille, decalage: s?.cachetDecalage },
  { url: s?.signature, taille: s?.signatureTaille, decalage: s?.signatureDecalage },
].filter((image) => image.url);

// Une image : rendu de cachetHTML. Le cachet ET la signature : chacun à sa
// taille et à sa position, posés dans la même hauteur de `lignes` lignes
// (même débordement, même calcul) — la page ne s'allonge pas davantage. Les
// encres se mêlent (multiply) : peu importe laquelle est dessus.
export const imagesHTML = (images = [], { hauteur = "18mm", lignes = 2 } = {}) => {
  if (images.length < 2) return images[0] ? cachetHTML(images[0].url, { hauteur, lignes, taille: images[0].taille, decalage: images[0].decalage }) : "";
  const calques = images.map(({ url, taille, decalage }) => {
    const g = geometrie(hauteur, lignes, taille, decalage);
    return `<img crossOrigin="anonymous" src="${echapperAttr(url)}" alt="" style="position:absolute;left:0;right:0;top:${g.haut};height:${g.h};max-width:100%;object-fit:contain;margin:0 auto;mix-blend-mode:multiply${g.deplacement}"/>`;
  });
  return `<div style="position:relative;height:${(lignes * 1.2).toFixed(1)}em">${calques.join("")}</div>`;
};

// `vide` : l'espace blanc du gabarit (« <br/><br/><br/> » : fin de la ligne du
// nom, puis deux lignes vides), gardé tel quel sans cachet ni signature.
export const cachetOuEspace = (signataire, vide = "<br/><br/><br/>", hauteur = "18mm") => {
  const images = imagesSignataire(signataire);
  if (!images.length) return vide;
  const lignes = Math.max(1, (vide.match(/<br/g) || []).length - 1);
  return imagesHTML(images, { hauteur, lignes });
};

// Blocs de signature d'un document. `bloc(identite, signataire)` fabrique UN
// bloc dans le gabarit du document ; il reçoit le rôle pour réserver par
// exemple le cachet au signataire principal, et les images personnelles du
// compte qui imprime (`signataire.cachet`, `signataire.signature`, voir
// cachetOuEspace).
export const blocsSignatures = (schoolInfo, typeDocument, bloc, options = {}) =>
  signatairesDocument(schoolInfo, typeDocument, options)
    .map((signataire) => bloc(identiteHTML(signataire), signataire))
    .join("");
