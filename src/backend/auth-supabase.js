// ── Authentification / session via Supabase ─────────────────────────────────
// Reproduit le contrat du backend Firebase : mêmes formes de retour pour que
// l'UI (useConnexion, useAuthSession) n'ait pas à savoir quel backend tourne.
//   - fetchEtatEcole(sid)      → { info, statut }
//   - ecoleLogin / superadminLogin({...}) → { ok, data:{ compte | error } }
//   - watchAuthState(cb)       → cb(utilisateur|null), renvoie un cleanup
//   - signOut()
// Pas de customToken : signInWithPassword établit directement la session.
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { creerClientEphemere, getSupabase, uidSessionEnregistree } from "../supabaseClient";
import { emailFor, etatEmailFor, superadminEmailFor } from "../backend";
import { identifiantConnexion } from "../comptes-parents";
import { powerSyncConfigured } from "./powersync/tables";
import { lireProprietaire } from "./powersync/proprietaire";
import { compterSaisiesDeCote } from "./powersync/saisies-de-cote";
import { oublierEcoles } from "./ecoles-appareil";
import { seDesabonnerDesPush } from "./push-supabase";
import { chargerAgentEtat } from "./etat-supabase";
import { envoyerNotificationsEnAttente } from "./notifications-differees";
import { oublierAnnoncesGardees } from "../absences-annoncees";
import { oublierEvenementsGardes } from "../evenements-calendrier";
import i18n from "../i18n";

// Délai maximal du désabonnement push à la déconnexion (cf. signOut).
const DELAI_DESABONNEMENT = 3000;
// Délai maximal laissé aux saisies en file pour partir avant la déconnexion
// (en ligne, la file se vide en une ou deux secondes).
const DELAI_ENVOI_FILE = 8000;
// Déconnexion pas encore terminée : la connexion suivante l'attend (cf.
// connexionParEmail).
let deconnexionEnCours = Promise.resolve();

// Une déconnexion ne ferme que la session de CET appareil. Par défaut,
// supabase-js les ferme TOUTES (`scope: "global"`) : se déconnecter du
// téléphone — ou une connexion interrompue par le réseau — mettait dehors le
// PC du même compte, et la personne qui partage ce compte, à l'expiration de
// leur jeton d'accès (une heure au plus), sans rien leur expliquer. Seuls les
// changements de mot de passe ferment exprès les autres appareils
// (account-manage-supabase.js, password-reset-supabase.js).
export const CET_APPAREIL = { scope: "local" };

// ── Compte mémorisé : démarrage sans attendre le réseau ─────────────────────
// Le compte construit à la dernière ouverture est gardé sur l'appareil. Au
// lancement, l'app s'ouvre aussitôt dessus (hors ligne compris) ; la
// vérification serveur (poste désactivé, droits modifiés…) suit en arrière-
// plan et remplace ce compte s'il a changé. Effacé à la déconnexion.
const CLE_COMPTE = "LC_compte_session";

function lireCompteMemorise(uid) {
  try {
    const compte = JSON.parse(localStorage.getItem(CLE_COMPTE) || "null");
    return compte && compte.uid === uid ? compte : null;
  } catch {
    return null;
  }
}

function memoriserCompte(compte) {
  try { localStorage.setItem(CLE_COMPTE, JSON.stringify(compte)); } catch { /* stockage indisponible */ }
}

function oublierCompte() {
  try { localStorage.removeItem(CLE_COMPTE); } catch { /* stockage indisponible */ }
}

// Répercute sur le compte mémorisé un changement fait pendant la session.
// Indispensable pour `premiereCo` : sinon, au lancement suivant, l'app
// rouvrirait sur l'écran de changement de mot de passe — et y resterait hors
// ligne, faute de vérification serveur.
export function ajusterCompteMemorise(uid, champs) {
  const compte = lireCompteMemorise(uid);
  if (compte) memoriserCompte({ ...compte, ...champs });
}

