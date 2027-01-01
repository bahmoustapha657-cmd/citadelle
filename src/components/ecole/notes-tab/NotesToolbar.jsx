import { C, getSectionSlug } from "../../../constants";
import { Btn } from "../../ui";
import { exportExcel } from "../../../reports";
import { getEvaluationLabel } from "../../../evaluation-forms";
import { moisDePeriode } from "../../../period-utils";
import { niveauAcquisition } from "../../../notation-prescolaire";
import { libelleNiveau } from "../../../i18n/libelles";

// Barre d'outils des notes : bascule par classe/liste/grille, export Excel, modèle
// d'import, et boutons import/ajout (réservés à la création). Colonne « Mois »
// en 6e position (après la note), comme l'import la lit.
export function NotesToolbar({
  t, notes, notesVue, setNotesVue, section = "college", maxNote, schoolInfo,
  eleves, matieres, noteForms, periodeSaisie, moisAnnee = [], canCreate, setForm, setModal, defaultNoteType,
  parAppreciations = false, ouvrirAjustement = null,
}) {
  // Maternelle par appréciations : le fichier porte le mot, pas le chiffre —
  // à l'export comme dans le modèle, que l'import relit tel quel.
  const colonneNote = (bareme) => (parAppreciations ? t("preschoolGrading.column") : `${t("reports.excel.headers.grade")} ${bareme}`);
  const ecrireNote = (note) => (parAppreciations ? libelleNiveau(niveauAcquisition(note, maxNote)) : note);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
      <strong style={{ fontSize: 14, color: C.blueDark, flex: 1 }}>{t("school.tabs.notes")} ({notes.length})</strong>
      <div style={{ display: "flex", background: "#f1f5f9", borderRadius: 8, padding: 3, gap: 2 }}>
        {[
          { v: "classe", nom: `👥 ${t("classGrades.views.class")}` },
          { v: "liste", nom: `☰ ${t("classGrades.views.list")}` },
          { v: "grille", nom: `⊞ ${t(canCreate ? "classGrades.views.entry" : "classGrades.views.grid")}` },
        ].map(({ v, nom }) => (
          <button key={v} type="button" aria-pressed={notesVue === v} onClick={() => setNotesVue(v)} style={{
            padding: "4px 10px", borderRadius: 6, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 700, whiteSpace: "nowrap",
            background: notesVue === v ? "#fff" : "transparent", color: notesVue === v ? C.blueDark : "#64748b",
            boxShadow: notesVue === v ? "0 1px 3px rgba(0,0,0,0.1)" : "none",
          }}>{nom}</button>
        ))}
      </div>
      <Btn sm v="ghost" onClick={() => exportExcel(
        `${t("reports.excel.files.notes")}_${getSectionSlug(section)}`,
        [t("reports.excel.headers.student"), t("reports.excel.headers.subject"), t("reports.excel.headers.type"), t("reports.excel.headers.period"), colonneNote(`/${maxNote}`), t("reports.excel.headers.month")],
        notes.map(n => [n.eleveNom, n.matiere, getEvaluationLabel(n.type, schoolInfo, { section }), n.periode, ecrireNote(n.note), n.mois || ""])
      )}>📥 {t("common.export")}</Btn>
      <Btn sm v="ghost" onClick={() => exportExcel(t("reports.excel.files.notesTemplate"),
        [t("reports.excel.headers.studentFullName"), t("reports.excel.headers.subject"), t("reports.excel.headers.type"), t("reports.excel.headers.period"), colonneNote(`(/${maxNote})`), t("reports.excel.headers.month")],
        eleves.slice(0, 3).map(e => [`${e.nom} ${e.prenom}`, matieres[0]?.nom || "Maths", noteForms[0]?.label || "Devoir", periodeSaisie, ecrireNote(Math.round(maxNote * 0.7)), moisDePeriode(periodeSaisie, moisAnnee)[0] || ""])
      )}>📋 {t("common.template")}</Btn>
      {ouvrirAjustement && <Btn sm v="purple" onClick={ouvrirAjustement}>⚖️ {t(canCreate ? "gradeAdjust.button" : "gradeAdjust.historyButton")}</Btn>}
      {canCreate && <Btn sm v="vert" onClick={() => setModal("import_notes")}>⬆️ {t("common.import")}</Btn>}
      {canCreate && <Btn onClick={() => { setForm({ periode: periodeSaisie, type: defaultNoteType }); setModal("add_n"); }}>+ {t("common.add")}</Btn>}
    </div>
  );
}
