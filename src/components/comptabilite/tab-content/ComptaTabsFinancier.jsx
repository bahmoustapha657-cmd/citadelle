import { useContext } from "react";
import { SchoolContext } from "../../../contexts/SchoolContext";
import { affichageFinancesClassique } from "../finances-claires";
import { BilanClair } from "../bilan-tab/BilanClair";
import { RecettesTab } from "../RecettesTab";
import { DepensesTab } from "../DepensesTab";
import { BilanTab } from "../BilanTab";
import { CaisseTab } from "../CaisseTab";
import { SalairesTab } from "../SalairesTab";
import { PaiementsEnLigneTab } from "../../paiement-en-ligne/PaiementsEnLigneTab";
import { PresencesTab } from "../presences/PresencesTab";

// Onglets financiers : bilan, caisse (journal daté), recettes, dépenses,
// états de salaires.
export function ComptaTabsFinancier({ c, readOnly, annee }) {
  const sd = c.salairesDomaine;
  const { schoolId } = useContext(SchoolContext);
  const classique = affichageFinancesClassique(schoolId);
  return (
    <>
      {c.tab === "bilan" && !classique && <BilanClair
        schoolInfo={c.schoolInfo}
        canCreate={c.canCreate}
        toggleBlocage={c.toggleBlocage}
        cR={c.cR}
        cD={c.cD}
        recettes={c.recettes}
        depenses={c.depenses}
        versements={c.versements}
        mensualiteOverview={c.mensualiteOverview}
        salairesMois={c.salairesMois}
        moisLabel={c.moisLabel}
        totNetSec={c.totNetSec}
        totNetPrim={c.totNetPrim}
        totNetPers={c.totNetPers}
        eleves={c.tousElevesScolarite}
        moisAnnee={c.moisAnnee}
        tarifsClasses={c.tarifsClasses}
        paiements={c.paiements}
        anneeConsultee={c.anneeConsultee}
      />}

      {c.tab === "bilan" && classique && <BilanTab
        schoolInfo={c.schoolInfo}
        periodes={c.periodes}
        canCreate={c.canCreate}
        toggleBlocage={c.toggleBlocage}
        recettes={c.recettes}
        depenses={c.depenses}
        cR={c.cR}
        cD={c.cD}
        totR={c.totR}
        totD={c.totD}
        totVers={c.totVers}
        totNetSec={c.totNetSec}
        totNetPrim={c.totNetPrim}
        totNetPers={c.totNetPers}
        impaye={c.impaye}
        pctImpaye={c.pctImpaye}
        salairesMois={c.salairesMois}
        moisLabel={c.moisLabel}
        mensualiteOverview={c.mensualiteOverview}
      />}

      {c.tab === "caisse" && <CaisseTab
        recettes={c.recettes}
        depenses={c.depenses}
        versements={c.versements}
        eleves={c.tousElevesScolarite}
        moisAnnee={c.moisAnnee}
        tarifsClasses={c.tarifsClasses}
        paiements={c.paiements}
        encaissementsDoubles={c.encaissementsDoubles}
        corrigerEncaissementEnTrop={c.corrigerEncaissementEnTrop}
        enModeArchive={c.enModeArchive}
        anneeConsultee={c.anneeConsultee}
        setAnneeConsultee={c.setAnneeConsultee}
        anneesDispo={c.anneesDispo}
      />}

      {/* Rapprocher / régulariser : même droit qu'encaisser (le serveur
          vérifie l'écriture compta). */}
      {c.tab === "en-ligne" && <PaiementsEnLigneTab peutEcrire={!readOnly} />}

      {c.tab === "recettes" && <RecettesTab
        form={c.form}
        setForm={c.setForm}
        modal={c.modal}
        setModal={c.setModal}
        canCreate={c.canCreate}
        canEdit={c.canEdit}
        recettes={c.recettes}
        cR={c.cR}
        ajR={c.ajR}
        modR={c.modR}
        supR={c.supR}
        enreg={c.enreg}
        periodes={c.periodes}
        defaultPeriode={c.defaultPeriode}
      />}

      {c.tab === "depenses" && <DepensesTab
        form={c.form}
        setForm={c.setForm}
        modal={c.modal}
        setModal={c.setModal}
        canCreate={c.canCreate}
        canEdit={c.canEdit}
        depenses={c.depenses}
        cD={c.cD}
        ajD={c.ajD}
        modD={c.modD}
        supD={c.supD}
        enreg={c.enreg}
        periodes={c.periodes}
        defaultPeriode={c.defaultPeriode}
        anneeConsultee={c.anneeConsultee}
      />}

      {c.tab === "presences" && <PresencesTab c={c} readOnly={readOnly} />}

      {/* ── ÉTATS DE SALAIRES MODÈLE EXCEL ── */}
      {c.tab === "salaires" && <SalairesTab
        sousTabSal={c.sousTabSal}
        setSousTabSal={c.setSousTabSal}
        moisSel={c.moisSel}
        setMoisSel={c.setMoisSel}
        moisSalaire={c.moisSalaire}
        moisLabel={sd.moisLabel}
        moisModale={sd.moisModale}
        annee={annee}
        anneeConsultee={c.anneeConsultee}
        primeDefaut={c.primeDefaut}
        setPrimeDefaut={c.setPrimeDefaut}
        form={c.form}
        setForm={c.setForm}
        modal={c.modal}
        setModal={c.setModal}
        canCreate={c.canCreate}
        canEdit={c.canEdit}
        salaires={c.salaires}
        cS={c.cS}
        ajS={c.ajS}
        modS={c.modS}
        supS={c.supS}
        salairesMois={sd.salairesMois}
        salairesSec={sd.salairesSec}
        salairesPrim={sd.salairesPrim}
        salairesPers={sd.salairesPers}
        totNetSec={sd.totNetSec}
        totNetPrim={sd.totNetPrim}
        totNetPers={sd.totNetPers}
        bonsMois={sd.bonsMois}
        ajBon={c.ajBon}
        modBon={c.modBon}
        supBon={c.supBon}
        ensPrimaire={c.ensPrimaire}
        ensPrescolaire={c.ensPrescolaire}
        ensCollege={c.ensCollege}
        ensLycee={c.ensLycee}
        personnel={c.personnel}
        filtrePrimNom={c.filtrePrimNom}
        setFiltrePrimNom={c.setFiltrePrimNom}
        filtrePrimClasse={c.filtrePrimClasse}
        setFiltrePrimClasse={c.setFiltrePrimClasse}
        calcExecute={sd.calcExecute}
        calcMontant={sd.calcMontant}
        calcNet={sd.calcNet}
        calcNetF={sd.calcNetF}
        autoGenererSalaires={sd.autoGenererSalaires}
        appliquerBons={sd.appliquerBons}
        appliquerAbsences={sd.appliquerAbsences}
        avec5eme={sd.avec5eme}
        basculerCinquiemeSemaine={sd.basculerCinquiemeSemaine}
        imprimerSalaires={sd.imprimerSalaires}
        fichesBulletinsAnnuels={sd.fichesBulletinsAnnuels}
        imprimerBulletinsAnnuels={sd.imprimerBulletinsAnnuels}
        moisAPayer={sd.moisAPayer}
        salaireAPayer={sd.salaireAPayer}
        payerSalaire={sd.payerSalaire}
        annulerPaiement={sd.annulerPaiement}
        completerPaiement={sd.completerPaiement}
        deduireBons={sd.deduireBons}
        toast={c.toast}
        enreg={c.enreg}
        saveSalaire={c.saveSalaire}
      />}
    </>
  );
}
