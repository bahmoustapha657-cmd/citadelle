// Signaler un enseignant : le chef de section signale (src/signalement-personnel.js),
// la Direction ou la comptabilité décide au registre des présences
// (presences-utils.js, presences-secondaire.js). Noms fictifs.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import {
  ORIGINE_CHEF_SECTION, TYPES_SIGNALABLES, enseignantsProposes, estRetirable, estSignalement, nouveauSignalement,
  sectionPaieDe, signalementsDeLaSection, signalementsEnAttente, statutInitial,
} from "../src/signalement-personnel.js";
import {
  TYPES_A_JUSTIFIER, TYPES_PRESENCE, calculerRetenue, decompteAgent, partDeJournee, statutParDefaut,
} from "../src/components/comptabilite/presences/presences-utils.js";
import {
  calculerRetenueSecondaire, enseignementsPourPaie,
} from "../src/components/comptabilite/presences/presences-secondaire.js";
import { toRow, transformRow } from "../src/backend/collection-map.js";

const ANNEE = "2026-2027";
const ENS = [
  { _id: "11111111-1111-4111-8111-111111111111", prenom: "Awa", nom: "EXEMPLE", section: "primaire" },
  { _id: "22222222-2222-4222-8222-222222222222", prenom: "Binta", nom: "MODELE", section: "primaire" },
];
const ctx = (extra = {}) => ({
  enseignants: ENS, section: "primaire", annee: ANNEE, auteur: "Chef Primaire", role: "primaire",
  compteId: "compte-chef", aujourdhui: "2026-12-04", maintenant: "2026-12-04T08:30:00.000Z", ...extra,
});
const saisie = (extra = {}) => ({ enseignantId: ENS[0]._id, date: "2026-12-04", type: "absence", duree: "journee", motif: "", ...extra });

test("section de paie : la maternelle avec le primaire, le lycée avec le collège", () => {
  assert.equal(sectionPaieDe("prescolaire"), "Primaire");
  assert.equal(sectionPaieDe("primaire"), "Primaire");
  assert.equal(sectionPaieDe("college"), "Secondaire");
  assert.equal(sectionPaieDe("lycee"), "Secondaire");
  assert.equal(sectionPaieDe(""), "");
});

test("un signalement d'absence entre au registre « en attente », au nom de la fiche de paie", () => {
  const { fait, erreur } = nouveauSignalement(saisie({ duree: "demi", motif: "  sans prévenir " }), ctx());
  assert.equal(erreur, undefined);
  assert.deepEqual(fait, {
    date: "2026-12-04", annee: ANNEE, section: "Primaire", agentNom: "Awa EXEMPLE", enseignantId: ENS[0]._id,
    type: "absence", duree: "demi", statut: "en_attente", motif: "sans prévenir",
    origine: ORIGINE_CHEF_SECTION, sectionScolaire: "primaire",
    signalePar: "Chef Primaire", signaleParRole: "primaire", signaleParCompte: "compte-chef",
    signaleLe: "2026-12-04T08:30:00.000Z", saisiPar: "Chef Primaire",
  });
  // Ligne du registre : date et année en colonnes, le reste dans extra.
  const { row } = toRow("presences", fait);
  assert.equal(row.date, "2026-12-04");
  assert.equal(row.annee, ANNEE);
  assert.equal(row.extra.origine, ORIGINE_CHEF_SECTION);
  assert.equal(row.extra.enseignantId, ENS[0]._id);
  assert.equal(transformRow("presences", { id: "p1", ...row }).signaleParCompte, "compte-chef");
});

test("retard, cours non assuré : en attente, sans durée ; autre : pour information", () => {
  assert.deepEqual(TYPES_SIGNALABLES, ["absence", "retard", "cours_non_assure", "autre"]);
  const retard = nouveauSignalement(saisie({ type: "retard", duree: "demi" }), ctx()).fait;
  assert.equal(retard.statut, "en_attente");
  assert.equal("duree" in retard, false);
  const cours = nouveauSignalement(saisie({ type: "cours_non_assure" }), ctx()).fait;
  assert.equal(cours.statut, "en_attente");
  const autre = nouveauSignalement(saisie({ type: "autre", motif: "tenue" }), ctx()).fait;
  assert.equal(autre.statut, "information");
  assert.equal(statutInitial("autre"), "information");
  assert.equal(statutInitial("retard"), "en_attente");
});