// État public d'une école (avant connexion) via la RPC publique `etat_ecole`.
// La saisie peut être le code d'origine de l'école OU son code court (un mot
// de son nom) : `code` est toujours le code D'ORIGINE, le seul que la suite
// utilise (e-mail de connexion, QR, chemins des fichiers) ; `codeCourt`, le
// mot à montrer. Code inconnu ou réseau coupé : pas de `code`.
export async function fetchEtatEcole(sid) {
  const sb = getSupabase();
  const { data, error } = await sb.rpc("etat_ecole", { p_code: sid });
  if (error || !data || !data.length) return { info: null, statut: "" };
  const e = data[0];
  const code = e.code || undefined;
  // Espace enseignant fermé parce que ses classes ont rejoint une école
  // (rattachement) : son numéro et son mot de passe restent son accès.
  if (e.rattache === true) return { info: null, statut: "", rattache: true, typeEspace: "enseignant", code };
  if (e.supprime === true) return { info: null, statut: "supprimee", code };
  if (e.actif === false) return { info: null, statut: "inactive", code };
  return {
    info: {
      nom: e.nom, logo: e.logo, couleur1: e.couleur1, couleur2: e.couleur2, code: e.code,
      codeCourt: e.code_court || "",
    },
    statut: "", typeEspace: e.type_espace || "ecole", code,
  };
}

// Connexion par l'espace PERSONNEL d'un enseignant (son numéro = code et
// identifiant, son mot de passe) quand il doit arriver ailleurs : son espace
// a été fermé par un rattachement, ou il a tapé le code de l'école où ses
// classes ont été rattachées. L'espace personnel n'est ouvert que dans un
// client jetable (aucune session enregistrée, aucun rappel côté app) : il
// sert à obtenir le jeton du compte visé (account-manage, changer_espace),
// qui seul ouvre la session de l'application.
// `codeVise` : code de l'école visée ; sans lui, son espace enseignant
// ouvert d'abord, sinon son compte d'école. null : mot de passe refusé, ou
// rien de relié à l'école visée (l'appelant garde son propre message).
async function connexionParEspacePersonnel({ numero, mdp, codeVise = "" }) {
  await deconnexionEnCours;
  const jetable = creerClientEphemere();
  const { data: auth, error } = await jetable.auth.signInWithPassword({ email: emailFor(numero, numero), password: mdp });
  if (error || !auth?.user) return null;
  const fermer = () => jetable.auth.signOut(CET_APPAREIL).catch(() => {});
  try {
    const { data: espaces, error: eErr } = await jetable.rpc("mes_espaces");
    if (eErr) return { ok: false, data: { error: i18n.t("auth.errInterrupted") } };
    const autres = (espaces || []).filter((e) => !e.actuel);
    const vise = String(codeVise || "").trim().toLowerCase();
    const cible = vise
      ? autres.find((e) => e.ecole_code === vise)
      : (autres.find((e) => e.type_espace === "enseignant") || autres.find((e) => e.role === "enseignant"));
    if (!cible) return vise ? null : { ok: false, data: { error: i18n.t("auth.errSpaceAttached") } };
    const { data, error: fErr } = await jetable.functions.invoke("account-manage", {
      body: { action: "changer_espace", compteId: cible.id },
    });
    if (fErr || !data?.tokenHash) return { ok: false, data: { error: i18n.t("auth.errSwitchSpace") } };
    return ouvrirSessionParJeton(data.tokenHash, cible.ecole_code);
  } finally {
    await fermer();
  }
}

