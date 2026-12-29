import { Chargement } from "../ui";
import { NotesTab } from "./NotesTab";
import { AbsencesTab } from "./AbsencesTab";
import { SalaireTab } from "./SalaireTab";
import { DashboardTab } from "./DashboardTab";
import { EdtTab } from "./EdtTab";
import { InviteEdt, PreparerEdt } from "../edt-proposition/PreparerEdt";
import { ElevesTab } from "./ElevesTab";
import { DocumentsTab } from "./DocumentsTab";
import { MessageriePage } from "../messagerie/MessageriePage";

// Aiguillage du contenu des onglets du portail enseignant.
export function PortailTabContent({ p, schoolInfo, utilisateur, t, ouvrirLecons }) {
  if (p.chargement) return <Chargement rows={6} />;
  return (
    <>
      {p.tab === "dashboard" && (
        <DashboardTab
          c1={p.c1} nomEns={p.nomEns} matiere={p.matiere}
          schoolInfo={schoolInfo} utilisateur={utilisateur} t={t}
          mesClasses={p.mesClasses} eleves={p.eleves} mesNotes={p.mesNotes} maxNote={p.maxNote} parAppreciations={p.parAppreciations}
          emplois={p.emplois} mesEvenements={p.mesEvenements}
          onVoirEdt={() => p.setTab("edt")}
          inviteEdt={p.lectureSeule ? null : (
            <InviteEdt discret classesEdt={p.edtClasses} suivi={p.suiviEdt} annee={p.anneeNotes} uid={utilisateur.uid} ouvrir={p.ouvrirPreparationEdt} />
          )}
        />
      )}

      {p.tab === "edt" && (
        p.preparerEdt && p.edtClasses.length > 0
          ? (
            <PreparerEdt classesEdt={p.edtClasses} section={p.section} jours={p.joursOuvrables} uid={utilisateur.uid} c1={p.c1}
              suivi={p.suiviEdt} fermer={() => p.setPreparerEdt(false)} lectureSeule={p.lectureSeule} />
          )
          : (
            <EdtTab c1={p.c1} matiere={p.matiere} emplois={p.emplois} joursOuvrables={p.joursOuvrables} imprimerEdt={p.imprimerEdt}
              classesEdt={p.edtClasses} ouvrirLecons={ouvrirLecons}
              invite={<InviteEdt classesEdt={p.edtClasses} suivi={p.suiviEdt} annee={p.anneeNotes} uid={utilisateur.uid} ouvrir={p.ouvrirPreparationEdt} />} />
          )
      )}

      {p.tab === "notes" && (
        <NotesTab
          c1={p.c1} matiere={p.matiere} schoolInfo={schoolInfo} utilisateur={utilisateur}
          periodeN={p.periodeN} setPeriodeN={p.setPeriodeN} periodes={p.periodes}
          mesClasses={p.mesClasses} notesPeriode={p.notesPeriode}
          classeNotes={p.classeNotes} setClasseNotes={p.setClasseNotes}
          noteForms={p.noteForms} defaultNoteType={p.defaultNoteType}
          isPrimaire={p.isPrimaire} matieresDispo={p.matieresDispo} maxNote={p.maxNote} parAppreciations={p.parAppreciations}
          eleves={p.elevesClasseNotes} portalData={p.portalData}
          modalNote={p.modalNote} setModalNote={p.setModalNote}
          formNote={p.formNote} setFormNote={p.setFormNote}
          gridForm={p.gridForm} setGridForm={p.setGridForm}
          gridProgress={p.gridProgress}
          enregistrement={p.enregistrement}
          pendingSync={p.pendingSync} syncing={p.syncing} synchroniser={p.synchroniser}
          ouvrirCreationNote={p.ouvrirCreationNote}
          ouvrirGrille={p.ouvrirGrille}
          ouvrirEditionNote={p.ouvrirEditionNote}
          supprimerNote={p.supprimerNote}
          enregistrerNote={p.enregistrerNote}
          enregistrerGrille={p.enregistrerGrille}
          majGrid={p.majGrid}
        />
      )}

      {p.tab === "eleves" && (
        <ElevesTab c1={p.c1} mesClasses={p.mesClasses} eleves={p.eleves} ouvrirSignalementEleve={p.ouvrirSignalementEleve}
          schoolInfo={schoolInfo} annee={p.anneeNotes} section={p.section}
          vueChoisie={p.vueEleves} setVue={p.setVueEleves} appel={p.appel} enregistrement={p.enregistrement} />
      )}

      {p.tab === "absences" && (
        <AbsencesTab
          c1={p.c1} matiere={p.matiere}
          incidents={p.incidents} mesEvenements={p.mesEvenements}
          enseignantId={p.enseignantId}
          ouvrirEditionIncident={p.ouvrirEditionIncident}
          supprimerIncident={p.supprimerIncident}
          ouvrirAppel={p.mesClasses.length > 0 ? p.ouvrirAppel : null}
          mesClasses={p.mesClasses} eleves={p.eleves} joursOuvrables={p.joursOuvrables}
          annee={p.anneeNotes} schoolInfo={schoolInfo} nomEns={p.nomEns}
          section={p.section} emplois={p.emplois}
        />
      )}

      {p.tab === "documents" && p.documentsOuverts && (
        <DocumentsTab c1={p.c1} mesClasses={p.mesClasses} eleves={p.eleves} joursOuvrables={p.joursOuvrables}
          schoolInfo={schoolInfo} annee={p.anneeNotes} section={p.section}
          enseignantDe={(classe) => ({ nomEns: p.nomEns, titulaire: p.edtClasses.some((c) => c.classe === classe) })} ownerId={utilisateur.uid || ""} />
      )}

      {p.tab === "messages" && (
        <div style={{ height: "100%", boxSizing: "border-box", border: "1px solid var(--lc-border)", borderRadius: 14, overflow: "hidden", boxShadow: "var(--lc-shadow)" }}>
          <MessageriePage utilisateur={utilisateur} />
        </div>
      )}

      {p.tab === "salaire" && (
        <SalaireTab c1={p.c1} c2={p.c2} salaires={p.salaires} indisponible={p.salairesIndisponibles} imprimerPaies={p.imprimerPaies}/>
      )}
    </>
  );
}
