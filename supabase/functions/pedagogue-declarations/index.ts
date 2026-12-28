// ════════════════════════════════════════════════════════════════════════
//  EduGest — Edge Function : leçons déclarées dans Pédagogue
// ════════════════════════════════════════════════════════════════════════
// L'enseignant dit dans Pédagogue (Guinée Éducation) quelles leçons il a
// faites. Le serveur de Pédagogue signe et envoie ici : séance, titre, réponse.
// On vérifie que la séance est dans l'emploi du temps de l'enseignant, puis on
// la range dans declarations_lecons, À PART du cahier « Enseignements » : lui
// compte pour la paie et pour les classes qu'un enseignant peut ouvrir.
//
// Déploiement, avec le même secret que pedagogue-ticket (déjà posé) :
//   supabase functions deploy pedagogue-declarations
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { LigneEmploi } from "../pedagogue-ticket/perimetre.ts";
import { recevoir } from "./serveur.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const PAGE = 1000;

Deno.serve((req) => {
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
  return recevoir(req, {
    secret: Deno.env.get("PONT_PEDAGOGUE_SECRET") ?? "",
    maintenant: () => Math.floor(Date.now() / 1000),
    async compte(id) {
      const { data, error } = await admin.from("comptes")
        .select("id, role, statut, nom, extra, ecole_id, enseignant_id, enseignant_nom, section, sections, matiere")
        .eq("id", id).maybeSingle();
      if (error) throw error;
      return data;
    },
    async ecole(id) {
      const { data, error } = await admin.from("ecoles").select("actif, supprime, plan, plan_expiry").eq("id", id).maybeSingle();
      if (error) throw error;
      return data;
    },
    // Par pages : PostgREST plafonne une réponse à 1000 lignes.
    async emplois(ecoleId, section) {
      const lignes: LigneEmploi[] = [];
      for (let debut = 0; ; debut += PAGE) {
        const { data, error } = await admin.from("emplois")
          .select("id, classe, jour, heure_debut, heure_fin, matiere, enseignant, extra")
          .eq("ecole_id", ecoleId).eq("section", section).order("id").range(debut, debut + PAGE - 1);
        if (error) throw error;
        lignes.push(...(data ?? []));
        if ((data ?? []).length < PAGE) return lignes;
      }
    },
    async enregistrer(compteId, section, lignes) {
      const { error } = await admin.rpc("enregistrer_declarations_lecons", { p_compte: compteId, p_section: section, p_lignes: lignes });
      if (error) throw error;
    },
  });
});
