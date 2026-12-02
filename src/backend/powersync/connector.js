// ── Connecteur PowerSync ↔ Supabase ─────────────────────────────────────────
// fetchCredentials() : réutilise la session Supabase déjà gérée par
// supabaseClient.js (aucune auth séparée à poser côté PowerSync).
// uploadData() : rejoue la file locale via le MÊME client supabase-js que le
// reste de l'app → la RLS reste la seule autorité d'écriture, PowerSync ne la
// contourne jamais.
import { getSupabase } from "../../supabaseClient";
import { parseJsonCols } from "./tables";
import { envoyerOperation, estErreurPassagere, exigerSession } from "./envoi-operation";
import { signalerEcritureRefusee } from "../ecritures-refusees";
import { ligneJournalRenvoi, motifRefus } from "../refus-ecriture";
import { garderRefus, tracerAuJournal } from "./garde-refus";
import {
  compterARenvoyer, garderARenvoyer, renvoyerARenvoyer, retirerARenvoyer, verifierSaisie,
} from "./a-renvoyer";
import { compterSaisiesDeCote, renvoyerSaisiesDeCote } from "./saisies-de-cote";
import { envoyerTransaction } from "./envoi-transaction";
import { rafraichirPerimetre } from "../perimetre-supabase";

const POWERSYNC_URL = String(import.meta.env?.VITE_POWERSYNC_URL || "").trim();

// Envoi d'une opération (ajout seul, upsert, modification, suppression) et
// tri entre incident passager (à réessayer plus tard) et refus définitif
// (RLS, validation…) qu'il faut abandonner pour ne pas bloquer la file à
// l'infini : envoi-operation.js.

// Les colonnes jsonb Postgres vivent en TEXT côté SQLite : re-parser avant
// l'envoi, sinon PostgREST stockerait une CHAÎNE dans le jsonb.
const donneesEnvoi = (op) => ({
  record: parseJsonCols(op.table, { ...op.opData, id: op.id }),
  patch: parseJsonCols(op.table, op.opData),
  precedent: op.previousValues ? parseJsonCols(op.table, op.previousValues) : undefined,
});

// Refus définitif : la saisie va disparaître de l'écran à la synchro
// suivante. Elle est donc GARDÉE avant (garde-refus.js) — trace dans le
// journal de l'école et, pour une inscription ou un encaissement, bandeau
// « à régulariser » sur cet appareil —, en plus de l'avertissement immédiat.
// Une note ou une absence est en plus gardée sur l'appareil, au nom de son
// auteur `uid`, pour être renvoyée seule (a-renvoyer.js).
async function signalerRefus(database, op, err, uid = null) {
  const motif = await garderRefus(database, op, err, {
    aRenvoyer: ({ donnees, resume, motif: m }) => garderARenvoyer(uid, op, { donnees, resume, motif: m }),
  });
  signalerEcritureRefusee({
    table: op?.table, operation: op?.op, id: op?.id,
    message: motif || err?.message || String(err), horsLigne: true,
  });
}

// ── Renvoi des notes et absences gardées (a-renvoyer.js) ─────────────────────
// Une ligne du journal par issue (acceptée, ou retirée par son auteur), pour
// que la Direction voie le refus réglé. Ne lève jamais.
async function tracerIssue(database, entree, issue) {
  try {
    await tracerAuJournal(database, null, ligneJournalRenvoi({
      table: entree.table, operation: entree.op, id: entree.id, resume: entree.resume, issue,
    }));
  } catch (e) {
    console.warn("[powersync] issue d'une saisie renvoyée non tracée :", e?.message || e);
  }
}

// Renvoie les notes et absences refusées que `uid` a laissées sur l'appareil,
// avec SA session seulement. Les classes de l'enseignant sont d'abord remises
// à jour côté serveur (cause la plus fréquente d'un refus). Résultat de
// renvoyerARenvoyer, ou null si rien n'a été tenté.
export async function renvoyerSaisiesRefusees(uid, database) {
  if (!uid || !compterARenvoyer(uid)) return null;
  const sb = getSupabase();
  const { data } = await sb.auth.getSession().catch(() => ({ data: null }));
  const session = data?.session;
  if (!session?.access_token || session.user?.id !== uid) return null;
  await rafraichirPerimetre({ force: true }).catch(() => null);
  const resultat = await renvoyerARenvoyer(uid, {
    verifier: (entree) => verifierSaisie(database, entree),
    envoyer: (entree) => envoyerOperation(sb, entree, donneesEnvoi(entree)),
    estPassagere: (err) => estErreurPassagere(err, { enLigne: navigator.onLine }),
    motifDe: (err, entree) => motifRefus(err, entree.table),
  });
  for (const entree of resultat.acceptees) await tracerIssue(database, entree, "acceptee");
  for (const entree of resultat.remplacees) await tracerIssue(database, entree, "remplacee");
  return resultat;
}

