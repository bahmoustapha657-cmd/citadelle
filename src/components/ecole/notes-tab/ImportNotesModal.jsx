import { useTranslation } from "react-i18next";
import { getAnnee } from "../../../constants";
import { Btn, Modale } from "../../ui";
import { getEvaluationLabel, resolveCanonicalNoteType } from "../../../evaluation-forms";
import { lireTableur } from "../../../lecture-tableur";
import { moisImporte } from "../../../notes-mois";
import { libellePeriodeNote } from "../../../i18n/libelles";
import { NIVEAUX_ACQUISITION, lireNiveau } from "../../../notation-prescolaire";
import { BadgeNiveau } from "../../notation/NiveauAcquisition";

// Modale d'import de notes depuis un fichier Excel/CSV avec prévisualisation
// ligne par ligne et validation avant écriture.
// Colonne « Mois » (6e, après la note) : exigée pour les oraux et les écrits
// du secondaire, hors périodicité mensuelle — un mois de la période.
export function ImportNotesModal({
  setModal,
  importPreview, setImportPreview,
  importEnCours, setImportEnCours,
  noteForms, schoolInfo, section, periodes, moisAnnee = [], maxNote, eleves,
  ajN, annee, toast, parAppreciations = false,
}) {
  const { t } = useTranslation();
  // Maternelle par appréciations : la case porte « Acquis », « EC »… (ou une
  // note chiffrée d'un ancien fichier), dans la langue de l'écran.
  const motsNiveaux = Object.fromEntries(NIVEAUX_ACQUISITION.map(({ id }) => [
    id, [t(`preschoolGrading.levels.${id}`), t(`preschoolGrading.short.${id}`)],
  ]));
  const lireNote = (brut) => (parAppreciations
    ? lireNiveau(brut, maxNote, motsNiveaux)
    : Number(String(brut || "").replace(",", ".")));
  return (
    <Modale titre="⬆️ Importer des notes depuis Excel" fermer={() => { setModal(null); setImportPreview(null); }} large>
      <div style={{ marginBottom: 14, padding: "10px 14px", background: "#f0fdf4", borderRadius: 10, fontSize: 12, color: "#166534" }}>
        <strong>Format attendu :</strong> colonnes <em>Élève (Nom Prénom) · Matière · Type · Période · Note</em><br />
        {parAppreciations ? t("preschoolGrading.importHint") : t("gradeMonth.importHint")}<br />
        Télécharge le modèle via le bouton "📋 Modèle" pour garantir le bon format.
      </div>
      <input type="file" accept=".xlsx,.xls,.csv" onChange={async e => {
        const file = e.target.files[0];
        if (!file) return;
        const rows = (await lireTableur(await file.arrayBuffer())).slice(1);
        const lignes = rows.filter(r => r[0] || r[1]).map((r, i) => {
          const eleveNom = String(r[0] || "").trim();
          const matiere = String(r[1] || "").trim();
          const type = resolveCanonicalNoteType(String(r[2] || (noteForms[0]?.label || "Devoir")).trim(), schoolInfo, section);
          const periode = String(r[3] || periodes[0] || "T1").trim();
          const note = lireNote(r[4]);
          const eleve = eleves.find(e => `${e.nom} ${e.prenom}`.toLowerCase() === eleveNom.toLowerCase());
          const erreurs = [];
          if (!eleveNom) erreurs.push("Élève manquant");
          else if (!eleve) erreurs.push("Élève introuvable");
          if (!matiere) erreurs.push("Matière manquante");
          if (isNaN(note) || note < 0 || note > maxNote) erreurs.push(parAppreciations ? t("preschoolGrading.importInvalid") : `Note invalide (0–${maxNote})`);
          const { mois, erreur: erreurMois } = moisImporte({ type, section, periode, valeur: r[5], moisAnnee });
          if (erreurMois === "manquant") erreurs.push(t("gradeMonth.importMissing"));
          if (erreurMois === "horsPeriode") erreurs.push(t("gradeMonth.importOutside", { period: periode }));
          return { eleveNom, eleveId: eleve?._id, matiere, type, periode, mois, note, erreurs, ligne: i + 2 };
        });
        setImportPreview({ lignes, valides: lignes.filter(l => !l.erreurs.length) });
      }} style={{ marginBottom: 12 }} />

      {importPreview && <>
        <div style={{ display: "flex", gap: 12, marginBottom: 10, fontSize: 12 }}>
          <span style={{ color: "#059669", fontWeight: 700 }}>✅ {importPreview.valides.length} valides</span>
          <span style={{ color: "#dc2626", fontWeight: 700 }}>❌ {importPreview.lignes.length - importPreview.valides.length} erreurs</span>
        </div>
        <div style={{ maxHeight: 300, overflowY: "auto", border: "1px solid #e2e8f0", borderRadius: 8 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <thead><tr style={{ background: "#f8fafc", position: "sticky", top: 0 }}>
              <th style={{ padding: "6px 8px", textAlign: "left", fontSize: 10, color: "#64748b" }}>L.</th>
              <th style={{ padding: "6px 8px", textAlign: "left", fontSize: 10, color: "#64748b" }}>Élève</th>
              <th style={{ padding: "6px 8px", textAlign: "left", fontSize: 10, color: "#64748b" }}>Matière</th>
              <th style={{ padding: "6px 8px", textAlign: "left", fontSize: 10, color: "#64748b" }}>Type</th>
              <th style={{ padding: "6px 8px", textAlign: "left", fontSize: 10, color: "#64748b" }}>Période</th>
              <th style={{ padding: "6px 8px", textAlign: "center", fontSize: 10, color: "#64748b" }}>{parAppreciations ? t("preschoolGrading.column") : "Note"}</th>
              <th style={{ padding: "6px 8px", textAlign: "left", fontSize: 10, color: "#64748b" }}>Statut</th>
            </tr></thead>
            <tbody>{importPreview.lignes.map((l, i) => (
              <tr key={i} style={{ background: l.erreurs.length ? "#fef2f2" : "#f0fdf4", borderBottom: "1px solid #f1f5f9" }}>
                <td style={{ padding: "4px 8px", color: "#94a3b8", fontSize: 10 }}>{l.ligne}</td>
                <td style={{ padding: "4px 8px", fontWeight: 600 }}>{l.eleveNom || "—"}</td>
                <td style={{ padding: "4px 8px" }}>{l.matiere || "—"}</td>
                <td style={{ padding: "4px 8px" }}>{getEvaluationLabel(l.type, schoolInfo, { section })}</td>
                <td style={{ padding: "4px 8px" }}>{libellePeriodeNote(l.periode, l.mois)}</td>
                <td style={{ padding: "4px 8px", textAlign: "center", fontWeight: 700 }}>{isNaN(l.note) ? "—" : parAppreciations ? <BadgeNiveau valeur={l.note} maxNote={maxNote} /> : l.note}</td>
                <td style={{ padding: "4px 8px" }}>
                  {l.erreurs.length
                    ? <span style={{ color: "#dc2626", fontSize: 10 }}>⚠️ {l.erreurs.join(", ")}</span>
                    : <span style={{ color: "#059669", fontSize: 10 }}>✅</span>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </>}

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <Btn v="ghost" onClick={() => { setModal(null); setImportPreview(null); }}>Annuler</Btn>
        {importPreview?.valides.length > 0 && <Btn v="vert" disabled={importEnCours} onClick={() => {
          setImportEnCours(true);
          // Ne pas « await » : avec la persistance hors ligne, les écritures
          // s'appliquent au cache local immédiatement et se synchronisent au
          // retour en ligne. Les attendre bloquerait l'import hors ligne.
          const ecritures = importPreview.valides.map(l =>
            ajN({ eleveNom: l.eleveNom, eleveId: l.eleveId, matiere: l.matiere, type: l.type, periode: l.periode, mois: l.mois, note: l.note, annee: annee || getAnnee() }),
          );
          const count = ecritures.length;
          Promise.allSettled(ecritures).then((res) => {
            const echecs = res.filter(r => r.status === "rejected").length;
            if (echecs > 0) toast(`${echecs} note(s) non importée(s) — vérifiez vos droits ou réessayez.`, "error");
          });
          setImportEnCours(false);
          setModal(null);
          setImportPreview(null);
          const horsLigne = typeof navigator !== "undefined" && navigator.onLine === false;
          toast(`${count} note(s) importée(s)${horsLigne ? " (hors ligne — synchronisé au retour en ligne)" : " avec succès"}`, "success");
        }}>{importEnCours ? "Import en cours…" : `⬆️ Importer ${importPreview.valides.length} note(s)`}</Btn>}
      </div>
    </Modale>
  );
}
