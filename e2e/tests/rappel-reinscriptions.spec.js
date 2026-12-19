// Rappel quotidien des non réinscrits lancé par la base, sans écran :
//   • tâche posée à 8 h UTC (8 h à Conakry), sans effet tant que l'adresse de
//     la fonction Edge n'est pas donnée ;
//   • un seul rappel par école et par jour ;
//   • la base joint la VRAIE fonction Edge, qui reconnaît son jeton (essai :
//     aucune notification ne part) ;
//   • ni visiteur, ni personnel n'y a accès.
// Qui est prévenu, et quand : tests/rappel-reinscriptions-cibles.test.js.
import { execFileSync } from "node:child_process";
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { DIRECTION, ECOLE, SUPABASE_URL, clientAdmin, clientConnecte } from "../donnees.js";

// Adresse vue depuis le conteneur de la base locale.
const FONCTION = "http://supabase_kong_edugest:8000/functions/v1/rappel-reinscriptions";

const sql = (requete) => execFileSync("docker", [
  "exec", "-e", "PGPASSWORD=postgres", "supabase_db_edugest",
  "psql", "-h", "127.0.0.1", "-U", "supabase_admin", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-Atc", requete,
], { stdio: "pipe" }).toString().trim();
const rpc = async (nom, parametres) => {
  const { data, error } = await clientAdmin().rpc(`rappel_reinscriptions_${nom}`, parametres);
  expect(error).toBeNull();
  return data;
};
const idEcole = async () => {
  const { data, error } = await clientAdmin().from("ecoles").select("id").eq("code", ECOLE.code).single();
  if (error) throw error;
  return data.id;
};

test.describe.configure({ mode: "serial" });
test.afterAll(() => rpc("activer", { p_fonction: "" }));

test("tâche posée à 8 h UTC, sans effet tant qu'aucune adresse n'est donnée", async () => {
  expect(sql("select schedule || ' ' || active from cron.job where jobname = 'rappel-reinscriptions'")).toBe("0 8 * * * true");
  expect(sql("show cron.timezone")).toMatch(/^(GMT|UTC)$/);
  expect(await rpc("appeler")).toBeNull();
});

test("un seul rappel par école et par jour, de nouveau possible le lendemain", async () => {
  const p_ecole = await idEcole();
  sql(`delete from public.rappel_reinscriptions_envois where ecole_id = '${p_ecole}'`);
  // Base et lancement à la main au même moment : un seul gagne.
  const reponses = await Promise.all([1, 2, 3, 4].map(() => rpc("reserver", { p_ecole })));
  expect(reponses.filter(Boolean)).toHaveLength(1);
  expect(await rpc("reserver", { p_ecole })).toBe(false);
  // Le lendemain.
  sql(`update public.rappel_reinscriptions_envois set jour = jour - 1 where ecole_id = '${p_ecole}'`);
  expect(await rpc("reserver", { p_ecole })).toBe(true);
  expect(await rpc("reserver", { p_ecole })).toBe(false);
});

test("la base joint la fonction Edge, qui reconnaît son jeton", async () => {
  test.setTimeout(120_000);
  await rpc("activer", { p_fonction: FONCTION });
  const demande = await rpc("appeler", { p_essai: true });
  expect(demande).not.toBeNull();
  const reponse = () => sql(`select status_code || ' ' || coalesce(content, '') from net._http_response where id = ${Number(demande)}`);
  await expect.poll(reponse, { timeout: 90_000 }).toMatch(/^200 \{"ok":true,"essai":true,/);
});

test("ni visiteur, ni direction : tables et fonctions fermées, jeton exigé", async () => {
  const p_ecole = await idEcole();
  const visiteur = createClient(SUPABASE_URL, process.env.E2E_ANON_KEY, { auth: { persistSession: false } });
  for (const client of [visiteur, await clientConnecte(DIRECTION)]) {
    expect((await client.from("rappel_reinscriptions").select("jeton")).error).not.toBeNull();
    expect((await client.from("rappel_reinscriptions_envois").select("jour")).error).not.toBeNull();
    expect((await client.rpc("rappel_reinscriptions_reserver", { p_ecole })).error).not.toBeNull();
    expect((await client.rpc("rappel_reinscriptions_appeler")).error).not.toBeNull();
    expect((await client.rpc("rappel_reinscriptions_activer", { p_fonction: "x" })).error).not.toBeNull();
  }
  const r = await fetch(`${SUPABASE_URL}/functions/v1/rappel-reinscriptions`, {
    method: "POST", headers: { "x-rappel-jeton": "00000000-0000-4000-8000-000000000000" }, body: "{}",
  });
  expect(r.status).toBe(401);
});
