// Envoi d'UNE opération de la file PowerSync vers Supabase (extrait de
// connector.js pour être testable sans navigateur ni @powersync/web).
//
// Modification et suppression demandent le NOMBRE de lignes touchées : la
// RLS ignore sans erreur la ligne qu'elle refuse, et une fiche supprimée
// entre-temps sur un autre appareil donne le même 0. Sans ce contrôle, le
// refus passait pour un succès et la saisie hors ligne disparaissait en
// silence à la synchro suivante (cf. ecritures-refusees.js).
import { verifierEffet } from "../ecritures-refusees.js";
import { fusionnerJsonb, operationsDiff } from "../fusion-jsonb.js";

// Tables en AJOUT SEUL : la RLS n'y accorde que l'insertion (paiements.sql),
// un upsert y serait refusé. Une ligne déjà présente (renvoi après une coupure
// survenue avant l'accusé de réception) est un succès, pas un doublon.
// `historique` aussi : tout le personnel y INSÈRE, mais seuls les porteurs du
// module Historique peuvent le LIRE (postes.sql). Un upsert (ON CONFLICT)
// exige la lecture : la trace d'un comptable était refusée puis jetée, et ses
// suppressions n'apparaissaient jamais dans le journal.
export const AJOUT_SEUL = new Set(["paiements", "historique"]);
const DEJA_PRESENTE = "23505"; // unique_violation (clé primaire)

// Incident PASSAGER : la requête n'est pas arrivée (statut 0 : coupure,
// délai, « Failed to fetch » sous Chrome, « Load failed » sous Safari) ou le
// serveur a répondu « réessayez » (passerelle, surcharge, délai). L'écriture
// reste en file et repart plus tard ; tout le reste est un refus définitif,
// abandonné (cf. connector.js). Auparavant seul le TEXTE de l'erreur était
// lu : un 503 passager, ou une coupure sous Safari, abandonnait l'écriture —
// une ligne du journal de caisse, par exemple. 500 n'est pas passager : une
// erreur interne peut se reproduire à l'identique et bloquerait la file.
const STATUTS_PASSAGERS = new Set([0, 408, 425, 429, 502, 503, 504, 520, 521, 522, 523, 524]);

// Session expirée ou absente : jeton refusé (401, PGRST301 « JWT expired »,
// PGRST303). Ce n'est pas un refus de la donnée : l'écriture attend en file que
// l'utilisateur soit reconnecté, au lieu d'être jetée. Cas réel : un poste
// resté hors ligne plusieurs jours revient avec un jeton périmé.
const CODES_SESSION = new Set(["PGRST301", "PGRST302", "PGRST303"]);

export function estErreurSession(err) {
  if (err?.status === 401 || CODES_SESSION.has(err?.code)) return true;
  const msg = String(err?.message || "").toLowerCase();
  return msg.includes("jwt expired");
}

export function estErreurPassagere(err, { enLigne = true } = {}) {
  if (!enLigne) return true;
  if (STATUTS_PASSAGERS.has(err?.status) || estErreurSession(err)) return true;
  const msg = String(err?.message || "").toLowerCase();
  return msg.includes("failed to fetch") || msg.includes("load failed")
    || msg.includes("network") || msg.includes("timeout");
}

// Lève une erreur de SESSION (donc passagère) s'il n'y a pas de session
// utilisable : jeton expiré que le rafraîchissement n'a pas pu renouveler
// (réseau instable, session révoquée, déconnexion).
export async function exigerSession(sb) {
  const { data, error } = await sb.auth.getSession();
  if (error || !data?.session?.access_token) {
    throw Object.assign(new Error("Session expirée : écritures gardées en file jusqu'à la reconnexion."), { status: 401 });
  }
}

