// Jeu de données des tests de bout en bout : UNE école de test, créée par
// les mêmes chemins que la production (Edge Function `inscription`, puis
// `account-manage` pour le comptable), sur la base Supabase LOCALE de la CI.
// Jamais d'adresse de production ici : les URL et clés viennent de
// `supabase status` (cf. job e2e de .github/workflows/ci.yml).
import { createClient } from "@supabase/supabase-js";
import { toRow } from "../src/backend/collection-map.js";
import { calcMoisAnnee } from "../src/constants.js";
import { payloadCompteParent } from "../src/comptes-parents.js";
import { emailFor, superadminEmailFor } from "../supabase/_brand.mjs";

export const SUPABASE_URL = process.env.E2E_SUPABASE_URL || "http://127.0.0.1:54321";
const ANON_KEY = process.env.E2E_ANON_KEY;
const SERVICE_ROLE_KEY = process.env.E2E_SERVICE_ROLE_KEY;

export const ECOLE = { nom: "Ecole E2E", code: "ecole-e2e" };
// Année officielle de l'école : déjà terminée (fin prévue 1er juillet 2026),
// donc clôturable quel que soit le jour du test.
export const ANNEE = "2025-2026";
export const ANNEE_SUIVANTE = "2026-2027";
export const DIRECTION = { login: "direction", mdp: "E2e-Direction-2026", nom: "Direction" };
export const COMPTABLE = { login: "compta", mdp: "E2e-Comptable-2026", nom: "Caissier Test" };

// Collège, une classe, une mensualité : de quoi encaisser sans ambiguïté.
export const SECTION = "college";
export const CLASSE = "7ème A";
export const MENSUALITE = 75000;
export const ELEVES = [
  { nom: "DIALLO", prenom: "Aminata", sexe: "F", matricule: "E2E-001" },
  { nom: "BAH", prenom: "Ibrahima", sexe: "M", matricule: "E2E-002" },
];
// Élève d'une autre classe, réservée au scénario hors ligne : ses notes ne
// se mêlent pas à celles que vérifie notes.spec.js.
export const CLASSE_HORS_LIGNE = "7ème B";
export const ELEVE_HORS_LIGNE = { nom: "CAMARA", prenom: "Fatou", sexe: "F", matricule: "E2E-003" };
// Élève supprimé depuis « un autre poste » pendant qu'on l'encaisse
// (fiche-supprimee.spec.js) : même classe que DIALLO, donc même tarif.
export const ELEVE_SUPPRIME = { nom: "SOW", prenom: "Mamadou", sexe: "M", matricule: "E2E-004" };
// Suppression d'une fiche (suppression-eleve.spec.js), dans une classe à
// part : ces élèves ne se mêlent à aucun autre parcours.
export const CLASSE_SUPPRESSION = "7ème C";
// Inscription encaissée, inscrite au journal de caisse : sa fiche ne se
// supprime pas (on déclare son départ).
export const ELEVE_ENCAISSE = { nom: "KABA", prenom: "Mariama", sexe: "F", matricule: "E2E-005" };
export const INSCRIPTION = 50000;
// Rien d'encaissé (fiche créée par erreur) : la suppression reste possible.
export const ELEVE_SANS_ENCAISSEMENT = { nom: "TOURE", prenom: "Sekou", sexe: "M", matricule: "E2E-006" };
// Élève dont la ligne de journal de caisse échoue à l'encaissement
// (encaissement-journal-attente.spec.js) : même classe, même tarif. Matricule
// à part : la base refuse un matricule en double dans l'école.
export const ELEVE_JOURNAL = { nom: "KEITA", prenom: "Mariama", sexe: "F", matricule: "E2E-007" };
export const MATIERES = [
  { nom: "Mathématiques", coefficient: 4 },
  { nom: "Français", coefficient: 3 },
];
// Paiement en ligne (paiement-en-ligne.spec.js) : le parent de BAH paie par
// le fournisseur « simulation », frais de 3 % à sa charge.
export const PARENT = { login: "parent.bah", mdp: "E2e-Parent-2026" };
export const FRAIS_POURCENT = 3;

