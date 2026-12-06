// Signaler / relire / retirer le signalement d'un enseignant (cf.
// src/signalement-personnel.js).
//
// Le chef de section écrit directement sur le SERVEUR (`reseau`) : le
// registre des présences n'est en miroir hors ligne que pour la
// comptabilité, une ligne écrite dans le miroir du chef de section en
// disparaîtrait à la synchro suivante. Sans réseau, le signalement ne part
// pas et il le sait tout de suite.
//
// La Direction et la comptabilité sont prévenues sur leur téléphone ; la
// ligne du journal apparaît dans la cloche de la Direction. Le journal garde
// les libellés français ; messages et notifications suivent la langue.
import i18n from "../../i18n";
import { ajouterDoc, chargerCollection, supprimerDoc } from "../../backend/data-supabase";
import { nouveauSignalement, signalementsDeLaSection } from "../../signalement-personnel";

const COLLECTION = "presences";

// « 2026-12-04 » → « 04/12/2026 ».
export const dateLisible = (iso = "") => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || "");
};

// i18n-ignore
const TYPE_JOURNAL = { absence: "Absence", retard: "Retard", cours_non_assure: "Cours non assuré", autre: "Autre" };
const resumeJournal = (f) => [
  f.agentNom,
  `${TYPE_JOURNAL[f.type] || f.type}${f.type === "absence" && f.duree === "demi" ? " (demi-journée)" : ""} le ${dateLisible(f.date)}`, // i18n-ignore
  f.motif,
].filter(Boolean).join(" · ");

// Libellé du type dans la langue de l'écran (« Absence (demi-journée) »…).
export const libelleType = (f = {}) => i18n.t(`accounting.att.type.${f.type}`)
  + (f.type === "absence" && f.duree === "demi" ? ` ${i18n.t("accounting.att.halfDayShort")}` : "");

const sansReseau = () => typeof navigator !== "undefined" && navigator.onLine === false;
const erreurReseau = (err) => sansReseau() || err?.name === "TypeError" || /fetch|network|réseau/i.test(String(err?.message || ""));

// Message à montrer pour un échec de lecture ou d'écriture.
export function messageEchec(err) {
  return erreurReseau(err)
    ? i18n.t("staffReport.errors.offline")
    : i18n.t("staffReport.saveError", { error: err?.message || String(err) });
}

// Signalements de la section de paie `sectionPaie` pour l'année `annee`, lus
// sur le serveur (la RLS ne rend au chef de section que ceux de sa section).
export async function chargerSignalements(schoolId, { annee, sectionPaie }) {
  const { items, erreur } = await chargerCollection(schoolId, COLLECTION, { annee, reseau: true });
  if (erreur) throw new Error(erreur);
  return signalementsDeLaSection(items, sectionPaie);
}

// Ajoute le signalement. Renvoie la ligne créée, ou null si la saisie est
// incomplète ou s'il n'y a pas de réseau (l'utilisateur est prévenu).
// `ctx` : celui de nouveauSignalement ; `deps` : { schoolId, toast,
// logAction, envoyerPush }.
export async function signalerEnseignant(saisie, ctx, { schoolId, toast, logAction, envoyerPush }) {
  const { fait, erreur } = nouveauSignalement(saisie, ctx);
  if (erreur) { toast?.(i18n.t(`staffReport.errors.${erreur}`), "warning"); return null; }
  if (sansReseau()) { toast?.(i18n.t("staffReport.errors.offline"), "error"); return null; }

  const cree = await ajouterDoc(schoolId, COLLECTION, fait, { reseau: true });
  // i18n-ignore
  logAction?.("Enseignant signalé par le chef de section", resumeJournal(fait));
  envoyerPush?.(["direction", "comptable"],
    `🙋 ${i18n.t("staffReport.pushTitle")}`,
    i18n.t("staffReport.pushBody", {
      name: fait.agentNom, type: libelleType(fait), date: dateLisible(fait.date), author: fait.signalePar || "—",
    }),
    "/");
  toast?.(i18n.t("staffReport.sent", { name: fait.agentNom }), "success");
  return cree;
}

// L'auteur retire son signalement (erreur de saisie) tant que personne n'a
// tranché. Renvoie true si la ligne a été retirée.
export async function retirerSignalement(signalement, { schoolId, toast, logAction }) {
  if (!confirm(i18n.t("staffReport.withdrawConfirm", { name: signalement.agentNom, type: libelleType(signalement), date: dateLisible(signalement.date) }))) return false;
  await supprimerDoc(schoolId, COLLECTION, signalement._id, { reseau: true });
  // i18n-ignore
  logAction?.("Signalement d'enseignant retiré par son auteur", resumeJournal(signalement));
  toast?.(i18n.t("staffReport.withdrawn"), "success");
  return true;
}
