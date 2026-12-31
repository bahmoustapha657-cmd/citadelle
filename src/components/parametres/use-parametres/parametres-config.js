// Données et styles purs de l'écran « Paramètres de l'école » :
// constructeurs d'état initial (form / accueil), config des actions
// dangereuses, onglets et styles partagés. Aucun état React ici.
import { C, JOURS_SEMAINE, getSectionsActives } from "../../../constants";
import { statutNormalise, typeEtablissementParDefaut } from "../../../ecole-publique";
import { lirePlafonds } from "../../../ajustement-notes";
import { lireNotationPrescolaire } from "../../../notation-prescolaire";

// État initial du formulaire d'identité à partir de schoolInfo.
export function buildFormInitial(schoolInfo) {
  return {
    nom: schoolInfo.nom || "",
    type: schoolInfo.type || typeEtablissementParDefaut(schoolInfo),
    // Public / privé (src/ecole-publique.js) : une école publique n'a pas de
    // comptabilité. Masqué dans l'espace d'un enseignant seul.
    statutEtablissement: statutNormalise(schoolInfo.statutEtablissement),
    ville: schoolInfo.ville || "",
    pays: schoolInfo.pays || "République de Guinée",
    couleur1: schoolInfo.couleur1 || "#0A1628",
    couleur2: schoolInfo.couleur2 || "#00C48C",
    logo: schoolInfo.logo || "",
    devise: schoolInfo.devise || "",
    monnaie: schoolInfo.monnaie || "GNF",
    // Numéro du comptable imprimé sur les reçus (cf. telephone-comptable.js).
    telephoneComptable: schoolInfo.telephoneComptable || "",
    ministere: schoolInfo.ministere || "",
    ire: schoolInfo.ire || "",
    dpe: schoolInfo.dpe || "",
    agrement: schoolInfo.agrement || "",
    moisDebut: schoolInfo.moisDebut || "Octobre",
    systemeScolaire: schoolInfo.systemeScolaire || "guineen",
    // Même lecture que le reste de l'appli (réglage absent = toutes les
    // sections). L'ancien défaut, antérieur au préscolaire, l'omettait : la
    // case s'affichait décochée et le moindre enregistrement fermait la
    // maternelle d'une école qui n'avait jamais réglé ses sections.
    sectionsActives: getSectionsActives(schoolInfo),
    modeleBulletin: schoolInfo.modeleBulletin || "classique",
    // Maternelle : notes chiffrées ou appréciations (notation-prescolaire.js).
    notationPrescolaire: lireNotationPrescolaire(schoolInfo),
    // Écart permis au chef de section qui ajuste les notes (ajustement-notes.js).
    ajustementNotes: lirePlafonds(schoolInfo),
    signatureUrl: schoolInfo.signatureUrl || "",
    periodicite: schoolInfo.periodicite || "trimestre",
    // Périodicité par section : permet "Primaire trimestre / Secondaire semestre".
    // Fallback sur le champ legacy `periodicite` pour rétrocompat.
    periodicitePrimaire: schoolInfo.periodicitePrimaire || schoolInfo.periodicite || "trimestre",
    periodiciteSecondaire: schoolInfo.periodiciteSecondaire || schoolInfo.periodicite || "trimestre",
    // Maternelle : son propre rythme. Non réglée, elle suit le PRIMAIRE — pas
    // le secondaire, dont elle héritait par défaut faute de champ à elle.
    periodicitePrescolaire: schoolInfo.periodicitePrescolaire
      || schoolInfo.periodicitePrimaire || schoolInfo.periodicite || "trimestre",
    // Jours de classe par section (colonnes de l'emploi du temps). Même logique
    // que la périodicité : champ de la section → champ global legacy → défaut.
    joursOuvrablesPrimaire: joursOuOuvres(schoolInfo.joursOuvrablesPrimaire || schoolInfo.joursOuvrables),
    joursOuvrablesSecondaire: joursOuOuvres(schoolInfo.joursOuvrablesSecondaire || schoolInfo.joursOuvrables),
  };
}

// Liste de jours propre (ordre canonique, doublons et intrus écartés) ou
// semaine complète si l'école n'a rien réglé.
function joursOuOuvres(brut) {
  const retenus = Array.isArray(brut) ? JOURS_SEMAINE.filter((j) => brut.includes(j)) : [];
  return retenus.length ? retenus : [...JOURS_SEMAINE];
}

