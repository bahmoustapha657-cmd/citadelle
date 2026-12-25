// ══════════════════════════════════════════════════════════════
//  Payer un salaire / annuler un paiement — écritures
// ══════════════════════════════════════════════════════════════
// Le paiement est écrit sur la ou les fiches de paie de l'agent (jsonb
// `details`, cf. salary/paiement.ts) : c'est lui qui verrouille la fiche.
//
// Il ne crée AUCUNE dépense : la caisse reste tenue à la main dans l'onglet
// Dépenses (catégorie « Salaires »). Les écoles qui la saisissent déjà
// compteraient sinon chaque salaire deux fois.

import i18n from "../../i18n";
import { fmt } from "../../constants";
import {
  complementPerime, complementsDe, conflitPaiement, motifObligatoire, numeroActe, resteDu, sumBonsForSalary,
} from "../../salary-utils";

const texte = (cle, options) => i18n.t(`accounting.sal.payment.${cle}`, options);

export const LONGUEUR_MOTIF = 3;
export const motifSuffisant = (motif) => String(motif || "").trim().length >= LONGUEUR_MOTIF;

// `salaire` : preparerPaiement(...) tel qu'il est affiché. Rend true si le
// paiement est enregistré.
export async function payerSalaireAction({ salaire, montantRemis, date, motif = "" }, {
  canCreate, lireFiche, modChampS, toast, logAction, auteur,
}) {
  if (!canCreate || salaire.paiement || !date) return false;
  const remis = Number(montantRemis);
  if (!Number.isFinite(remis) || remis < 0) return false;
  if (motifObligatoire(salaire, remis) && !motifSuffisant(motif)) return false;

  // Un autre poste a pu payer cet agent, ou corriger sa fiche, depuis
  // l'affichage : on relit avant d'écrire.
  for (const { fiche } of salaire.parts) {
    const conflit = conflitPaiement(fiche, await lireFiche(fiche._id));
    if (conflit) {
      toast(texte(conflit === "paye" ? "alreadyPaid" : "changed", { name: salaire.nom }), "error");
      return false;
    }
  }

  const commun = {
    id: crypto.randomUUID(), date, par: auteur, le: Date.now(),
    netTotal: salaire.net, montantRemis: remis, acte: numeroActe(salaire.parts[0].fiche),
    ...(motif.trim() ? { motif: motif.trim() } : {}),
  };
  const ecrites = [];
  try {
    for (const { fiche, bons } of salaire.parts) {
      await modChampS(fiche._id, { paiement: { ...commun, bons } });
      ecrites.push(fiche._id);
    }
  } catch (e) {
    console.error("payerSalaire:", e);
    // Deux fonctions, une seule écrite : l'autre resterait « à payer ». On
    // revient en arrière plutôt que de laisser un paiement à moitié fait.
    for (const id of ecrites) await modChampS(id, { paiement: null }).catch(() => {});
    toast(texte("failed"), "error");
    return false;
  }
  toast(texte("done", { name: salaire.nom, amount: fmt(remis) }), "success");
  // Journal des actions : toujours en français.
  // i18n-ignore
  logAction("Salaire payé", [salaire.nom, salaire.mois, `remis ${fmt(remis)}`, remis !== salaire.net && `net ${fmt(salaire.net)}`, commun.motif].filter(Boolean).join(" · "));
  return true;
}

// Remet le reste d'un salaire payé en partie. Le paiement garde son n° et son
// montant total suit : la fiche passe à « soldé » quand il atteint le net.
export async function completerPaiementAction({ salaire, montant, date }, {
  canCreate, lireFiche, modChampS, toast, logAction, auteur,
}) {
  const somme = Number(montant);
  if (!canCreate || !salaire.paiement || !date) return false;
  if (!Number.isFinite(somme) || somme <= 0 || somme > resteDu(salaire)) return false;
  for (const { fiche } of salaire.parts) {
    if (complementPerime(fiche, await lireFiche(fiche._id))) {
      toast(texte("complementChanged", { name: salaire.nom }), "error");
      return false;
    }
  }
  const complement = { id: crypto.randomUUID(), date, par: auteur, le: Date.now(), montant: somme };
  const ecrites = [];
  try {
    for (const { fiche } of salaire.parts) {
      const p = fiche.paiement;
      await modChampS(fiche._id, {
        paiement: { ...p, montantRemis: Number(p.montantRemis) + somme, complements: [...complementsDe(p), complement] },
      });
      ecrites.push(fiche);
    }
  } catch (e) {
    console.error("completerPaiement:", e);
    for (const f of ecrites) await modChampS(f._id, { paiement: f.paiement }).catch(() => {});
    toast(texte("failed"), "error");
    return false;
  }
  toast(texte("complementDone", { name: salaire.nom, amount: fmt(somme) }), "success");
  const reste = resteDu(salaire) - somme;
  // i18n-ignore
  logAction("Complément de salaire payé", [salaire.nom, salaire.mois, `remis ${fmt(somme)}`, reste > 0 ? `reste dû ${fmt(reste)}` : "salaire soldé"].join(" · "));
  return true;
}

// Annule le paiement (erreur de saisie, montant à corriger) : la fiche se
// rouvre, l'ancien paiement est archivé dessus avec le motif.
export async function annulerPaiementAction({ salaire, motif }, { canEdit, modChampS, toast, logAction, auteur }) {
  if (!canEdit || !salaire.paiement || !motifSuffisant(motif)) return false;
  const trace = { annuleLe: Date.now(), annulePar: auteur, motifAnnulation: motif.trim() };
  try {
    for (const { fiche } of salaire.parts) {
      await modChampS(fiche._id, {
        paiement: null,
        paiementsAnnules: [...(fiche.paiementsAnnules || []), { ...fiche.paiement, ...trace }],
      });
    }
  } catch (e) {
    console.error("annulerPaiement:", e);
    toast(texte("failed"), "error");
    return false;
  }
  toast(texte("cancelled", { name: salaire.nom }), "success");
  // i18n-ignore
  logAction("Paiement de salaire annulé", `${salaire.nom} · ${salaire.mois} · ${fmt(salaire.paiement.montantRemis)} · ${trace.motifAnnulation}`);
  return true;
}

// « Déduire maintenant » : reporte les bons du mois dans la colonne « Bon » de
// ces fiches seulement, comme « Appliquer les bons » le fait pour toutes.
export async function deduireBonsAction({ salaire, bons }, { canCreate, modChampS, toast }) {
  if (!canCreate || salaire.paiement) return;
  try {
    for (const { fiche } of salaire.parts) {
      const total = sumBonsForSalary(fiche, bons);
      if (total > Number(fiche.bon || 0)) await modChampS(fiche._id, { bon: total });
    }
  } catch (e) {
    console.error("deduireBons:", e);
    toast(texte("failed"), "error");
  }
}
