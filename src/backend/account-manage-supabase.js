// ── Gestion de comptes via Supabase ─────────────────────────────────────────
// - create / reset_password : délégués à l'Edge Function `account-manage`
//   (privilèges admin, service_role côté serveur uniquement).
// - changement de SON propre mot de passe : direct (auth.updateUser).
// - role_settings de l'école : direct (update ecoles, RLS staff).
import i18n from "../i18n";
import { getSupabase } from "../supabaseClient";
import { powerSyncConfigured } from "./powersync/tables";
import { CET_APPAREIL, ajusterCompteMemorise } from "./auth-supabase";
import { fusionnerExtraEcole } from "./data-supabase";
import { motDePasseAgentChange } from "./etat-supabase";

// Exporté pour les actions propres aux comptes parents (backend/compte-parent.js).
export async function invoke(body, messageEchec) {
  const sb = getSupabase();
  const { data, error } = await sb.functions.invoke("account-manage", { body });
  if (error) {
    // 401 = jeton absent, expiré ou révoqué. La fonction ne répond JAMAIS 401
    // pour un manque de droits — c'est 403 — donc un 401 signifie que la
    // session est réellement morte. Sans ce traitement, l'écran restait
    // « connecté » et chaque clic rejouait le même échec, la console
    // empilant des 401 et un 400 sur /token?grant_type=refresh_token.
    // On termine la session pour ramener l'utilisateur à l'écran de connexion
    // — celle de CET appareil seulement : les autres n'y sont pour rien.
    if (error.context?.status === 401) {
      try { await sb.auth.signOut(CET_APPAREIL); } catch { /* session déjà perdue */ }
      throw new Error("Votre session a expiré. Reconnectez-vous.");
    }
    // L'Edge Function renvoie { error } avec un status non-2xx → message utile.
    let msg = messageEchec;
    try { msg = (await error.context?.json())?.error || msg; } catch { /* garde le défaut */ }
    throw new Error(msg);
  }
  if (!data?.ok) throw new Error(data?.error || messageEchec);
  return data;
}

export function creerCompte({ schoolId, login, mdp, role, nom, label, ...reste }) {
  return invoke(
    { action: "create", schoolId, login, mdp, role, nom, label, statut: "Actif", ...reste },
    `Création du compte ${login} impossible.`,
  );
}

// Départ d'un enseignant (Comptes & Postes → Comptes) : la Direction ferme
// son compte — connexion bloquée, classes retirées, rien d'effacé — ou le
// rouvre. Renvoie { statut, classes } (classes : nombre rendu au retour).
export function changerActivationCompte({ schoolId, compteId, actif }) {
  return invoke(
    { action: actif ? "reactiver_compte" : "desactiver_compte", schoolId, compteId },
    i18n.t(actif ? "comptesPostes.comptes.echecReactiver" : "comptesPostes.comptes.echecDesactiver"),
  );
}

// Réinitialisation d'un mot de passe depuis Comptes & Postes.
//
// SON PROPRE COMPTE : la voie administrateur passe par
// `auth.admin.updateUserById`, qui RÉVOQUE les jetons de rafraîchissement du
// compte visé — se viser soi-même revenait donc à se déconnecter en pleine
// action (401 en série, rafraîchissement en 400). On bascule sur
// `auth.updateUser`, qui fait exactement le même changement mais rend les
// nouveaux jetons AU NAVIGATEUR : la session survit.
// Le drapeau « changement à la première connexion » n'est pas posé dans ce
// cas — on vient de choisir le mot de passe soi-même, le redemander n'aurait
// aucun sens. C'est aussi ce qui distingue les deux voies côté métier :
// l'administrateur impose un mot de passe TEMPORAIRE à quelqu'un d'autre.
export async function reinitialiserMotDePasse({ schoolId, accountId, mdp }) {
  const sb = getSupabase();
  const { data: { user } } = await sb.auth.getUser();
  if (user) {
    const { data: cible } = await sb
      .from("comptes").select("user_id").eq("id", accountId).maybeSingle();
    if (cible?.user_id && cible.user_id === user.id) {
      const r = await changerMotDePassePerso(mdp);
      return { ok: true, perso: true, autresDeconnectes: r.autresDeconnectes };
    }
  }
  return invoke(
    { action: "reset_password", schoolId, accountId, mdp },
    "Réinitialisation impossible.",
  );
}

