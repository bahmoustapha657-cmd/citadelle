// ── Mes écoles sur cet appareil : côté Supabase ─────────────────────────────
// Ajouter une autre école où l'on enseigne (code + identifiant + mot de passe
// de cette école, une fois par appareil), l'ouvrir d'un appui, la retirer.
// Les règles de la liste et le pourquoi (pas de lien en base entre deux
// écoles) sont dans ecoles-appareil.js.
//
// Tout ce qui touche une session gardée passe d'abord par un client JETABLE
// (session en mémoire, aucun rappel côté application) : la session de
// l'application n'est remplacée qu'une fois l'autre école vérifiée — un mot de
// passe refusé, une session expirée ou un compte désactivé laissent
// l'enseignant là où il est.
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { creerClientEphemere, getSupabase } from "../supabaseClient";
import { emailFor } from "../backend";
import { identifiantConnexion } from "../comptes-parents";
import {
  CET_APPAREIL, chargerCompte, fermerSessionsGardees, fetchEtatEcole, msgCompteBloque, msgEcoleHorsService,
  ouvrirSessionEcole,
} from "./auth-supabase";
import { fileEnvoiVide } from "./espaces-supabase";
import {
  MAX_ECOLES_APPAREIL, ecoleGardee, enregistrerEcole, ficheCompte, jetonsSession, noterChangement,
  remplacerSession, retirerEcole,
} from "./ecoles-appareil";
import i18n from "../i18n";

const erreur = (cle, params) => new Error(i18n.t(`shell.schools.${cle}`, params));

const horsLigne = () => typeof navigator !== "undefined" && navigator.onLine === false;

// Identifiants à essayer, dans l'ordre de la connexion ordinaire (ecoleLogin) :
// l'identifiant tel quel ou l'e-mail du compte, le numéro à 9 chiffres, puis
// le compte enseignant dont la FICHE porte ce numéro (ancien identifiant).
async function identifiantsAEssayer(jetable, saisie, code) {
  if (saisie.includes("@")) {
    const { data, error } = await jetable.rpc("login_pour_email", { p_code: code, p_email: saisie });
    // E-mail inconnu : null sans erreur (même message qu'un mauvais mot de
    // passe, plus bas) ; une erreur, c'est le réseau ou le serveur.
    if (error) throw erreur("errNetwork");
    return typeof data === "string" && data ? [data] : [];
  }
  const essais = [saisie];
  const numero = identifiantConnexion(saisie);
  if (numero !== saisie) essais.push(numero);
  if (/^6[0-9]{8}$/.test(numero)) {
    try {
      const { data } = await jetable.rpc("login_pour_telephone", { p_code: code, p_numero: numero });
      if (typeof data === "string" && data && !essais.includes(data)) essais.push(data);
    } catch { /* base pas encore migrée : les essais précédents suffisent */ }
  }
  return essais;
}

// Ajoute une école où le compte ouvert (`actuel`, compte de session) enseigne
// aussi. `ecoleActuelle` : { code, nom } de l'école ouverte, pour la liste.
// Renvoie la fiche de l'école ajoutée ; lève une erreur lisible sinon.
export async function ajouterEcole({ codeEcole, identifiant, mdp }, actuel, ecoleActuelle = {}) {
  if (horsLigne()) throw erreur("errOffline");
  const saisi = String(codeEcole || "").trim();
  const id = String(identifiant || "").trim();
  if (!saisi || !id || !mdp) throw erreur("errMissing");
  if (actuel?.role !== "enseignant") throw erreur("errNotTeacherHere");

  const etat = await fetchEtatEcole(saisi);
  if (etat.rattache || etat.typeEspace === "enseignant") throw erreur("errPersonalSpace");
  if (etat.statut) throw new Error(msgEcoleHorsService(etat.statut));
  if (!etat.code || !etat.info) throw erreur("errUnknownSchool");
  const code = etat.code;
  if (code === actuel.schoolId) throw erreur("errSameSchool");

  const jetable = creerClientEphemere();
  let auth = null;
  let bloque = false;
  for (const login of await identifiantsAEssayer(jetable, id, code)) {
    const { data, error } = await jetable.auth.signInWithPassword({ email: emailFor(login, code), password: mdp });
    if (!error && data?.session) { auth = data; break; }
    if (error && isAuthRetryableFetchError(error)) throw erreur("errNetwork");
    if (error?.code === "user_banned") bloque = true;
  }
  if (!auth) throw new Error(bloque ? msgCompteBloque() : i18n.t("auth.wrongCredentials"));

  // Refus après connexion : la session tout juste ouverte est refermée.
  const refuser = async (err) => {
    await jetable.auth.signOut(CET_APPAREIL).catch(() => {});
    throw err;
  };
  let compte;
  try {
    compte = await chargerCompte(jetable, auth.user.id, code);
  } catch {
    return refuser(new Error(i18n.t("auth.errInterrupted")));
  }
  if (!compte || compte.desactive) return refuser(erreur(compte?.desactive ? "errDisabled" : "errUnknownAccount"));
  if (compte.role !== "enseignant") return refuser(erreur("errNotTeacher"));

  const fiche = ficheCompte(compte, { code, nom: etat.info.nom });
  const r = enregistrerEcole(ficheCompte(actuel, ecoleActuelle), fiche, auth.session);
  if (r.erreur) return refuser(r.erreur === "max" ? erreur("errMax", { max: MAX_ECOLES_APPAREIL }) : erreur("errAdd"));
  // La session reste ouverte côté serveur : c'est elle que l'appareil garde.
  return fiche;
}

