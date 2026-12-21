import { useState } from "react";
import { Chargement } from "../ui";
import { DashboardTab } from "./DashboardTab";
import { NotesTab } from "./NotesTab";
import { AbsencesTab } from "./AbsencesTab";
import { EdtTab } from "./EdtTab";
import { BulletinsTab } from "./BulletinsTab";
import { PaiementsTab } from "./PaiementsTab";
import { MessagerieParentTab } from "./MessagerieParentTab";

// Aiguillage du contenu de l'onglet actif du portail parent.
export function PortailTabContent({ p, schoolInfo, utilisateur, c1, c2 }) {
  // Formulaire « Signaler une absence » ouvert (le raccourci du tableau de
  // bord l'ouvre directement).
  const [annonceOuverte, setAnnonceOuverte] = useState(false);
  if (p.chargement) return <Chargement rows={5} />;

  return (
    <>
      {p.tab === "dashboard" && (
        <DashboardTab
          annonces={p.annonces}
          mesNotes={p.mesNotes}
          mesAbsences={p.mesAbsences}
          matieres={p.matieres}
          eleve={p.eleve}
          section={p.section}
          schoolInfo={schoolInfo}
          c1={c1}
          onVoirNotes={() => p.setTab("notes")}
          famille={p.famille}
          sansArgent={p.sansArgent}
          eleveId={p.eleveId}
          onVoirEnfant={p.voirEnfant}
          onSignalerAbsence={() => { setAnnonceOuverte(true); p.setTab("absences"); }}
        />
      )}

      {p.tab === "notes" && (
        <NotesTab
          accesBloqueParPaiement={p.accesBloqueParPaiement}
          moisImpayes={p.moisImpayes}
          schoolInfo={schoolInfo}
          onPaiements={() => p.setTab("paiements")}
          mesNotes={p.mesNotes}
          matieres={p.matieres}
          eleve={p.eleve}
          eleveNom={p.eleveNom}
          section={p.section}
          c1={c1}
        />
      )}

      {p.tab === "edt" && (
        <EdtTab emplois={p.mesEmplois} joursOuvrables={p.joursOuvrables} eleve={p.eleve} eleveNom={p.eleveNom} schoolInfo={schoolInfo} c1={c1} />
      )}

      {p.tab === "absences" && (
        <AbsencesTab mesAbsences={p.mesAbsences} c1={c1} annonce={{
          eleveNom: p.eleveNom, mesAnnonces: p.mesAnnonces, envoi: p.annonceEnvoi,
          annoncer: p.annoncerAbsenceEleve, annuler: p.annulerAnnonceEleve,
          ouvert: annonceOuverte, setOuvert: setAnnonceOuverte,
        }} />
      )}

      {p.tab === "bulletins" && (
        <BulletinsTab
          accesBloqueParPaiement={p.accesBloqueParPaiement}
          moisImpayes={p.moisImpayes}
          schoolInfo={schoolInfo}
          onPaiements={() => p.setTab("paiements")}
          periodes={p.periodes}
          mesNotes={p.mesNotes}
          eleve={p.eleve}
          eleveNom={p.eleveNom}
          section={p.section}
          c1={c1}
          c2={c2}
        />
      )}

      {p.tab === "paiements" && !p.sansArgent && (
        <PaiementsTab
          eleve={p.eleve}
          moisAnnee={p.moisAnnee}
          annee={schoolInfo?.anneeScolaire}
          estReinscription={p.estReinscription}
          montantInscription={p.montantInscription}
          montantMensuel={p.montantMensuel}
          tarifs={p.tarifs}
          tranches={p.tranches}
          famille={p.famille}
          onVueFamille={() => p.setTab("dashboard")}
          c1={c1}
          c2={c2}
        />
      )}

      {p.tab === "messages" && <MessagerieParentTab p={p} utilisateur={utilisateur} c1={c1} />}
    </>
  );
}