// Un utilisateur change SON propre mot de passe (pas besoin d'admin).
//
// LE CHANGEMENT DOIT CHASSER LES AUTRES SESSIONS.
// `auth.updateUser` remplace le mot de passe mais ne révoque AUCUNE session :
// un appareil déjà connecté le reste indéfiniment, sans jamais avoir à
// ressaisir quoi que ce soit. Constaté en vrai — deux personnes partageant un
// compte, le mot de passe changé d'un côté, l'accès toujours ouvert de
// l'autre. Or changer son mot de passe, c'est très souvent vouloir
// précisément mettre quelqu'un dehors.
//
// `signOut({ scope: "others" })` révoque toutes les sessions du compte SAUF
// celle qui appelle. C'est l'exact complément de ce qui manquait : l'ancienne
// voie administrateur, elle, coupait tout le monde y compris l'auteur du
// changement, ce qui le déconnectait lui-même.
// `agentEtat` : agent de l'État, sans ligne dans `comptes`.
export async function changerMotDePassePerso(nouveauMdp, { agentEtat = false } = {}) {
  const sb = getSupabase();
  const { error } = await sb.auth.updateUser({ password: nouveauMdp });
  if (error) throw new Error(error.message || "Changement de mot de passe impossible.");
  // Best-effort : le mot de passe est déjà changé, un échec ici ne doit pas
  // faire croire le contraire. Les autres appareils tomberont de toute façon
  // à l'expiration de leur jeton d'accès.
  let autresDeconnectes = true;
  try {
    const { error: e } = await sb.auth.signOut({ scope: "others" });
    if (e) autresDeconnectes = false;
  } catch { autresDeconnectes = false; }
  // Lever le drapeau première connexion sur son propre compte.
  const { data: { user } } = await sb.auth.getUser();
  if (user) {
    if (agentEtat) await motDePasseAgentChange(sb).catch(() => {});
    else await sb.from("comptes").update({ premiere_co: false }).eq("user_id", user.id);
    ajusterCompteMemorise(user.id, { premiereCo: false });
  }
  return { ok: true, autresDeconnectes };
}

// ── Postes flexibles (table `postes`, RLS : lecture staff, écriture direction) ─
async function ecoleIdDepuisCode(sb, schoolCode) {
  const { data, error } = await sb.from("ecoles").select("id").eq("code", schoolCode).maybeSingle();
  if (error || !data) throw new Error("École introuvable.");
  return data.id;
}

// Postes de l'école + nombre de comptes rattachés à chacun.
// Mode hors ligne : lecture du miroir local d'abord (frais — PowerSync
// streame en continu), repli réseau si la première sync n'a pas fini.
export async function chargerPostes(schoolCode) {
  const sb = getSupabase();
  if (powerSyncConfigured && schoolCode) {
    try {
      const ecoleId = localStorage.getItem(`LC_ecole_id_${schoolCode}`);
      if (ecoleId) {
        const { lirePostesLocal } = await import("./powersync/local-data");
        const locaux = await lirePostesLocal(ecoleId);
        if (locaux.length) {
          return locaux.map((p) => ({
            id: p.id, cle: p.cle, label: p.label, systeme: !!p.systeme, actif: !!p.actif,
            responsable: p.responsable || "",
            permissions: p.permissions || {}, nbComptes: p.nb_comptes ?? 0,
          }));
        }
      }
    } catch { /* miroir pas encore prêt → réseau */ }
  }
  const { data, error } = await sb.from("postes")
    .select("*, comptes(count)")
    .order("systeme", { ascending: false })
    .order("label");
  if (error) throw new Error(error.message || "Chargement des postes impossible.");
  return (data || []).map((p) => ({
    id: p.id, cle: p.cle, label: p.label, systeme: !!p.systeme, actif: !!p.actif,
    responsable: p.responsable || "",
    permissions: p.permissions || {}, nbComptes: p.comptes?.[0]?.count ?? 0,
  }));
}

