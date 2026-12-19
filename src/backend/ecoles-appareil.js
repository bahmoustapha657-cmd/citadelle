// ── Mes écoles sur cet appareil ─────────────────────────────────────────────
// Un enseignant qui travaille dans plusieurs écoles utilisant EduGest y a un
// compte par école (code école + identifiant + mot de passe). Pour passer de
// l'une à l'autre sans se déconnecter, il ajoute UNE fois ses autres écoles
// sur son téléphone (code, identifiant, mot de passe) : leur session est
// gardée ICI, et un appui suffit ensuite pour changer d'école.
//
// Pourquoi l'appareil et pas un lien en base (comptes.personne_id, comme les
// espaces d'une même école) : la direction d'une école tient les comptes de
// son école (mot de passe, e-mail). Un lien serveur entre deux écoles lui
// ouvrirait l'autre : elle réinitialise le mot de passe de l'enseignant chez
// elle, se connecte avec, puis passe à son compte de l'autre école. Ici, la
// session de l'autre école n'existe que sur le téléphone de l'enseignant.
//
// Une personne par appareil : la liste n'est proposée qu'à un compte qui en
// fait partie. Quelqu'un d'autre qui se connecte sur le même téléphone n'en
// voit rien, et s'il ajoute une école, la liste repart de lui. « Se
// déconnecter » oublie toutes les écoles de l'appareil (auth-supabase.js).
//
// Invariant : le compte ouvert dans l'application a `session: null` ici (sa
// session est celle de l'application, que supabase-js renouvelle) ; les
// autres gardent la leur. Deux copies d'un même jeton de renouvellement ne
// coexistent jamais : la première utilisée périmerait l'autre.
//
// Module PUR (localStorage seulement) : tests/ecoles-appareil.test.js.

const CLE = "LC_ecoles_appareil";

// De quoi couvrir un vacataire (même plafond que les établissements d'un
// espace enseignant), pas de quoi transformer un téléphone en trousseau.
export const MAX_ECOLES_APPAREIL = 6;

const valide = (c) => Boolean(c && typeof c.uid === "string" && c.uid);

function lire() {
  try {
    const v = JSON.parse(localStorage.getItem(CLE) || "null");
    return Array.isArray(v?.comptes) ? v.comptes.filter(valide) : [];
  } catch {
    return [];
  }
}

function ecrire(comptes) {
  try {
    if (comptes.length > 1) localStorage.setItem(CLE, JSON.stringify({ comptes }));
    else localStorage.removeItem(CLE);
  } catch { /* stockage indisponible : rien n'est gardé */ }
}

// Jetons d'une session supabase-js, et eux seuls (ni utilisateur, ni dates).
export function jetonsSession(s) {
  if (!s || typeof s.access_token !== "string" || typeof s.refresh_token !== "string") return null;
  if (!s.access_token || !s.refresh_token) return null;
  return { access_token: s.access_token, refresh_token: s.refresh_token };
}

// Ce que la liste affiche d'un compte de session (chargerCompte) — jamais
// de jeton. `ecole` : { code, nom } de son école, si connus.
export function ficheCompte(compte, ecole = {}) {
  const code = String(compte?.schoolId || ecole.code || "");
  return {
    uid: String(compte?.uid || ""),
    compteId: compte?.compteDocId || null,
    nom: String(compte?.nom || compte?.login || ""),
    login: String(compte?.login || ""),
    role: String(compte?.role || ""),
    ecoleCode: code,
    ecoleNom: String(ecole.nom || code),
  };
}

function sansSession(c) {
  const fiche = { ...c };
  delete fiche.session;
  return fiche;
}

// Autres écoles du compte ouvert, prêtes à ouvrir : [] s'il ne fait pas
// partie de la liste (un autre utilisateur de l'appareil n'en voit aucune).
export function autresEcoles(uidActuel) {
  const liste = lire();
  if (!uidActuel || !liste.some((c) => c.uid === uidActuel)) return [];
  return liste.filter((c) => c.uid !== uidActuel && c.session).map(sansSession);
}

