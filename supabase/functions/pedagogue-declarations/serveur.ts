// Déroulé de la fonction pedagogue-declarations, sans Deno ni base : les
// lectures et l'écriture sont passées par index.ts (et par les tests).
import { sectionDuCompte, type CompteEnseignant, type LigneEmploi } from "../pedagogue-ticket/perimetre.ts";
import type { CompteTicket } from "../pedagogue-ticket/ticket.ts";
import { lireEnvoi, rapprocher, refusDeclaration, type EcoleDeclarations, type LigneDeclaration } from "./envoi.ts";

export type Compte = CompteTicket & CompteEnseignant & { ecole_id: string };

export type Dependances = {
  secret: string;
  maintenant: () => number;
  compte: (id: string) => Promise<Compte | null>;
  ecole: (id: string) => Promise<EcoleDeclarations | null>;
  emplois: (ecoleId: string, section: string) => Promise<LigneEmploi[]>;
  enregistrer: (compteId: string, section: string, lignes: LigneDeclaration[]) => Promise<void>;
};

const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } });

// Appelée de serveur à serveur : aucun en-tête CORS, un navigateur n'a rien à y faire.
export async function recevoir(req: Request, deps: Dependances): Promise<Response> {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);
  if (!deps.secret) return json({ error: "Le lien avec Pédagogue n'est pas encore ouvert." }, 503);
  try {
    const corps = await req.json().catch(() => null);
    const envoi = await lireEnvoi(corps?.message, deps.secret, deps.maintenant());
    if (!envoi) return json({ error: "Envoi refusé." }, 401);

    const compte = await deps.compte(envoi.compte);
    const refus = refusDeclaration(compte, compte ? await deps.ecole(compte.ecole_id) : null, deps.maintenant());
    if (refus) return json({ error: refus }, 403);

    const section = sectionDuCompte(compte!);
    const emplois = await deps.emplois(compte!.ecole_id, section);
    const { lignes, refusees } = rapprocher({ compte: compte!, emplois, seances: envoi.seances, maintenant: deps.maintenant() });
    if (lignes.length) await deps.enregistrer(compte!.id, section, lignes);
    return json({ ok: true, refusees });
  } catch (e) {
    console.error("pedagogue-declarations", e);
    return json({ error: "Enregistrement impossible." }, 500);
  }
}
