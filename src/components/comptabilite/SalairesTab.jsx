import { useContext, useState } from "react";
import { Trans } from "react-i18next";
import { SchoolContext } from "../../contexts/SchoolContext";
import { isGroupeActif, isSectionActive } from "../../constants";
import { Chargement } from "../ui";
import { SalairesToolbar } from "./salaires/SalairesToolbar";
import { BonsSousOnglet } from "./salaires/BonsSousOnglet";
import { SalairesBilan } from "./salaires/SalairesBilan";
import { SecondaireTable } from "./salaires/SecondaireTable";
import { PrimaireTable } from "./salaires/PrimaireTable";
import { PersonnelTable } from "./salaires/PersonnelTable";
import { SalaireModale } from "./salaires/SalaireModale";
import { BonModale } from "./salaires/BonModale";
import { BulletinsAnnuelsModale } from "./salaires/BulletinsAnnuelsModale";
import { SuiviPaie } from "./salaires/EtatPaiement";
import { PaiementSalaireModale } from "./salaires/PaiementSalaireModale";

export function SalairesTab({
  // sous-onglet
  sousTabSal,
  setSousTabSal,
  // sélection mois
  moisSel,
  setMoisSel,
  moisSalaire,
  moisLabel,
  moisModale,
  annee,
  anneeConsultee,
  // prime défaut
  primeDefaut,
  setPrimeDefaut,
  // form / modal
  form,
  setForm,
  modal,
  setModal,
  // permissions
  canCreate,
  canEdit,
  // données salaires
  salaires,
  cS,
  modS,
  supS,
  salairesMois,
  salairesSec,
  salairesPrim,
  salairesPers,
  totNetSec,
  totNetPrim,
  totNetPers,
  // données bons
  bonsMois,
  ajBon,
  modBon,
  supBon,
  // listes enseignants actuelles (pour filtrer le sélecteur de bons
  // sur les profs encore présents — évite que des noms renommés ou
  // supprimés restent visibles via les anciens salaires)
  ensPrimaire = [],
  ensPrescolaire = [],
  ensCollege = [],
  ensLycee = [],
  personnel = [],
  // filtres primaire
  filtrePrimNom,
  setFiltrePrimNom,
  filtrePrimClasse,
  setFiltrePrimClasse,
  // helpers de calcul
  calcExecute,
  calcMontant,
  calcNet,
  calcNetF,
  // actions
  autoGenererSalaires,
  appliquerBons,
  appliquerAbsences,
  avec5eme,
  basculerCinquiemeSemaine,
  imprimerSalaires,
  fichesBulletinsAnnuels,
  imprimerBulletinsAnnuels,
  moisAPayer,
  salaireAPayer,
  payerSalaire,
  annulerPaiement,
  completerPaiement,
  deduireBons,
  toast,
  enreg,
  saveSalaire,
}) {
  const { schoolInfo } = useContext(SchoolContext);
  // Fenêtre « Payer » : on garde l'id de la fiche, le reste est relu à chaque
  // rendu — la fenêtre suit la fiche (bon déduit, paiement enregistré).
  const [idPaiement, setIdPaiement] = useState(null);
  const paiementOuvert = idPaiement ? salaireAPayer(idPaiement) : null;
  // Groupes de paie affichés et proposés : ceux que l'école a ouverts
  // (Paramètres → Identité)… ou qui ont déjà des fiches cette année — une
  // fiche de paie compte dans la masse salariale, elle ne doit pas disparaître
  // de l'écran.
  const groupesPaie = {
    secondaire: isGroupeActif(schoolInfo, "secondaire") || salaires.some((s) => s.section === "Secondaire"),
    primaire: isGroupeActif(schoolInfo, "primaire") || salaires.some((s) => s.section === "Primaire"),
    // Bons seulement : la maternelle n'a pas de fiche de paie à elle (payée
    // avec le primaire), mais ses bons se saisissent à part.
    prescolaire: isSectionActive(schoolInfo, "prescolaire"),
  };
  return (
    <div>
      <SalairesToolbar
        sousTabSal={sousTabSal} setSousTabSal={setSousTabSal}
        moisSel={moisSel} setMoisSel={setMoisSel} moisSalaire={moisSalaire} bonsMois={bonsMois}
        canCreate={canCreate} primeDefaut={primeDefaut} setPrimeDefaut={setPrimeDefaut}
        autoGenererSalaires={autoGenererSalaires} appliquerBons={appliquerBons} appliquerAbsences={appliquerAbsences}
        avec5eme={avec5eme} basculerCinquiemeSemaine={basculerCinquiemeSemaine} nbFichesSec={salairesSec.length}
        imprimerSalaires={imprimerSalaires} setForm={setForm} setModal={setModal} moisModale={moisModale}
        groupesPaie={groupesPaie}
        ouvrirBulletinsAnnuels={fichesBulletinsAnnuels ? () => setModal("bulletins_annuels") : null}
      />
      {modal==="bulletins_annuels"&&fichesBulletinsAnnuels&&
        <BulletinsAnnuelsModale calculerFiches={fichesBulletinsAnnuels} imprimer={imprimerBulletinsAnnuels} moisAPayer={moisAPayer} fermer={()=>setModal(null)}/>}

      {/* ── SOUS-ONGLET BONS ── */}
      {sousTabSal==="bons"&&
        <BonsSousOnglet bonsMois={bonsMois} salaires={salaires} moisLabel={moisLabel} canEdit={canEdit} supBon={supBon} setForm={setForm} setModal={setModal} schoolInfo={schoolInfo} annee={anneeConsultee || annee}/>
      }

      {/* ── SOUS-ONGLET ÉTATS ── */}
      {sousTabSal==="etats"&&<>

      {/* ── BILAN SALAIRES ── */}
      {!cS&&
        <SalairesBilan
          totNetSec={totNetSec} totNetPrim={totNetPrim} totNetPers={totNetPers}
          salairesMois={salairesMois} moisSalaire={moisSalaire} salaires={salaires}
          calcNet={calcNet} moisLabel={moisLabel}
          salairesSec={salairesSec} salairesPrim={salairesPrim} salairesPers={salairesPers}
          annee={annee} groupesPaie={groupesPaie}
        />
      }

      {!cS&&<SuiviPaie salairesMois={salairesMois}/>}

      {cS?<Chargement/>:<>
        {moisSel==="__TOUS__"&&<div style={{background:"linear-gradient(135deg,#fef3c7,#fde68a)",border:"1px solid #f59e0b",borderRadius:10,padding:"12px 16px",marginBottom:14,fontSize:13,color:"#92400e"}}>
          <Trans i18nKey="accounting.sal.forecastHint" values={{ count: moisSalaire.length }} components={{ b: <strong /> }} />
        </div>}

        {groupesPaie.secondaire&&<SecondaireTable
          salairesSec={salairesSec} canEdit={canEdit} canCreate={canCreate} ouvrirPaiement={setIdPaiement}
          calcExecute={calcExecute} calcMontant={calcMontant} calcNet={calcNet}
          modS={modS} supS={supS} setForm={setForm} setModal={setModal}
          totNetSec={totNetSec} moisLabel={moisLabel} annee={annee}
        />}

        {groupesPaie.primaire&&<PrimaireTable
          salairesPrim={salairesPrim}
          filtrePrimNom={filtrePrimNom} setFiltrePrimNom={setFiltrePrimNom}
          filtrePrimClasse={filtrePrimClasse} setFiltrePrimClasse={setFiltrePrimClasse}
          canEdit={canEdit} canCreate={canCreate} ouvrirPaiement={setIdPaiement}
          modS={modS} supS={supS} setForm={setForm} setModal={setModal}
          moisLabel={moisLabel} annee={annee}
        />}

        <PersonnelTable
          salairesPers={salairesPers} canEdit={canEdit} canCreate={canCreate} ouvrirPaiement={setIdPaiement} calcNetF={calcNetF}
          supS={supS} setForm={setForm} setModal={setModal}
          totNetSec={totNetSec} totNetPrim={totNetPrim} totNetPers={totNetPers}
          moisLabel={moisLabel} annee={annee}
        />
      </>}

      </>}

      <SalaireModale
        modal={modal} canCreate={canCreate} canEdit={canEdit}
        form={form} setForm={setForm} setModal={setModal}
        moisModale={moisModale} moisSalaire={moisSalaire}
        calcExecute={calcExecute} calcMontant={calcMontant} calcNet={calcNet}
        saveSalaire={saveSalaire} groupesPaie={groupesPaie}
      />

      {paiementOuvert&&<PaiementSalaireModale
        key={idPaiement} salaire={paiementOuvert} bons={bonsMois} canCreate={canCreate} canEdit={canEdit}
        schoolInfo={schoolInfo} annee={anneeConsultee || annee} fermer={()=>setIdPaiement(null)}
        payer={payerSalaire} annuler={annulerPaiement} completer={completerPaiement} deduireBons={deduireBons} toast={toast}
      />}

      <BonModale
        modal={modal} canCreate={canCreate} canEdit={canEdit}
        form={form} setForm={setForm} setModal={setModal}
        moisModale={moisModale} moisSalaire={moisSalaire}
        ensCollege={ensCollege} ensLycee={ensLycee} ensPrimaire={ensPrimaire} ensPrescolaire={ensPrescolaire} personnel={personnel} salaires={salaires}
        ajBon={ajBon} modBon={modBon} enreg={enreg} groupesPaie={groupesPaie}
      />
    </div>
  );
}
