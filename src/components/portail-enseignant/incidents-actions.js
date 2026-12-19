// ══════════════════════════════════════════════════════════════
//  Portail Enseignant — actions sur les incidents (CRUD)
// ══════════════════════════════════════════════════════════════
// Extrait de PortailEnseignant.jsx au refactor découpage 2026-05-20.
// Push notification au parent à la CRÉATION uniquement (pas en édition),
// pour éviter de spammer si l'enseignant corrige une faute de frappe.

import { saveIncident, saveAppel, deleteIncident } from "../../backend/teacher-portal-supabase";
import i18n from "../../i18n";
import { messageAppelEnregistre, nbEcritures, TYPE_PAR_ETAT } from "./appel-logic";
import { libelleSeance } from "./seances";
import { notifierVieScolaire } from "../../backend/vie-scolaire-supabase";
import { reseauAbsent } from "../../notifications-gardees";

// Types de signalement : la valeur enregistrée reste en français (lue par la
// direction, les parents et les états imprimés) ; seul le libellé se traduit.
// i18n-ignore
export const TYPES_INCIDENT = { Absence: "absence", Retard: "retard", Avertissement: "avertissement", Sanction: "sanction", "Renvoi temporaire": "renvoi" };
// i18n-ignore
export const COULEUR_TYPE_INCIDENT = { Absence: "red", Retard: "amber", Avertissement: "amber", Sanction: "red", "Renvoi temporaire": "red" };

export function libelleTypeIncident(type) {
  const cle = TYPES_INCIDENT[type];
  return cle ? i18n.t(`teacher.incident.types.${cle}`) : type;
}

// Enregistre un signalement (création ou édition selon incidentId).
// Notifie les parents par push uniquement à la création.
export async function enregistrerIncident({
  formIncident,
  envoyerPush,
  setEnregistrement,
  setModalIncident,
  chargerPortail,
  toast,
}) {
  if (!formIncident.eleveId || !formIncident.type || !formIncident.date) {
    toast(i18n.t("teacher.incident.required"), "warning");
    return;
  }
  setEnregistrement(true);
  try {
    await saveIncident({
      incidentId: formIncident.incidentId || "",
      eleveId: formIncident.eleveId,
      type: formIncident.type,
      date: formIncident.date,
      justifie: formIncident.justifie || "Non",
      motif: formIncident.motif || "",
    });
    // Push aux parents de l'élève — uniquement à la création (pas en édition).
    if (!formIncident.incidentId && envoyerPush) {
      const type = formIncident.type || "Absence";
      const eleveNom = formIncident.eleveNom || i18n.t("teacher.incident.yourChild");
      const date = formIncident.date || new Date().toISOString().slice(0, 10);
      const motif = formIncident.motif ? ` : ${formIncident.motif}` : "";
      envoyerPush(
        ["parent"],
        `⚠️ ${i18n.t("teacher.incident.pushTitle", { type: libelleTypeIncident(type) })}`,
        i18n.t("teacher.incident.pushBody", { name: eleveNom, type: libelleTypeIncident(type), date, reason: motif }),
        "/absences",
        { eleveId: formIncident.eleveId },
      );
    }
    setModalIncident(null);
    await chargerPortail();
    // Sans réseau, la notification attend le retour du réseau : le message le dit.
    const plusTard = !formIncident.incidentId && envoyerPush && reseauAbsent();
    toast(i18n.t(plusTard ? "teacher.incident.savedLater" : "teacher.incident.saved"), "success");
  } catch (error) {
    toast(error.message || i18n.t("teacher.incident.saveError"), "error");
  } finally {
    setEnregistrement(false);
  }
}

// Renvois de cet appel : nouveaux, ou absent / retard devenu renvoyé.
export function renvoisDuPlan(plan, eleves = []) {
  const nomDe = (eleveId) => {
    const e = eleves.find((x) => x._id === eleveId);
    return e ? `${e.nom || ""} ${e.prenom || ""}`.trim() : "";
  };
  return [
    ...plan.creations.filter((c) => c.type === TYPE_PAR_ETAT.renvoye),
    ...plan.modifications.filter((m) => m.type === TYPE_PAR_ETAT.renvoye && m.incident?.type !== TYPE_PAR_ETAT.renvoye)
      .map((m) => ({ eleveId: m.incident.eleveId, eleveNom: nomDe(m.incident.eleveId), motif: m.motif })),
  ];
}