function verifierEnv() {
  if (!ANON_KEY || !SERVICE_ROLE_KEY) {
    throw new Error("E2E_ANON_KEY / E2E_SERVICE_ROLE_KEY absentes : lancer contre une base Supabase locale (supabase status).");
  }
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(SUPABASE_URL)) {
    throw new Error(`Refus : les tests e2e ne tournent que sur une base LOCALE (reçu ${SUPABASE_URL}).`);
  }
}

const sansSession = { auth: { persistSession: false, autoRefreshToken: false } };

export function clientAdmin() {
  verifierEnv();
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, sansSession);
}

// Visiteur sans compte : ce que voit n'importe qui sur Internet.
export function clientVisiteur() {
  verifierEnv();
  return createClient(SUPABASE_URL, ANON_KEY, sansSession);
}

// Client connecté comme un utilisateur de l'école : la RLS s'applique,
// exactement comme dans le navigateur.
// `code` : une autre école que celle des parcours (espace enseignant).
export async function clientConnecte({ login, mdp, code = ECOLE.code }) {
  verifierEnv();
  const sb = createClient(SUPABASE_URL, ANON_KEY, sansSession);
  const { error } = await sb.auth.signInWithPassword({ email: emailFor(login, code), password: mdp });
  if (error) throw new Error(`Connexion ${login} impossible : ${error.message}`);
  return sb;
}

async function appelerFonction(nom, corps, jeton = ANON_KEY) {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/${nom}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON_KEY, Authorization: `Bearer ${jeton}` },
    body: JSON.stringify(corps),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.error) throw new Error(`${nom} : HTTP ${r.status} ${data.error || ""}`);
  return data;
}

// Inscription publique, réponse brute (refus compris) : { status, data }.
export async function appelerInscription(corps) {
  verifierEnv();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/inscription`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` },
    body: JSON.stringify(corps),
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

export async function ecoleId(admin = clientAdmin()) {
  const { data, error } = await admin.from("ecoles").select("id").eq("code", ECOLE.code).single();
  if (error) throw error;
  return data.id;
}

