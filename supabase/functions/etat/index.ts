// ════════════════════════════════════════════════════════════════════════
//  EduGest — Edge Function : tableau de bord de l'État
// ════════════════════════════════════════════════════════════════════════
// Deux usages :
//  - les comptes des agents de l'État (ministère, IRE, DPE, DCE, DSEE), créés
//    et gérés par le superadmin EduGest, et par lui seul ;
//  - le calcul des chiffres d'une école (src/etat-chiffres.js, copié dans
//    _shared/app), demandé par le superadmin ou, chaque nuit, par la base
//    (pg_cron, migration tableau_bord_etat).
//
// Un agent n'a pas de ligne dans `comptes` : aucune règle d'accès des écoles
// ne le laisse entrer. Il lit son tableau par la fonction SQL etat_tableau.
//
// Corps (POST) :
//   { action: "creer_agent", login, nom, fonction, niveau, territoireId }
//   { action: "modifier_agent", agentId, nom, fonction, niveau, territoireId }
//   { action: "activer_agent", agentId, actif }
//   { action: "reinitialiser_agent", agentId }
//   { action: "calculer", ecoleId }
//
// Auth : jeton de session du superadmin, ou jeton de la base (x-etat-jeton,
// « calculer » seulement).
//
// Déploiement : supabase functions deploy etat --no-verify-jwt
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { transformRow } from "../_shared/app/src/backend/collection-map.js";
import { chiffresEcole } from "../_shared/app/src/etat-chiffres.js";
import { secretValide } from "../rappel-reinscriptions/cibles.ts";
import { DUREE_BLOCAGE } from "../account-manage/desactivation.ts";
import {
  eleveDepuisLigne, emailAgent, estUuid, motDePasseTemporaire, schoolInfoEtat, SELECT_ELEVE, validerFiche, validerLogin,
} from "./regles.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Plafond PostgREST : 1000 lignes par réponse.
const PAGE = 1000;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

type Admin = ReturnType<typeof createClient>;
type Ligne = Record<string, unknown>;

// Toutes les lignes d'une école, par pages. La page suivante reprend après le
// dernier id lu (et non à un rang) : une école a des dizaines de milliers de
// notes, et une saisie en cours de lecture ne décale rien.
async function toutLire(admin: Admin, table: string, colonnes: string, ecoleId: string, filtres: Record<string, string> = {}): Promise<Ligne[]> {
  const lues: Ligne[] = [];
  for (let apres = ""; ;) {
    let requete = admin.from(table).select(colonnes).eq("ecole_id", ecoleId);
    for (const [colonne, valeur] of Object.entries(filtres)) requete = requete.eq(colonne, valeur);
    if (apres) requete = requete.gt("id", apres);
    const { data, error } = await requete.order("id").limit(PAGE);
    if (error) throw new Error(`${table} : ${error.message}`);
    const page = (data || []) as unknown as Ligne[];
    lues.push(...page);
    if (page.length < PAGE) return lues;
    apres = String(page[page.length - 1].id);
  }
}

async function calculer(admin: Admin, ecoleId: string): Promise<Response> {
  const { data: ecole, error } = await admin.from("ecoles").select("id, extra").eq("id", ecoleId).maybeSingle();
  if (error) throw error;
  if (!ecole) return json({ error: "École introuvable." }, 404);
  const maintenant = new Date();
  const schoolInfo = schoolInfoEtat((ecole as { extra: Ligne | null }).extra, maintenant);
  const annee = schoolInfo.anneeScolaire;

  const convertir = (table: string) => (lignes: Ligne[]) => lignes.map((l) => transformRow(table, l));
  const [eleves, classes, enseignants, matieres, notes, absences] = await Promise.all([
    toutLire(admin, "eleves", SELECT_ELEVE, ecoleId).then((l) => l.map(eleveDepuisLigne)),
    toutLire(admin, "classes", "id, section, nom", ecoleId),
    toutLire(admin, "enseignants", "id, section, nom, prenom, civilite:extra->civilite", ecoleId),
    toutLire(admin, "matieres", "id, section, nom, coefficient, extra", ecoleId).then(convertir("matieres")),
    toutLire(admin, "notes", "id, section, eleve_id, matiere, type, periode, mois, note, annee, created_at", ecoleId, { annee }).then(convertir("notes")),
    toutLire(admin, "absences", "id, section, eleve_id, type, date, date_fin, justifie", ecoleId).then(convertir("absences")),
  ]);
  const donnees = chiffresEcole({ schoolInfo, annee, eleves, classes, enseignants, matieres, notes, absences, maintenant } as never);
  const { error: refus } = await admin.from("etat_chiffres")
    .upsert({ ecole_id: ecoleId, annee, donnees, calcule_le: maintenant.toISOString() } as never, { onConflict: "ecole_id,annee" });
  if (refus) throw refus;
  return json({ ok: true, annee, calculeLe: maintenant.toISOString() });
}

