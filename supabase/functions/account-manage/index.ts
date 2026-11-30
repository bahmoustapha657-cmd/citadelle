// ════════════════════════════════════════════════════════════════════════
//  EduGest — Edge Function : gestion de comptes (création + reset mot de passe)
// ════════════════════════════════════════════════════════════════════════
// Opérations qui exigent les privilèges admin (auth.admin.*) → impossibles côté
// client. Le service_role reste ICI, jamais exposé au navigateur.
//
// Déploiement (aucun secret à poser : SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY
// sont injectés d'office dans les Edge Functions) :
//   supabase functions deploy account-manage
//
// Le client appelle via supabase.functions.invoke("account-manage", { body }).
// Auth : le JWT de l'appelant (header Authorization) identifie son compte ; on
// vérifie qu'il a le droit de gérer le rôle cible (droits.ts, mêmes règles que
// le serveur).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { peutFusionnerParents, peutGererRole } from "./droits.ts";
import { fusionnerComptesParents, lienValide, modifierLienParent, rattacherAuFoyer } from "./foyer.ts";
import { normaliserTel, numeroNational } from "../_shared/telephone.ts";
import { idsADetacher, peutRelierComptes, planLiaison, refusChangement } from "./espaces.ts";
import { refusEspaceEnseignant } from "./espace-enseignant.ts";
import {
  baseCodeEnseignant, codeEtablissementSuivant, motDePasseInterne,
  refusAjoutEtablissement, validerNouvelEtablissement,
} from "./etablissements.ts";
import {
  normaliserCodeEcole, passageEntreEcolesPermis, refusDemandeur, refusEcoleVisee, refusTraitement,
  statutErreurApplication, validerAcceptation,
} from "./rattachement.ts";
import { ligneCompteEnseignant, ligneEcoleEnseignant } from "../inscription/enseignant.ts";
import { mettreAJourPerimetre } from "./perimetre.ts";
import { DUREE_BLOCAGE, extraApres, peutDesactiverCompte, refusDesactivation } from "./desactivation.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const DOMAIN = "edugest.app";