// La Direction et le chef de section sont prévenus de chaque renvoi ; les
// parents aussi, avec le motif.
function prevenirRenvois(renvois, { date, seance, classe, envoyerPush }) {
  const quand = seance
    ? i18n.t("teacher.rollCall.sentOutCourse", { subject: seance.matiere || "", time: libelleSeance(seance), date })
    : i18n.t("teacher.rollCall.sentOutDay", { date });
  for (const { eleveId, eleveNom, motif } of renvois) {
    const name = eleveNom || i18n.t("teacher.incident.yourChild");
    const reason = motif ? ` : ${motif}` : "";
    notifierVieScolaire(eleveId, {
      titre: `🚫 ${i18n.t("teacher.rollCall.pushSentOutTitle", { name, classe: classe || "" })}`,
      corps: i18n.t("teacher.rollCall.pushSentOutBody", { name, when: quand, reason }),
    });
    envoyerPush?.(
      ["parent"],
      `⚠️ ${i18n.t("teacher.rollCall.pushSentOutParentTitle")}`,
      i18n.t("teacher.rollCall.pushSentOutBody", { name, when: quand, reason }),
      "/absences",
      { eleveId },
    );
  }
}

// Enregistre l'appel d'un jour : n'écrit que la différence avec ce qui est
// déjà en base (plan de appel-logic.js). Les parents ne sont prévenus que des
// nouvelles absences, des nouveaux retards et des renvois ; la Direction, des
// renvois. Renvoie true si c'est fait.
// `seance` (secondaire) : le cours appelé ; le message aux parents dit lequel.
export async function enregistrerAppel({
  plan, date, bilan, seance = null, classe = "", eleves = [],
  envoyerPush, setEnregistrement, chargerPortail, toast,
}) {
  setEnregistrement(true);
  try {
    const renvois = renvoisDuPlan(plan, eleves);
    if (nbEcritures(plan) > 0) {
      await saveAppel({ date, seance, ...plan });
      prevenirRenvois(renvois, { date, seance, classe, envoyerPush });
      if (envoyerPush) {
        for (const { eleveId, eleveNom, type } of plan.creations) {
          if (type === TYPE_PAR_ETAT.renvoye) continue; // déjà prévenus, motif compris
          envoyerPush(
            ["parent"],
            `⚠️ ${i18n.t("teacher.incident.pushTitle", { type: libelleTypeIncident(type) })}`,
            seance
              ? i18n.t("teacher.incident.pushBodyCourse", {
                name: eleveNom || i18n.t("teacher.incident.yourChild"), type: libelleTypeIncident(type), date,
                subject: seance.matiere || "", time: libelleSeance(seance),
              })
              : i18n.t("teacher.incident.pushBody", { name: eleveNom || i18n.t("teacher.incident.yourChild"), type: libelleTypeIncident(type), date, reason: "" }),
            "/absences",
            { eleveId },
          );
        }
      }
      await chargerPortail();
    }
    toast(messageAppelEnregistre((cle, options) => i18n.t(cle, options), {
      bilan, creations: plan.creations.length, renvois: renvois.length, plusTard: reseauAbsent(),
    }), "success");
    return true;
  } catch (error) {
    // Une partie a pu passer : on relit, l'écran montre ce qui est enregistré
    // et un nouvel appui n'envoie que le reste.
    await chargerPortail();
    toast(error.message || i18n.t("teacher.incident.saveError"), "error");
    return false;
  } finally {
    setEnregistrement(false);
  }
}

// Supprime un signalement avec confirmation. Pas de push.
export async function supprimerIncident(incidentId, { setEnregistrement, chargerPortail, toast }) {
  if (!incidentId || !window.confirm(i18n.t("teacher.incident.deleteConfirm"))) return;
  setEnregistrement(true);
  try {
    await deleteIncident(incidentId);
    await chargerPortail();
    toast(i18n.t("teacher.incident.deleted"), "success");
  } catch (error) {
    toast(error.message || i18n.t("teacher.incident.deleteError"), "error");
  } finally {
    setEnregistrement(false);
  }
}