// Construit l'utilisateur de session depuis la table `comptes` (filtrée par RLS).
// `schoolCode` est fourni à la connexion ; au refresh on le résout via ecole_id
// (sauf s'il est déjà connu du compte mémorisé : le code d'une école est
// immuable, c'est un aller-retour réseau de moins au démarrage).
// Le poste (permissions par module) est joint ; poste désactivé → connexion
// refusée (signalée par { desactive: true }).
// Renvoie null si le compte n'existe pas ; LÈVE une erreur si la base n'a pas
// pu répondre (réseau coupé ou trop lent) — ce n'est pas une preuve que le
// compte a disparu, et l'appelant ne doit surtout pas déconnecter pour ça.
// `sb` peut être un client jetable (Mes écoles : ecoles-appareil-supabase.js).
export async function chargerCompte(sb, userId, schoolCode) {
  let { data: c, error } = await sb.from("comptes")
    .select("*, poste:postes(id, cle, label, permissions, actif)")
    .eq("user_id", userId).maybeSingle();
  if (error) {
    // Base pas encore migrée (table postes absente) : repli sans jointure.
    ({ data: c, error } = await sb.from("comptes").select("*").eq("user_id", userId).maybeSingle());
  }
  if (error) throw new Error(error.message || i18n.t("auth.errAccountRead"));
  // Aucun compte d'école : un agent de l'État, peut-être.
  if (!c) return chargerAgentEtat(sb, userId);
  if (c.poste && c.poste.actif === false) return { desactive: true };
  // Compte parent absorbé par une fusion de doublons : refusé ici aussi, en
  // plus du blocage Supabase Auth posé par l'Edge Function.
  if (c.extra?.fusionneDans) return { desactive: true, regroupe: true };
  // Compte d'un enseignant parti, désactivé par la Direction (Comptes &
  // Postes) : refusé ici aussi, en plus du blocage Supabase Auth.
  if (c.statut && c.statut !== "Actif" && c.extra?.desactiveLe) return { desactive: true };

  let code = schoolCode || null;
  if (!code && c.ecole_id) {
    const { data: ec, error: errEcole } = await sb.from("ecoles").select("code").eq("id", c.ecole_id).maybeSingle();
    if (errEcole) throw new Error(errEcole.message || i18n.t("auth.errSchoolRead"));
    code = ec?.code || null;
  }

  const x = c.extra || {};
  return {
    uid: userId,
    login: c.login,
    email: c.email || "",
    nom: c.nom || c.login,
    // Nom imprimé sous les signatures des documents que ce compte signe pour
    // son poste (Comptes & Postes) ; vide : le responsable du poste.
    nomSignature: String(x.nomSignature || "").trim(),
    // Cachet et signature personnels (image), déposés par le titulaire depuis
    // son menu profil ; apposés sur les seuls documents que CE compte imprime.
    cachetUrl: c.cachet_url || "",
    // Sa taille à l'impression (facteur, 1 = taille prévue par le document).
    cachetTaille: Number(c.cachet_taille) || 1,
    // Sa position dans le bloc de signature (fraction de sa hauteur ; 0 = centré).
    cachetDecalage: { x: Number(c.cachet_dx) || 0, y: Number(c.cachet_dy) || 0 },
    // Sa signature déposée à part, avec sa propre taille et sa position.
    signatureUrl: c.signature_url || "",
    signatureTaille: Number(c.signature_taille) || 1,
    signatureDecalage: { x: Number(c.signature_dx) || 0, y: Number(c.signature_dy) || 0 },
    role: c.role,
    label: c.poste?.label || c.label || c.role,
    // Poste flexible : permissions par module (null = compte legacy, repli
    // rôle via getSessionPermissions côté UI).
    posteId: c.poste?.id || c.poste_id || null,
    posteCle: c.poste?.cle || null,
    posteLabel: c.poste?.label || null,
    permissions: c.poste?.permissions || null,
    premiereCo: !!c.premiere_co,
    compteDocId: c.id,
    schoolId: code,
    section: c.section || null,
    sections: Array.isArray(c.sections) ? c.sections : [],
    enseignantId: c.enseignant_id || null,
    enseignantNom: c.enseignant_nom || "",
    matiere: c.matiere || "",
    // Champs parent/élève : stockés dans `extra` côté Supabase.
    eleveId: x.eleveId || null,
    eleveIds: Array.isArray(x.eleveIds) ? x.eleveIds : [],
    eleveNom: x.eleveNom || "",
    eleveClasse: x.eleveClasse || "",
    // Enseignant : classes attribuées par le rattachement de son espace à
    // l'école (étape 3) ; son portail les montre dès la première visite.
    classesRattachees: Array.isArray(x.classesRattachees) ? x.classesRattachees : [],
    elevesAssocies: Array.isArray(x.elevesAssocies) ? x.elevesAssocies : [],
    tuteur: x.tuteur || "",
    contactTuteur: x.contactTuteur || "",
    filiation: x.filiation || "",
  };
}