// Erreur supabase-js → exception qui garde le code, l'indice et le statut HTTP
// de la réponse (le statut n'est porté que par la réponse, pas par l'erreur).
// L'indice complète le motif d'un refus métier (« renseignez la date de
// naissance sur les deux fiches »), cf. refus-ecriture.js.
function echec({ error, status }) {
  return Object.assign(new Error(error.message), { code: error.code, hint: error.hint, status });
}

const estObjet = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// Ligne réécrite à l'identique sur l'appareil (second « Actualiser », fiche
// enregistrée sans rien changer, même dispense accordée deux fois) : PowerSync
// met tout de même en file une modification, SANS aucune colonne. PostgREST
// n'exécute alors aucun UPDATE et répond 0 ligne : le connecteur annonçait un
// « refus du serveur » et le journal disait à l'école de ressaisir, alors que
// rien n'était à enregistrer. Dans une écriture en lot, ce faux refus pouvait
// en plus faire abandonner les lignes suivantes de la même transaction.
const sansColonne = (patch) => !patch || Object.keys(patch).length === 0;

// Modification d'une ligne dont le jsonb `extra` (ou `details`) a changé :
// on n'envoie PLUS le jsonb entier calculé sur le miroir de l'appareil — il
// effaçait ce qu'un autre poste avait écrit entre-temps (mois encaissé,
// paiement en ligne imputé…). On envoie la DIFFÉRENCE avant → après de cette
// opération, que la base fusionne chemin par chemin (fusionner_jsonb).
// Renvoie false quand ce chemin ne s'applique pas (valeur précédente
// inconnue : opération mise en file avant cette version) → envoi entier.
async function envoyerPatchFusionne(sb, op, patch, precedent) {
  // extra partout, details pour les salaires (cf. JSON_COLS de tables.js).
  const col = ["extra", "details"].find((c) => estObjet(patch?.[c]));
  if (!col || !estObjet(patch?.[col]) || !precedent || !(col in precedent)) return false;
  const avant = precedent[col];
  if (avant != null && !estObjet(avant)) return false;

  const operations = operationsDiff(avant || {}, patch[col]);
  const { [col]: _jsonb, ...colonnes } = patch;
  if (Object.keys(colonnes).length) {
    const reponse = await sb.from(op.table).update(colonnes, { count: "exact" }).eq("id", op.id);
    if (reponse.error) throw echec(reponse);
    verifierEffet(reponse, op.table, "modification");
  }
  if (operations.length) {
    const modifiee = await fusionnerJsonb(sb, op.table, op.id, col, operations);
    verifierEffet({ count: modifiee ? 1 : 0 }, op.table, "modification");
  }
  return true;
}

// `op.op` : "PUT" | "PATCH" | "DELETE" (UpdateType de @powersync/web).
// `record` : la ligne complète (PUT), `patch` : les seules colonnes changées
// (PATCH), `precedent` : leurs valeurs AVANT la modification (PATCH, tables
// à trackPrevious, cf. schema.js) — colonnes jsonb déjà re-parsées par
// l'appelant.
export async function envoyerOperation(sb, op, { record, patch, precedent } = {}) {
  if (op.op === "PUT" && AJOUT_SEUL.has(op.table)) {
    const reponse = await sb.from(op.table).insert(record);
    if (reponse.error && reponse.error.code !== DEJA_PRESENTE) throw echec(reponse);
  } else if (op.op === "PUT") {
    const reponse = await sb.from(op.table).upsert(record);
    if (reponse.error) throw echec(reponse);
  } else if (op.op === "PATCH") {
    if (sansColonne(patch)) return;
    if (await envoyerPatchFusionne(sb, op, patch, precedent)) return;
    const reponse = await sb.from(op.table).update(patch, { count: "exact" }).eq("id", op.id);
    if (reponse.error) throw echec(reponse);
    verifierEffet(reponse, op.table, "modification");
  } else if (op.op === "DELETE") {
    const reponse = await sb.from(op.table).delete({ count: "exact" }).eq("id", op.id);
    if (reponse.error) throw echec(reponse);
    verifierEffet(reponse, op.table, "suppression");
  }
}