// Recopie un poste dans ecoles.extra, là où les documents imprimés le lisent
// (chargerEcole étale extra dans schoolInfo) :
//   responsables[cle]   → nom imprimé sous le bloc de signature ;
//   libellesPostes[cle] → titre du bloc, si l'école a renommé le poste.
// Le libellé était jusqu'ici oublié : renommer « Bureau College » en « La
// Principale » ne changeait rien sur les papiers, et un poste créé par
// l'école n'y aurait figuré que sous sa clé technique.
// `poste: null` (suppression) retire les deux entrées : la matrice des
// signatures retombe alors sur le signataire d'origine au lieu d'imprimer un
// poste qui n'existe plus.
async function syncPosteDansEcole(sb, schoolCode, cle, poste) {
  const { data } = await sb.from("ecoles").select("id, extra").eq("code", schoolCode).maybeSingle();
  if (!data || !cle) return;
  const extraActuel = data.extra || {};
  const responsables = { ...(extraActuel.responsables || {}) };
  const libellesPostes = { ...(extraActuel.libellesPostes || {}) };
  const nom = (poste?.responsable || "").trim();
  const label = (poste?.label || "").trim();
  if (nom) responsables[cle] = nom; else delete responsables[cle];
  if (label) libellesPostes[cle] = label; else delete libellesPostes[cle];
  // Fusion en base des deux seules clés concernées : réécrire tout `extra`
  // effaçait les écritures faites entre-temps (ex. l'année officielle posée
  // par une clôture, pendant la création des postes par défaut).
  await fusionnerExtraEcole(sb, schoolCode, { responsables, libellesPostes });
}

// Crée ou met à jour un poste (RLS : direction/superadmin uniquement).
export async function sauverPoste(schoolCode, poste) {
  const sb = getSupabase();
  const champs = {
    cle: poste.cle, label: poste.label, actif: poste.actif !== false,
    systeme: !!poste.systeme, responsable: (poste.responsable || "").trim() || null,
    permissions: poste.permissions || {},
  };
  let id = poste.id;
  if (id) {
    const { error } = await sb.from("postes").update(champs).eq("id", id);
    if (error) throw new Error(error.message || "Enregistrement du poste impossible.");
  } else {
    const ecoleId = await ecoleIdDepuisCode(sb, schoolCode);
    const { data, error } = await sb.from("postes")
      .insert({ ...champs, ecole_id: ecoleId }).select("id").single();
    if (error) throw new Error(error.message || "Création du poste impossible.");
    id = data.id;
  }
  await syncPosteDansEcole(sb, schoolCode, champs.cle, champs).catch(() => {});
  return { ok: true, id };
}

// Supprime un poste SANS comptes rattachés (garde-fou côté client).
// `schoolCode` + `cle` : retire aussi le poste des documents imprimés.
export async function supprimerPoste(posteId, { schoolCode = "", cle = "" } = {}) {
  const sb = getSupabase();
  const { count, error: cErr } = await sb.from("comptes")
    .select("id", { count: "exact", head: true }).eq("poste_id", posteId);
  if (cErr) throw new Error(cErr.message || "Vérification du poste impossible.");
  if ((count ?? 0) > 0) throw new Error("Des comptes sont rattachés à ce poste — détachez-les d'abord.");
  const { error } = await sb.from("postes").delete().eq("id", posteId);
  if (error) throw new Error(error.message || "Suppression du poste impossible.");
  if (schoolCode && cle) await syncPosteDansEcole(sb, schoolCode, cle, null).catch(() => {});
  return { ok: true };
}