const ROLES_VALIDES = new Set(["direction", "admin", "comptable", "surveillant", "primaire", "college", "staff", "enseignant", "parent"]);

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
  try {
    const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "").trim();
    if (!jwt) return json({ error: "Non authentifié." }, 401);
    const { data: { user }, error: uErr } = await admin.auth.getUser(jwt);
    if (uErr || !user) return json({ error: "Session invalide." }, 401);

    const { data: caller } = await admin.from("comptes").select("*").eq("user_id", user.id).maybeSingle();
    if (!caller) return json({ error: "Compte appelant introuvable." }, 403);

    // Postes flexibles : l'écriture admin_panel du poste de l'appelant ouvre
    // la gestion des comptes de personnel (jamais la direction).
    let callerAdminPanel = false;
    if (caller.poste_id) {
      const { data: postePerm } = await admin.from("postes")
        .select("permissions, actif").eq("id", caller.poste_id).maybeSingle();
      callerAdminPanel = !!postePerm?.actif && postePerm?.permissions?.admin_panel === "ecriture";
    }

    const body = await req.json().catch(() => ({}));
    const action = body.action;

    // École cible : celle de l'appelant (superadmin : peut viser via schoolId).
    // `select("*")` et non une liste : type_espace n'existe qu'après la
    // migration 20261118100213 — cette fonction peut être déployée avant.
    let ecoleId = caller.ecole_id as string | null;
    let schoolCode = "";
    let typeEspace: unknown = "ecole";
    let ecoleActive: unknown = true;
    if (caller.role === "superadmin" && body.schoolId) {
      const { data: ec } = await admin.from("ecoles").select("*").eq("code", String(body.schoolId).toLowerCase()).maybeSingle();
      if (!ec) return json({ error: "École introuvable." }, 404);
      ecoleId = ec.id; schoolCode = ec.code; typeEspace = ec.type_espace; ecoleActive = ec.actif;
    } else {
      if (!ecoleId) return json({ error: "Appelant sans école." }, 403);
      const { data: ec } = await admin.from("ecoles").select("*").eq("id", ecoleId).maybeSingle();
      schoolCode = ec?.code || ""; typeEspace = ec?.type_espace; ecoleActive = ec?.actif;
    }

    // Espace d'un enseignant indépendant : un seul compte, le sien.
    const refusEspace = refusEspaceEnseignant(typeEspace, action, caller.role);
    if (refusEspace) return json({ error: refusEspace.error }, refusEspace.status);

    // Périmètre d'écriture de l'enseignant APPELANT (perimetre.ts) : recalculé
    // à l'ouverture de son portail et quand une note est refusée. Ne vise
    // jamais un autre compte : seul le compte du jeton est recalculé.
    if (action === "perimetre") {
      if (caller.role !== "enseignant") return json({ ok: true, enseignant: false });
      const r = await mettreAJourPerimetre(admin, caller);
      if (!r) return json({ ok: true, enseignant: false });
      return json({ ok: true, enseignant: true, ...r });
    }

    if (action === "create") {
      const login = String(body.login || "").trim().toLowerCase();
      const role = String(body.role || "");
      const mdp = String(body.mdp || "");
      if (!login || !role || !mdp) return json({ error: "Champs requis : login, role, mdp." }, 400);
      if (!ROLES_VALIDES.has(role)) return json({ error: "Rôle invalide." }, 400);
      if (mdp.length < 8) return json({ error: "Mot de passe : 8 caractères minimum." }, 400);
      if (!peutGererRole(caller.role, role, body.section, callerAdminPanel)) return json({ error: "Droits insuffisants pour créer ce compte." }, 403);

      // Poste : requis pour un compte `staff`, et toujours de la même école.
      const posteId = body.posteId ? String(body.posteId) : null;
      if (role === "staff" && !posteId) return json({ error: "Un compte de personnel doit être rattaché à un poste." }, 400);
      if (posteId) {
        const { data: poste } = await admin.from("postes").select("id, ecole_id").eq("id", posteId).maybeSingle();
        if (!poste || poste.ecole_id !== ecoleId) return json({ error: "Poste introuvable pour cette école." }, 404);
      }

      const eleveIds: string[] = [...new Set<string>(
        (Array.isArray(body.eleveIds) ? body.eleveIds : (body.eleveId ? [body.eleveId] : [])).map(String).filter(Boolean),
      )];

      // Parent : UN compte par parent, toutes sections confondues. S'il a
      // déjà le sien, les élèves y sont seulement rattachés — mot de passe
      // inchangé, identifiant demandé ignoré (foyer.ts). `telephone` : celui
      // saisi pour ce parent (à défaut, le contact du tuteur).
      const telephoneSaisi = body.telephone ?? body.contactTuteur;
      if (role === "parent" && eleveIds.length) {
        const r = await rattacherAuFoyer(admin, {
          ecoleId: ecoleId as string,
          eleveIds,
          foyer: { tuteur: body.tuteur, contactTuteur: telephoneSaisi, filiation: body.filiation },
          lien: body.lien,
        });
        if (r && "error" in r) return json({ error: r.error }, r.status);
        if (r) {
          return json({
            ok: true, mergedIntoExisting: true, merged: r.rattaches > 0, dejaRattache: r.rattaches === 0,
            rattaches: r.rattaches, id: r.compte.id, login: r.compte.login, compte: { login: r.compte.login },
          });
        }
      }

      // Doublon de login dans l'école ?
      const { data: exist } = await admin.from("comptes").select("id").eq("ecole_id", ecoleId).eq("login", login).maybeSingle();
      if (exist) return json({ error: "Un compte existe déjà avec cet identifiant : choisissez-en un autre." }, 409);

      const email = `${login}.${schoolCode}@${DOMAIN}`;
      const { data: created, error: cErr } = await admin.auth.admin.createUser({
        email, password: mdp, email_confirm: true,
        user_metadata: { login, schoolId: schoolCode },
      });
      if (cErr || !created?.user) {
        // E-mail déjà pris côté auth → on récupère l'utilisateur existant.
        const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 2000 });
        const u = list.users.find((x) => x.email === email);
        if (!u) return json({ error: cErr?.message || "Création auth impossible." }, 500);
        await admin.auth.admin.updateUserById(u.id, { password: mdp, email_confirm: true });
        created.user = u;
      }
      const uid = created.user.id;

      const extra: Record<string, unknown> = {};
      for (const k of ["eleveNom", "eleveClasse", "tuteur", "contactTuteur", "filiation"]) if (body[k]) extra[k] = body[k];
      if (eleveIds.length) extra.eleveIds = eleveIds;
      if (body.eleveId) extra.eleveId = body.eleveId;

      // E-mail réel optionnel (connexion par e-mail) — unicité par école.
      const emailReel = body.email ? String(body.email).trim().toLowerCase() : null;
      if (emailReel && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailReel)) {
        return json({ error: "Adresse e-mail invalide." }, 400);
      }

      // Un parent suit ses enfants dans TOUTES les sections (parent_eleves) :
      // il n'a pas de section à lui — c'était celle de l'onglet d'où le
      // compte avait été créé.
      const sansSection = role === "parent";
      const { data: compte, error: insErr } = await admin.from("comptes").insert({
        user_id: uid, ecole_id: ecoleId, login, role,
        poste_id: posteId, email: emailReel,
        nom: body.nom || login, label: body.label || role,
        section: sansSection ? null : (body.section || null),
        sections: sansSection || !Array.isArray(body.sections) ? null : body.sections,
        telephone: role === "parent" ? normaliserTel(telephoneSaisi) : null,
        enseignant_id: body.enseignantId || null,
        enseignant_nom: body.enseignantNom || null,
        matiere: body.matiere || null,
        statut: body.statut || "Actif",
        premiere_co: true,
        extra,
      }).select("*").single();
      if (insErr) {
        const dup = /idx_comptes_ecole_email|duplicate/i.test(insErr.message);
        return json({ error: dup ? "Cet e-mail est déjà utilisé par un autre compte de l'école." : insErr.message }, dup ? 409 : 500);
      }

      // Enseignant : ses classes dans enseignant_classes DÈS la création, sans
      // quoi la base refuse ses notes et ses absences. Un échec ici ne fait
      // pas échouer la création : le portail le recalcule à l'ouverture.
      if (role === "enseignant") {
        try {
          await mettreAJourPerimetre(admin, compte);
        } catch (e) {
          console.error("périmètre du nouveau compte enseignant :", e);
        }
      }

      // Parent : liens parent_eleves (RLS my_eleve_ids).
      if (role === "parent" && eleveIds.length) {
        await admin.from("parent_eleves").upsert(
          eleveIds.map((eid) => ({ compte_id: compte.id, eleve_id: eid, lien: lienValide(body.lien) })),
          { onConflict: "compte_id,eleve_id" },
        );
      }
      return json({ ok: true, id: compte.id, login });
    }

    // Fiche élève : rattacher l'élève à un compte parent existant, ou l'en
    // détacher. Mêmes droits que la création d'un compte parent ; compte et
    // élève doivent être de l'école de l'appelant (foyer.ts).
    if (action === "rattacher_parent" || action === "detacher_parent") {
      if (!peutGererRole(caller.role, "parent", undefined, callerAdminPanel)) return json({ error: "Droits insuffisants." }, 403);
      const compteId = String(body.compteId || "");
      const eleveId = String(body.eleveId || "");
      if (!compteId || !eleveId) return json({ error: "Champs requis : compteId, eleveId." }, 400);
      const r = await modifierLienParent(admin, {
        ecoleId: ecoleId as string, compteId, eleveId, lien: body.lien, rattacher: action === "rattacher_parent",
      });
      if ("error" in r) return json({ error: r.error }, r.status);
      return json({ ok: true, login: r.login });
    }

    // Comptes & Postes → Doublons parents : fusion validée par la Direction
    // (foyer.ts). Les comptes absorbés sont désactivés ET bloqués à la
    // connexion : le statut Inactif n'est pas vérifié au login, un parent
    // aurait encore ouvert un compte vide. L'écran de connexion lui dit de
    // demander son identifiant à l'école (auth-supabase.js).
    if (action === "fusionner_parents") {
      if (!peutFusionnerParents(caller.role, callerAdminPanel)) return json({ error: "Fusion réservée à la Direction." }, 403);
      const r = await fusionnerComptesParents(admin, {
        ecoleId: ecoleId as string,
        cibleId: String(body.cibleId || ""),
        sourceIds: Array.isArray(body.sourceIds) ? body.sourceIds : [],
      });
      if ("error" in r) return json({ error: r.error }, r.status);
      const nonBloques: string[] = [];
      for (const a of r.absorbes) {
        if (!a.user_id) continue;
        const { error: banErr } = await admin.auth.admin.updateUserById(a.user_id, { ban_duration: "876000h" });
        if (banErr) nonBloques.push(a.login);
      }
      // Journal inaltérable (table audit : insertion seule).
      await admin.from("audit").insert({
        ecole_id: ecoleId,
        action: "fusion_comptes_parents",
        auteur: { compteId: caller.id, login: caller.login, role: caller.role },
        cible: { compteId: r.cible.id, login: r.cible.login },
        details: { absorbes: r.absorbes.map((a) => ({ compteId: a.id, login: a.login })), liensDeplaces: r.liensDeplaces, nonBloques },
      });
      return json({
        ok: true, login: r.cible.login, absorbes: r.absorbes.map((a) => a.login), liensDeplaces: r.liensDeplaces, nonBloques,
      });
    }

    // ── Une personne, plusieurs espaces (espaces.ts) ─────────────────────
    // Relier des comptes d'une même personne : Direction seulement.
    if (action === "relier_comptes") {
      if (!peutRelierComptes(caller.role)) return json({ error: "Relier des comptes est réservé à la Direction." }, 403);
      const ids = Array.isArray(body.compteIds) ? body.compteIds.map(String) : [];
      const { data: comptes, error: lErr } = await admin.from("comptes")
        .select("id, ecole_id, user_id, role, personne_id, extra, login").in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
      if (lErr) return json({ error: lErr.message }, 500);
      const plan = planLiaison(comptes || [], ids, ecoleId as string, crypto.randomUUID());
      if ("error" in plan) return json({ error: plan.error }, plan.status);
      const { error: uErr2 } = await admin.from("comptes").update({ personne_id: plan.personneId }).in("id", ids);
      if (uErr2) return json({ error: uErr2.message }, 500);
      await admin.from("audit").insert({
        ecole_id: ecoleId, action: "relier_comptes",
        auteur: { compteId: caller.id, login: caller.login, role: caller.role },
        cible: { personneId: plan.personneId },
        details: { comptes: (comptes || []).map((c) => ({ compteId: c.id, login: c.login, role: c.role })) },
      });
      return json({ ok: true, personneId: plan.personneId });
    }

    // Détacher un compte de sa personne : Direction seulement.
    if (action === "detacher_compte") {
      if (!peutRelierComptes(caller.role)) return json({ error: "Détacher un compte est réservé à la Direction." }, 403);
      const { data: compte } = await admin.from("comptes")
        .select("id, ecole_id, user_id, role, personne_id, login").eq("id", String(body.compteId || "")).maybeSingle();
      if (!compte || compte.ecole_id !== ecoleId) return json({ error: "Compte introuvable." }, 404);
      if (!compte.personne_id) return json({ ok: true, detaches: [] });
      const { data: groupe } = await admin.from("comptes")
        .select("id, ecole_id, role, personne_id").eq("ecole_id", ecoleId).eq("personne_id", compte.personne_id);
      const aDetacher = idsADetacher(compte, groupe || []);
      const { error: dErr } = await admin.from("comptes").update({ personne_id: null }).in("id", aDetacher);
      if (dErr) return json({ error: dErr.message }, 500);
      await admin.from("audit").insert({
        ecole_id: ecoleId, action: "detacher_compte",
        auteur: { compteId: caller.id, login: caller.login, role: caller.role },
        cible: { compteId: compte.id, login: compte.login },
        details: { personneId: compte.personne_id, detaches: aDetacher },
      });
      return json({ ok: true, detaches: aDetacher });
    }

    // ── Enseignant dans plusieurs établissements (etablissements.ts) ─────
    // Il ajoute lui-même un établissement : un nouvel espace enseignant,
    // relié au sien (même personne_id), où il entre sans mot de passe.
    if (action === "ajouter_etablissement") {
      const personneExistante = (caller.personne_id as string | null) || null;
      let nbEspaces = 1;
      if (personneExistante) {
        const { count } = await admin.from("comptes")
          .select("id", { count: "exact", head: true }).eq("personne_id", personneExistante);
        nbEspaces = count ?? 1;
      }
      const refusAjout = refusAjoutEtablissement(typeEspace, caller.role, nbEspaces);
      if (refusAjout) return json({ error: refusAjout.error }, refusAjout.status);
      const nouvel = validerNouvelEtablissement(body);
      if ("error" in nouvel) return json({ error: nouvel.error }, nouvel.status);
      const base = baseCodeEnseignant(caller.login);
      if (!base) return json({ error: "Identifiant inattendu pour un espace enseignant : ajout impossible." }, 409);

      const { data: ecActuelle } = await admin.from("ecoles").select("*").eq("id", ecoleId).maybeSingle();
      const { data: codesPris } = await admin.from("ecoles").select("code").like("code", `${base}-%`);
      const code = codeEtablissementSuivant(base, (codesPris || []).map((e) => e.code));
      const x = (ecActuelle?.extra || {}) as Record<string, unknown>;
      const fiche = {
        code, login: base,
        nomEnseignant: String(caller.nom || x.responsable || ""),
        etablissement: nouvel.etablissement, ville: nouvel.ville, pays: String(ecActuelle?.pays || "Guinée"),
        telephone: String(caller.telephone || x.telephone || ""), email: String(caller.email || x.email || ""),
        sections: nouvel.sections, mdp: motDePasseInterne(),
      };
      const personneId = personneExistante || crypto.randomUUID();

      const { data: ecole, error: eErr } = await admin.from("ecoles")
        .insert(ligneEcoleEnseignant(fiche)).select("id").single();
      if (eErr || !ecole) return json({ error: eErr?.message || "Création de l'établissement impossible." }, 500);
      const annuler = async (userId?: string) => {
        if (userId) await admin.auth.admin.deleteUser(userId);
        await admin.from("ecoles").delete().eq("id", ecole.id);
      };
      const { data: acces, error: aErr } = await admin.auth.admin.createUser({
        email: `${base}.${code}@${DOMAIN}`, password: fiche.mdp, email_confirm: true,
        user_metadata: { login: base, schoolId: code },
      });
      if (aErr || !acces?.user) {
        await annuler();
        return json({ error: aErr?.message || "Création de l'accès impossible." }, 500);
      }
      const { data: compte, error: cErr } = await admin.from("comptes")
        .insert({ ...ligneCompteEnseignant(fiche, acces.user.id, ecole.id), personne_id: personneId })
        .select("id").single();
      if (cErr || !compte) {
        await annuler(acces.user.id);
        return json({ error: cErr?.message || "Création du compte impossible." }, 500);
      }
      if (!personneExistante) {
        const { error: pErr } = await admin.from("comptes").update({ personne_id: personneId }).eq("id", caller.id);
        if (pErr) {
          await admin.from("comptes").delete().eq("id", compte.id);
          await annuler(acces.user.id);
          return json({ error: pErr.message }, 500);
        }
      }
      await admin.from("audit").insert({
        ecole_id: ecoleId, action: "ajouter_etablissement",
        auteur: { compteId: caller.id, login: caller.login, role: caller.role },
        cible: { compteId: compte.id, code },
        details: { etablissement: nouvel.etablissement, sections: nouvel.sections, personneId },
      });
      return json({ ok: true, compteId: compte.id, schoolId: code });
    }

    // ── Rattachement à l'école qui adopte EduGest (rattachement.ts) ──────
    // L'enseignant propose, depuis son espace, en saisissant le code de son
    // école ; une seule demande en attente par espace (index unique).
    if (action === "demander_rattachement") {
      const refusD = refusDemandeur(typeEspace, caller.role, ecoleActive);
      if (refusD) return json({ error: refusD.error }, refusD.status);
      const code = normaliserCodeEcole(body.codeEcole);
      const { data: visee } = code
        ? await admin.from("ecoles").select("*").eq("code", code).maybeSingle()
        : { data: null };
      const refusV = refusEcoleVisee(visee, ecoleId);
      if (refusV) return json({ error: refusV.error }, refusV.status);
      const { data: demande, error: dErr } = await admin.from("rattachements")
        .insert({ espace_id: ecoleId, ecole_id: visee.id, demandeur_id: caller.id })
        .select("id").single();
      if (dErr) {
        const enAttente = dErr.code === "23505";
        return json({
          error: enAttente ? "Une demande de rattachement attend déjà la direction : annulez-la avant d'en faire une autre." : dErr.message,
        }, enAttente ? 409 : 500);
      }
      await admin.from("audit").insert({
        ecole_id: ecoleId, action: "demander_rattachement",
        auteur: { compteId: caller.id, login: caller.login, role: caller.role },
        cible: { ecoleId: visee.id, code: visee.code },
        details: { demandeId: demande.id },
      });
      return json({ ok: true, demandeId: demande.id, ecoleNom: visee.nom });
    }

    if (action === "annuler_rattachement") {
      const refusD = refusDemandeur(typeEspace, caller.role);
      if (refusD) return json({ error: refusD.error }, refusD.status);
      const { data: annulees, error: aErr } = await admin.from("rattachements")
        .update({ statut: "annulee", traitee_le: new Date().toISOString(), traitee_par: { compteId: caller.id, login: caller.login } })
        .eq("espace_id", ecoleId).eq("statut", "en_attente").select("id");
      if (aErr) return json({ error: aErr.message }, 500);
      return json({ ok: true, annulees: (annulees || []).length });
    }

    // La direction de l'école visée refuse, ou relie les élèves et accepte.
    if (action === "refuser_rattachement" || action === "accepter_rattachement") {
      const { data: demande } = await admin.from("rattachements")
        .select("*").eq("id", String(body.demandeId || "")).maybeSingle();
      const refusT = refusTraitement(demande, ecoleId, caller.role, typeEspace);
      if (refusT) return json({ error: refusT.error }, refusT.status);
      const auteur = { compteId: caller.id, login: caller.login, role: caller.role, nom: caller.nom };

      if (action === "refuser_rattachement") {
        const { error: rErr } = await admin.from("rattachements")
          .update({ statut: "refusee", traitee_le: new Date().toISOString(), traitee_par: auteur })
          .eq("id", demande.id).eq("statut", "en_attente");
        if (rErr) return json({ error: rErr.message }, 500);
        await admin.from("audit").insert({
          ecole_id: ecoleId, action: "refuser_rattachement", auteur,
          cible: { demandeId: demande.id, espaceId: demande.espace_id }, details: {},
        });
        return json({ ok: true });
      }

      const corps = validerAcceptation(body);
      if ("error" in corps) return json({ error: corps.error }, corps.status);
      const { data: demandeur } = await admin.from("comptes")
        .select("id, login, nom, email, telephone").eq("id", demande.demandeur_id).maybeSingle();
      if (!demandeur) return json({ error: "Le compte de l'enseignant n'existe plus." }, 409);

      // Nouveau compte : son numéro comme identifiant, un accès propre à
      // l'école (mot de passe interne : il y entre depuis son espace, ou en
      // se connectant avec son numéro et son mot de passe habituels).
      let nouveau: Record<string, unknown> | null = null;
      let accesCree: string | null = null;
      if (corps.nouveau) {
        const login = String(demandeur.login || "");
        const { data: pris } = await admin.from("comptes")
          .select("id").eq("ecole_id", ecoleId).eq("login", login).maybeSingle();
        if (pris) {
          return json({ error: `L'identifiant ${login} est déjà celui d'un compte de l'école : choisissez ce compte comme son compte existant.` }, 409);
        }
        const { data: acces, error: aErr } = await admin.auth.admin.createUser({
          email: `${login}.${schoolCode}@${DOMAIN}`, password: motDePasseInterne(), email_confirm: true,
          user_metadata: { login, schoolId: schoolCode },
        });
        if (aErr || !acces?.user) return json({ error: aErr?.message || "Création de l'accès de l'enseignant impossible." }, 500);
        accesCree = acces.user.id;
        nouveau = {
          ...corps.nouveau, userId: accesCree, login,
          email: demandeur.email || null, telephone: numeroNational(demandeur.telephone) || login,
        };
      }

      const { data: bilan, error: pErr } = await admin.rpc("rattachement_appliquer", {
        p_demande: demande.id,
        p: {
          eleves: corps.eleves, matieres: corps.matieres, classes: corps.classes,
          compteId: corps.compteId, nouveau, auteur,
        },
      });
      if (pErr) {
        if (accesCree) await admin.auth.admin.deleteUser(accesCree).catch(() => {});
        return json({ error: pErr.message }, statutErreurApplication(pErr.hint, pErr.code));
      }
      await admin.from("audit").insert({
        ecole_id: ecoleId, action: "accepter_rattachement", auteur,
        cible: { demandeId: demande.id, espaceId: demande.espace_id, compteId: bilan?.compteId },
        details: bilan || {},
      });
      return json({ ok: true, bilan });
    }

    // Passer à un autre espace de la même personne, sans mot de passe : on
    // rend un jeton à usage unique que le navigateur échange contre la
    // session du compte visé (verifyOtp), comme pour « Mot de passe oublié ».
    if (action === "changer_espace") {
      const { data: cible } = await admin.from("comptes")
        .select("id, ecole_id, user_id, role, personne_id, extra, login, poste_id, statut").eq("id", String(body.compteId || "")).maybeSingle();
      // Autre école : seulement depuis un espace enseignant, vers un autre de
      // ses espaces enseignants ou vers son compte enseignant d'une école où
      // ses classes ont été rattachées — jamais d'un compte d'école vers ses
      // espaces (rattachement.ts).
      let entreEtablissements = false;
      if (cible && cible.ecole_id !== caller.ecole_id) {
        const { data: ecCible } = await admin.from("ecoles").select("*").eq("id", cible.ecole_id).maybeSingle();
        entreEtablissements = !!ecCible && ecCible.actif !== false && ecCible.supprime !== true
          && passageEntreEcolesPermis(typeEspace, ecCible.type_espace, cible.role);
      }
      const refus = refusChangement(caller, cible, entreEtablissements);
      if (refus) return json({ error: refus.error }, refus.status);
      if (cible.poste_id) {
        const { data: poste } = await admin.from("postes").select("actif").eq("id", cible.poste_id).maybeSingle();
        if (poste && poste.actif === false) return json({ error: "Ce poste est désactivé par la direction." }, 409);
      }
      const { data: authCible, error: aErr } = await admin.auth.admin.getUserById(cible.user_id);
      const emailAuth = authCible?.user?.email;
      if (aErr || !emailAuth) return json({ error: "Accès de connexion introuvable pour cet espace." }, 409);
      const { data: lien, error: gErr } = await admin.auth.admin.generateLink({ type: "magiclink", email: emailAuth });
      const tokenHash = lien?.properties?.hashed_token;
      if (gErr || !tokenHash) return json({ error: "Changement d'espace impossible pour le moment." }, 500);
      // La personne s'est authentifiée avec son identifiant principal : le
      // mot de passe initial de l'espace visé ne lui sera pas redemandé.
      await admin.from("comptes").update({ premiere_co: false }).eq("id", cible.id);
      await admin.from("audit").insert({
        ecole_id: caller.ecole_id, action: "changer_espace",
        auteur: { compteId: caller.id, login: caller.login, role: caller.role },
        cible: { compteId: cible.id, login: cible.login, role: cible.role },
        details: {},
      });
      return json({ ok: true, tokenHash });
    }

    // Départ d'un enseignant (desactivation.ts) : la Direction ferme son
    // compte sans rien effacer, et peut le rouvrir.
    if (action === "desactiver_compte" || action === "reactiver_compte") {
      const desactiver = action === "desactiver_compte";
      if (!peutDesactiverCompte(caller.role)) {
        return json({ error: "Désactiver ou réactiver un compte est réservé à la Direction." }, 403);
      }
      const { data: cible } = await admin.from("comptes").select("*").eq("id", String(body.compteId || "")).maybeSingle();
      const refus = refusDesactivation(caller, cible, ecoleId, desactiver);
      if (refus) return json({ error: refus.error }, refus.status);
      // 1. La connexion, côté Supabase Auth. Les jetons déjà délivrés ne se
      //    renouvellent plus : une session ouverte tombe dans l'heure.
      const bloquer = (oui: boolean) => admin.auth.admin.updateUserById(cible.user_id, { ban_duration: oui ? DUREE_BLOCAGE : "none" });
      const { error: banErr } = await bloquer(desactiver);
      if (banErr) return json({ error: banErr.message }, 500);
      // 2. Le compte : statut et trace. En échec, la connexion revient à
      //    l'état d'avant.
      const le = new Date().toISOString();
      const { data: maj, error: mErr } = await admin.from("comptes")
        .update({ statut: desactiver ? "Inactif" : "Actif", extra: extraApres(cible.extra, desactiver, le, caller.login) })
        .eq("id", cible.id).select("*").single();
      if (mErr || !maj) {
        await bloquer(!desactiver);
        return json({ error: mErr?.message || "Compte non mis à jour." }, 500);
      }
      // 3. Ses classes : retirées d'un coup au départ ; recalculées au retour
      //    (emploi du temps, fiches). Un compte inactif n'en reçoit jamais
      //    (perimetrePourCompte), même si son nom traîne encore quelque part.
      let classes: number | null = null;
      if (desactiver) {
        const { error: dErr } = await admin.from("enseignant_classes").delete().eq("compte_id", cible.id);
        if (dErr) console.error("account-manage: classes non retirées", dErr.message);
        else classes = 0;
      } else {
        try {
          classes = (await mettreAJourPerimetre(admin, maj))?.classes.length ?? 0;
        } catch (e) {
          console.error("account-manage: périmètre au retour", (e as Error)?.message || e);
        }
      }
      await admin.from("audit").insert({
        ecole_id: ecoleId, action,
        auteur: { compteId: caller.id, login: caller.login, role: caller.role },
        cible: { compteId: cible.id, login: cible.login, role: cible.role },
        details: { classes },
      });
      return json({ ok: true, statut: maj.statut, classes });
    }

    if (action === "reset_password") {
      const accountId = String(body.accountId || "");
      const mdp = String(body.mdp || "");
      if (!accountId || mdp.length < 8) return json({ error: "Compte ou mot de passe invalide (8 car. min)." }, 400);
      const { data: cible } = await admin.from("comptes").select("*").eq("id", accountId).maybeSingle();
      if (!cible || cible.ecole_id !== ecoleId) return json({ error: "Compte cible introuvable." }, 404);
      if (!peutGererRole(caller.role, cible.role, cible.section, callerAdminPanel)) return json({ error: "Droits insuffisants." }, 403);
      if (!cible.user_id) return json({ error: "Compte sans utilisateur auth." }, 409);
      // FILET DE SÉCURITÉ — se réinitialiser SOI-MÊME par la voie
      // administrateur déconnecte : `auth.admin.updateUserById` révoque les
      // jetons de rafraîchissement du compte visé, d'où les 401 en série et le
      // rafraîchissement en 400 déjà observés en production.
      // Le client N'ARRIVE NORMALEMENT PLUS ICI pour son propre compte : il
      // bascule sur `auth.updateUser` (account-manage-supabase.js), qui fait le
      // même changement mais rend les nouveaux jetons au navigateur, donc
      // conserve la session. Ce refus ne protège que les appelants anciens ou
      // directs.
      if (cible.user_id === user.id) {
        return json({
          error: "Changez votre propre mot de passe depuis l'écran « Changer mon mot de passe » : cette voie déconnecterait votre session.",
        }, 409);
      }
      const { error: pErr } = await admin.auth.admin.updateUserById(cible.user_id, { password: mdp });
      if (pErr) return json({ error: pErr.message }, 500);
      // Forcer le changement à la première connexion suivante.
      await admin.from("comptes").update({ premiere_co: true }).eq("id", accountId);
      return json({ ok: true });
    }

    return json({ error: "Action inconnue." }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
