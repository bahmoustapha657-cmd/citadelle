import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Selec } from "../../../ui";
import { ajusterClasse, arrondi, lireNombre } from "../../../../ajustement-notes";
import { getEvaluationLabel, resolveCanonicalNoteType } from "../../../../evaluation-forms";
import { Avis, Bilan, ElevesAvantApres, Validation } from "./elements";

const PAS = {
  width: 38, height: 36, borderRadius: 8, border: "1.5px solid var(--lc-border)", background: "var(--lc-surface)",
  color: "var(--lc-text)", fontSize: 18, fontWeight: 800, lineHeight: 1, cursor: "pointer",
};

// +1 ou −1 à chaque note de la classe, une matière ou toutes, avec l'aperçu
// des moyennes avant d'enregistrer.
export function OngletClasse({ contexte, plafond, schoolInfo, section, nom, motif, setMotif, envoi, enregistrer }) {
  const { t } = useTranslation();
  const [matiere, setMatiere] = useState("");
  const [type, setType] = useState("");
  const [saisie, setSaisie] = useState(String(Math.min(1, plafond)));
  const [deja, setDeja] = useState(false);
  const [baisseComprise, setBaisseComprise] = useState(false);

  const pas = contexte.bareme === 10 ? 0.25 : 0.5;
  const lu = lireNombre(saisie);
  const points = lu == null ? 0 : arrondi(lu);
  const tropGrand = Math.abs(points) > plafond;
  const bouger = (delta) => setSaisie(String(arrondi(Math.max(-plafond, Math.min(plafond, points + delta)))));

  // Formes réellement notées dans la classe (devoir, composition…).
  const types = useMemo(
    () => [...new Set(contexte.notes.map((n) => resolveCanonicalNoteType(n.type, schoolInfo, section)))],
    [contexte, schoolInfo, section],
  );
  const apercu = useMemo(() => ajusterClasse(contexte, {
    points: tropGrand ? 0 : points, plafond, matiere, type, deja,
    memeType: (a, b) => resolveCanonicalNoteType(a, schoolInfo, section) === b,
  }), [contexte, points, tropGrand, plafond, matiere, type, deja, schoolInfo, section]);
  const { lignes, bilan, dejaAjustees, bloquees, limitees } = apercu;
  const baisse = points < 0;

  const valider = () => enregistrer({
    genre: "classe", lignes, bilan, points, matiere, type,
  });

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12 }}>
        <Selec label={t("gradeAdjust.subject")} value={matiere} onChange={(e) => setMatiere(e.target.value)}>
          <option value="">{t("gradeAdjust.allSubjects")}</option>
          {contexte.matieresComptees.map((m) => <option key={m._id || m.nom} value={m.nom}>{m.nom}</option>)}
        </Selec>
        <Selec label={t("gradeAdjust.evaluation")} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">{t("gradeAdjust.allEvaluations")}</option>
          {types.map((x) => <option key={x} value={x}>{getEvaluationLabel(x, schoolInfo, { section })}</option>)}
        </Selec>
        <div>
          <label htmlFor="ajustement-points" style={{ display: "block", fontSize: 10, fontWeight: 700, color: "var(--lc-text-muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 }}>{t("gradeAdjust.points")}</label>
          <div dir="ltr" style={{ display: "flex", gap: 6 }}>
            <button type="button" style={PAS} aria-label={t("gradeAdjust.less")} onClick={() => bouger(-pas)}>−</button>
            <input id="ajustement-points" inputMode="decimal" value={saisie} onChange={(e) => setSaisie(e.target.value)}
              style={{ width: 70, textAlign: "center", fontWeight: 800, fontSize: 15, borderRadius: 8, border: `1.5px solid ${tropGrand || lu == null ? "#ef4444" : "var(--lc-border)"}`, background: "var(--lc-input-bg)", color: baisse ? "#b91c1c" : "var(--lc-text)" }} />
            <button type="button" style={PAS} aria-label={t("gradeAdjust.more")} onClick={() => bouger(pas)}>+</button>
          </div>
        </div>
      </div>
      <div style={{ fontSize: 12, color: tropGrand ? "#b91c1c" : "var(--lc-text-muted)" }}>{t("gradeAdjust.cap", { max: plafond })}</div>

      {dejaAjustees > 0 && (
        <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12.5, cursor: "pointer" }}>
          <input type="checkbox" checked={deja} onChange={(e) => setDeja(e.target.checked)} style={{ marginTop: 2 }} />
          <span>{t("gradeAdjust.includeAdjusted", { nb: dejaAjustees })}<br />
            <small style={{ color: "var(--lc-text-muted)" }}>{t("gradeAdjust.includeAdjustedHint")}</small></span>
        </label>
      )}

      {lignes.length === 0 ? <Avis>{t("gradeAdjust.nothingToChange")}</Avis> : (
        <>
          <Bilan bilan={bilan} lignes={lignes} />
          {(bloquees > 0 || limitees > 0) && (
            <Avis>
              {bloquees > 0 && <div>{t("gradeAdjust.blocked", { nb: bloquees })}</div>}
              {limitees > 0 && <div>{t("gradeAdjust.limited", { nb: limitees })}</div>}
            </Avis>
          )}
          <ElevesAvantApres bilan={bilan} nom={nom} />
          {baisse && (
            <Avis ton="danger">
              <strong>{t("gradeAdjust.lowerTitle")}</strong> {t("gradeAdjust.lowerText", { nb: bilan.descendent })}
              <label style={{ display: "flex", gap: 8, marginTop: 8, fontWeight: 700, cursor: "pointer" }}>
                <input type="checkbox" checked={baisseComprise} onChange={(e) => setBaisseComprise(e.target.checked)} />
                {t("gradeAdjust.lowerConfirm")}
              </label>
            </Avis>
          )}
          <Avis ton="attention">{t("gradeAdjust.beforeReports")}</Avis>
        </>
      )}
      <Validation motif={motif} setMotif={setMotif} envoi={envoi} valider={valider}
        bloque={!lignes.length || (baisse && !baisseComprise)}
        libelle={t("gradeAdjust.applyClass", { nb: lignes.length })} />
    </div>
  );
}