// Crée l'école et ses données si elles n'existent pas encore (idempotent :
// relancer les tests sur la même base ne duplique rien).
export async function preparerEcole() {
  const admin = clientAdmin();
  const { data: existe } = await admin.from("ecoles").select("id").eq("code", ECOLE.code).maybeSingle();
  if (existe) return existe.id;

  // 1. Inscription publique, comme le formulaire « Créer mon école ».
  await appelerFonction("inscription", {
    nomEcole: ECOLE.nom, ville: "Conakry", pays: "Guinée", responsable: "Responsable Test",
    telephone: "620000000", email: "e2e@example.com",
    adminLogin: DIRECTION.login, adminMdp: DIRECTION.mdp,
  });
  const id = await ecoleId(admin);
  const { data: ec } = await admin.from("ecoles").select("extra").eq("id", id).single();
  await admin.from("ecoles").update({ extra: { ...(ec?.extra || {}), anneeScolaire: ANNEE } }).eq("id", id);

  // 2. La direction a déjà fait sa première connexion (mot de passe choisi) :
  //    les parcours métier ne repassent pas par l'écran de changement.
  await admin.from("comptes").update({ premiere_co: false }).eq("ecole_id", id).eq("login", DIRECTION.login);

  // 3. Comptable créé par la direction, via la même Edge Function que
  //    l'écran Comptes & Postes.
  const direction = await clientConnecte(DIRECTION);
  const { data: { session } } = await direction.auth.getSession();
  await appelerFonction("account-manage", {
    action: "create", login: COMPTABLE.login, mdp: COMPTABLE.mdp, role: "comptable",
    nom: COMPTABLE.nom, label: "Comptable", statut: "Actif",
  }, session.access_token);
  await admin.from("comptes").update({ premiere_co: false }).eq("ecole_id", id).eq("login", COMPTABLE.login);

  // 4. Classe, tarif et élèves, écrits par la direction (RLS) sous la forme
  //    exacte que l'app produit (toRow de collection-map).
  const ligne = (table, item) => ({ ...toRow(table, item).row, ecole_id: id, section: SECTION });
  const ecrire = async (table, lignes) => {
    const { error } = await direction.from(table).insert(lignes);
    if (error) throw new Error(`${table} : ${error.message}`);
  };
  await ecrire("classes", [
    ligne("classes", { nom: CLASSE }), ligne("classes", { nom: CLASSE_HORS_LIGNE }), ligne("classes", { nom: CLASSE_SUPPRESSION }),
  ]);
  await ecrire("matieres", MATIERES.map((m) => ligne("matieres", m)));
  await ecrire("tarifs", [ligne("tarifs", { classe: CLASSE, montant: MENSUALITE })]);
  await ecrire("eleves", [
    ...[...ELEVES, ELEVE_SUPPRIME, ELEVE_JOURNAL].map((e) => ligne("eleves", { ...e, classe: CLASSE, statut: "Actif", inscriptionPayee: true })),
    ligne("eleves", { ...ELEVE_HORS_LIGNE, classe: CLASSE_HORS_LIGNE, statut: "Actif", inscriptionPayee: true }),
    ligne("eleves", {
      ...ELEVE_ENCAISSE, classe: CLASSE_SUPPRESSION, statut: "Actif",
      inscriptionPayee: true, inscriptionDate: "01/10/2025", inscriptionMontant: INSCRIPTION,
    }),
    ligne("eleves", { ...ELEVE_SANS_ENCAISSEMENT, classe: CLASSE_SUPPRESSION, statut: "Actif" }),
  ]);
  // Sa ligne au journal de caisse, telle que l'écrit l'encaissement
  // (paiements n'a pas de colonne section).
  const { data: encaisse, error: e1 } = await admin.from("eleves").select("id")
    .eq("ecole_id", id).eq("matricule", ELEVE_ENCAISSE.matricule).single();
  if (e1) throw e1;
  const { error: e2 } = await direction.from("paiements").insert({
    ...toRow("paiements", {
      annee: ANNEE, type: "inscription", statut: "encaisse", eleveId: encaisse.id,
      eleveNom: `${ELEVE_ENCAISSE.nom} ${ELEVE_ENCAISSE.prenom}`, classe: CLASSE_SUPPRESSION,
      mois: "inscription", libelle: "Inscription", montant: INSCRIPTION, date: "2025-10-01", auteur: COMPTABLE.nom,
    }).row,
    ecole_id: id,
  });
  if (e2) throw new Error(`paiements : ${e2.message}`);
  return id;
}

export const SUPERADMIN = { login: "e2e-superadmin", mdp: "E2e-Superadmin-2026" };
// Compte super-admin de test (transversal, sans école), créé une fois.
export async function preparerSuperadmin() {
  const admin = clientAdmin();
  const { data: existe } = await admin.from("comptes").select("id")
    .eq("role", "superadmin").eq("login", SUPERADMIN.login).maybeSingle();
  if (existe) return;
  const { data, error } = await admin.auth.admin.createUser({
    email: superadminEmailFor(SUPERADMIN.login), password: SUPERADMIN.mdp, email_confirm: true,
  });
  if (error) throw error;
  const { error: e2 } = await admin.from("comptes").insert({
    user_id: data.user.id, login: SUPERADMIN.login, nom: "EduGest E2E", role: "superadmin",
    ecole_id: null, statut: "Actif", premiere_co: false,
  });
  if (e2) throw e2;
}

// Lecture de contrôle (service_role : voit tout, indépendamment de la RLS).
export async function lireEleve(matricule) {
  const admin = clientAdmin();
  const { data, error } = await admin.from("eleves")
    .select("id, nom, prenom, extra").eq("ecole_id", await ecoleId(admin)).eq("matricule", matricule).single();
  if (error) throw error;
  return data;
}

export async function lireEcole() {
  const admin = clientAdmin();
  const { data, error } = await admin.from("ecoles").select("id, extra").eq("code", ECOLE.code).single();
  if (error) throw error;
  return data;
}

// Supprime une fiche élève « depuis un autre poste » (service_role).
export async function supprimerEleve(matricule) {
  const admin = clientAdmin();
  const { error } = await admin.from("eleves").delete().eq("ecole_id", await ecoleId(admin)).eq("matricule", matricule);
  if (error) throw error;
}

