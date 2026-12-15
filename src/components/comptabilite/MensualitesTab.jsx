import { useContext, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { C, getAnnee, getSectionLabel, isSectionActive } from "../../constants";
import { SchoolContext } from "../../contexts/SchoolContext";
import { Btn } from "../ui";
import { BoutonDispenses } from "./BoutonDispenses";
import { intentionDispenses, oublierIntentionDispenses } from "./ouvrir-dispenses";
import { TarifsClasses } from "../TarifsClasses";
import { TriElevesSelect } from "../TriElevesSelect";
import { useTriEleves } from "../use-tri-eleves";
import { trierEleves } from "../../tri-eleves";
import { rechercherEleves } from "../../recherche-eleves";
import { RechercheEleves } from "../RechercheEleves";
import { useRechercheEleves } from "../use-recherche-eleves";
import { AlertesCritiques } from "./mensualites-tab/AlertesCritiques";
import { RappelNonReinscrits } from "./mensualites-tab/RappelNonReinscrits";
import { ecarterNonReinscrits, regleEcartement } from "../../ecartes-non-reinscrits";
import { EncaisserModale } from "./mensualites-tab/EncaisserModale";
import { ExonerationsModale } from "./mensualites-tab/ExonerationsModale";
import { MensualitesTable } from "./mensualites-tab/MensualitesTable";
import { RecuFamilleModale } from "./mensualites-tab/RecuFamilleModale";
import { indexFratries } from "../../fratrie";
import { TranchesPaiement } from "./mensualites-tab/TranchesPaiement";
import { TOUTES_SECTIONS, mensualitesClassiques, toutProposable } from "./mensualites-tab/toutes-sections";
import { SituationPaiementsModale } from "./mensualites-tab/SituationPaiementsModale";

// Onglet mensualités : tarifs par classe, alertes impayés, filtres niveau/classe
// puis tableau de suivi des paiements. Aiguille les données vers chaque bloc.
export function MensualitesTab({
  // tarifs
  tarifsClasses,
  saveTarif,
  getTarifBase,
  getTarifRevision,
  getTarifAutre,
  getTarifIns,
  getTarifReinsc,
  canEditEleves,
  // mensualités
  eleves,
  elevesFiltres,
  // Élèves de l'année, toutes sections : on y cherche les fratries.
  elevesFamille = [],
  // Les mêmes, rangés par section : la recherche signale les autres sections.
  elevesAnneeParNiveau = {},
  classesU,
  niveau,
  setNiveau,
  filtClasse,
  setFiltClasse,
  moisAnnee,
  annee,
  // Année des fiches affichées : la consultée (archive) ou la courante.
  anneeScolarite,
  readOnly,
  // Année affichée = année close consultée (archive) : pas de rappel.
  estArchive = false,
  canCreate,
  canEdit,
  // Décocher un mois payé (cf. decochage-mois) ; à défaut, le verrou admin.
  peutDecocherMois = canEdit,
  schoolInfo,
  toggleMens,
  toggleFraisAnnexe,
  getTarifInscriptionEleve,
  getTarifFraisDivers,
  // Fenêtre « Dispenses » : élèves et écritures de chaque section, rôle
  // (cf. use-comptabilite).
  dispenses,
  // paiements libres et tranches
  encaisserVersement,
  retirerAcompte,
  // Ce qu'un élève a payé aujourd'hui (journal) : mis en avant sur ses reçus.
  versementDuJour,
  tranchesPaiement = [],
  peutReglerTranches = false,
  sauverTranches,
  toast,
}) {
  const { t } = useTranslation();
  // Écoles à l'onglet d'origine (à leur demande) : ni « Tout » ni « Situation
  // des paiements ».
  const { schoolId } = useContext(SchoolContext);
  const classique = mensualitesClassiques(schoolId);
  // Ouverte d'emblée quand on arrive de l'alerte du tableau de bord ;
  // l'intention est effacée une fois la fenêtre montée.
  const [exonerations, setExonerations] = useState(() => intentionDispenses() !== null);
  useEffect(() => { oublierIntentionDispenses(); }, []);
  // Élève dont la fenêtre d'encaissement est ouverte. On garde son id et on
  // relit la fiche dans la liste : après un versement, la fenêtre montre
  // l'état à jour.
  const [encaisseId, setEncaisseId] = useState(null);
  const eleveEncaisse = encaisseId ? eleves.find((e) => e._id === encaisseId) : null;
  // Reçu famille : élève cliqué (id) ; sa fratrie est relue dans la liste.
  const [recuFamilleId, setRecuFamilleId] = useState(null);
  const fratrieDe = useMemo(() => indexFratries(elevesFamille), [elevesFamille]);
  const eleveFamille = recuFamilleId ? elevesFamille.find((e) => e._id === recuFamilleId) : null;
  // Tri choisi (alphabétique, reste à payer, dernier paiement…), posé sur
  // l'ordre alphabétique de l'école.
  const [tri, setTri] = useTriEleves("mensualites");
  // Recherche (matricule, filiation, tuteur…) : elle restreint la grille et
  // sa synthèse — une famille et ce qu'elle doit. Les alertes impayés gardent
  // le périmètre cycle + classe qu'elles impriment.
  const recherche = useRechercheEleves("mensualites");
  const { saisie, critere } = recherche;
  // Non réinscrits (aucun paiement) retirés des classes : hors de la grille,
  // de sa synthèse et des alertes ; un bouton du rappel les affiche seuls
  // pour encaisser leur réinscription. Une recherche les trouve toujours.
  // « Tout » : toutes les sections ouvertes dans la même grille.
  const toutes = niveau === TOUTES_SECTIONS;
  const perimetre = filtClasse !== "all" ? `Classe ${filtClasse}` : (toutes ? t("dashboard.allSections") : getSectionLabel(niveau));
  // Fenêtre « Situation des paiements » : situation générale ou liste d'un mois.
  const [situation, setSituation] = useState(false);
  const regle = useMemo(() => regleEcartement(schoolInfo, anneeScolarite), [schoolInfo, anneeScolarite]);
  const { gardes: elevesClasses, ecartes: retires } = useMemo(
    () => ecarterNonReinscrits(elevesFiltres, regle), [elevesFiltres, regle],
  );
  const [voirRetires, setVoirRetires] = useState(false);
  const affiches = voirRetires ? retires : (saisie.trim() ? elevesFiltres : elevesClasses);
  const elevesCherches = useMemo(
    () => rechercherEleves(affiches, saisie, critere),
    [affiches, saisie, critere],
  );
  const elevesTries = useMemo(
    () => trierEleves(elevesCherches, tri, { moisAnnee, tarifsClasses, annee: anneeScolarite }),
    [elevesCherches, tri, moisAnnee, tarifsClasses, anneeScolarite],
  );
  return (
    <div>
      <TarifsClasses
        tarifsClasses={tarifsClasses}
        saveTarif={saveTarif}
        getTarifBase={getTarifBase}
        getTarifRevision={getTarifRevision}
        getTarifAutre={getTarifAutre}
        getTarifIns={getTarifIns}
        getTarifReinsc={getTarifReinsc}
        getTarifFraisDivers={getTarifFraisDivers}
        canEdit={canEditEleves}
      />
      <TranchesPaiement
        tranches={tranchesPaiement}
        moisAnnee={moisAnnee}
        peutRegler={peutReglerTranches}
        sauverTranches={sauverTranches}
        toast={toast}
      />

      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
        <strong style={{ fontSize: 14, flex: 1, color: C.blueDark }}>{t("accounting.monthly")} — {annee || getAnnee()}</strong>
        <select value={niveau} onChange={e => { setNiveau(e.target.value); setFiltClasse("all"); }}
          style={{ border: "1px solid #b0c4d8", borderRadius: 7, padding: "6px 10px", fontSize: 12, background: "#fff", color: C.blueDark, fontWeight: 600 }}>
          {/* Seules les sections ouvertes dans l'école (Paramètres → Identité) ;
              « Tout » les montre toutes à la fois, dès qu'il y en a deux. */}
          {toutProposable(schoolInfo, schoolId) && <option value={TOUTES_SECTIONS}>{t("accounting.mens.allSections")}</option>}
          {[
            ["college", t("dashboard.secondary")],
            ["lycee", t("dashboard.lycee")],
            ["primaire", t("dashboard.primary")],
            ["prescolaire", getSectionLabel("prescolaire")],
          ].filter(([section]) => isSectionActive(schoolInfo, section)).map(([section, label]) => (
            <option key={section} value={section}>{label}</option>
          ))}
        </select>
        {classesU.length > 0 && <select value={filtClasse} onChange={e => setFiltClasse(e.target.value)}
          style={{ border: "1px solid #b0c4d8", borderRadius: 7, padding: "6px 10px", fontSize: 12, background: "#fff", color: C.blueDark }}>
          <option value="all">{t("common.all")}</option>
          {classesU.map(c => <option key={c}>{c}</option>)}
        </select>}
        <TriElevesSelect liste="mensualites" value={tri} onChange={setTri} />
        {!classique && <Btn sm v="ghost" onClick={() => setSituation(true)} title={t("accounting.paySituation.buttonHint")}>
          🖨️ {t("accounting.paySituation.button")}
        </Btn>}
        {/* Élèves dispensés de payer : la Direction les accorde, la
            comptabilité les demande (cf. exoneration-actions). */}
        <BoutonDispenses dispenses={dispenses} onClick={() => setExonerations(true)} />
      </div>

      {/* Périmètre de la grille (section ou « Tout », classe), sans les non
          réinscrits retirés des classes — comme les alertes. */}
      {situation && !classique && <SituationPaiementsModale eleves={elevesClasses} moisAnnee={moisAnnee} annee={anneeScolarite}
        tarifsClasses={tarifsClasses} schoolInfo={schoolInfo} perimetre={perimetre}
        fermer={() => setSituation(false)} />}

      {/* La fenêtre s'ouvre sur la section affichée, et en change à volonté. */}
      {exonerations && <ExonerationsModale {...dispenses}
        sectionInitiale={niveau} fermer={() => setExonerations(false)}
      />}

      {eleveEncaisse && <EncaisserModale
        eleve={eleveEncaisse} moisAnnee={moisAnnee} annee={anneeScolarite} tarifsClasses={tarifsClasses}
        tranches={tranchesPaiement} schoolInfo={schoolInfo} canEdit={canEdit}
        encaisserVersement={encaisserVersement} retirerAcompte={retirerAcompte}
        versementDuJour={versementDuJour}
        fermer={() => setEncaisseId(null)}
      />}

      {eleveFamille && <RecuFamilleModale
        fratrie={fratrieDe(eleveFamille)} moisAnnee={moisAnnee} annee={anneeScolarite}
        tarifsClasses={tarifsClasses} schoolInfo={schoolInfo} versementDuJour={versementDuJour}
        fermer={() => setRecuFamilleId(null)}
      />}

      {/* Rappel : non réinscrits retirés des classes, à faire réinscrire. */}
      <RappelNonReinscrits eleves={elevesFiltres} retires={retires} regle={regle} schoolInfo={schoolInfo}
        annee={anneeScolarite} moisAnnee={moisAnnee} tarifsClasses={tarifsClasses} perimetre={perimetre}
        voirRetires={voirRetires} basculer={() => setVoirRetires((v) => !v)} estArchive={estArchive} />

      {/* Alertes impayés : repliées derrière un bouton, filtrées cycle + classe. */}
      <AlertesCritiques eleves={elevesFiltres} moisAnnee={moisAnnee} annee={anneeScolarite}
        tarifsClasses={tarifsClasses} schoolInfo={schoolInfo} canEdit={canEdit} toast={toast}
        perimetre={perimetre} classe={filtClasse !== "all" ? filtClasse : ""} />

      <RechercheEleves
        recherche={recherche} nbTrouves={elevesCherches.length}
        sansResultat={recherche.sansResultat(affiches)}
        pistes={recherche.pistes({
          // « Tout » montre déjà toutes les sections : aucune autre à proposer.
          nbDansClasse: elevesCherches.length, classe: filtClasse,
          elevesSection: toutes ? Object.values(elevesAnneeParNiveau).flat() : elevesAnneeParNiveau[niveau],
          section: niveau, elevesParSection: toutes ? {} : elevesAnneeParNiveau, schoolInfo,
          toutesClasses: () => setFiltClasse("all"),
          changerSection: (s) => { setNiveau(s); setFiltClasse("all"); },
        })}
      />

      <MensualitesTable
        eleves={eleves}
        elevesFiltres={elevesTries}
        moisAnnee={moisAnnee}
        annee={anneeScolarite}
        tarifsClasses={tarifsClasses}
        readOnly={readOnly}
        canCreate={canCreate}
        canEdit={canEdit}
        peutDecocherMois={peutDecocherMois}
        schoolInfo={schoolInfo}
        toggleMens={toggleMens}
        toggleFraisAnnexe={toggleFraisAnnexe}
        getTarifInscriptionEleve={getTarifInscriptionEleve}
        ouvrirEncaissement={encaisserVersement ? (e) => setEncaisseId(e._id) : null}
        versementDuJour={versementDuJour}
        tranches={tranchesPaiement}
        fratrieDe={fratrieDe}
        ouvrirRecuFamille={(e) => setRecuFamilleId(e._id)}
      />
    </div>
  );
}