// État initial de l'onglet « Accueil » (page publique) à partir de schoolInfo.
export function buildAccueilInitial(schoolInfo) {
  const acc0 = schoolInfo.accueil || {};
  return {
    active: acc0.active || false,
    slogan: acc0.slogan || "",
    texteAccueil: acc0.texteAccueil || "",
    bannerUrl: acc0.bannerUrl || "",
    photos: acc0.photos || [],
    showAnnonces: acc0.showAnnonces !== false,
    showHonneurs: acc0.showHonneurs !== false,
    showContact: acc0.showContact !== false,
    telephone: acc0.telephone || "",
    email: acc0.email || "",
    facebook: acc0.facebook || "",
    whatsapp: acc0.whatsapp || "",
    adresse: acc0.adresse || "",
  };
}

export const dangerConfig = {
  deactivate: {
    title: "Desactiver l'ecole",
    confirmation: "DESACTIVER",
    tone: "#b45309",
    bg: "#fff7ed",
    border: "#fdba74",
    button: "#f59e0b",
    description: "L'acces sera bloque pour tous les comptes de cette ecole jusqu'a reactivation.",
  },
  delete: {
    title: "Supprimer l'ecole",
    confirmation: "SUPPRIMER",
    tone: "#b91c1c",
    bg: "#fef2f2",
    border: "#fca5a5",
    button: "#dc2626",
    description: "Suppression logique uniquement : les donnees sont preservees, mais l'ecole disparait de l'acces normal.",
  },
};

// Onglets de l'écran, groupés par thème pour une navigation lisible.
// Les ids sont stables (liens profonds : initialTab="officiel" depuis le
// tableau de bord). « Zone dangereuse » réservée aux profils habilités
// au cycle de vie.
// Groupe d'onglets « École » (affiché tel quel, comme les autres onglets).
const GROUPE_ECOLE = "École";

export function buildTabItems(canManageLifecycle) {
  return [
    { id: "identite", label: "Identité", icon: "🏫", groupe: GROUPE_ECOLE,
      desc: "Nom, logo, couleurs, devise, année scolaire et périodicité des bulletins." },
    { id: "officiel", label: "Officiel", icon: "📜", groupe: GROUPE_ECOLE,
      desc: "Agrément, autorisations et codes statistiques — imprimés en pied des documents officiels." },
    { id: "evaluations", label: "Évaluations", icon: "📝", groupe: "Pédagogie",
      desc: "Libellés et activation des périodes d'évaluation (compositions, devoirs…)." },
    { id: "matricules", label: "Codes élèves", icon: "🆔", groupe: "Pédagogie",
      desc: "Format et numérotation des codes élèves." },
    { id: "notifications", label: "Notifications", icon: "🔔", groupe: GROUPE_ECOLE,
      desc: "Alertes SMS / WhatsApp aux tuteurs : paiements, absences et annonces." },
    // Identifiants du compte marchand : direction seulement (le serveur
    // refuse les autres comptes).
    ...(canManageLifecycle ? [{ id: "paiement", label: "Paiement en ligne", icon: "💳", groupe: GROUPE_ECOLE,
      desc: "Orange Money / MTN MoMo : les parents paient la scolarité depuis leur téléphone, sur le compte de l'école." }] : []),
    // Territoire de l'école (jusqu'à sa DSEE) et accord de partage avec
    // l'État : direction seulement (la base refuse les autres comptes).
    // Libellés traduits (labelKey, descKey).
    ...(canManageLifecycle ? [{ id: "etat", labelKey: "etat.ecole.onglet", icon: "🏛️", groupe: GROUPE_ECOLE,
      descKey: "etat.ecole.ongletDesc" }] : []),
    { id: "accueil", label: "Page publique", icon: "🌍", groupe: "Présentation",
      desc: "Site vitrine de l'école : bannière, photos, annonces, tableau d'honneur et contact." },
    { id: "affichage", label: "Affichage", icon: "🎨", groupe: "Présentation",
      desc: "Préférences d'affichage de l'application." },
    ...(canManageLifecycle ? [{ id: "danger", label: "Zone dangereuse", icon: "⚠️", groupe: "Avancé", danger: true,
      desc: "Désactivation ou suppression de l'établissement — actions sensibles et réversibles uniquement par EduGest." }] : []),
  ];
}

export const inp = {
  width: "100%", border: "1px solid #d1d5db", borderRadius: 8,
  padding: "9px 12px", fontSize: 13, outline: "none", boxSizing: "border-box",
};
export const lbl = {
  display: "block", fontSize: 11, fontWeight: 700, color: C.blueDark,
  textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4, marginTop: 14,
};
export const sec = {
  background: "#fff", borderRadius: 14, padding: "24px 28px",
  boxShadow: "0 2px 16px rgba(0,32,80,0.07)", marginBottom: 20,
};
