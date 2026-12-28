import { localeCourante } from "../../i18n";

// « lun. 19 oct. »
export const jourCourt = (iso) => (iso
  ? new Date(`${iso}T12:00:00Z`).toLocaleDateString(localeCourante(), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
  : "");

// Message d'un échec : pas de réseau, ou celui de la base, déjà en clair.
export const messageEchec = (texte, t) =>
  (globalThis.navigator?.onLine === false || /failed to fetch|networkerror|load failed|fetch failed|timeout/i.test(texte)
    ? t("lessonReports.offline") : texte);