// Compte parent absorbé par une fusion de doublons (Comptes & Postes →
// Doublons parents) : sa connexion est bloquée côté Supabase Auth. Le parent
// doit apprendre pourquoi, plutôt que de croire son mot de passe faux.
// Messages en fonctions : ils suivent la langue choisie au moment de l'erreur.
export const msgEcoleHorsService = (statut) =>
  i18n.t(statut === "inactive" ? "auth.errSchoolDisabled" : "auth.errSchoolDeleted");

export const msgCompteRegroupe = () => i18n.t("auth.errAccountMerged");

// Connexion bloquée côté Supabase Auth : compte parent regroupé avec un
// autre, OU compte d'enseignant désactivé par la Direction. Impossible de
// savoir lequel avant d'être connecté : un message qui vaut pour les deux.
export const msgCompteBloque = () => i18n.t("auth.errAccountBlocked");

async function connexionParEmail(email, mdp, schoolCode) {
  // La déconnexion du compte précédent peut durer quelques secondes (saisies
  // qui partent, désabonnement push) : sa révocation, arrivée après cette
  // connexion, fermerait la nouvelle session.
  await deconnexionEnCours;
  const sb = getSupabase();
  const { data: auth, error } = await sb.auth.signInWithPassword({ email, password: mdp });
  if (error || !auth?.user) {
    // `regroupe` : refus définitif, inutile de réessayer une autre écriture
    // de l'identifiant.
    if (error?.code === "user_banned") return { ok: false, data: { error: msgCompteBloque(), regroupe: true } };
    return { ok: false, data: { error: i18n.t("auth.wrongCredentials") } };
  }
  let compte;
  try {
    compte = await chargerCompte(sb, auth.user.id, schoolCode);
  } catch {
    // Mot de passe accepté mais compte illisible : réseau coupé entre les deux.
    await sb.auth.signOut(CET_APPAREIL).catch(() => {});
    return { ok: false, data: { error: i18n.t("auth.errInterrupted") } };
  }
  if (!compte || compte.desactive) {
    await sb.auth.signOut(CET_APPAREIL).catch(() => {});
    if (compte?.regroupe) return { ok: false, data: { error: msgCompteRegroupe(), regroupe: true } };
    return { ok: false, data: { error: i18n.t(compte?.desactive ? "auth.errAccountDisabled" : "auth.errAccountNotFound") } };
  }
  memoriserCompte(compte);
  return { ok: true, data: { compte } };
}

// Changement d'espace (une personne, plusieurs comptes reliés) : le jeton à
// usage unique rendu par account-manage (changer_espace) est échangé contre
// la session du compte visé, puis ce compte est lu et mémorisé comme après
// une connexion par mot de passe. Renvoie { ok, data: { compte | error } }.
export async function ouvrirSessionParJeton(tokenHash, schoolCode) {
  const sb = getSupabase();
  const { data: auth, error } = await sb.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
  if (error || !auth?.user) return { ok: false, data: { error: i18n.t("auth.errSwitchSpace") } };
  let compte;
  try {
    compte = await chargerCompte(sb, auth.user.id, schoolCode);
  } catch {
    return { ok: false, data: { error: i18n.t("auth.errInterrupted") } };
  }
  if (!compte || compte.desactive) {
    await sb.auth.signOut(CET_APPAREIL).catch(() => {});
    return { ok: false, data: { error: i18n.t(compte?.desactive ? "auth.errSpaceDisabled" : "auth.errSpaceNotFound") } };
  }
  memoriserCompte(compte);
  return { ok: true, data: { compte } };
}

// Mes écoles (ecoles-appareil-supabase.js) : ouvre dans l'application la
// session d'une autre école gardée sur l'appareil, déjà renouvelée et dont le
// compte a été lu à part. Le compte est mémorisé AVANT, pour que la session
// s'affiche sans le relire (watchAuthState, SIGNED_IN) ; remis comme avant si
// le serveur refuse — la session de l'application reste alors celle d'avant.
export async function ouvrirSessionEcole(jetons, compte, uidQuitte) {
  const avant = lireCompteMemorise(uidQuitte);
  memoriserCompte(compte);
  const { data, error } = await getSupabase().auth.setSession(jetons);
  if (error || data?.user?.id !== compte.uid) {
    if (avant) memoriserCompte(avant);
    return false;
  }
  return true;
}

