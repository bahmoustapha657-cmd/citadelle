// ════════════════════════════════════════════════════════════════════════
//  EduGest — Edge Function : signature des QR de documents
// ════════════════════════════════════════════════════════════════════════
// L'application envoie le contenu des QR à imprimer (jusqu'à 100 par appel,
// une classe entière en une fois) ; la fonction vérifie les droits du compte,
// signe, note chaque signature au registre (documents_signes) et renvoie les
// jetons. Le scanner les vérifie ensuite sans réseau.
//
// Mise en service et changement de clé : docs/documents-signes.md
//   supabase functions deploy signer-documents
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { controlerDemande, type Droits } from "./droits.ts";
import { importerClePrivee, signerTexte } from "./signature.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_ROLE = Deno.env.get("SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CLE_PRIVEE = Deno.env.get("QR_CLE_PRIVEE") ?? "";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

let cle: Promise<CryptoKey> | null = null;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);
  if (!CLE_PRIVEE) return json({ error: "La signature des documents n'est pas en service." }, 503);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
  try {
    const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "").trim();
    if (!jwt) return json({ error: "Non authentifié." }, 401);
    const { data: { user }, error: uErr } = await admin.auth.getUser(jwt);
    if (uErr || !user) return json({ error: "Session invalide." }, 401);

    // Droits lus sous l'identité de l'appelant : mêmes règles que la base.
    const appelant = createClient(SUPABASE_URL, ANON, {
      auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } },
    });
    const { data: droits, error: dErr } = await appelant.rpc("droits_signature").maybeSingle<Droits>();
    if (dErr) throw dErr;

    const demande = await req.json().catch(() => ({}));
    const controle = controlerDemande(droits, demande?.documents);
    if ("refus" in controle) return json({ error: controle.refus.error }, controle.refus.statut);

    cle ??= importerClePrivee(CLE_PRIVEE);
    const clePrivee = await cle;
    const { ecole_id, code, compte_id, nom } = droits!;
    const emisLe = new Date();
    const signes = await Promise.all(controle.documents.map(({ texte }) => signerTexte(texte, code, clePrivee, emisLe)));

    // Le registre d'abord : pas de signature sans trace.
    const { error: rErr } = await admin.from("documents_signes").insert(controle.documents.map(({ type, texte }, i) => ({
      ecole_id, compte_id, signataire: nom || "", type, contenu: texte, empreinte: signes[i].empreinte, signe_le: emisLe.toISOString(),
    })));
    if (rErr) throw rErr;

    return json({ ok: true, jetons: signes.map((s) => s.jeton) });
  } catch (e) {
    cle = null;
    console.error("signer-documents", (e as Error)?.message || e);
    return json({ error: "Signature impossible pour le moment." }, 500);
  }
});
