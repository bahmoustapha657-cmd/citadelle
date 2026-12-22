// Surveillance de PowerSync par la base, sans écran : la base appelle la
// fonction Edge, qui sonde le VRAI service local et écrit le résultat.
//   • tant que les adresses ne sont pas posées, rien ne part ;
//   • service arrêté : panne constatée, puis envoi tenté (aucune boîte SMTP
//     dans la CI : l'échec doit se voir, pas disparaître) ;
//   • service relancé : tout revient à la normale ;
//   • ni visiteur, ni personnel n'y a accès.
// La décision d'écrire ou non est testée par tests/surveillance-synchro.test.js.
import { execFileSync } from "node:child_process";
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { DIRECTION, SUPABASE_URL, clientAdmin, clientConnecte } from "../donnees.js";

test.skip(process.env.E2E_MODE !== "hors-ligne", "PowerSync désactivé dans cette variante (mode en ligne)");

// Adresses vues depuis les conteneurs de la pile locale.
const FONCTION = "http://supabase_kong_edugest:8000/functions/v1/surveillance-synchro";
const POWERSYNC = "http://powersync:8080";
const SONDE = process.env.E2E_POWERSYNC_URL || "http://127.0.0.1:8080";

const docker = (...args) => execFileSync("docker", args, { stdio: "pipe" }).toString().trim();
const sql = (requete) => docker(
  "exec", "-e", "PGPASSWORD=postgres", "supabase_db_edugest",
  "psql", "-h", "127.0.0.1", "-U", "supabase_admin", "-d", "postgres", "-Atc", requete,
);
const serviceRepond = () => fetch(`${SONDE}/probes/liveness`).then((r) => r.ok, () => false);
const activer = async (fonction, powersync) => {
  const { error } = await clientAdmin().rpc("surveillance_synchro_activer", { p_fonction: fonction, p_powersync: powersync });
  expect(error).toBeNull();
};
const lire = async () => {
  const { data, error } = await clientAdmin().from("surveillance_synchro").select("*").single();
  if (error) throw error;
  return data;
};
const appeler = async () => {
  const { data, error } = await clientAdmin().rpc("surveillance_synchro_appeler");
  expect(error).toBeNull();
  return data;
};
// Lance un contrôle et attend son résultat (trois essais espacés de 10 s
// quand le service ne répond pas).
const controler = async () => {
  const avant = (await lire()).dernier_controle;
  expect(await appeler()).not.toBeNull();
  await expect.poll(async () => (await lire()).dernier_controle, { timeout: 60_000 }).not.toBe(avant);
  return lire();
};

test.describe.configure({ mode: "serial" });

// Les scénarios suivants ont besoin du service : relancé quoi qu'il arrive.
test.afterAll(async () => {
  await activer("", "");
  docker("start", "powersync");
  await expect.poll(serviceRepond, { timeout: 60_000 }).toBe(true);
});

test("tâche planifiée posée, sans effet tant qu'aucune adresse n'est donnée", async () => {
  expect(sql("select jobname || ' ' || schedule || ' ' || active from cron.job order by 1").split("\n"))
    .toEqual(["etat-chiffres 0 2 * * * true", "menage-cron 17 3 * * * true", "rappel-reinscriptions 0 8 * * * true", "surveillance-synchro */5 * * * * true"]);
  expect((await lire()).adresse).toBeNull();
  expect(await appeler()).toBeNull();
  // Elle tourne pour de vrai : un passage au moins toutes les 5 minutes.
  test.setTimeout(340_000);
  await expect.poll(() => Number(sql(`select count(*) from cron.job_run_details d join cron.job j using (jobid)
    where j.jobname = 'surveillance-synchro' and d.status = 'succeeded'`)), { timeout: 320_000 }).toBeGreaterThan(0);
});

test("ni visiteur, ni direction : table et fonctions fermées, jeton exigé", async () => {
  const visiteur = createClient(SUPABASE_URL, process.env.E2E_ANON_KEY, { auth: { persistSession: false } });
  for (const client of [visiteur, await clientConnecte(DIRECTION)]) {
    expect((await client.from("surveillance_synchro").select("jeton")).error).not.toBeNull();
    expect((await client.rpc("surveillance_synchro_slots")).error).not.toBeNull();
    expect((await client.rpc("surveillance_synchro_appeler")).error).not.toBeNull();
    expect((await client.rpc("surveillance_synchro_activer", { p_fonction: "x", p_powersync: "x" })).error).not.toBeNull();
  }
  const r = await fetch(`${SUPABASE_URL}/functions/v1/surveillance-synchro`, {
    method: "POST", headers: { "x-surveillance-jeton": "00000000-0000-4000-8000-000000000000" }, body: "{}",
  });
  expect(r.status).toBe(401);
});

test("service arrêté puis relancé : panne vue, envoi raté signalé, retour à la normale", async () => {
  test.setTimeout(300_000);
  await activer(FONCTION, POWERSYNC);
  await expect.poll(serviceRepond, { timeout: 60_000 }).toBe(true);
  await expect(async () => {
    expect((await controler()).problemes).toEqual([]);
  }).toPass({ timeout: 120_000 });

  docker("stop", "-t", "2", "powersync");
  await expect(async () => {
    const etat = await controler();
    expect(etat.problemes).toEqual(["service", "deconnecte"]);
    expect(etat.depuis).not.toBeNull();
    // Confirmée au 2e contrôle : l'envoi est tenté, et son échec gardé.
    expect(etat.erreur_envoi).toMatch(/non configuré/);
    expect(etat.alertes).toEqual([]);
  }).toPass({ timeout: 150_000 });

  docker("start", "powersync");
  await expect.poll(serviceRepond, { timeout: 60_000 }).toBe(true);
  await expect(async () => {
    const etat = await controler();
    expect([etat.problemes, etat.depuis, etat.erreur_envoi]).toEqual([[], null, null]);
  }).toPass({ timeout: 120_000 });
});