// Ferme côté serveur des sessions gardées sur l'appareil (Mes écoles), chacune
// dans un client jetable. Sans réseau, elles sont seulement oubliées.
export async function fermerSessionsGardees(sessions) {
  await Promise.all((sessions || []).map(async (jetons) => {
    try {
      const jetable = creerClientEphemere();
      const { error } = await jetable.auth.setSession(jetons);
      if (!error) await jetable.auth.signOut(CET_APPAREIL);
    } catch { /* réseau absent : la session est seulement oubliée */ }
  }));
}

// Connexion d'un utilisateur d'école. La saisie peut être l'identifiant
// interne, l'e-mail réel du compte (résolu via la RPC publique
// login_pour_email) OU, pour un enseignant, le numéro de téléphone de sa
// fiche (RPC publique login_pour_telephone) — l'authentification reste
// l'e-mail synthétique de l'identifiant.
export async function ecoleLogin({ login, mdp, schoolId: saisi }) {
  // École désactivée ou supprimée : la base refuse déjà tout accès à ses
  // comptes (ecole-hors-service.sql) — on le dit clairement plutôt que de
  // laisser croire à un mauvais mot de passe ou à un compte introuvable.
  const etat = await fetchEtatEcole(saisi);
  const { statut, rattache } = etat;
  // Code court saisi (« baobab ») : la connexion se fait avec le code
  // d'origine de l'école — c'est lui qui est dans l'e-mail des comptes.
  const schoolId = etat.code || saisi;
  // Espace enseignant fermé (ses classes ont rejoint une école) : sa
  // connexion l'emmène dans ses espaces encore ouverts.
  if (rattache) {
    const r = await connexionParEspacePersonnel({ numero: identifiantConnexion(login), mdp });
    return r || { ok: false, data: { error: i18n.t("auth.wrongCredentials") } };
  }
  if (statut) return { ok: false, data: { error: msgEcoleHorsService(statut) } };
  let identifiant = String(login || "").trim();
  if (identifiant.includes("@")) {
    const { data, error } = await getSupabase()
      .rpc("login_pour_email", { p_code: schoolId, p_email: identifiant });
    if (error || !data) {
      // Même message générique qu'un mauvais mot de passe (pas d'énumération).
      return { ok: false, data: { error: i18n.t("auth.wrongCredentials") } };
    }
    return connexionParEmail(emailFor(data, schoolId), mdp, schoolId);
  }
  const r = await connexionParEmail(emailFor(identifiant, schoolId), mdp, schoolId);
  // Parent dont l'identifiant est son numéro, écrit à sa façon
  // (« 622 12 34 56 », « +224 622… ») : second essai avec le numéro à 9
  // chiffres. L'identifiant exact passe toujours en premier, pour qu'aucun
  // compte existant ne change de comportement.
  const numero = identifiantConnexion(identifiant);
  // Numéro de téléphone saisi : un compte bloqué à ce numéro (doublon
  // désactivé par la Direction) ne doit pas fermer la porte au compte actif
  // de l'enseignant qui porte ce numéro sur sa fiche (plus bas).
  const telephone = /^6[0-9]{8}$/.test(numero);
  if (r.ok || (r.data?.regroupe && !telephone)) return r;
  const r2 = numero === identifiant ? r : await connexionParEmail(emailFor(numero, schoolId), mdp, schoolId);
  if (r2.ok || (r2.data?.regroupe && !telephone)) return r2;
  const bloque = [r, r2].find((x) => x.data?.regroupe);
  // Enseignant à ancien identifiant (« prenom.nom ») qui tape le numéro de
  // sa fiche : connexion à son compte, l'identifiant ne change pas.
  if (telephone) {
    const alias = await loginParTelephone(schoolId, numero);
    if (alias) {
      const r4 = await connexionParEmail(emailFor(alias, schoolId), mdp, schoolId);
      if (r4.ok || r4.data?.regroupe) return r4;
    }
  }
  // Enseignant dont les classes ont été rattachées à cette école : son
  // compte d'école n'a pas de mot de passe à lui. Son numéro et son mot de
  // passe habituels passent par son espace personnel.
  const code = String(schoolId || "").trim().toLowerCase();
  if (/^[0-9]{8,15}$/.test(numero) && numero !== code) {
    const perso = await fetchEtatEcole(numero);
    if (perso.typeEspace === "enseignant") {
      const r3 = await connexionParEspacePersonnel({ numero, mdp, codeVise: code });
      if (r3) return r3;
    }
  }
  return bloque || r2;
}

