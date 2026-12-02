import { useTranslation } from "react-i18next";
import { localeCourante } from "../i18n";
import { inscritPar } from "../inscription-auteur";

// « Inscription saisie par X le … » : le compte et l'heure du geste sur
// l'appareil, gardés sur la fiche à sa création (inscription-auteur.js).
// Rien pour une fiche créée avant : son auteur n'était pas enregistré.
export function InscritPar({ eleve, style = undefined }) {
  const { t } = useTranslation();
  const info = inscritPar(eleve);
  if (!info) return null;
  const locale = localeCourante();
  const date = info.le ? info.le.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" }) : "";
  const time = info.le ? info.le.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) : "";
  const texte = !info.le ? t("accounting.enrol.createdByName", { name: info.nom })
    : info.nom ? t("accounting.enrol.createdBy", { name: info.nom, date, time })
    : t("accounting.enrol.createdOn", { date, time });
  return <p style={{ margin: 0, fontSize: 11, color: "#64748b", ...style }}>🖊 {texte}</p>;
}