// Ouvre l'école gardée `uid` à la place de l'école ouverte (`uidActuel`).
// Renvoie le compte de session de l'école ouverte ; lève une erreur lisible
// sinon (l'enseignant reste alors dans son école). L'appelant recharge l'app.
export async function ouvrirEcole(uid, uidActuel) {
  if (horsLigne()) throw erreur("errOffline");
  if (!(await fileEnvoiVide())) throw erreur("errPending");
  const cible = ecoleGardee(uidActuel, uid);
  if (!cible) throw erreur("errExpired");

  // 1) Session gardée vérifiée — et renouvelée si besoin — à part.
  const jetable = creerClientEphemere();
  const { data: v, error: vErr } = await jetable.auth.setSession(cible.session);
  if (vErr || !v?.session) {
    if (vErr && isAuthRetryableFetchError(vErr)) throw erreur("errNetwork");
    retirerEcole(uidActuel, uid);
    throw erreur("errExpired");
  }
  const neuve = jetonsSession(v.session);
  // Le jeton de renouvellement d'avant vient peut-être d'être consommé.
  remplacerSession(uid, neuve);

  let compte;
  try {
    compte = await chargerCompte(jetable, uid, cible.ecoleCode);
  } catch {
    throw erreur("errNetwork");
  }
  if (!compte || compte.desactive) {
    fermerSessionsGardees([retirerEcole(uidActuel, uid)].filter(Boolean)).catch(() => {});
    throw erreur(compte?.desactive ? "errDisabled" : "errUnknownAccount");
  }

  // 2) Session quittée, figée : plus aucun renouvellement automatique ne doit
  //    en consommer le jeton entre sa copie et le changement.
  const sb = getSupabase();
  await sb.auth.stopAutoRefresh().catch(() => {});
  const reprendre = () => sb.auth.startAutoRefresh().catch(() => {});
  const { data: { session: quittee } } = await sb.auth.getSession();
  if (!quittee || quittee.user?.id !== uidActuel) {
    await reprendre();
    throw erreur("errSwitch");
  }

  // 3) L'application passe à l'autre école.
  const ouverte = await ouvrirSessionEcole(neuve, compte, uidActuel);
  // Noté AVANT de relancer le renouvellement automatique : la copie gardée de
  // la session ouverte disparaît avant que l'application ne la renouvelle.
  if (ouverte) {
    noterChangement(uidActuel, quittee, uid, ficheCompte(compte, { code: cible.ecoleCode, nom: cible.ecoleNom }));
  }
  await reprendre();
  if (!ouverte) throw erreur("errNetwork");
  // Le rechargement qui suit repart sur le code de l'école ouverte.
  try {
    if (compte.schoolId) localStorage.setItem("LC_schoolId", compte.schoolId);
  } catch { /* stockage refusé : la session le reposera */ }
  return compte;
}

// Retire une école de la liste du compte ouvert ; sa session est fermée côté
// serveur si le réseau le permet.
export async function retirerEcoleAppareil(uid, uidActuel) {
  const session = retirerEcole(uidActuel, uid);
  if (session) await fermerSessionsGardees([session]);
}
