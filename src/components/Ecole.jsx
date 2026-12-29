import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { Btn, Tabs } from "./ui";
import { SchoolContext } from "../contexts/SchoolContext";
import { ongletEcoleOuvert } from "../espace-enseignant";
import { ongletDgecsOuvert } from "../dgecs";
import { sansComptabilite } from "../ecole-publique";
import { notationParAppreciations } from "../notation-prescolaire";
import { useEcole } from "./ecole/use-ecole";
import { EcoleHeader } from "./ecole/EcoleHeader";
import { EcoleTabContent } from "./ecole/EcoleTabContent";
import { AppareilsOnglet } from "./appareils/AppareilsOnglet";
import { useSynchroAppareils } from "./appareils/use-synchro-appareils";
import { sectionATitulaire } from "./ecole/edt/edt-titulaire";
import { usePropositionsEdt } from "./edt-proposition/use-propositions-edt";
import { useDeclarationsLecons } from "./declarations-lecons/use-declarations-lecons";

// Onglets visibles par le surveillant général (discipline des deux sections).
const TABS_SURVEILLANT = new Set(["eleves", "discipline", "tableauAbsences", "emploidutemps"]);

// Orchestrateur du module École : la logique vit dans useEcole, l'en-tête dans
// EcoleHeader et l'aiguillage des onglets dans EcoleTabContent.
// `section` : identifiant de la section affichée ("prescolaire" | "primaire" |
// "college" | "lycee"). C'est la SEULE source fiable pour tout ce qui dépend
// du cycle — calcul des moyennes, code statistique du pied de page officiel,
// libellés et noms de fichiers. Ni `avecEns` (qui dit « cette section gère des
// enseignants », vrai partout) ni `titre` (libellé personnalisable par
// l'école, cf. collegeLabel) ne peuvent en tenir lieu.
function Ecole({ titre, couleur, cleClasses, cleEns, cleNotes, cleEleves, section = "college", avecEns, userRole, permissions = null, annee, classesPredefinies, maxNote = 20, matieresPredefinies = [], readOnly = false, verrouOuvert = false }) {
  const { t } = useTranslation();
  const { schoolInfo } = useContext(SchoolContext);
  const e = useEcole({ cleClasses, cleEns, cleNotes, cleEleves, section, userRole, permissions, annee, readOnly, verrouOuvert });
  // Appareils des enseignants de la section (synchro-appareils.js) : pour qui
  // écrit la section — le chef de section, plus proche de ses enseignants que
  // la Direction, et la Direction —, là où l'école a des enseignants.
  const voitAppareils = avecEns && e.canCreate && userRole !== "surveillant" && ongletEcoleOuvert(schoolInfo, "ens");
  const appareils = useSynchroAppareils({ section, actif: voitAppareils });
  // Emplois du temps proposés par les titulaires (maternelle, primaire) : à
  // valider par qui écrit la section. Le titre de l'onglet dit combien
  // attendent.
  const validePropositions = avecEns && sectionATitulaire(section) && e.canCreate && userRole !== "surveillant"
    && ongletEcoleOuvert(schoolInfo, "emploidutemps");
  const propositionsEdt = usePropositionsEdt({ section, actif: validePropositions });

  // Leçons déclarées par les enseignants dans Pédagogue : le titre de l'onglet
  // et l'aperçu disent combien attendent une décision du chef de section.
  const suitDeclarations = avecEns && !e.enModeArchive && userRole !== "surveillant" && ongletEcoleOuvert(schoolInfo, "enseignements");
  const declarees = useDeclarationsLecons({
    section, actif: suitDeclarations, ouvert: e.tab === "enseignements", enseignements: e.enseignements, emplois: e.emplois,
  });
  const aVerifier = declarees.aVerifier.length;
  const imprimeDocuments = userRole === "direction" || !readOnly;
  const peutSignaler = avecEns && e.canCreate && ongletEcoleOuvert(schoolInfo, "ens");

  const tabItems = [
    { id: "apercu", label: t("school.tabs.overview") },
    { id: "classes", label: `${t("school.tabs.classes")} (${e.classes.length})` },
    { id: "eleves", label: `${t("school.tabs.students")} (${e.eleves.length})` },
    // Départs signalés à la comptabilité (src/depart-signale.js) : par qui
    // écrit la section — chef de section, Direction —, sur l'année en cours,
    // et seulement là où une comptabilité confirme.
    ...(e.canCreate && !sansComptabilite(schoolInfo) ? [{ id: "departs", label: t("departsSignales.tab") }] : []),
    ...(avecEns ? [{ id: "ens", label: `${t("school.tabs.teachers")} (${e.ens.length})` }] : []),
    // Signaler un enseignant (absence, retard, cours non assuré, autre) à la
    // Direction et à la comptabilité (src/signalement-personnel.js) : par qui
    // écrit la section — chef de section, Direction —, sur l'année en cours ;
    // seulement là où il y a des enseignants à signaler (pas dans l'espace
    // d'un enseignant seul, qui n'a pas de liste d'enseignants).
    ...(peutSignaler ? [{ id: "signalerEns", label: t("staffReport.tab") }] : []),
    // Qui garde des saisies non envoyées, dont la synchro est en panne : le
    // titre compte les enseignants à relancer.
    ...(voitAppareils ? [{ id: "appareilsEns", label: `${t("school.tabs.teacherDevices")}${appareils.aVerifier ? ` ⚠️ ${appareils.aVerifier}` : ""}` }] : []),
    { id: "notes", label: `${t("school.tabs.notes")} (${e.notes.length})` },
    { id: "enseignements", label: `${t("school.tabs.teachings")}${aVerifier ? ` ⚠️ ${aVerifier}` : ""}` },
    { id: "discipline", label: t("school.tabs.discipline") },
    // Les élèves les plus absents, à lire au mât et à afficher en classe.
    { id: "tableauAbsences", label: t("school.tabs.absenceBoard") },
    // Feuilles administratives de la classe, le plus souvent imprimées au bureau
    // du chef de section : par qui imprime aussi les registres d'appel.
    ...(imprimeDocuments ? [{ id: "documentsClasse", label: `🗂️ ${t("teacher.tabs.classDocs")}` }] : []),
    { id: "bulletins", label: t("school.tabs.bulletins") },
    // Pas de classement, donc pas de tableau d'honneur, dans une maternelle
    // notée par appréciations.
    ...(notationParAppreciations(e.schoolInfo || schoolInfo, section) ? [] : [{ id: "honneur", label: t("school.tabs.honorRoll") }]),
    { id: "livrets", label: "📋 Livrets" },
    { id: "matieres", label: t("school.tabs.subjects") },
    ...(avecEns ? [{ id: "emploidutemps", label: `${t("school.tabs.schedule")}${propositionsEdt.aValider ? ` ⏳ ${propositionsEdt.aValider}` : ""}` }] : []),
    // Au primaire, les attestations de niveau sont des certificats de niveau.
    { id: "attestations", label: t(section === "primaire" ? "school.tabs.certificatesPrimary" : "school.tabs.certificates") },
    // Plateforme du ministère (dgecsecoles.com) : fiche de notes à recopier,
    // statistiques de rentrée, candidats aux examens (src/dgecs.js).
    ...(ongletDgecsOuvert(schoolInfo, section) ? [{ id: "dgecs", label: t("dgecs.tab") }] : []),
    // Surveillance générale : périmètre discipline uniquement — élèves
    // (lecture + impression des listes), absences et emploi du temps.
    // Les notes/bulletins lui sont aussi refusés côté règles serveur.
  ].filter((item) => (userRole !== "surveillant" || TABS_SURVEILLANT.has(item.id))
    // Espace d'un enseignant indépendant : ni liste d'enseignants, ni
    // emploi du temps d'école, ni attestations (src/espace-enseignant.js).
    && ongletEcoleOuvert(schoolInfo, item.id));

  return (
    <div style={{ padding: "22px 26px" }}>
      <EcoleHeader e={e} titre={titre} couleur={couleur} readOnly={readOnly} />
      <Tabs items={tabItems} actif={e.tab} onChange={e.setTab} />
      {e.tab === "apercu" && aVerifier > 0 && (
        <div role="status" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", background: "#fffbeb", color: "#1f2937", border: "1px solid #fcd34d", borderRadius: 12, padding: "10px 16px", marginBottom: 14, fontSize: 13.5, fontWeight: 600 }}>
          <span>⚠️ {t("lessonReports.banner", { count: aVerifier })}</span>
          <Btn sm onClick={() => e.setTab("enseignements")}>{t("lessonReports.see")}</Btn>
        </div>
      )}
      <EcoleTabContent
        e={e}
        titre={titre}
        section={section}
        avecEns={avecEns}
        userRole={userRole}
        annee={annee}
        classesPredefinies={classesPredefinies}
        maxNote={maxNote}
        matieresPredefinies={matieresPredefinies}
        readOnly={readOnly}
        cleEns={cleEns}
        cleNotes={cleNotes}
        cleEleves={cleEleves}
        couleur={couleur}
        propositionsEdt={propositionsEdt}
        declarees={declarees}
        signaler={peutSignaler ? () => e.setTab("signalerEns") : null}
      />
      {e.tab === "appareilsEns" && voitAppareils && (
        <AppareilsOnglet
          appareils={appareils.appareils} chargement={appareils.chargement} erreur={appareils.erreur}
          maintenant={appareils.maintenant} recharger={appareils.recharger} portee="section"
        />
      )}
    </div>
  );
}

export { Ecole };