export async function lireNotes(eleveId) {
  const admin = clientAdmin();
  const { data, error } = await admin.from("notes").select("*").eq("eleve_id", eleveId);
  if (error) throw error;
  return data;
}

export async function lirePaiements(eleveId) {
  const admin = clientAdmin();
  const { data, error } = await admin.from("paiements").select("*").eq("eleve_id", eleveId);
  if (error) throw error;
  return data;
}

// Compte parent de BAH, créé par la direction comme depuis la fiche élève
// (le paiement en ligne, lui, est activé par la direction À L'ÉCRAN dans
// paiement-en-ligne.spec.js). Idempotent.
export async function preparerPaiementEnLigne() {
  const admin = clientAdmin();
  const id = await ecoleId(admin);
  const { data: existe } = await admin.from("comptes").select("id").eq("ecole_id", id).eq("login", PARENT.login).maybeSingle();
  if (!existe) {
    const eleve = await lireEleve(ELEVES[1].matricule);
    const direction = await clientConnecte(DIRECTION);
    const { data: { session } } = await direction.auth.getSession();
    const compte = payloadCompteParent({
      schoolId: ECOLE.code, login: PARENT.login, mdp: PARENT.mdp,
      eleves: [{ _id: eleve.id, nom: eleve.nom, prenom: eleve.prenom, classe: CLASSE, section: SECTION }],
      parent: { nom: "Parent Bah", telephone: "620000002" },
    });
    await appelerFonction("account-manage", { action: "create", ...compte }, session.access_token);
  }
  await admin.from("comptes").update({ premiere_co: false }).eq("ecole_id", id).eq("login", PARENT.login);
}

// Réglages de paiement de l'école de test (service_role : la table est
// fermée au navigateur).
export async function lirePaiementConfig() {
  const admin = clientAdmin();
  const { data, error } = await admin.from("paiement_config").select("*").eq("ecole_id", await ecoleId(admin)).maybeSingle();
  if (error) throw error;
  return data;
}