// L'utilisateur retire lui-même une saisie gardée (bandeau) : elle ne sera
// plus renvoyée, et le journal le dit.
export async function retirerSaisieRefusee(uid, entree, database) {
  if (!uid || !entree?.id) return false;
  const retiree = retirerARenvoyer(uid, [entree.id]);
  if (retiree) await tracerIssue(database, entree, "retiree");
  return retiree;
}

// Saisies que `uid` avait laissées sur l'appareil avant qu'un autre compte
// ne vide le miroir (saisies-de-cote.js). Envoyées SEULEMENT avec la session
// de leur auteur : celle d'un autre compte ne les envoie jamais. Renvoie le
// nombre de saisies qui restent à envoyer.
export async function envoyerSaisiesDeCote(uid, database) {
  if (!compterSaisiesDeCote(uid)) return 0;
  const sb = getSupabase();
  const { data } = await sb.auth.getSession().catch(() => ({ data: null }));
  const session = data?.session;
  if (!session?.access_token || session.user?.id !== uid) return compterSaisiesDeCote(uid);
  const { restantes } = await renvoyerSaisiesDeCote(uid, {
    envoyer: (op) => envoyerOperation(sb, op, donneesEnvoi(op)),
    estPassagere: (err) => estErreurPassagere(err, { enLigne: navigator.onLine }),
    surRefus: (op, err) => signalerRefus(database, op, err, uid),
  });
  return restantes;
}

export class SupabaseConnector {
  // `uid` : compte dont la synchro est ouverte (client.js).
  constructor(uid = null) {
    this.uid = uid;
  }

  async fetchCredentials() {
    const sb = getSupabase();
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return null;
    return { endpoint: POWERSYNC_URL, token: session.access_token };
  }

  async uploadData(database) {
    // Saisies de ce compte mises de côté : plus anciennes que toute la file,
    // elles partent d'abord. S'il en reste (réseau, session), PowerSync
    // réessaiera plus tard, sans rien envoyer de plus récent avant elles.
    if (this.uid && await envoyerSaisiesDeCote(this.uid, database)) {
      // i18n-ignore — erreur interne, jamais affichée
      throw Object.assign(new Error("Saisies mises de côté pas encore envoyées"), { status: 0 });
    }

    const transaction = await database.getNextCrudTransaction();
    if (!transaction) return;

    const sb = getSupabase();
    const estPassagere = (err) => estErreurPassagere(err, { enLigne: navigator.onLine });
    // Sans session valide, supabase-js enverrait la file avec la clé
    // anonyme : la RLS la refuserait et chaque écriture serait jetée comme
    // « refus définitif ». On attend plutôt la reconnexion (cf. exigerSession :
    // l'erreur levée est passagère, PowerSync rejouera la transaction).
    await exigerSession(sb);
    // Refus définitif (RLS, fiche supprimée entre-temps, validation) : gardé
    // et signalé, puis abandonné plutôt que de bloquer la file à l'infini.
    // Incident passager : levé, PowerSync retentera à la reconnexion.
    await envoyerTransaction(transaction.crud, {
      envoyer: (op) => envoyerOperation(sb, op, donneesEnvoi(op)),
      estPassagere,
      surRefus: (op, err) => signalerRefus(database, op, err, this.uid),
      reparer: reparerPerimetre,
    });
    await transaction.complete();
  }
}

// Note ou absence d'enseignant refusée : souvent un périmètre
// (enseignant_classes) en retard sur l'emploi du temps ou la fiche. Le serveur
// le recalcule ; s'il y a gagné des classes, l'écriture vaut d'être retentée.
async function reparerPerimetre() {
  const r = await rafraichirPerimetre({ force: true });
  return (r?.ajouts || 0) > 0;
}
