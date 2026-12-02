// Qui a inscrit un élève, et quand.
//
// Une direction a demandé la liste des élèves inscrits par l'un de ses deux
// comptes de comptabilité : la base ne gardait pas l'auteur d'une fiche, et
// `created_at` n'est que l'heure d'ARRIVÉE au serveur (une inscription faite
// hors ligne remonte parfois le lendemain). Il avait fallu la reconstituer de
// biais. Désormais, à la création d'une fiche :
//   • la fiche garde `creePar` = { nom, compteId, le } : le nom affiché du
//     compte, son identifiant (comptes.id) et l'heure du geste SUR
//     L'APPAREIL ;
//   • le journal reçoit une ligne « Élève inscrit » au nom du compte, rangée
//     avec les élèves (catégories de l'historique), filtrable par auteur.
// La base note en plus le compte qui a ENVOYÉ la fiche (eleves.cree_par =
// auth.uid()), y compris depuis une application pas encore à jour.
//
// Logique pure : testable sous Node.

// Fiches élèves, une collection par section (jamais leurs sous-collections
// d'absences : « elevesPrimaire_absences »).
const COLLECTIONS_ELEVES = /^eleves(Prescolaire|Primaire|College|Lycee)$/;

export function estCollectionEleves(nomCollection) {
  return COLLECTIONS_ELEVES.test(String(nomCollection || ""));
}

const texte = (v) => String(v ?? "").trim();

// `auteur` : { nom, compteId } du compte connecté. Toujours réécrit : une
// fiche préremplie depuis une autre (👥 frère ou sœur) n'emporte jamais
// l'auteur de l'originale.
export function marquerCreation(item, auteur = {}, maintenant = new Date()) {
  return {
    ...item,
    creePar: { nom: texte(auteur.nom), compteId: auteur.compteId || null, le: maintenant.toISOString() },
  };
}

// Journal des actions (donnée partagée entre les comptes) : en français.
export const ACTION_INSCRIPTION = "Élève inscrit"; // i18n-ignore

// Ligne du journal, au format des autres actions (action, details, auteur,
// date en millisecondes). `compteId` distingue deux comptes au même nom
// affiché (« Comptable »).
export function ligneJournalInscription(eleve = {}, auteur = {}, maintenant = Date.now()) {
  const nom = [eleve.nom, eleve.prenom].map(texte).filter(Boolean).join(" ") || "?";
  const classe = texte(eleve.classe);
  const morceaux = [classe ? `${nom} (${classe})` : nom];
  if (texte(eleve.matricule)) morceaux.push(texte(eleve.matricule));
  if (eleve.typeInscription === "Réinscription") morceaux.push("Réinscription"); // i18n-ignore
  if (texte(eleve.etablissementOrigine)) morceaux.push(`venu de ${texte(eleve.etablissementOrigine)}`); // i18n-ignore
  return {
    action: ACTION_INSCRIPTION,
    details: morceaux.join(" · "),
    auteur: texte(auteur.nom),
    date: maintenant,
    eleveId: eleve._id || null,
    compteId: auteur.compteId || null,
  };
}

// Ce qu'écrit `ajouter` (useFirestore) : l'item tel quel, ou, pour une fiche
// élève, l'item marqué et la ligne du journal (`journal(id)`, une fois l'id
// de la fiche connu). Même instant pour les deux.
export function preparerCreation(nomCollection, item, auteur = {}, maintenant = new Date()) {
  if (!estCollectionEleves(nomCollection)) return { item, journal: null };
  const marque = marquerCreation(item, auteur, maintenant);
  return {
    item: marque,
    journal: (id) => ligneJournalInscription({ ...marque, _id: id }, auteur, maintenant.getTime()),
  };
}

// Pour la fiche : { nom, le } (le = Date, ou null si illisible), ou null
// pour une fiche créée avant cette version (rien n'est repris).
export function inscritPar(eleve) {
  const c = eleve?.creePar;
  if (!c || typeof c !== "object") return null;
  const nom = texte(c.nom);
  const le = c.le ? new Date(c.le) : null;
  const date = le && Number.isFinite(le.getTime()) ? le : null;
  if (!nom && !date) return null;
  return { nom, le: date };
}