// Identifiant du seul compte enseignant actif de l'école dont la fiche porte
// ce numéro (RPC publique login_pour_telephone), sinon null. Une erreur (base
// pas encore migrée, réseau) vaut null : la connexion continue comme avant.
async function loginParTelephone(schoolId, numero) {
  try {
    const { data, error } = await getSupabase()
      .rpc("login_pour_telephone", { p_code: schoolId, p_numero: numero });
    return !error && typeof data === "string" && data ? data : null;
  } catch {
    return null;
  }
}

// Connexion superadmin (transversal, sans école).
export function superadminLogin({ login, mdp }) {
  return connexionParEmail(superadminEmailFor(login), mdp, null);
}

// Connexion d'un agent de l'État (code « etat », sans école).
export function etatLogin({ login, mdp }) {
  return connexionParEmail(etatEmailFor(login), mdp, null);
}

// Observe l'état d'auth Supabase ; appelle cb(utilisateur|null). Renvoie un cleanup.
//
// Réseau faible : l'ouverture de l'app n'attend plus le réseau. Le compte
// mémorisé de la session enregistrée s'affiche aussitôt, la vérification
// serveur suit. Une vérification qui échoue faute de réseau ne déconnecte
// plus (elle vidait aussi le miroir hors ligne, à re-télécharger en entier) :
// seule une réponse du serveur (compte introuvable, poste désactivé) ou une
// vraie fin de session ramène à l'écran de connexion.
export async function watchAuthState(callback) {
  const sb = getSupabase();
  let dernier; // JSON du dernier état transmis (undefined : rien encore)

  // N'appelle cb que si l'état change : un compte identique renvoyé par la
  // vérification ne re-déclenche ni rendu ni rechargement.
  const transmettre = async (compte) => {
    const json = JSON.stringify(compte);
    if (json === dernier) return;
    dernier = json;
    if (compte) memoriserCompte(compte);
    else oublierCompte();
    callback(compte);
  };

  // Compte serveur de la session : null = pas de session, compte introuvable
  // ou poste désactivé (traité comme déconnecté) ; undefined = serveur
  // injoignable — on ne conclut rien et on garde l'état affiché.
  const resoudre = async (session) => {
    if (!session?.user) return null;
    try {
      const codeConnu = lireCompteMemorise(session.user.id)?.schoolId || null;
      const compte = await chargerCompte(sb, session.user.id, codeConnu);
      return !compte || compte.desactive ? null : compte;
    } catch {
      return undefined;
    }
  };
  const verifier = async (session) => {
    const compte = await resoudre(session);
    if (compte !== undefined) await transmettre(compte);
  };

  // 1) Ouverture immédiate sur le compte mémorisé, s'il est bien celui de la
  //    session enregistrée sur l'appareil (lue sans réseau).
  const memorise = lireCompteMemorise(uidSessionEnregistree());
  if (memorise) await transmettre(memorise);

  // 2) Session officielle : getSession() renouvelle un jeton expiré (réseau).
  const { data: { session }, error } = await sb.auth.getSession();
  if (session) {
    // App déjà ouverte sur le compte mémorisé : la vérification ne bloque rien.
    if (memorise) verifier(session).catch(() => {});
    else await verifier(session);
  } else if (!(error && isAuthRetryableFetchError(error))) {
    await transmettre(null);
  }
  // Jeton expiré et réseau absent : la session est gardée, supabase-js la
  // renouvellera au retour du réseau (TOKEN_REFRESHED ci-dessous). Sans
  // compte mémorisé, rien ne peut s'afficher d'ici là : écran de connexion.
  if (dernier === undefined) await transmettre(null);

  const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
    // INITIAL_SESSION : déjà traité par getSession() ci-dessus — le résoudre
    // une seconde fois doublait les requêtes du démarrage.
    if (event === "INITIAL_SESSION") return;
    // Différé : supabase-js déconseille d'appeler ses API dans ce rappel.
    setTimeout(() => {
      if (!session?.user) { transmettre(null).catch(() => {}); return; }
      // Connexion par le formulaire : connexionParEmail vient de lire et de
      // mémoriser ce compte — inutile de le relire. (SIGNED_IN revient aussi
      // quand l'onglet reprend le focus : même économie.)
      const memo = event === "SIGNED_IN" ? lireCompteMemorise(session.user.id) : null;
      (memo ? transmettre(memo) : verifier(session)).catch(() => {});
    }, 0);
  });
  return () => sub.subscription.unsubscribe();
}