test("saisie incomplète ou invalide : l'erreur dit quoi corriger", () => {
  assert.equal(nouveauSignalement(saisie({ enseignantId: "" }), ctx()).erreur, "enseignant");
  assert.equal(nouveauSignalement(saisie({ enseignantId: "inconnu" }), ctx()).erreur, "enseignant");
  assert.equal(nouveauSignalement(saisie(), ctx({ section: "" })).erreur, "enseignant");
  assert.equal(nouveauSignalement(saisie({ type: "conge" }), ctx()).erreur, "type");
  assert.equal(nouveauSignalement(saisie({ date: "04/12/2026" }), ctx()).erreur, "date");
  assert.equal(nouveauSignalement(saisie({ date: "2026-13-45" }), ctx()).erreur, "date");
  assert.equal(nouveauSignalement(saisie({ date: "2026-12-05" }), ctx()).erreur, "dateFuture");
  assert.equal(nouveauSignalement(saisie({ type: "autre", motif: "  " }), ctx()).erreur, "motif");
});

test("pas deux fois le même signalement (même enseignant, même jour, même type)", () => {
  const { fait } = nouveauSignalement(saisie(), ctx());
  assert.equal(nouveauSignalement(saisie(), ctx({ existants: [fait] })).erreur, "doublon");
  assert.equal(nouveauSignalement(saisie({ type: "retard" }), ctx({ existants: [fait] })).erreur, undefined);
  assert.equal(nouveauSignalement(saisie({ enseignantId: ENS[1]._id }), ctx({ existants: [fait] })).erreur, undefined);
  // Nom écrit autrement (casse, accents, espaces) : même enseignant.
  const autreGraphie = { ...fait, agentNom: " awa   exemple " };
  assert.equal(nouveauSignalement(saisie(), ctx({ existants: [autreGraphie] })).erreur, "doublon");
});

test("enseignants proposés : un par nom, triés, sans fiche vide", () => {
  const proposes = enseignantsProposes([
    ENS[1], ENS[0],
    { _id: "33333333-3333-4333-8333-333333333333", prenom: "Awa", nom: "Exemple" }, // même nom, autre fiche (lycée)
    { _id: "44444444-4444-4444-8444-444444444444", prenom: "", nom: "" },
  ]);
  assert.deepEqual(proposes, [{ id: ENS[0]._id, nom: "Awa EXEMPLE" }, { id: ENS[1]._id, nom: "Binta MODELE" }]);
});

test("liste de la section, signalements à décider, retrait par l'auteur seulement", () => {
  const s = (date, extra = {}) => ({ _id: date, date, origine: ORIGINE_CHEF_SECTION, section: "Primaire", statut: "en_attente", signaleParCompte: "compte-chef", ...extra });
  const presences = [
    s("2026-12-01"),
    s("2026-12-03", { statut: "injustifiee" }),
    s("2026-12-02", { section: "Secondaire" }),
    { _id: "compta", date: "2026-12-04", section: "Primaire", type: "absence", statut: "en_attente" }, // saisie de la comptabilité
  ];
  assert.deepEqual(signalementsDeLaSection(presences, "Primaire").map((p) => p._id), ["2026-12-03", "2026-12-01"]);
  assert.deepEqual(signalementsEnAttente(presences).map((p) => p._id), ["2026-12-01", "2026-12-02"]);
  assert.equal(estSignalement(presences[3]), false);
  assert.equal(estRetirable(presences[0], "compte-chef"), true);
  assert.equal(estRetirable(presences[0], "autre-compte"), false);
  assert.equal(estRetirable(presences[0], null), false);
  assert.equal(estRetirable(presences[1], "compte-chef"), false); // déjà tranché
  assert.equal(estRetirable(s("2026-12-05", { statut: "information" }), "compte-chef"), true);
});

// ── Registre : ce que coûte un signalement une fois tranché ──────────────
const fait = (date, type, statut, extra = {}) => ({ _id: `${date}-${type}`, agentNom: "Awa EXEMPLE", section: "Primaire", date, type, statut, ...extra });

test("registre : cours non assuré à justifier, « autre » pour information", () => {
  assert.ok(TYPES_A_JUSTIFIER.has("cours_non_assure"));
  assert.ok(!TYPES_A_JUSTIFIER.has("autre"));
  assert.ok(TYPES_PRESENCE.some((t) => t.id === "cours_non_assure"));
  assert.ok(TYPES_PRESENCE.some((t) => t.id === "autre"));
  assert.equal(statutParDefaut("absence"), "en_attente");
  assert.equal(statutParDefaut("cours_non_assure"), "en_attente");
  assert.equal(statutParDefaut("autre"), "information");
  assert.equal(statutParDefaut("permission"), "autorise");
  assert.equal(partDeJournee(fait("2026-12-01", "cours_non_assure", "injustifiee")), 0.5);
  assert.equal(partDeJournee(fait("2026-12-01", "cours_non_assure", "justifiee")), 0);
  assert.equal(partDeJournee(fait("2026-12-01", "absence", "injustifiee", { duree: "demi" })), 0.5);
  assert.equal(partDeJournee(fait("2026-12-01", "absence", "injustifiee")), 1);
  assert.equal(partDeJournee(fait("2026-12-01", "retard", "injustifiee")), 0);
});