// L'appel vient-il de la base ?
async function jetonValide(admin: Admin, jeton: string): Promise<boolean> {
  const { data, error } = await admin.from("etat_calcul").select("jeton").eq("id", true).maybeSingle();
  if (error) throw error;
  return secretValide(jeton, (data as { jeton: string } | null)?.jeton);
}

async function estSuperadmin(admin: Admin, req: Request): Promise<boolean> {
  const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "").trim();
  if (!jwt) return false;
  const { data: { user }, error } = await admin.auth.getUser(jwt);
  if (error || !user) return false;
  const { data } = await admin.from("comptes").select("role").eq("user_id", user.id).eq("role", "superadmin").limit(1);
  return !!data?.length;
}

// Territoire qui ne convient pas au niveau, identifiant déjà pris : dits
// clairement ; le reste remonte tel quel.
const messageErreur = (e: { code?: string; message: string }) =>
  (e.code === "23505" ? "Cet identifiant est déjà utilisé." : e.message);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

  try {
    const corps = ((await req.json().catch(() => null)) || {}) as Ligne;
    const jeton = req.headers.get("x-etat-jeton");
    if (jeton) {
      if (corps.action !== "calculer" || !(await jetonValide(admin, jeton))) return json({ error: "Non autorisé." }, 401);
    } else if (!(await estSuperadmin(admin, req))) {
      return json({ error: "Accès réservé au superadmin EduGest." }, 403);
    }

    if (corps.action === "calculer") {
      if (!estUuid(corps.ecoleId)) return json({ error: "École introuvable." }, 404);
      return await calculer(admin, corps.ecoleId);
    }

    if (corps.action === "creer_agent") {
      const l = validerLogin(corps.login);
      if ("error" in l) return json(l, 400);
      const f = validerFiche(corps);
      if ("error" in f) return json(f, 400);
      const { data: pris } = await admin.from("etat_agents").select("id").eq("login", l.login).maybeSingle();
      if (pris) return json({ error: "Cet identifiant est déjà utilisé." }, 409);
      const mdp = motDePasseTemporaire();
      const { data: cree, error } = await admin.auth.admin.createUser({
        email: emailAgent(l.login), password: mdp, email_confirm: true, user_metadata: { login: l.login },
      });
      if (error || !cree?.user) return json({ error: error?.message || "Création du compte impossible." }, 500);
      const { error: refus } = await admin.from("etat_agents").insert({ user_id: cree.user.id, login: l.login, ...f.fiche } as never);
      if (refus) {
        await admin.auth.admin.deleteUser(cree.user.id);
        return json({ error: messageErreur(refus) }, 400);
      }
      return json({ ok: true, login: l.login, mdp });
    }

    // Les actions suivantes visent un agent existant — jamais un autre compte.
    if (!estUuid(corps.agentId)) return json({ error: "Agent introuvable." }, 404);
    const { data, error: lecture } = await admin.from("etat_agents").select("id, user_id, login").eq("id", corps.agentId).maybeSingle();
    if (lecture) throw lecture;
    const agent = data as { id: string; user_id: string; login: string } | null;
    if (!agent) return json({ error: "Agent introuvable." }, 404);
    const modifier = (champs: Ligne) => admin.from("etat_agents").update(champs as never).eq("id", agent.id);

    if (corps.action === "modifier_agent") {
      const f = validerFiche(corps);
      if ("error" in f) return json(f, 400);
      const { error } = await modifier(f.fiche);
      return error ? json({ error: messageErreur(error) }, 400) : json({ ok: true });
    }

    if (corps.action === "activer_agent") {
      if (typeof corps.actif !== "boolean") return json({ error: "Champ requis : actif." }, 400);
      // `actif` d'abord : il coupe la lecture tout de suite, même avec une
      // session ouverte ; le blocage empêche ensuite de se reconnecter.
      const { error } = await modifier({ actif: corps.actif });
      if (error) return json({ error: error.message }, 500);
      const { error: refus } = await admin.auth.admin.updateUserById(agent.user_id, { ban_duration: corps.actif ? "none" : DUREE_BLOCAGE });
      return refus ? json({ error: refus.message }, 500) : json({ ok: true });
    }

    if (corps.action === "reinitialiser_agent") {
      const mdp = motDePasseTemporaire();
      const { error } = await admin.auth.admin.updateUserById(agent.user_id, { password: mdp });
      if (error) return json({ error: error.message }, 500);
      const { error: refus } = await modifier({ premiere_co: true });
      return refus ? json({ error: refus.message }, 500) : json({ ok: true, login: agent.login, mdp });
    }

    return json({ error: "Action inconnue." }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
