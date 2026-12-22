import React from "react";
import { useTranslation } from "react-i18next";
import { PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Tooltip } from "recharts";
import { C, getBaremeForSection } from "../../constants";
import { getSubjectAverage } from "../../note-utils";
import { notationParAppreciations } from "../../notation-prescolaire";
import { BadgeNiveau } from "../notation/NiveauAcquisition";
import { Badge, Card, TD, THead, TR, Vide } from "../ui";
import { estAbsence } from "./helpers";
import { FamilleCard } from "./FamilleCard";
import { localeCourante } from "../../i18n";

// Aperçu : vue « famille » en tête quand le compte suit plusieurs enfants,
// puis annonces de l'école et résumé de l'enfant affiché. `section` = clé de
// section de l'enfant : barème des notes et échelle du radar (maternelle et
// primaire sur 10), formule des moyennes par matière.
// `onSignalerAbsence` : raccourci vers l'onglet Absences, où le parent
// prévient l'école d'une maladie ou d'une absence prévue.
export function DashboardTab({ annonces, mesNotes, mesAbsences, matieres, eleve, section, schoolInfo = {}, c1, onVoirNotes, famille, eleveId, onVoirEnfant, sansArgent = false, onSignalerAbsence = null }) {
  const { t } = useTranslation();
  const maxNote = getBaremeForSection(section);
  // Maternelle par appréciations : ni note, ni radar (il se lit en chiffres).
  const parAppreciations = notationParAppreciations(schoolInfo, section);
  return (
    <>
      {onSignalerAbsence && (
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
          <button type="button" onClick={onSignalerAbsence}
            style={{ minHeight: 40, padding: "0 14px", borderRadius: 10, border: `1.5px solid ${c1}`, background: "#fff", color: c1, fontSize: 13, fontWeight: 800, cursor: "pointer" }}>
            📩 {t("vieScolaire.signalerAbsence")}
          </button>
        </div>
      )}
      {famille?.enfants.length > 1 && (
        <FamilleCard famille={famille} eleveId={eleveId} onVoirEnfant={onVoirEnfant} c1={c1} sansArgent={sansArgent} />
      )}

      {annonces.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          {[...annonces].sort((left, right) => Number(right.date || 0) - Number(left.date || 0)).slice(0, 3).map((annonce, index) => (
            <div key={index} style={{ background: annonce.important ? "linear-gradient(135deg,#fef3c7,#fffbeb)" : "#f8fafc", border: `1px solid ${annonce.important ? "#fcd34d" : "#e2e8f0"}`, borderLeft: `4px solid ${annonce.important ? "#f59e0b" : c1}`, borderRadius: "0 12px 12px 0", padding: "12px 18px", marginBottom: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                <strong style={{ fontSize: 13, color: "#0A1628" }}>{annonce.titre}</strong>
                <span style={{ marginLeft: "auto", fontSize: 10, color: "#94a3b8" }}>{annonce.auteur} - {annonce.date ? new Date(annonce.date).toLocaleDateString(localeCourante()) : ""}</span>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: "#475569", lineHeight: 1.6 }}>{annonce.corps}</p>
            </div>
          ))}
        </div>
      )}

      {mesNotes.length > 0 && (
        <Card style={{ marginBottom: 16 }}>
          <div style={{ padding: "14px 18px", borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <strong style={{ fontSize: 13, color: c1 }}>{t("parent.dash.lastGrades")}</strong>
            <button onClick={onVoirNotes} style={{ fontSize: 12, color: c1, background: "none", border: "none", cursor: "pointer", fontWeight: 700 }}>{t("parent.dash.seeAll")}</button>
          </div>
          <div style={{ overflowX: "auto" }}>
            <div className="lc-sticky-wrap"><table className="lc-sticky-table" data-fix-left="1">
              <THead cols={[t("parent.cols.subject"), t("parent.cols.type"), t("parent.cols.period"), parAppreciations ? t("preschoolGrading.column") : t("parent.cols.grade")]} />
              <tbody>
                {mesNotes.slice(-6).reverse().map((item, index) => (
                  <TR key={index}>
                    <TD bold>{item.matiere}</TD>
                    <TD><Badge color="blue">{item.type}</Badge></TD>
                    <TD>{item.periode}</TD>
                    <TD center>{parAppreciations ? <BadgeNiveau valeur={item.note} maxNote={maxNote} />
                      : <strong style={{ color: Number(item.note) >= maxNote / 2 ? C.greenDk : "#b91c1c", fontSize: 14 }}>{item.note}/{maxNote}</strong>}</TD>
                  </TR>
                ))}
              </tbody>
            </table></div>
          </div>
        </Card>
      )}

      {mesAbsences.filter(estAbsence).length > 0 && (
        <Card style={{ marginBottom: 16 }}>
          <div style={{ padding: "14px 18px", borderBottom: "1px solid #f1f5f9" }}>
            <strong style={{ fontSize: 13, color: "#b91c1c" }}>{t("parent.dash.recentAbsences")}</strong>
          </div>
          <div style={{ overflowX: "auto" }}>
            <div className="lc-sticky-wrap"><table className="lc-sticky-table" data-fix-left="1">
              <THead cols={[t("parent.cols.date"), t("parent.cols.subject"), t("parent.cols.status"), t("parent.cols.reason")]} />
              <tbody>
                {mesAbsences.filter(estAbsence).slice(-5).map((item, index) => (
                  <TR key={index}>
                    <TD>{item.date || "-"}</TD>
                    <TD>{item.matiere || "-"}</TD>
                    <TD><Badge color="red">{t("parent.dash.absent")}</Badge></TD>
                    <TD>{item.motif || "-"}</TD>
                  </TR>
                ))}
              </tbody>
            </table></div>
          </div>
        </Card>
      )}

      {!parAppreciations && mesNotes.length > 0 && matieres.length >= 3 && (
        <Card style={{ marginBottom: 16 }}>
          <div style={{ padding: "14px 18px" }}>
            <p style={{ margin: "0 0 8px", fontWeight: 800, fontSize: 13, color: c1 }}>{t("parent.dash.subjectProfile")}</p>
            <ResponsiveContainer width="100%" height={220}>
              <RadarChart data={matieres.map((matiere) => {
                const notesMatiere = mesNotes.filter((item) => item.matiere === matiere);
                const moyenne = getSubjectAverage(notesMatiere, eleve.classe, section) || 0;
                return { matiere: matiere.length > 10 ? `${matiere.slice(0, 10)}...` : matiere, valeur: Math.round(moyenne * 10) / 10, plein: maxNote };
              })}>
                <PolarGrid stroke="#e2e8f0" />
                <PolarAngleAxis dataKey="matiere" tick={{ fontSize: 10 }} />
                <Radar name={t("parent.cols.grade")} dataKey="valeur" stroke={c1} fill={c1} fillOpacity={0.25} />
                <Radar name="Max" dataKey="plein" stroke="transparent" fill="transparent" />
                <Tooltip formatter={(value) => `${value}/${maxNote}`} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      {mesNotes.length === 0 && mesAbsences.length === 0 && <Vide icone="ℹ️" msg={t("parent.dash.noData")} />}
    </>
  );
}
