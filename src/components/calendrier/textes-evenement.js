// Textes d'un événement (dates, échéance, type, niveau), dans la langue de
// l'utilisateur. Le niveau est enregistré en français : seul l'affichage suit.
import { localeCourante } from "../../i18n";
import { SECTIONS_ECOLE, getSectionLabel } from "../../constants";
import { libelleSection } from "../../i18n/libelles";
import { momentEvenement, periodeBandeau, periodeEvenement } from "../../evenements-calendrier";
import { typeEv } from "./calendrier-data";

const formater = (iso, options) => {
  const [a, m, j] = iso.split("-").map(Number);
  return new Date(a, m - 1, j).toLocaleDateString(localeCourante(), options);
};
const jourLong = (iso) => formater(iso, { weekday: "long", day: "numeric", month: "long" });
const jourCourt = (iso) => formater(iso, { day: "2-digit", month: "2-digit" });

// « lundi 12 janvier » ou « du lundi 12 janvier au vendredi 16 janvier ».
export function texteDates(t, ev) {
  const { debut, fin } = periodeEvenement(ev);
  if (!debut) return "";
  return fin > debut ? t("calendar.fromTo", { du: jourLong(debut), au: jourLong(fin) }) : jourLong(debut);
}

// « demain », « dans 5 jours », « en ce moment »…
export function texteMoment(t, ev, jour) {
  const { cle, count } = momentEvenement(ev, jour);
  return t(`calendar.when.${cle}`, { count });
}

export const texteType = (t, type) => t(`calendar.types.${typeEv(type).id}`);

// Libellé enregistré (« Collège »), ou plusieurs → libellés traduits ; "" pour
// tous les niveaux.
export const texteNiveau = (niveau) =>
  SECTIONS_ECOLE.filter((s) => [niveau].flat().includes(getSectionLabel(s))).map(libelleSection).join(", ");

// « Bandeau du 28/12 au 16/01 » ou « Bandeau affiché jusqu'au 16/01 ».
export function texteBandeau(t, ev) {
  const periode = periodeBandeau(ev);
  if (!periode) return "";
  return periode.desMaintenant
    ? t("calendar.bannerUntil", { au: jourCourt(periode.au) })
    : t("calendar.bannerFromTo", { du: jourCourt(periode.du), au: jourCourt(periode.au) });
}
