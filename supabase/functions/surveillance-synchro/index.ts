// ════════════════════════════════════════════════════════════════════════
//  EduGest — Edge Function : surveillance de PowerSync (mode hors ligne)
// ════════════════════════════════════════════════════════════════════════
// Appelée par la base toutes les 5 minutes (pg_cron, migration
// surveillance_synchro) : PowerSync répond-il aux appareils, lit-il la base ?
// Écrit le résultat dans surveillance_synchro et prévient par e-mail quand une
// panne est confirmée, puis quand elle est finie (cf. controle.ts).
//
// Appel sans session : authentifié par le jeton tiré par la base
// (surveillance_synchro.jeton, en-tête x-surveillance-jeton).
//
// Déploiement :
//   supabase functions deploy surveillance-synchro --no-verify-jwt
// Secrets : SMTP_* de la fonction password-reset, et
//   SURVEILLANCE_EMAIL = adresse à prévenir (défaut : la boîte SMTP_USER).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";
import { controler, type Courriel, COURRIEL_ESSAI, messageErreur, sonder } from "./controle.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SMTP_USER = Deno.env.get("SMTP_USER") ?? "";
const SMTP_PASS = Deno.env.get("SMTP_PASS") ?? "";
const SMTP_HOST = Deno.env.get("SMTP_HOST") ?? "smtp.gmail.com";
const SMTP_PORT = Number(Deno.env.get("SMTP_PORT") ?? "465");
const DESTINATAIRE = Deno.env.get("SURVEILLANCE_EMAIL") || SMTP_USER;

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

async function envoyer({ sujet, texte }: Courriel): Promise<void> {
  if (!SMTP_USER || !SMTP_PASS) throw new Error("Envoi d'e-mail non configuré (SMTP_USER, SMTP_PASS)");
  const client = new SMTPClient({
    connection: { hostname: SMTP_HOST, port: SMTP_PORT, tls: SMTP_PORT === 465, auth: { username: SMTP_USER, password: SMTP_PASS } },
  });
  try {
    await client.send({ from: `EduGest <${SMTP_USER}>`, to: DESTINATAIRE, subject: sujet, content: texte });
  } finally {
    try { await client.close(); } catch { /* ignore */ }
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  try {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: etat, error } = await admin.from("surveillance_synchro").select("*").eq("id", true).single();
    if (error) throw error;
    if (req.headers.get("x-surveillance-jeton") !== etat.jeton) return json({ error: "Non autorisé" }, 401);
    if (!etat.adresse_powersync) return json({ error: "Surveillance éteinte" }, 409);

    // E-mail d'essai, demandé depuis GitHub : rien d'autre ne change.
    const corps = await req.json().catch(() => ({}));
    if (corps?.essai === true) {
      const erreur_envoi = await envoyer(COURRIEL_ESSAI).then(() => null, messageErreur);
      await admin.from("surveillance_synchro").update({ erreur_envoi }).eq("id", true);
      return json({ ok: !erreur_envoi, essai: true });
    }

    const [repond, { data: slots, error: erreurSlots }] = await Promise.all([
      sonder(etat.adresse_powersync), admin.rpc("surveillance_synchro_slots"),
    ]);
    if (erreurSlots) throw erreurSlots;
    const suite = await controler({ etat, repond, slots: slots || [], envoyer });
    const { error: erreurEcriture } = await admin.from("surveillance_synchro").update(suite).eq("id", true);
    if (erreurEcriture) throw erreurEcriture;
    if (suite.erreur_envoi) console.error("surveillance-synchro, envoi :", suite.erreur_envoi);
    return json({ ok: !suite.problemes.length, problemes: suite.problemes });
  } catch (e) {
    console.error("surveillance-synchro:", messageErreur(e));
    return json({ error: "Contrôle impossible" }, 500);
  }
});
