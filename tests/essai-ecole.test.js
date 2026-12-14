// Essai du serveur d'école : la porte ouverte au Wi-Fi ne laisse passer que ce
// dont l'application a besoin, et jamais avec les clés publiques de Supabase.
import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import {
  PREAMBULE_SW, adresseWifi, adressesExterieures, aiguiller, cleAcceptee, clesNeuves, configEssai, enTetesApplication,
  marquerEssai, portsOuverts,
} from "../supabase/essai-ecole.mjs";

const lire = (chemin) => readFileSync(new URL(`../${chemin}`, import.meta.url), "utf8");
const jeton = (role) => `x.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.y`;

test("aiguillage : une seule adresse pour l'application, les données et la synchro", () => {
  assert.deepEqual(aiguiller("/rest/v1/eleves?select=id"), { vers: "supabase", chemin: "/rest/v1/eleves?select=id" });
  assert.deepEqual(aiguiller("/auth/v1/token?grant_type=password"), { vers: "supabase", chemin: "/auth/v1/token?grant_type=password" });
  assert.deepEqual(aiguiller("/powersync/sync/stream"), { vers: "powersync", chemin: "/sync/stream" });
  assert.deepEqual(aiguiller("/"), { vers: "application", chemin: "/" });
  assert.equal(aiguiller("/assets/index.js").vers, "application");
});

test("aiguillage : administration, inscription libre et S3 fermés, même déguisés", () => {
  for (const u of [
    "/auth/v1/admin/users", "/auth/v1/%61dmin/users", "/auth//v1/admin", "/rest/v1/../../auth/v1/admin/users",
    "/rest/v1/%2e%2e/%2e%2e/auth/v1/admin", "/rest/v1/..%2f..%2fauth/v1/admin", "/auth/v1/signup", "/storage/v1/s3/x",
    "/graphql/v1", "/pg/tables", "/realtime/v1/websocket", "/..%2f..%2fsupabase%2fconfig.toml", "/..%5cconfig", "/%zz",
  ]) assert.equal(aiguiller(u).vers, "interdit", u);
});

test("clé : celle de l'application et les sessions, rien d'autre", () => {
  const ok = (enTetes, url = "/rest/v1/eleves") => cleAcceptee(enTetes, url, "cle-app");
  assert.ok(ok({ apikey: "cle-app" }));
  assert.ok(ok({ apikey: "cle-app", authorization: `Bearer ${jeton("authenticated")}` }));
  assert.ok(!ok({ apikey: "cle-app", authorization: `Bearer ${jeton("service_role")}` }));
  assert.ok(!ok({ apikey: "cle-app", authorization: "Bearer sb_secret_x" }));
  assert.ok(!ok({ apikey: "sb_secret_x" }));
  assert.ok(!ok({}), "sans clé");
  assert.ok(!ok({}, "/rest/v1/eleves?apikey=autre"));
  assert.ok(ok({}, "/storage/v1/object/public/photos/a.jpg"), "une balise <img> n'envoie pas de clé");
});

test("service worker : les données ne sont jamais rangées en cache", () => {
  let ecouteur;
  vm.runInNewContext(PREAMBULE_SW, { URL, self: { addEventListener: (_, f) => { ecouteur = f; } } });
  const arrete = (chemin) => { let oui = false; ecouteur({ request: { url: `https://192.168.1.2${chemin}` }, stopImmediatePropagation: () => { oui = true; } }); return oui; };
  for (const c of ["/rest/v1/eleves", "/auth/v1/user", "/storage/v1/object/x", "/powersync/sync/stream"]) assert.ok(arrete(c), c);
  for (const c of ["/", "/assets/index.js", "/restaurant"]) assert.ok(!arrete(c), c);
});

test("page d'accueil : bandeau ESSAI, et en-têtes du vrai site", () => {
  const html = marquerEssai(lire("index.html"));
  assert.match(html, /ESSAI : rien de ce qui est saisi ici ne compte<\/div><\/body>/);
  assert.match(html, /<title>ESSAI /);
  assert.throws(() => marquerEssai("<p>"), /bandeau/);
  const e = enTetesApplication(lire("public/_headers"));
  assert.equal(e["Cross-Origin-Embedder-Policy"], "require-corp");
  assert.match(e["Content-Security-Policy"], /connect-src 'self'/);
  assert.equal(e["Strict-Transport-Security"], undefined);
  assert.equal(e["Cache-Control"], undefined, "les autres blocs de _headers ne débordent pas");
});

test("adresse : le Wi-Fi, pas la 4G ni une machine virtuelle", () => {
  const v4 = (address, internal = false) => [{ family: "IPv4", address, internal }];
  const pc = {
    "Ethernet 3": v4("192.168.56.1"), Cellular: v4("10.0.0.5"), "Wi-Fi 3": v4("192.168.1.20"),
    "vEthernet (WSL)": v4("172.30.0.1"), "Ethernet 2": v4("169.254.58.55"), Loopback: v4("127.0.0.1", true),
  };
  assert.equal(adresseWifi(pc), "192.168.1.20");
  assert.equal(adresseWifi({ Cellular: pc.Cellular }), null);
  assert.deepEqual(adressesExterieures(pc).sort(), ["10.0.0.5", "172.30.0.1", "192.168.1.20", "192.168.56.1"]);
});

test("ports : un port ouvert est vu, un port fermé ne l'est pas", async () => {
  const s = net.createServer().listen(0, "127.0.0.1");
  await new Promise((ok) => s.once("listening", ok));
  const { port } = s.address();
  assert.deepEqual(await portsOuverts(["127.0.0.1"], [port]), [`127.0.0.1:${port}`]);
  await new Promise((ok) => s.close(ok));
  assert.deepEqual(await portsOuverts(["127.0.0.1"], [port]), []);
});

test("clés : neuves à chaque essai, et bien posées dans la configuration", () => {
  const [a, b] = [clesNeuves(), clesNeuves()];
  assert.notEqual(a.jwtSecret, b.jwtSecret);
  assert.notEqual(a.signature.d, b.signature.d);
  assert.equal(a.jwtSecret.length, 64);
  const config = configEssai(lire("supabase/config.toml"), a, "edugest-essai");
  assert.match(config, /^project_id = "edugest-essai"$/m);
  assert.ok(config.includes(`jwt_secret = "${a.jwtSecret}"`) && config.includes("signing_keys_path"));
  assert.throws(() => configEssai('project_id = "x"\n[auth]\n', a, "y"), /adapter/);
});
