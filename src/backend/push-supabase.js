// ── Notifications push via Supabase ─────────────────────────────────────────
// Abonnement : enregistre la souscription du navigateur dans `push_subs`.
// Envoi : délègue à l'Edge Function `push` (clé VAPID privée côté serveur).
import { getSupabase } from "../supabaseClient";
import { abonnementAndroid, jetonAndroid } from "./application-android";
import { etatNotifications, retirerAbonnementNavigateur } from "./push-navigateur";
import { envoyerOuGarder } from "./notifications-differees";

async function ecoleIdParCode(sb, code) {
  const { data } = await sb.from("ecoles").select("id").eq("code", code).maybeSingle();
  return data?.id || null;
}

async function abonnementNavigateur() {
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: import.meta.env.VITE_VAPID_PUBLIC_KEY,
  });
  return sub.toJSON();
}

// Enregistre l'adresse de CET appareil : une ligne par appareil. L'application
// Android reçoit par Firebase : elle ne s'abonne pas en plus à Web Push.
async function enregistrerAbonnement(utilisateurCo, sid) {
  const sb = getSupabase();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return;
  const ecoleId = await ecoleIdParCode(sb, sid);
  if (!ecoleId) return;
  const jeton = jetonAndroid();
  const subscription = jeton ? abonnementAndroid(jeton) : await abonnementNavigateur();
  // role / poste_cle : la base les recalcule depuis le compte et refuse une
  // autre école que celle du compte (push-subs-verrou.sql) ; l'Edge push
  // relit `comptes` avant d'envoyer.
  await sb.from("push_subs").upsert({
    ecole_id: ecoleId, user_id: user.id, subscription,
    role: utilisateurCo.role, nom: utilisateurCo.nom,
    // Postes flexibles : la clé du poste sert de dimension de ciblage
    // (postes système = mêmes clés que les rôles historiques).
    poste_cle: utilisateurCo.posteCle || utilisateurCo.role,
    updated_at: new Date().toISOString(),
  });
}

// Demande l'autorisation puis abonne ce navigateur ; renvoie l'état obtenu.
export async function sAbonnerAuxPush(utilisateurCo, sid) {
  try {
    if (jetonAndroid()) {
      await enregistrerAbonnement(utilisateurCo, sid);
      return "granted";
    }
    if (etatNotifications() === "indisponible") return "indisponible";
    const perm = await Notification.requestPermission();
    if (perm === "granted") await enregistrerAbonnement(utilisateurCo, sid);
    return perm;
  } catch {
    // L'abonnement push est optionnel.
    return etatNotifications();
  }
}

// Au démarrage : une session restaurée ne repasse pas par la connexion, et
// l'appareil restait sans abonnement. Déjà autorisé, il se réabonne sans rien
// demander.
export async function rafraichirAbonnementPush(utilisateurCo, sid) {
  try {
    if (jetonAndroid() || etatNotifications() === "granted") await enregistrerAbonnement(utilisateurCo, sid);
  } catch {
    // L'abonnement push est optionnel.
  }
}

// Déconnexion : retire l'abonnement de CE navigateur (push-navigateur.js),
// pour qu'un appareil partagé ne reçoive plus les notifications du compte
// qui s'en va. Appelée AVANT la révocation de la session (signOut).
export async function seDesabonnerDesPush() {
  try {
    const jeton = jetonAndroid();
    if (jeton) await getSupabase().from("push_subs").delete().eq("endpoint", abonnementAndroid(jeton).endpoint);
    await retirerAbonnementNavigateur({ sb: getSupabase(), navigateur: globalThis.navigator });
  } catch {
    // Best-effort : la déconnexion ne doit jamais en dépendre.
  }
}

// `eleveId` : obligatoire quand `cibles` contient "parent" — seuls les parents
// rattachés à cet élève sont notifiés (l'Edge refuse la cible "parent" seule).
// Sans réseau, gardée sur l'appareil et envoyée au retour du réseau
// (notifications-differees.js). Renvoie "ok", "gardee" ou "refus".
export async function envoyerPush(cibles, titre, corps, url = "/", { eleveId = null } = {}) {
  const sid = localStorage.getItem("LC_schoolId");
  if (!sid) return "refus";
  return envoyerOuGarder({
    type: "push",
    body: { schoolId: sid, cibles, titre, corps, url, ...(eleveId ? { eleveId } : {}) },
  });
}

// Push ciblé sur des utilisateurs précis (messagerie interne individuelle).
// `appel` ({ id, nom }) : appel entrant, livré en priorité haute et affiché avec
// insistance. `appelFin` (id) : l'appelant a renoncé.
export async function envoyerPushUtilisateurs(userIds, titre, corps, url = "/", { appel = null, appelFin = null } = {}) {
  const sid = localStorage.getItem("LC_schoolId");
  if (!sid || !userIds?.length) return;
  try {
    await getSupabase().functions.invoke("push", {
      body: { schoolId: sid, userIds, titre, corps, url, ...(appel ? { appel } : {}), ...(appelFin ? { appelFin } : {}) },
    });
  } catch { /* best-effort */ }
}

// Push à tout le personnel (messagerie interne « tout le personnel »).
export async function envoyerPushTousStaff(titre, corps, url = "/") {
  const sid = localStorage.getItem("LC_schoolId");
  if (!sid) return;
  try {
    await getSupabase().functions.invoke("push", {
      body: { schoolId: sid, tousStaff: true, titre, corps, url },
    });
  } catch { /* best-effort */ }
}
