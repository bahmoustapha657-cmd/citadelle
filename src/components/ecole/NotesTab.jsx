import { useContext, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SchoolContext } from "../../contexts/SchoolContext";
import { completerDepuisFiches } from "../../fiche-eleve";
import { notationParAppreciations } from "../../notation-prescolaire";
import { NotesToolbar } from "./notes-tab/NotesToolbar";
import { NotesGrille } from "./notes-tab/NotesGrille";
import { NotesListe } from "./notes-tab/NotesListe";
import { NotesParClasse } from "./notes-tab/NotesParClasse";
import { NotesApercu } from "./notes-tab/NotesApercu";
import { ImportNotesModal } from "./notes-tab/ImportNotesModal";
import { AjoutNoteModal } from "./notes-tab/AjoutNoteModal";
import { AjustementNotesModale } from "./notes-tab/ajustement/AjustementNotesModale";

// Onglet Notes : barre d'outils + vue (par classe/liste/grille) + modales import/saisie.
// Les blocs sont dans notes-tab/.
export function NotesTab({
  annee,
  periodes = ["T1", "T2", "T3"],
  // Période proposée à la saisie : celle du jour (cf. periodeDuJour).
  periodeSaisie = periodes[0] || "T1",
  notes,
  cN,
  ajN,
  supN,
  eleves,
  matieres,
  matieresForClasse,
  noteForms,
  defaultNoteType,
  schoolInfo,
  isPrimarySection,
  section = "college",
  maxNote,
  readOnly,
  canCreate,
  canEdit,
  form,
  setForm,
  modal,
  setModal,
  notesVue,
  setNotesVue,
  grilleClasse,
  setGrilleClasse,
  grillePeriode,
  setGrillePeriode,
  grilleType,
  setGrilleType,
  grilleChanges,
  setGrilleChanges,
  grilleSaving,
  setGrilleSaving,
  grilleMode,
  setGrilleMode,
  grilleMatiere,
  setGrilleMatiere,
  grilleEleve,
  setGrilleEleve,
  importPreview,
  setImportPreview,
  importEnCours,
  setImportEnCours,
  toast,
}) {
  const { t } = useTranslation();
  // Mois de l'année scolaire : les oraux et écrits du secondaire se saisissent
  // pour un mois de la période (cf. notes-mois.js).
  const { moisAnnee = [] } = useContext(SchoolContext);
  // Nom et classe de l'élève lus sur sa fiche : la table notes n'a que
  // eleve_id. La liste `eleves` du module garde les élèves partis, leurs notes
  // aussi.
  const notesNommees = useMemo(() => completerDepuisFiches(notes, eleves, ["eleveNom", "classe"]), [notes, eleves]);
  // Période et matière lues dans la vue « Par classe » : gardées ici, un
  // passage par la grille ne les perd pas.
  const [consultation, setConsultation] = useState({ periode: "", matiere: "" });
  // Maternelle notée par appréciations : listes de choix au lieu de chiffres.
  const parAppreciations = notationParAppreciations(schoolInfo, section);

  return (
    <div>
      {(canCreate || canEdit) && (
        <NotesApercu
          eleves={eleves} notes={notes} matieresForClasse={matieresForClasse}
          periodes={periodes} cycleLabel={isPrimarySection ? "Primaire" : "Secondaire"}
        />
      )}

      <NotesToolbar
        t={t} notes={notesNommees} notesVue={notesVue} setNotesVue={setNotesVue}
        section={section} maxNote={maxNote} schoolInfo={schoolInfo}
        eleves={eleves} matieres={matieres} noteForms={noteForms} periodeSaisie={periodeSaisie} moisAnnee={moisAnnee}
        canCreate={canCreate} setForm={setForm} setModal={setModal} defaultNoteType={defaultNoteType}
        parAppreciations={parAppreciations}
        // Sans objet pour une maternelle notée par appréciations : ni points, ni moyenne.
        ouvrirAjustement={parAppreciations ? null : () => setModal("ajuster_notes")}
      />

      {modal === "ajuster_notes" && !parAppreciations && (
        <AjustementNotesModale
          fermer={() => setModal(null)} modifiable={canCreate}
          eleves={eleves} matieresForClasse={matieresForClasse} periodes={periodes}
          periodeInitiale={grillePeriode} classeInitiale={grilleClasse}
          section={section} annee={annee} schoolInfo={schoolInfo} toast={toast}
        />
      )}

      {notesVue === "classe" && (
        <NotesParClasse
          cN={cN} eleves={eleves} notes={notes} matieresForClasse={matieresForClasse}
          periodes={periodes} periodeSaisie={periodeSaisie} moisAnnee={moisAnnee} section={section} schoolInfo={schoolInfo}
          maxNote={maxNote} parAppreciations={parAppreciations}
          grilleClasse={grilleClasse} setGrilleClasse={setGrilleClasse}
          consultation={consultation} setConsultation={setConsultation}
        />
      )}

      {notesVue === "grille" && (
        <NotesGrille
          eleves={eleves}
          notes={notes}
          matieresForClasse={matieresForClasse}
          noteForms={noteForms}
          periodes={periodes}
          moisAnnee={moisAnnee}
          section={section}
          maxNote={maxNote}
          annee={annee}
          canCreate={canCreate}
          ajN={ajN}
          toast={toast}
          grilleClasse={grilleClasse} setGrilleClasse={setGrilleClasse}
          grillePeriode={grillePeriode} setGrillePeriode={setGrillePeriode}
          grilleType={grilleType} setGrilleType={setGrilleType}
          grilleChanges={grilleChanges} setGrilleChanges={setGrilleChanges}
          grilleSaving={grilleSaving} setGrilleSaving={setGrilleSaving}
          grilleMode={grilleMode} setGrilleMode={setGrilleMode}
          grilleMatiere={grilleMatiere} setGrilleMatiere={setGrilleMatiere}
          grilleEleve={grilleEleve} setGrilleEleve={setGrilleEleve}
          triEleves={schoolInfo?.triEleves}
          parAppreciations={parAppreciations}
        />
      )}

      {notesVue === "liste" && (
        <NotesListe
          cN={cN}
          notes={notesNommees}
          maxNote={maxNote}
          readOnly={readOnly}
          schoolInfo={schoolInfo}
          section={section}
          canEdit={canEdit}
          supN={supN}
          parAppreciations={parAppreciations}
        />
      )}

      {modal === "import_notes" && canCreate && (
        <ImportNotesModal
          setModal={setModal}
          importPreview={importPreview} setImportPreview={setImportPreview}
          importEnCours={importEnCours} setImportEnCours={setImportEnCours}
          noteForms={noteForms}
          schoolInfo={schoolInfo}
          section={section}
          periodeSaisie={periodeSaisie}
          moisAnnee={moisAnnee}
          maxNote={maxNote}
          eleves={eleves}
          ajN={ajN}
          annee={annee}
          toast={toast}
          parAppreciations={parAppreciations}
        />
      )}

      {modal === "add_n" && canCreate && (
        <AjoutNoteModal
          form={form} setForm={setForm} setModal={setModal}
          eleves={eleves}
          matieresForClasse={matieresForClasse}
          noteForms={noteForms}
          defaultNoteType={defaultNoteType}
          maxNote={maxNote}
          schoolInfo={schoolInfo}
          section={section}
          periodes={periodes}
          periodeSaisie={periodeSaisie}
          moisAnnee={moisAnnee}
          annee={annee}
          ajN={ajN}
          toast={toast}
          parAppreciations={parAppreciations}
        />
      )}
    </div>
  );
}
