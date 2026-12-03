// ── À qui appartient le miroir local ? Une base locale PAR COMPTE ───────────
// Le miroir PowerSync est CONSERVÉ à la déconnexion : quand le même compte
// revient, PowerSync ne télécharge que ce qui a changé depuis (quelques Ko)
// au lieu de toute l'école (5 à 8 Mo à La Citadelle) — le facteur décisif sur
// une connexion faible, et ce qui compte dans le forfait PowerSync (données
// synchronisées, décomptées appareil par appareil).
//
// Chaque compte a désormais SA base locale sur l'appareil. Avant, l'appareil
// n'en avait qu'une, VIDÉE dès qu'un autre compte s'y connectait : sur un
// poste partagé (comptable puis directeur) ou au changement d'espace, chaque
// changement de compte re-téléchargeait toute l'école. Les données d'un compte
// restent donc sur le disque quand un autre utilise l'appareil ; l'app n'ouvre
// jamais que la base du compte connecté.
//
// Module léger (aucun import de @powersync/web) : testable sous Node.
const CLE = "LC_powersync_proprietaire";

// Base historique (unique jusqu'ici). Elle reste au compte qui la possédait à
// la mise à jour : aucun appareil ne re-télécharge à cause du changement.
export const FICHIER_HISTORIQUE = "edugest.sqlite";
const CLE_HISTORIQUE = "LC_powersync_miroir_historique";
const PERSONNE = "-";

// Dernier compte synchronisé sur l'appareil : sa base est celle qu'on ouvre
// avant toute connexion (même compte au démarrage dans le cas courant), et
// ses saisies mises de côté sont comptées avec les siennes.
export function lireProprietaire() {
  try { return localStorage.getItem(CLE) || null; } catch { return null; }
}

export function ecrireProprietaire(uid) {
  try { localStorage.setItem(CLE, uid); } catch { /* stockage indisponible */ }
}

// Compte à qui revient la base historique, fixé une fois pour toutes au
// premier passage : le propriétaire de l'unique miroir d'avant, ou personne
// (appareil neuf). Stockage indisponible : personne — la base historique
// n'est plus ouverte, son compte re-télécharge une fois, rien ne se mélange.
function compteHistorique() {
  try {
    let uid = localStorage.getItem(CLE_HISTORIQUE);
    if (uid === null) {
      uid = lireProprietaire() || PERSONNE;
      localStorage.setItem(CLE_HISTORIQUE, uid);
    }
    return uid === PERSONNE ? null : uid;
  } catch {
    return null;
  }
}

// Nom de la base locale du compte `uid`. Déterministe : deux comptes n'ont
// jamais la même base, quel que soit l'état du stockage. Sans compte (rien
// encore synchronisé sur l'appareil) : la base historique, vide.
export function fichierMiroir(uid) {
  if (!uid) return FICHIER_HISTORIQUE;
  return uid === compteHistorique() ? FICHIER_HISTORIQUE : `edugest-${uid}.sqlite`;
}
