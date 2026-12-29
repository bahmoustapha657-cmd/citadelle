import { useTranslation } from "react-i18next";
import { arrondi, estAjustee } from "../../ajustement-notes";

// « ⚖️ 12 → 13 » : note de l'enseignant et note retenue après ajustement par le
// chef de section. Rien pour une note qui n'a pas été ajustée. `detail` : la
// phrase en toutes lettres, pour un téléphone où l'infobulle ne s'ouvre pas.
export function NoteAjustee({ note, detail = false, style }) {
  const { t } = useTranslation();
  if (!estAjustee(note)) return null;
  return (
    <span title={t("gradeAdjust.adjustedBy")} style={{ fontSize: 11, fontWeight: 700, color: "#6d28d9", ...style }}>
      <span dir="ltr" style={{ whiteSpace: "nowrap" }}>⚖️ {arrondi(note.noteOrigine)} → {arrondi(note.note)}</span>
      {detail && <span style={{ display: "block", fontWeight: 500, fontSize: 10.5, color: "#64748b" }}>{t("gradeAdjust.adjustedBy")}</span>}
    </span>
  );
}