// E-mail réel d'un compte (connexion par e-mail) — update direct, RLS :
// direction / écriture admin_panel (comptes_write + comptes_guard).
export async function majEmailCompte(compteId, email) {
  const sb = getSupabase();
  const valeur = (email || "").trim().toLowerCase() || null;
  if (valeur && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valeur)) {
    throw new Error("Adresse e-mail invalide.");
  }
  const { error } = await sb.from("comptes").update({ email: valeur }).eq("id", compteId);
  if (error) {
    throw new Error(/idx_comptes_ecole_email|duplicate/i.test(error.message)
      ? "Cet e-mail est déjà utilisé par un autre compte de l'école."
      : error.message || "Enregistrement de l'e-mail impossible.");
  }
  return { ok: true };
}

// Nom qu'un compte imprime sous les blocs de signature des documents qu'il
// signe pour son poste — un poste peut porter plusieurs comptes (deux
// comptables) et chacun signe alors à son nom. Rangé dans comptes.extra :
// aucune migration. Vide : retiré, le responsable du poste reprend la main.
// `.select()` : un refus RLS ne lève pas d'erreur, il ne touche aucune ligne.
export async function majNomSignatureCompte(compteId, nom) {
  const sb = getSupabase();
  const valeur = String(nom || "").trim().replace(/\s+/g, " ");
  if (valeur.length > 80) throw new Error("Nom imprimé : 80 caractères au plus.");
  const { data, error } = await sb.from("comptes").select("extra").eq("id", compteId).maybeSingle();
  if (error || !data) throw new Error(error?.message || "Compte introuvable.");
  const extra = { ...(data.extra || {}) };
  if (valeur) extra.nomSignature = valeur; else delete extra.nomSignature;
  const { data: majs, error: e2 } = await sb.from("comptes").update({ extra }).eq("id", compteId).select("id");
  if (e2) throw new Error(e2.message || "Enregistrement du nom impossible.");
  if (!majs?.length) throw new Error("Enregistrement refusé : votre compte ne peut pas modifier ce compte.");
  return { ok: true };
}

// Rattache les comptes legacy (role enum) aux postes système de même clé —
// bootstrap des nouvelles écoles et rattrapage après création des postes.
export async function rattacherComptesAuxPostes(postes) {
  const sb = getSupabase();
  for (const poste of postes) {
    const { error } = await sb.from("comptes")
      .update({ poste_id: poste.id })
      .eq("role", poste.cle).is("poste_id", null);
    if (error) throw new Error(error.message || `Rattachement au poste ${poste.label} impossible.`);
  }
  return { ok: true };
}

// E-mail de la fiche d'un enseignant reporté sur son (ses) compte(s) : il
// peut alors se connecter avec, et « Mot de passe oublié » lui envoie le lien.
// L'identifiant du compte ne change pas. Un e-mail vidé sur la fiche ne
// retire rien du compte (seuls Comptes & Postes le font). Renvoie le nombre
// de comptes mis à jour ; lève l'erreur de majEmailCompte (doublon…).
export async function synchroniserEmailEnseignant(enseignantId, email) {
  const valeur = (email || "").trim().toLowerCase();
  if (!enseignantId || !valeur) return 0;
  const sb = getSupabase();
  const { data, error } = await sb.from("comptes").select("id, email")
    .eq("enseignant_id", enseignantId).eq("role", "enseignant");
  if (error) throw new Error(error.message || "Lecture du compte impossible.");
  const aMettreAJour = (data || []).filter((c) => (c.email || "").toLowerCase() !== valeur);
  for (const c of aMettreAJour) await majEmailCompte(c.id, valeur);
  return aMettreAJour.length;
}