// Appel direct de l'Edge Function `paiement` au nom d'un compte, SANS lever
// d'erreur : les scénarios vérifient aussi ce que le serveur refuse.
export async function appelerPaiement(compte, corps) {
  const sb = await clientConnecte(compte);
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/paiement`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON_KEY, Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(corps),
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

// « Un autre poste » encaisse en caisse TOUS les mois de l'élève pendant
// que le parent est sur la page de paiement.
export async function encaisserToutEnCaisse(matricule) {
  const admin = clientAdmin();
  const { extra: ecole } = await lireEcole();
  const eleve = await lireEleve(matricule);
  const mens = Object.fromEntries(calcMoisAnnee(ecole?.moisDebut || "Octobre").map((m) => [m, "Payé"]));
  const { error } = await admin.from("eleves").update({ extra: { ...(eleve.extra || {}), mens } }).eq("id", eleve.id);
  if (error) throw error;
}

// L'opérateur (simulé) confirme le paiement, mais sa notification se perd
// et le parent ne revient pas : seul le rapprochement peut le voir.
export async function confirmerChezOperateurSansNotification(reference) {
  const admin = clientAdmin();
  const { data: p, error } = await admin.from("paiements_en_ligne").select("detail").eq("reference", reference).single();
  if (error) throw error;
  const { error: errMaj } = await admin.from("paiements_en_ligne")
    .update({ detail: { ...(p.detail || {}), simulation: "reussi" } }).eq("reference", reference);
  if (errMaj) throw errMaj;
}

export async function lirePaiementsEnLigne(eleveId) {
  const admin = clientAdmin();
  const { data, error } = await admin.from("paiements_en_ligne").select("*").eq("eleve_id", eleveId).order("created_at");
  if (error) throw error;
  return data;
}

// ── Une personne, plusieurs espaces (espaces-multiples.spec.js) ───────────
// Kadiatou SYLLA est parent d'élève ET enseignante : deux comptes, que la
// Direction relie. Elle se connecte comme parent puis passe à son espace
// enseignant sans mot de passe.
export const PERSONNE_PARENT = { login: "622555001", mdp: "E2e-Kadiatou-2026", nom: "Kadiatou SYLLA" };
export const PERSONNE_ENSEIGNANT = { login: "ens.622555001", mdp: "E2e-Kadiatou-Ens-2026", nom: "Kadiatou SYLLA" };

// Appel d'account-manage au nom d'un compte, SANS lever d'erreur : les
// scénarios de sécurité vérifient justement les refus (statut HTTP).
export async function appelerAccountManage(compte, corps) {
  const sb = await clientConnecte(compte);
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/account-manage`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON_KEY, Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(corps),
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

// Crée (une fois) les deux comptes de la personne, non reliés. Renvoie leurs id.
export async function preparerPersonneDeuxEspaces() {
  const admin = clientAdmin();
  const id = await ecoleId(admin);
  const ids = {};
  for (const [cle, compte, role, extra] of [
    ["parent", PERSONNE_PARENT, "parent", { label: "Parent" }],
    ["enseignant", PERSONNE_ENSEIGNANT, "enseignant", { label: "Enseignant", section: SECTION, sections: [SECTION] }],
  ]) {
    let { data: c } = await admin.from("comptes").select("id").eq("ecole_id", id).eq("login", compte.login).maybeSingle();
    if (!c) {
      const r = await appelerAccountManage(DIRECTION, {
        action: "create", login: compte.login, mdp: compte.mdp, role, nom: compte.nom, statut: "Actif", ...extra,
      });
      if (r.status !== 200) throw new Error(`Création ${compte.login} : HTTP ${r.status} ${r.data.error || ""}`);
      c = { id: r.data.id };
    }
    await admin.from("comptes").update({ premiere_co: false }).eq("id", c.id);
    ids[cle] = c.id;
  }
  return ids;
}

export async function lireCompte(compteId) {
  const { data, error } = await clientAdmin().from("comptes").select("id, personne_id, premiere_co").eq("id", compteId).single();
  if (error) throw error;
  return data;
}

export async function lireAudit(action) {
  const admin = clientAdmin();
  const { data, error } = await admin.from("audit").select("action, auteur, cible").eq("ecole_id", await ecoleId(admin)).eq("action", action);
  if (error) throw error;
  return data || [];
}

// ── Salaires cachés aux chefs de section (salaires-chefs-section.spec.js) ──
// Un chef de section (Direction primaire) ouvre l'onglet Enseignants : il ne
// doit pas voir le forfait mensuel d'un titulaire ; la Direction générale,
// qui lit la Comptabilité, si.
export const CHEF_PRIMAIRE = { login: "chef.primaire", mdp: "E2e-ChefPrimaire-2026", nom: "Chef Primaire" };
export const ENSEIGNANT_PRIMAIRE = { nom: "BALDE", prenom: "Ousmane", classeTitle: "CP A", montantForfait: 1500000 };
// Enseignant dont la paie n'existe QUE dans la table paie_enseignants (saisie
// par la Comptabilité) : prouve que les écrans la lisent bien là.
export const ENSEIGNANT_PRIMAIRE_2 = { nom: "KOUROUMA", prenom: "Mariama", classeTitle: "CP B" };
export const FORFAIT_2 = 1250000;

// Paie d'un enseignant telle qu'en base (service_role : hors RLS).
export async function lirePaie(enseignantId) {
  const { data, error } = await clientAdmin().from("paie_enseignants").select("id, ecole_id, extra").eq("id", enseignantId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function lireFicheEnseignant(nom) {
  const admin = clientAdmin();
  const { data, error } = await admin.from("enseignants").select("id, extra")
    .eq("ecole_id", await ecoleId(admin)).eq("section", "primaire").eq("nom", nom).single();
  if (error) throw error;
  return data;
}

// Crée (une fois) le compte du chef de section et les fiches des enseignants.
// Renvoie les id des deux fiches.
export async function preparerChefPrimaire() {
  const admin = clientAdmin();
  const id = await ecoleId(admin);
  let { data: c } = await admin.from("comptes").select("id").eq("ecole_id", id).eq("login", CHEF_PRIMAIRE.login).maybeSingle();
  if (!c) {
    const r = await appelerAccountManage(DIRECTION, {
      action: "create", login: CHEF_PRIMAIRE.login, mdp: CHEF_PRIMAIRE.mdp, role: "primaire",
      nom: CHEF_PRIMAIRE.nom, label: "Direction Primaire", statut: "Actif",
    });
    if (r.status !== 200) throw new Error(`Création ${CHEF_PRIMAIRE.login} : HTTP ${r.status} ${r.data.error || ""}`);
    c = { id: r.data.id };
  }
  await admin.from("comptes").update({ premiere_co: false }).eq("id", c.id);

  // Fiches écrites par la direction (RLS) sous la forme exacte que l'app
  // produit. La première porte son forfait, comme l'enregistre l'écran
  // Comptabilité → Enseignants : le déclencheur le range dans la table.
  const direction = await clientConnecte(DIRECTION);
  const ids = [];
  for (const ens of [ENSEIGNANT_PRIMAIRE, ENSEIGNANT_PRIMAIRE_2]) {
    let { data: fiche } = await admin.from("enseignants").select("id")
      .eq("ecole_id", id).eq("section", "primaire").eq("nom", ens.nom).maybeSingle();
    if (!fiche) {
      const { data, error } = await direction.from("enseignants").insert({
        ...toRow("enseignants", { ...ens, statut: "Titulaire" }).row, ecole_id: id, section: "primaire",
      }).select("id").single();
      if (error) throw new Error(`enseignants : ${error.message}`);
      fiche = data;
    }
    ids.push(fiche.id);
  }

  // La seconde : paie saisie par la Comptabilité directement dans la table.
  const comptable = await clientConnecte(COMPTABLE);
  const { error } = await comptable.from("paie_enseignants")
    .upsert({ id: ids[1], ecole_id: id, extra: { montantForfait: FORFAIT_2 } }, { onConflict: "id" });
  if (error) throw new Error(`paie_enseignants : ${error.message}`);
  return { ecoleId: id, ens1: ids[0], ens2: ids[1] };
}

// ── Calendrier en lecture seule (calendrier-bandeau.spec.js) ──
// Un poste qui lit le Calendrier sans pouvoir l'écrire. Poste et compte sont
// retirés à la fin : l'écran « Postes & droits » crée ses gabarits seulement
// dans une école qui n'a encore aucun poste.
export const LECTEUR = { login: "lecteur.calendrier", mdp: "E2e-Lecteur-2026", nom: "Lecteur Calendrier" };
const POSTE_LECTEUR = "lecteur-calendrier-e2e";

export async function retirerLecteurCalendrier() {
  const admin = clientAdmin();
  const ecole = await ecoleId(admin);
  const { data: compte } = await admin.from("comptes").select("id, user_id").eq("ecole_id", ecole).eq("login", LECTEUR.login).maybeSingle();
  if (compte) {
    await admin.from("comptes").delete().eq("id", compte.id);
    await admin.auth.admin.deleteUser(compte.user_id);
  }
  await admin.from("postes").delete().eq("ecole_id", ecole).eq("cle", POSTE_LECTEUR);
}

export async function preparerLecteurCalendrier() {
  await retirerLecteurCalendrier();
  const admin = clientAdmin();
  const { data: poste, error } = await admin.from("postes").insert({
    ecole_id: await ecoleId(admin), cle: POSTE_LECTEUR, label: "Lecteur du calendrier", permissions: { calendrier: "lecture" },
  }).select("id").single();
  if (error) throw new Error(`postes : ${error.message}`);
  const r = await appelerAccountManage(DIRECTION, {
    action: "create", login: LECTEUR.login, mdp: LECTEUR.mdp, role: "surveillant", posteId: poste.id,
    nom: LECTEUR.nom, label: "Lecteur du calendrier", statut: "Actif",
  });
  if (r.status !== 200) throw new Error(`Création ${LECTEUR.login} : HTTP ${r.status} ${r.data.error || ""}`);
  await admin.from("comptes").update({ premiere_co: false }).eq("id", r.data.id);
}