test("décompte : un cours non assuré injustifié = ½ journée, « autre » ne coûte rien", () => {
  const d = decompteAgent([
    fait("2026-12-01", "cours_non_assure", "injustifiee"),
    fait("2026-12-02", "cours_non_assure", "justifiee"),
    fait("2026-12-03", "cours_non_assure", "en_attente"),
    fait("2026-12-04", "autre", "information"),
    fait("2026-12-07", "absence", "injustifiee"),
  ]);
  assert.equal(d.joursAbsence, 1.5);
  assert.deepEqual(d.datesAbsence, ["01/12 (½)", "07/12"]);
  assert.equal(d.retards, 0);
  assert.equal(d.enAttente, 1);
  assert.equal(d.joursRetenus, 1.5);
});

test("retenue au forfait d'un cours non assuré injustifié", () => {
  // Décembre 2026 : 23 jours du lundi au vendredi.
  const fiche = { nom: "Awa EXEMPLE", section: "Primaire", mois: "Décembre", montantForfait: 1150000 };
  const r = calculerRetenue(fiche, [fait("2026-12-01", "cours_non_assure", "injustifiee")], { anneeScolaire: ANNEE });
  assert.equal(r.ouvrables, 23);
  assert.equal(r.joursRetenus, 0.5);
  assert.equal(r.montant, 25000);
});

test("secondaire : un cours non assuré injustifié retire la moitié des cours du jour, justifié il paie", () => {
  const prof = { _id: "e1", prenom: "Awa", nom: "EXEMPLE", primeHoraire: 10000 };
  // Jeudi : 4 h de cours.
  const creneaux = [
    { jour: "Jeudi", heureDebut: "08:00", heureFin: "12:00", classe: "8B", enseignant: "Awa EXEMPLE" },
    { jour: "Lundi", heureDebut: "08:00", heureFin: "10:00", classe: "7A", enseignant: "Awa EXEMPLE" },
  ];
  const sec = (date, type, statut) => fait(date, type, statut, { section: "Secondaire" });
  const r = calculerRetenueSecondaire({
    salaire: { nom: "Awa EXEMPLE", section: "Secondaire", mois: "Décembre" },
    teacher: prof, creneaux, enseignementsMois: [],
    presences: [sec("2026-12-03", "cours_non_assure", "injustifiee"), sec("2026-12-07", "autre", "information")],
  });
  assert.equal(r.montant, 20000); // 4 h × ½ × 10 000
  assert.match(r.detail, /abs\. 03\/12 \(½\) \(2 h\)/);

  // Heures « Non effectué » saisies dans Enseignements un jour de cours non
  // assuré déclaré justifié : payées.
  const heures = [{ date: "2026-12-07", heure: "08:00", classe: "7A", enseignantNom: "Awa EXEMPLE", statut: "Non effectué" }];
  const gardees = enseignementsPourPaie(heures, {
    mois: "Décembre", anneeScolaire: ANNEE, presences: [sec("2026-12-07", "cours_non_assure", "justifiee")],
  });
  assert.deepEqual(gardees, []);
});

// ── La base : mêmes types et mêmes sections de paie que l'écran ──────────
const migration = readdirSync("supabase/migrations").find((f) => f.endsWith("_signalement_personnel.sql"));
const sql = readFileSync(`supabase/migrations/${migration}`, "utf8");

test("migration : le chef de section ajoute, relit et retire ses signalements, sans décider", () => {
  for (const policy of ["presences_signalement_select", "presences_signalement_insert", "presences_signalement_delete"]) {
    assert.match(sql, new RegExp(`create policy ${policy} on public\\.presences`));
  }
  const types = /p_extra ->> 'type' in \(([^)]*)\)/.exec(sql)[1].match(/'([a-z_]+)'/g).map((t) => t.slice(1, -1));
  assert.deepEqual(types, TYPES_SIGNALABLES);
  assert.match(sql, /when 'autre' then 'information' else 'en_attente'/);
  assert.match(sql, /p_extra ->> 'decidePar' is null/);
  assert.match(sql, /p_extra ->> 'signaleParCompte' = my_compte_id\(\)::text/);
  assert.match(sql, /'origine' = 'chef_section'/);
  assert.match(sql, /when 'primaire' then 'Primaire' else 'Secondaire'/);
  // Fonctions des policies : jamais exécutables par PUBLIC ni anon.
  for (const fn of ["section_paie", "ecrit_section_paie", "presence_signalement_valide", "presence_signalement_lisible", "presence_signalement_retirable"]) {
    assert.match(sql, new RegExp(`revoke all on function public\\.${fn}\\([^)]*\\) from public, anon;`));
  }
});
