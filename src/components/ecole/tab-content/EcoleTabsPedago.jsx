import { ApercuTab } from "../ApercuTab";
import { ClassesTab } from "../ClassesTab";
import { ElevesTab } from "../ElevesTab";
import { EnsTab } from "../EnsTab";
import { NotesTab } from "../NotesTab";
import { sectionATitulaire } from "../edt/edt-titulaire";

// Onglets pédagogiques : aperçu, classes, élèves, enseignants, notes.
export function EcoleTabsPedago({ e, section, avecEns, annee, classesPredefinies, maxNote, readOnly, cleEns, couleur, userRole }) {
  return (
    <>
      {/* ── APERÇU ── */}
      {e.tab === "apercu" && <ApercuTab
        classes={e.classes}
        eleves={e.eleves}
        ens={e.ens}
        classes={e.classes}
        notes={e.notes}
        absences={e.absences}
        avecEns={avecEns}
        moy={e.moy}
        section={section}
        maxNote={maxNote}
        cC={e.cC}
        cE={e.cE}
        classesUniq={e.classesUniq}
        effectifReel={e.effectifReel}
        matieresForClasse={e.matieresForClasse}
        couleur={couleur}
        schoolInfo={e.schoolInfo}
        periodes={e.periodes}
      />}

      {/* ── CLASSES ── */}
      {e.tab === "classes" && <ClassesTab
        classes={e.classes}
        eleves={e.eleves}
        ens={e.ens}
        classes={e.classes}
        cC={e.cC}
        ajC={e.ajC}
        modC={e.modC}
        supC={e.supC}
        schoolInfo={e.schoolInfo}
        form={e.form}
        setForm={e.setForm}
        modal={e.modal}
        setModal={e.setModal}
        canCreate={e.canCreate}
        canEdit={e.canEdit}
        classesPredefinies={classesPredefinies}
        effectifReel={e.effectifReel}
        saveClasse={e.saveClasse}
        toast={e.toast}
        emplois={e.emplois}
        matieresClasses={e.matieresDuJour}
        partagerClasse={e.partagerClasse}
        parTitulaire={sectionATitulaire(section)}
      />}

      {/* ── ÉLÈVES (lecture seule — enrôlement dans Comptabilité ; seules la
          photo et le surnom se reprennent ici, par la séance photo) ── */}
      {e.tab === "eleves" && <ElevesTab
        userRole={userRole}
        eleves={e.eleves}
        elevesFiltres={e.elevesFiltres}
        cE={e.cE}
        filtreClasse={e.filtreClasse}
        setFiltreClasse={e.setFiltreClasse}
        classesUniq={e.classesUniq}
        section={section}
        annee={annee}
        schoolInfo={e.schoolInfo}
        schoolId={e.schoolId}
        toast={e.toast}
        logAction={e.logAction}
        canEdit={e.canEdit}
        canPhoto={e.canPhoto}
        modChampE={e.modChampE}
        ajE={e.ajE}
        supE={e.supE}
        classes={e.classes}
        canCreateParent={e.canCreateParent}
        parentEleve={e.parentEleve}
        setParentEleve={e.setParentEleve}
      />}

      {/* ── ENSEIGNANTS ── */}
      {e.tab === "ens" && avecEns && <EnsTab
        ens={e.ens}
        classes={e.classes}
        cEns={e.cEns}
        supEns={e.supEns}
        cleEns={cleEns}
        section={section}
        isPrimarySection={e.isPrimarySection}
        voitSalaires={e.voitSalaires}
        paieDe={e.paieDe}
        couleur={couleur}
        schoolId={e.schoolId}
        toast={e.toast}
        logAction={e.logAction}
        form={e.form}
        setForm={e.setForm}
        modal={e.modal}
        setModal={e.setModal}
        canCreate={e.canCreate}
        canEdit={e.canEdit}
        ensCompte={e.ensCompte}
        setEnsCompte={e.setEnsCompte}
        formC={e.formC}
        setFormC={e.setFormC}
        saveEnseignant={e.saveEnseignant}
      />}

      {/* ── NOTES ── */}
      {e.tab === "notes" && <NotesTab
        annee={annee}
        periodes={e.periodes}
        notes={e.notes}
        cN={e.cN}
        ajN={e.ajN}
        supN={e.supN}
        eleves={e.eleves}
        matieres={e.matieres}
        matieresForClasse={e.matieresForClasse}
        noteForms={e.noteForms}
        defaultNoteType={e.defaultNoteType}
        schoolInfo={e.schoolInfo}
        isPrimarySection={e.isPrimarySection}
        section={section}
        maxNote={maxNote}
        readOnly={readOnly}
        canCreate={e.canCreate}
        canEdit={e.canEdit}
        form={e.form}
        setForm={e.setForm}
        modal={e.modal}
        setModal={e.setModal}
        notesVue={e.notesVue}
        setNotesVue={e.setNotesVue}
        grilleClasse={e.grilleClasse}
        setGrilleClasse={e.setGrilleClasse}
        periodeSaisie={e.periodeSaisie}
        grillePeriode={e.grillePeriode}
        setGrillePeriode={e.setGrillePeriode}
        grilleType={e.grilleType}
        setGrilleType={e.setGrilleType}
        grilleChanges={e.grilleChanges}
        setGrilleChanges={e.setGrilleChanges}
        grilleSaving={e.grilleSaving}
        setGrilleSaving={e.setGrilleSaving}
        grilleMode={e.grilleMode}
        setGrilleMode={e.setGrilleMode}
        grilleMatiere={e.grilleMatiere}
        setGrilleMatiere={e.setGrilleMatiere}
        grilleEleve={e.grilleEleve}
        setGrilleEleve={e.setGrilleEleve}
        importPreview={e.importPreview}
        setImportPreview={e.setImportPreview}
        importEnCours={e.importEnCours}
        setImportEnCours={e.setImportEnCours}
        toast={e.toast}
      />}
    </>
  );
}
