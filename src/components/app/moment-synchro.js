// « aujourd'hui à 14:05 » ou « le 15/12 à 14:05 », dans la langue choisie :
// instant des dernières données reçues par l'appareil (etat-synchro.js).
// Partagé par l'en-tête du personnel et les bandeaux de synchro.
import { momentLisible } from "../../etat-synchro";
import { localeCourante } from "../../i18n";

export function momentTexte(ts, t, maintenant = Date.now()) {
  const m = momentLisible(ts, maintenant, localeCourante());
  if (!m) return null;
  return m.jour ? t("auth.momentToday", { heure: m.heure }) : t("auth.momentDay", { date: m.date, heure: m.heure });
}
