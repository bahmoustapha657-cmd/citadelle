import { useContext, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { C, estSorti } from "../../../constants";
import { sansNonReinscritsEcartes } from "../../../ecartes-non-reinscrits";
import { Btn, Modale, Selec, Vide } from "../../ui";
import { celluleASauver } from "../notes-grid";
import { correspondEnfant, nettoyerSurnom } from "../../../identite-enfant";
import { EnfantAgrandi } from "../../identite-enfant/EnfantAgrandi";
import { PhotoEleve } from "../../identite-enfant/PhotoEleve";
import { AvisFormeNote } from "../../AvisFormeNote";
import { BadgeNiveau, SelectNiveau } from "../../notation/NiveauAcquisition";
import { NoteAjustee } from "../../notation/NoteAjustee";
import { nomAffiche, trierElevesAlpha } from "../../../ordre-eleves";
import { SchoolContext } from "../../../contexts/SchoolContext";
import { champMois, colonnesPeriodes } from "../../../notes-mois";
import { libelleMoisCode, libellePeriodeNote } from "../../../i18n/libelles";

// Modale de saisie en grille (portail enseignant). Trois modes :
//  - normal        : une période + une matière figées, une colonne « Note ».
//  - multipériode  : colonnes = périodes (saisir les 2-3 compositions d'un coup).
//  - multi-matières: colonnes = matières de la classe (titulaire du primaire) →
//                    saisir toutes les matières d'un élève puis enregistrer une
//                    seule fois. Recherche d'élève par nom ou surnom dans tous
//                    les modes ; photo devant chaque nom (un toucher l'agrandit).
// Oraux et écrits du secondaire (notes-mois.js) : période figée → un mois de
// la période à choisir (gridForm.mois) ; toutes les périodes → une colonne
// (ou une ligne au mode combiné) par mois, jeton « T1:Oct ».
export function GrilleModale({
  matiere, mesClasses, noteForms, periodes,
  isPrimaire = false, matieresDispo = [], maxNote = 20, parAppreciations = false, section = "secondaire",
  gridForm, setGridForm, majGrid, portalData, schoolInfo = {},
  gridProgress, enregistrement, setModalNote, enregistrerGrille,
}) {
  const [rech, setRech] = useState("");
  const [agrandi, setAgrandi] = useState(null);
  const { t } = useTranslation();
  const { moisAnnee = [] } = useContext(SchoolContext);
  const multi = !!gridForm.multiPeriode;
  const champ = champMois({ type: gridForm.type, section, periode: gridForm.periode, moisAnnee });
  // Colonnes de périodes (mode « toutes les périodes ») : une par mois pour
  // une forme à mois, sinon une par période.
  const colPeriodes = colonnesPeriodes(periodes, { avecMois: champ.avecMois, moisAnnee });
  const multiMat = !!gridForm.multiMatiere;
  const matCols = matieresDispo.map((m) => m.nom).filter(Boolean);
  // Sélecteur de matière : titulaire (toutes ses matières) ou professeur du
  // secondaire à qui des matières sont rattachées (Français → Dictée…).
  const choixMatiere = isPrimaire || matCols.length > 1;

  // Ni les partis, ni les non réinscrits sans paiement d'une classe écartée.
  // Dans l'ordre de Paramètres → Affichage, comme « Mes élèves ».
  const elevesClasse = trierElevesAlpha(sansNonReinscritsEcartes(
    (portalData.eleves || []).filter((e) => e.classe === gridForm.classe && !estSorti(e)), schoolInfo), schoolInfo.triEleves);
  const elevesAff = elevesClasse.filter((e) => correspondEnfant(e, rech));
  const nomEleve = (e) => (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <PhotoEleve eleve={e} largeur={28} onClick={setAgrandi} />
      <div>
        <strong>{nomAffiche(e, schoolInfo.triEleves)}</strong>
        {e.matricule && <span style={{ marginInlineStart: 6, fontSize: 10, color: "#94a3b8", fontFamily: "monospace" }}>{e.matricule}</span>}
        {nettoyerSurnom(e.surnom) && <div style={{ fontSize: 11, fontWeight: 700, color: "#b45309" }}>« {nettoyerSurnom(e.surnom)} »</div>}
      </div>
    </div>
  );
  const combine = multi && multiMat;
  // Descripteurs de colonnes : { sub, label, group }. sub = suffixe de clé
  // (null = colonne unique). group = en-tête de regroupement (mode combiné).
  const colDefs = combine
    ? colPeriodes.flatMap((p) => matCols.map((m) => ({ sub: `${p.jeton}|${m}`, label: m, group: p.jeton })))
    : multi ? colPeriodes.map((p) => ({ sub: p.jeton, label: libellePeriodeNote(p.periode, p.mois), group: null }))
      : multiMat ? matCols.map((m) => ({ sub: m, label: m, group: null }))
        : [{ sub: null, label: t(parAppreciations ? "preschoolGrading.column" : "teacher.cols.grade"), group: null }];
  const enColonnes = multi || multiMat;
  const cle = (eleveId, sub) => (sub == null ? eleveId : `${eleveId}|${sub}`);
  // Une note ajustée par le chef de section se lit, sans pouvoir être écrasée.
  const ajustees = gridForm.ajustees || {};
  // Cellules qui partiront à l'enregistrement : nouvelles ou modifiées par
  // rapport au prérempli (les notes existantes non touchées ne comptent pas).
  const aEnregistrer = Object.entries(gridForm.notes)
    .filter(([k, v]) => !ajustees[k] && celluleASauver(v, (gridForm.initiales || {})[k])).length;

  const titreMatiere = combine ? t("teacher.grid.allPeriodsSubjects")
    : multiMat ? t("teacher.grid.allSubjects")
      : choixMatiere ? (gridForm.matiere || t("teacher.grid.subject")) : (matiere || t("teacher.grid.subject"));

  // Rendu d'une cellule de saisie (partagé par tous les modes). `key` est la
  // clé de la note dans gridForm.notes (eleveId, ou eleveId|… selon le mode).
  const renderCell = (key) => {
    const ajustee = ajustees[key];
    if (ajustee) {
      return (
        <td key={key} style={{ padding: "6px 8px", textAlign: "center" }}>
          {parAppreciations ? <>🔒 <BadgeNiveau valeur={ajustee.note} maxNote={maxNote} /></>
            : <><strong style={{ display: "block", fontSize: 13 }}>{ajustee.note}</strong><NoteAjustee note={ajustee} /></>}
        </td>
      );
    }
    const val = gridForm.notes[key] ?? "";
    const initiale = (gridForm.initiales || {})[key];
    if (parAppreciations) {
      return (
        <td key={key} style={{ padding: "6px 8px", textAlign: "center" }}>
          <SelectNiveau valeur={val} enregistree={initiale ?? ""} maxNote={maxNote} modifiee={celluleASauver(val, initiale)}
            onChange={(note) => setGridForm((g) => ({ ...g, notes: { ...g.notes, [key]: note } }))} />
        </td>
      );
    }
    const num = val === "" ? null : Number(val);
    const invalid = val !== "" && (Number.isNaN(num) || num < 0 || num > maxNote);
    return (
      <td key={key} style={{ padding: "6px 8px", textAlign: "center" }}>
        <input
          type="number" min={0} max={maxNote} step={0.25} value={val}
          onChange={(ev) => setGridForm((g) => ({ ...g, notes: { ...g.notes, [key]: ev.target.value } }))}
          style={{
            width: 76, padding: "6px 8px",
            border: `1.5px solid ${invalid ? "#ef4444" : (val !== "" ? C.green : "#e2e8f0")}`,
            borderRadius: 6, fontSize: 13, textAlign: "center",
            background: invalid ? "#fef2f2" : "#fff", outline: "none",
          }}
          placeholder="—"
        />
      </td>
    );
  };

  return (
    <Modale xlarge titre={t("teacher.grid.title", { subject: titreMatiere })} fermer={() => setModalNote(null)}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 12 }}>
        <Selec label={t("teacher.grid.class")} value={gridForm.classe} onChange={(e) => majGrid({ classe: e.target.value })}>
          {mesClasses.map((cl) => <option key={cl} value={cl}>{cl}</option>)}
        </Selec>
        {choixMatiere && !multiMat && (
          <Selec label={t("teacher.grid.subject")} value={gridForm.matiere || ""} onChange={(e) => majGrid({ matiere: e.target.value })}>
            <option value="">{t("teacher.grid.subjectOption")}</option>
            {matieresDispo.map((m) => <option key={m._id || m.nom} value={m.nom}>{m.nom}</option>)}
          </Selec>
        )}
        <Selec label={t("teacher.grid.evalType")} value={gridForm.type} onChange={(e) => majGrid({ type: e.target.value })}>
          {noteForms.map((item) => <option key={item.id} value={item.value}>{item.label}</option>)}
        </Selec>
        {!multi && (
          <Selec label={t("teacher.grid.period")} value={gridForm.periode} onChange={(e) => majGrid({ periode: e.target.value })}>
            {periodes.map((p) => <option key={p} value={p}>{p}</option>)}
          </Selec>
        )}
        {!multi && champ.visible && (
          <Selec label={t("gradeMonth.label")} value={gridForm.mois || ""} onChange={(e) => majGrid({ mois: e.target.value })}>
            <option value="">{t("gradeMonth.choose")}</option>
            {champ.choix.map((m) => <option key={m} value={m}>{libelleMoisCode(m)}</option>)}
          </Selec>
        )}
      </div>
      <AvisFormeNote type={gridForm.type} style={{ marginBottom: 12 }} />

      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 12, flexWrap: "wrap" }}>
        <input
          value={rech} onChange={(e) => setRech(e.target.value)}
          placeholder={`🔍 ${t("teacher.grid.search")}`}
          style={{ flex: 1, minWidth: 180, border: "1px solid #b0c4d8", borderRadius: 7, padding: "7px 10px", fontSize: 13 }}
        />
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: "#334155", cursor: "pointer", border: "1px solid #b0c4d8", borderRadius: 7, padding: "6px 10px", background: multi ? "#e0ebf8" : "#fff" }}>
          <input type="checkbox" checked={multi} onChange={(e) => majGrid({ multiPeriode: e.target.checked })} />
          🗓️ {t("teacher.grid.allPeriods")}
        </label>
        {choixMatiere && matCols.length > 0 && (
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: "#334155", cursor: "pointer", border: "1px solid #b0c4d8", borderRadius: 7, padding: "6px 10px", background: multiMat ? "#dcfce7" : "#fff" }}>
            <input type="checkbox" checked={multiMat} onChange={(e) => majGrid({ multiMatiere: e.target.checked })} />
            📚 {t("teacher.grid.allSubjects")}
          </label>
        )}
      </div>

      {elevesClasse.length === 0 ? <Vide icone="👥" msg={t("teacher.grid.noStudent")} /> : (
        <>
          <div style={{ padding: "8px 12px", background: "#f0f7ff", border: "1px solid #bfdbfe", borderRadius: 8, fontSize: 12, color: "#1e40af", marginBottom: 10 }}>
            <Trans i18nKey="teacher.grid.hint" values={{ count: aEnregistrer }} components={{ b: <strong />, g: <span style={{ color: "#15803d" }} /> }} />
          </div>
          {Object.keys(ajustees).length > 0 && (
            <div style={{ padding: "8px 12px", background: "#f5f3ff", border: "1px solid #ddd6fe", borderRadius: 8, fontSize: 12, color: "#5b21b6", marginBottom: 10 }}>{t("gradeAdjust.lockedHint")}</div>
          )}
          <div style={{ maxHeight: "52vh", overflowY: "auto", overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: 8 }}>
            <table className="lc-sticky-table" data-fix-left="1">
              <thead style={{ background: "#0A1628", color: "#fff" }}>
                {combine ? (
                  <tr>
                    <th style={{ position: "sticky", top: 0, zIndex: 2, background: "#0A1628", padding: "8px 10px", fontSize: 11, textAlign: "start", width: 50 }}>#</th>
                    <th style={{ position: "sticky", top: 0, zIndex: 2, background: "#0A1628", padding: "8px 10px", fontSize: 11, textAlign: "start" }}>{t("teacher.grid.student")}</th>
                    <th style={{ position: "sticky", top: 0, zIndex: 2, background: "#0A1628", padding: "8px 10px", fontSize: 11, textAlign: "center", width: 80 }}>{t("teacher.grid.period")}</th>
                    {matCols.map((m) => (
                      <th key={m} style={{ position: "sticky", top: 0, zIndex: 2, background: "#0A1628", padding: "8px 8px", fontSize: 11, textAlign: "center", width: 90 }}>{m}{!parAppreciations && <><br/><small style={{ fontWeight: "normal" }}>/{maxNote}</small></>}</th>
                    ))}
                  </tr>
                ) : (
                  <tr>
                    <th style={{ position: "sticky", top: 0, zIndex: 2, background: "#0A1628", padding: "8px 10px", fontSize: 11, textAlign: "start", width: 50 }}>#</th>
                    <th style={{ position: "sticky", top: 0, zIndex: 2, background: "#0A1628", padding: "8px 10px", fontSize: 11, textAlign: "start" }}>{t("teacher.grid.student")}</th>
                    {colDefs.map((d) => (
                      <th key={d.sub || "note"} style={{ position: "sticky", top: 0, zIndex: 2, background: "#0A1628", padding: "8px 10px", fontSize: 11, textAlign: "center", width: enColonnes ? 100 : 110 }}>
                        {d.label}{!parAppreciations && ` /${maxNote}`}
                      </th>
                    ))}
                  </tr>
                )}
              </thead>
              <tbody>
                {combine
                  ? elevesAff.flatMap((e, i) => colPeriodes.map((per, pIdx) => (
                    <tr key={`${e._id}|${per.jeton}`} style={{ background: i % 2 === 0 ? "#fff" : "#f8fafc", borderTop: pIdx === 0 ? "2px solid #cbd5e1" : undefined }}>
                      {pIdx === 0 && <td rowSpan={colPeriodes.length} style={{ padding: "6px 10px", fontSize: 11, color: "#94a3b8", verticalAlign: "top" }}>{i + 1}</td>}
                      {pIdx === 0 && (
                        <td rowSpan={colPeriodes.length} style={{ padding: "6px 10px", fontSize: 13, verticalAlign: "top" }}>
                          {nomEleve(e)}
                        </td>
                      )}
                      <td style={{ padding: "6px 10px", fontSize: 12, fontWeight: 700, color: "#475569", textAlign: "center", whiteSpace: "nowrap" }}>{libellePeriodeNote(per.periode, per.mois)}</td>
                      {matCols.map((m) => renderCell(`${e._id}|${per.jeton}|${m}`))}
                    </tr>
                  )))
                  : elevesAff.map((e, i) => (
                    <tr key={e._id} style={{ background: i % 2 === 0 ? "#fff" : "#f8fafc" }}>
                      <td style={{ padding: "6px 10px", fontSize: 11, color: "#94a3b8" }}>{i + 1}</td>
                      <td style={{ padding: "6px 10px", fontSize: 13 }}>
                        {nomEleve(e)}
                      </td>
                      {colDefs.map((d) => renderCell(cle(e._id, d.sub)))}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 16 }}>
        <div style={{ fontSize: 12, color: "#64748b" }}>
          {gridProgress.total > 0 && enregistrement && t("teacher.grid.progress", { done: gridProgress.done, total: gridProgress.total })}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Btn v="ghost" onClick={() => setModalNote(null)} disabled={enregistrement}>{t("common.close")}</Btn>
          <Btn v="vert" onClick={enregistrerGrille} disabled={enregistrement}>
            {enregistrement ? t("teacher.grid.saving") : `💾 ${t("teacher.grid.save")}`}
          </Btn>
        </div>
      </div>
      <EnfantAgrandi eleve={agrandi} fermer={() => setAgrandi(null)} />
    </Modale>
  );
}
