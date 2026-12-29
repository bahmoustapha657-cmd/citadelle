import { useTranslation } from "react-i18next";
import { C } from "../../constants";
import { lirePlafonds } from "../../ajustement-notes";

const CHOIX = {
  secondaire: [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5],
  primaire: [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 2.5],
};

// Écart maximum que le chef de section peut mettre entre la note de
// l'enseignant et la note ajustée (ecoles.extra.ajustementNotes, revérifié en
// base). 0 = l'outil est fermé.
export function AjustementNotesReglage({ form, setForm, inp, sec }) {
  const { t } = useTranslation();
  const plafonds = lirePlafonds(form);
  const changer = (cle) => (e) => setForm((p) => ({ ...p, ajustementNotes: { ...lirePlafonds(p), [cle]: Number(e.target.value) } }));
  return (
    <div style={sec}>
      <h3 style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 800, color: C.blueDark }}>⚖️ {t("gradeAdjust.settings.title")}</h3>
      <p style={{ margin: "0 0 12px", fontSize: 12, color: "#64748b", lineHeight: 1.5 }}>{t("gradeAdjust.settings.intro")}</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 12 }}>
        {Object.keys(CHOIX).map((cle) => (
          <label key={cle} style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>
            {t(`gradeAdjust.settings.${cle}`)}
            <select style={{ ...inp, cursor: "pointer", marginTop: 4 }} value={plafonds[cle]} onChange={changer(cle)}>
              {[...new Set([...CHOIX[cle], plafonds[cle]])].sort((a, b) => a - b).map((v) => (
                <option key={v} value={v}>{v === 0 ? t("gradeAdjust.settings.closed") : t("gradeAdjust.settings.upTo", { points: v })}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </div>
  );
}