// En ligne, les saisies encore en file partent AVANT la révocation : après,
// faute de session, elles attendraient que ce compte se reconnecte sur cet
// appareil. Borné : un réseau lent ne retient pas la déconnexion.
async function laisserPartirLaFile() {
  if (!powerSyncConfigured || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
  try {
    const { attendreRemontee, synchroOuverte } = await import("./powersync/client");
    if (synchroOuverte()) await attendreRemontee(DELAI_ENVOI_FILE);
  } catch { /* rien à attendre */ }
}

// Saisies de ce compte pas encore envoyées (file hors ligne et saisies mises
// de côté) : une déconnexion hors ligne les laisse sur l'appareil.
export async function compterSaisiesNonEnvoyees() {
  if (!powerSyncConfigured) return 0;
  const deCote = compterSaisiesDeCote(lireProprietaire());
  try {
    const { getPowerSync, synchroOuverte } = await import("./powersync/client");
    if (!synchroOuverte()) return deCote;
    // Borné : une base locale qui ne répond pas ne retient pas la déconnexion.
    const stats = await Promise.race([
      getPowerSync().getUploadQueueStats(),
      new Promise((fin) => setTimeout(() => fin(null), 2000)),
    ]);
    return (stats?.count || 0) + deCote;
  } catch {
    return deCote;
  }
}

export async function signOut() {
  const fin = deconnecterSession();
  deconnexionEnCours = fin.catch(() => {});
  return fin;
}

async function deconnecterSession() {
  // Oublié même si la révocation échoue (hors ligne) : au prochain lancement,
  // l'app ne s'ouvrira plus d'office sur ce compte.
  oublierCompte();
  // Absences annoncées gardées pour l'appel sans réseau : ce que les parents
  // ont écrit ne reste pas sur l'appareil.
  oublierAnnoncesGardees();
  oublierEvenementsGardes();
  // Mes écoles : l'appareil oublie aussi les autres écoles gardées (tout de
  // suite, réseau ou pas) ; leurs sessions sont fermées pendant le même délai.
  const ecoles = fermerSessionsGardees(oublierEcoles());
  const finEcoles = new Promise((fin) => setTimeout(fin, DELAI_DESABONNEMENT));
  // Avant la révocation (il faut encore la session) et borné : un réseau
  // lent ne retient pas la déconnexion plus de quelques secondes. Les
  // saisies en file partent pendant ce temps.
  const file = laisserPartirLaFile();
  // Notifications faites sans réseau : elles partent pendant ce temps aussi ;
  // celles qui restent attendent le retour de ce compte sur l'appareil.
  const notifications = envoyerNotificationsEnAttente();
  await Promise.race([seDesabonnerDesPush(), new Promise((fin) => setTimeout(fin, DELAI_DESABONNEMENT))]);
  // Même échéance que le désabonnement (partie en même temps) : rien de plus.
  await Promise.race([ecoles, finEcoles]);
  await Promise.race([notifications, finEcoles]);
  await file;
  const sb = getSupabase();
  await sb.auth.signOut(CET_APPAREIL);
}
