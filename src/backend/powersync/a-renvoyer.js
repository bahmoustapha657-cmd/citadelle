// ── Notes et absences refusées : gardées sur l'appareil, renvoyées seules ────
// Incident (La Citadelle, novembre 2026) : un professeur d'ECM saisissait ses
// notes au portail ; la base les refusait (classes de l'enseignant pas encore
// enregistrées côté serveur), le connecteur les abandonnait et elles
// disparaissaient à la synchro suivante. Rien ne les gardait : il a fallu les
// ressaisir, de mémoire ou d'un cahier.
//
// Désormais une note ou une absence refusée DÉFINITIVEMENT reste sur
// l'appareil, au nom de son auteur, jusqu'à ce que le serveur l'accepte :
//   • elle est renvoyée seule (client.js) à l'ouverture, au retour du réseau
//     et toutes les 15 minutes, après une remise à jour des classes de
//     l'enseignant côté serveur — dès que la cause est réglée, elle passe ;
//   • un bandeau la montre sur l'appareil (BandeauARenvoyer.jsx), et le
//     journal de l'école la trace (garde-refus.js) : la Direction la voit ;
//   • elle ne quitte la liste que si le serveur l'accepte, si une saisie plus
//     récente l'a remplacée (même élève, même évaluation), ou si l'utilisateur
//     la retire lui-même (trace au journal).
//
// Elle ne bloque JAMAIS la file d'envoi : les autres saisies partent comme
// avant. Seules les notes et les absences sont gardées ainsi : des lignes
// indépendantes l'une de l'autre (cf. envoi-transaction.js). Une inscription
// ou un encaissement refusé suit la voie « à régulariser » (refus-ecriture.js).
//
// localStorage, comme les saisies mises de côté (saisies-de-cote.js) : il
// survit au rechargement, aux mises à jour et à la déconnexion. Module sans
// dépendance navigateur obligatoire (stockage et cible injectables), testé seul.
import { TABLES_LIGNES_INDEPENDANTES } from "./envoi-transaction.js";

const CLE = "LC_saisies_a_renvoyer";
export const EVENEMENT_A_RENVOYER = "edugest:a-renvoyer";
// Garde-fou contre un stockage qui gonflerait sans fin (une école entière
// refusée) : au-delà, la saisie n'est plus gardée ici, mais reste tracée,
// donnée comprise, dans le journal de l'école.
export const PLAFOND_PAR_COMPTE = 2000;

export const estARenvoyer = (table) => TABLES_LIGNES_INDEPENDANTES.has(String(table || ""));

const options = (o = {}) => ({
  stockage: o.stockage === undefined ? globalThis.localStorage : o.stockage,
  cible: o.cible === undefined ? globalThis.window : o.cible,
});

function lireTout(stockage) {
  try {
    const tout = JSON.parse(stockage?.getItem(CLE) || "{}");
    return tout && typeof tout === "object" && !Array.isArray(tout) ? tout : {};
  } catch {
    return {};
  }
}

// Lève si le stockage refuse (plein, indisponible).
function ecrireTout(tout, { stockage, cible }) {
  if (Object.keys(tout).length) stockage.setItem(CLE, JSON.stringify(tout));
  else stockage.removeItem(CLE);
  try {
    cible?.dispatchEvent?.(new CustomEvent(EVENEMENT_A_RENVOYER));
  } catch { /* hors navigateur */ }
}

export function saisiesARenvoyer(uid, o) {
  const liste = uid ? lireTout(options(o).stockage)[uid] : null;
  return Array.isArray(liste) ? liste : [];
}

export const compterARenvoyer = (uid, o) => saisiesARenvoyer(uid, o).length;

const texte = (v) => String(v ?? "").trim();
const minuscule = (v) => texte(v).toLowerCase();

// Même élève, même évaluation (ou même absence) : une saisie plus récente de
// cette clé remplace la plus ancienne. Colonnes de la base (eleve_id…).
export function cleSaisie(table, d = {}) {
  if (!d?.eleve_id) return "";
  if (table === "notes") {
    return ["notes", d.eleve_id, minuscule(d.matiere), minuscule(d.type), texte(d.periode), texte(d.mois), texte(d.annee)].join("|");
  }
  if (table === "absences") {
    return ["absences", d.eleve_id, minuscule(d.type), texte(d.date), texte(d.heure_debut), minuscule(d.matiere)].join("|");
  }
  return "";
}