// École gardée `uid`, AVEC sa session — pour l'ouvrir. null si le compte
// ouvert n'a pas cette école dans sa liste.
export function ecoleGardee(uidActuel, uid) {
  const liste = lire();
  if (!uidActuel || uid === uidActuel || !liste.some((c) => c.uid === uidActuel)) return null;
  const c = liste.find((x) => x.uid === uid);
  return c?.session ? c : null;
}

// Ajout d'une école : `actuel` et `ajoute` sont des fiches (ficheCompte),
// `session` celle du compte ajouté. Une école déjà gardée est remplacée
// (session expirée, ajoutée à nouveau). Renvoie { ok } ou { erreur }.
export function enregistrerEcole(actuel, ajoute, session) {
  const jetons = jetonsSession(session);
  if (!actuel?.uid || !ajoute?.uid || !jetons) return { erreur: "invalide" };
  if (actuel.uid === ajoute.uid) return { erreur: "meme" };
  let liste = lire();
  // Autre personne sur l'appareil : sa liste n'est pas celle du compte ouvert.
  if (!liste.some((c) => c.uid === actuel.uid)) liste = [{ ...actuel, session: null }];
  const deja = liste.some((c) => c.uid === ajoute.uid);
  if (!deja && liste.length >= MAX_ECOLES_APPAREIL) return { erreur: "max" };
  const nouvelle = { ...ajoute, session: jetons };
  const suite = liste.map((c) => {
    if (c.uid === actuel.uid) return { ...c, ...actuel, session: null };
    return c.uid === ajoute.uid ? nouvelle : c;
  });
  ecrire(deja ? suite : [...suite, nouvelle]);
  return { ok: true };
}

// Session d'une école gardée renouvelée à part (le jeton d'avant vient
// d'être consommé) : la nouvelle la remplace aussitôt.
export function remplacerSession(uid, session) {
  const jetons = jetonsSession(session);
  const liste = lire();
  if (!jetons || !liste.some((c) => c.uid === uid && c.session)) return false;
  ecrire(liste.map((c) => (c.uid === uid ? { ...c, session: jetons } : c)));
  return true;
}

// Changement d'école réussi : la session quittée est gardée, celle de
// l'école ouverte est désormais celle de l'application. `fiche` (facultatif)
// rafraîchit ce que la liste affiche du compte ouvert.
export function noterChangement(uidQuitte, sessionQuittee, uidOuvert, fiche = null) {
  const jetons = jetonsSession(sessionQuittee);
  const liste = lire();
  if (!jetons || !liste.some((c) => c.uid === uidQuitte) || !liste.some((c) => c.uid === uidOuvert)) return false;
  ecrire(liste.map((c) => {
    if (c.uid === uidQuitte) return { ...c, session: jetons };
    if (c.uid === uidOuvert) return { ...c, ...(fiche?.uid === uidOuvert ? fiche : {}), session: null };
    return c;
  }));
  return true;
}

// Retire une école de la liste du compte ouvert (jamais lui-même). Renvoie
// la session qu'elle gardait, à fermer côté serveur, ou null.
export function retirerEcole(uidActuel, uid) {
  const liste = lire();
  if (!uidActuel || uid === uidActuel || !liste.some((c) => c.uid === uidActuel)) return null;
  const c = liste.find((x) => x.uid === uid);
  if (!c) return null;
  ecrire(liste.filter((x) => x.uid !== uid));
  return c.session || null;
}

// Déconnexion : l'appareil oublie toutes les écoles. Renvoie leurs sessions,
// à fermer côté serveur si le réseau le permet.
export function oublierEcoles() {
  const sessions = lire().map((c) => c.session).filter(Boolean);
  try { localStorage.removeItem(CLE); } catch { /* stockage indisponible */ }
  return sessions;
}