// Garde la saisie refusée `op` (entrée de la file PowerSync) au nom de `uid`.
//   • donnees : la ligne telle que l'utilisateur l'a saisie (garde-refus.js),
//     pour la clé de remplacement ;
//   • resume  : ce que le bandeau affiche (élève, classe, évaluation…) ;
//   • motif   : le motif lisible du refus.
// Renvoie false si elle n'a pas pu être gardée (auteur inconnu, table non
// concernée, plafond atteint, stockage refusé).
export function garderARenvoyer(uid, op, { donnees = null, resume = null, motif = "", le = new Date().toISOString() } = {}, o) {
  if (!uid || !op?.id || !estARenvoyer(op.table)) return false;
  const opts = options(o);
  if (!opts.stockage) return false;
  try {
    const tout = lireTout(opts.stockage);
    let liste = Array.isArray(tout[uid]) ? tout[uid] : [];
    const memeLigne = liste.find((e) => e.table === op.table && e.id === op.id);

    // Suppression d'une ligne dont la création n'est jamais arrivée au
    // serveur : il n'y a plus rien à envoyer, ni la création ni la suppression.
    if (op.op === "DELETE" && memeLigne?.op === "PUT") {
      tout[uid] = liste.filter((e) => e !== memeLigne);
      if (!tout[uid].length) delete tout[uid];
      ecrireTout(tout, opts);
      return true;
    }

    const cle = op.op === "PUT" ? cleSaisie(op.table, donnees) : "";
    let entree = {
      op: op.op, table: op.table, id: op.id,
      ...(op.opData ? { opData: op.opData } : {}),
      ...(op.previousValues ? { previousValues: op.previousValues } : {}),
      cle, resume: resume || {}, motif: String(motif || ""), le, essais: 1, dernierEssai: le,
    };
    // Modification d'une création elle-même refusée : on garde la création,
    // complétée de la modification.
    if (op.op === "PATCH" && memeLigne?.op === "PUT") {
      entree = {
        ...memeLigne, opData: { ...(memeLigne.opData || {}), ...(op.opData || {}) },
        resume: resume || memeLigne.resume, motif: entree.motif, dernierEssai: le, essais: (memeLigne.essais || 1) + 1,
      };
    }
    liste = liste.filter((e) => !(e.table === op.table && e.id === op.id) && !(cle && e.table === op.table && e.cle === cle));
    if (liste.length >= PLAFOND_PAR_COMPTE) return false;
    tout[uid] = [...liste, entree];
    ecrireTout(tout, opts);
    return true;
  } catch {
    return false;
  }
}

function modifier(uid, transformer, o) {
  const opts = options(o);
  try {
    const tout = lireTout(opts.stockage);
    const liste = transformer(Array.isArray(tout[uid]) ? tout[uid] : []);
    if (liste.length) tout[uid] = liste;
    else delete tout[uid];
    ecrireTout(tout, opts);
    return true;
  } catch {
    return false;
  }
}

// Retire ces saisies (identifiants de ligne) de la liste de `uid`.
export function retirerARenvoyer(uid, ids, o) {
  const aRetirer = new Set(ids || []);
  return modifier(uid, (liste) => liste.filter((e) => !aRetirer.has(e.id)), o);
}

// Remplacée : une saisie plus récente du même élève pour la même évaluation
// (ou la même absence) est sur l'appareil, ou la ligne à modifier ou à
// supprimer n'y est plus. Le miroir est celui de `uid` (renvoi seulement
// quand sa synchro est ouverte, cf. client.js). La comparaison se fait avec
// cleSaisie, comme à la garde : lower() de SQLite ignore les accents.
// `database` : getAll(sql, params) et getOptional(sql, params) suffisent.
export async function verifierSaisie(database, entree) {
  if (entree.op === "PUT") {
    const eleveId = String(entree.cle || "").split("|")[1];
    if (!eleveId) return null;
    const lignes = await database.getAll(
      `SELECT * FROM ${entree.table} WHERE eleve_id = ? AND id <> ?`, [eleveId, entree.id]);
    return lignes.some((l) => cleSaisie(entree.table, l) === entree.cle) ? "remplacee" : null;
  }
  const presente = await database.getOptional(`SELECT id FROM ${entree.table} WHERE id = ?`, [entree.id]);
  return presente ? null : "remplacee";
}

// Un seul renvoi à la fois (minuterie, retour du réseau, bouton) : une saisie
// n'est jamais envoyée deux fois en parallèle.
let enchainement = Promise.resolve();

// Renvoie les saisies gardées de `uid`, de la plus ancienne à la plus récente :
//   • verifier(entree)       : "remplacee" si une saisie plus récente l'a
//                              remplacée, ou si sa ligne n'existe plus → retirée
//                              sans envoi ; null sinon ;
//   • envoyer(entree)        : envoi au serveur, lève en cas d'échec ;
//   • estPassagere(err)      : réseau, session… → on s'arrête, tout repartira
//                              au prochain essai ;
//   • motifDe(err, entree)   : motif lisible d'un nouveau refus.
// Acceptée → retirée aussitôt. Refusée encore → GARDÉE (motif et nombre
// d'essais mis à jour), et on passe à la suivante.
export function renvoyerARenvoyer(uid, { verifier = null, envoyer, estPassagere, motifDe = (e) => e?.message || "" }, o) {
  const tache = async () => {
    const acceptees = [];
    const remplacees = [];
    let refusees = 0;
    for (const entree of saisiesARenvoyer(uid, o)) {
      const verdict = verifier
        ? await Promise.resolve().then(() => verifier(entree)).catch(() => null)
        : null;
      if (verdict === "remplacee") {
        remplacees.push(entree);
        retirerARenvoyer(uid, [entree.id], o);
        continue;
      }
      try {
        await envoyer(entree);
        acceptees.push(entree);
        retirerARenvoyer(uid, [entree.id], o);
      } catch (err) {
        if (estPassagere(err)) break;
        refusees += 1;
        const le = new Date().toISOString();
        const motif = String(motifDe(err, entree) || entree.motif || "");
        modifier(uid, (liste) => liste.map((e) => (e.id === entree.id && e.table === entree.table
          ? { ...e, motif, essais: (e.essais || 1) + 1, dernierEssai: le }
          : e)), o);
      }
    }
    return { acceptees, remplacees, refusees, restantes: compterARenvoyer(uid, o) };
  };
  const etape = enchainement.then(tache, tache);
  enchainement = etape.catch(() => {});
  return etape;
}
