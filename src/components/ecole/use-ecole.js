import { useCallback, useContext, useMemo, useState } from "react";
import { getAnnee, peutCreerComptesParent, peutModifier } from "../../constants";
import { classePourAnnee, elevesDeLAnnee } from "../admin/cloture-annee-utils";
import { sansNonReinscritsEcartes } from "../../ecartes-non-reinscrits";
import { hasRead, hasWrite } from "../../../shared/postes-config.js";
import { getDefaultPeriodeForSection, getPeriodesForSection } from "../../period-utils";
import { SchoolContext } from "../../contexts/SchoolContext";
import { useFirestore } from "../../hooks/useFirestore";
import { useAnneeConsultee } from "../../hooks/use-annee-consultee";
import { periodeDuJour } from "../../notes-mois";
import { getActiveNoteForms } from "../../evaluation-forms";
import { matieresEvaluees } from "../../matiere-nature";
import { evaluationDeLAnnee, matieresPourAnnee, schoolInfoPourAnnee } from "../../reglages-annee";
import { PERIODE_ANNEE } from "../../reports/bulletins/annual-notes";
import {
  sortAlphaEcole as sortAlphaEcoleFn,
  matieresForClasse as matieresForClasseFn,
  effectifReel as effectifReelFn,
  computeMoyenne,
  computeAnneesDispo,
} from "./ecole-logic";
import { partagerClasseAction, saveClasseAction, saveEnseignantAction, saveAppreciationAction } from "./ecole-saves";
import { synchroniserEmailEnseignant } from "../../backend/account-manage-supabase";
import { fusionnerPaie, indexerPaie } from "../../paie-enseignants";
import { estEspaceEnseignant } from "../../espace-enseignant";

const CLES_ELEVES = {
  prescolaire: "elevesPrescolaire", primaire: "elevesPrimaire", college: "elevesCollege", lycee: "elevesLycee",
};

// Toute la logique du module École (générique préscolaire/primaire/collège/
// lycée) : chargement Firestore des collections dérivées des clés passées en
// props, permissions, périodes scolaires, tri des élèves et handlers de
// sauvegarde.
// `section` : la prop d'Ecole, seule source fiable du cycle. Les clés de
// collection ne servent qu'à charger les données — en déduire la section
// faisait tomber la maternelle dans « college ».
export function useEcole({
  cleClasses, cleEns, cleNotes, cleEleves, section = "college",
  userRole, permissions = null, annee, readOnly = false, verrouOuvert = false,
}) {
  // Primaire au sens strict (forfait sur la fiche enseignant, EDT par
  // titulaire, libellé « Primaire » du taux de saisie) : la maternelle en
  // reste exclue, comme avant.
  const isPrimarySection = section === "primaire";
  const { schoolId, schoolInfo: infoDuJour, moisAnnee, toast, logAction, envoyerPush } = useContext(SchoolContext);
  const anneeCourante = annee || getAnnee();
  // Suit l'année courante tant qu'on n'en choisit pas une autre : au
  // rechargement, elle arrive APRÈS le premier affichage (cf. le hook).
  const [anneeConsultee, setAnneeConsultee] = useAnneeConsultee(anneeCourante);
  // Fiche école VUE DEPUIS l'année consultée : une année close garde la
  // périodicité, les formes de notes et le modèle de bulletin figés à sa
  // clôture (reglages-annee.js) ; tout le module la lit, bulletins compris.
  const schoolInfo = useMemo(() => schoolInfoPourAnnee(infoDuJour, anneeConsultee), [infoDuJour, anneeConsultee]);
  // Vue archive : filtre les notes (les autres collections restent persistantes).
  //
  // La référence est l'année OFFICIELLE de l'école (schoolInfo.anneeScolaire),
  // pas l'année affichée. Les deux se confondaient, et « revenir consulter une
  // année clôturée » alignait donc l'affichée sur la consultée : le mode
  // archive s'éteignait au moment précis où on en avait besoin. Les élèves
  // repassaient à leur classe de la rentrée suivante — d'où des promus
  // affichés en 4ème/5ème sur le tableau d'honneur de l'année d'avant — et les
  // écrans redevenaient modifiables sur une année close.
  const anneeOfficielle = schoolInfo?.anneeScolaire || anneeCourante;
  const enModeArchive = anneeConsultee !== anneeOfficielle;
  // Notes et appréciations sont filtrées sur l'année consultée EN PERMANENCE,
  // et pas seulement en vue archive : sinon, dès la rentrée suivante, un T1
  // de la nouvelle année se confondrait avec le T1 de l'ancienne dans les
  // grilles, les moyennes et les bulletins.
  // Périodes de la section : nécessaires AVANT le chargement des notes, pour
  // savoir lesquelles charger en premier (cf. periodesPrioritaires).
  // Trois rythmes possibles, plus deux : la maternelle a sa propre
  // périodicité. Tant qu'elle n'en avait pas, tout ce qui n'était pas
  // « primaire » basculait sur le secondaire — la maternelle se voyait donc
  // proposer les semestres du collège alors que ses notes sont en trimestres.
  // (period-utils ramène college/lycee au réglage du secondaire.)
  const periodes = getPeriodesForSection(schoolInfo, section, moisAnnee);
  const defaultPeriode = periodes[0] || getDefaultPeriodeForSection(schoolInfo, section);
  // Période proposée à la SAISIE des notes : celle du jour (cf. notes-mois.js).
  // Les bulletins et l'Aperçu s'ouvrent sur la première, defaultPeriode.
  const periodeSaisie = periodeDuJour({ periodes, moisAnnee, annee: anneeConsultee, anneeEnCours: anneeOfficielle });

  const { items: classes, chargement: cC, ajouter: ajC, modifier: modC, supprimer: supC } = useFirestore(cleClasses);
  const { items: ens, chargement: cEns, ajouter: ajEns, modifier: modEns, supprimer: supEns } = useFirestore(cleEns);
  // Paie des enseignants (table réservée à la Comptabilité) : lue pour le
  // forfait de la carte, jamais mêlée à la fiche que l'on modifie ici.
  const { items: paieEns } = useFirestore("paieEnseignants");
  const paieParId = useMemo(() => indexerPaie(paieEns), [paieEns]);
  // Les notes d'une année entière pèsent des milliers de lignes alors que
  // l'écran n'en affiche qu'une période : on charge d'abord celle des bulletins
  // et celle de la saisie (une grille ouverte sans ses notes les ferait saisir
  // en double), le reste suit dans la foulée (les requêtes partent ensemble).
  const { items: notes, chargement: cN, ajouter: ajNraw, modifier: modN, supprimer: supN } = useFirestore(cleNotes, { annee: anneeConsultee, periodesPrioritaires: [defaultPeriode, periodeSaisie] });
  // Upsert : une note existante (avec _id) est MISE À JOUR, sinon créée.
  // Évite les doublons quand la grille réenregistre une note déjà saisie.
  const ajN = (item) => ((item && item._id) ? modN(item) : ajNraw(item));
  // La classe suit l'ANNÉE CONSULTÉE, pas la fiche du jour.
  //
  // Sans cela l'élève arrive ici avec la classe que la promotion vient de lui
  // donner : ses notes de 3ème sont moyennées contre le programme de 4ème, et
  // le tableau d'honneur de l'année écoulée affiche tout le monde avancé d'un
  // cran. C'est exactement ce que la direction voyait.
  //
  // Le déclencheur est la DONNÉE — l'existence d'un instantané pour cette
  // année — et non le « mode archive ». Ce dernier compare l'année consultée à
  // l'année courante, or les deux se confondent dès qu'on revient sur une
  // année close : le mode s'éteignait au moment précis où il servait.
  //
  // De l'instantané, seule la classe est reprise — et avec elle, sur une
  // année passée, la section et le statut de cette année-là (elevesDeLAnnee).
  // La scolarité complète (mensualités, frais) reste l'affaire de la
  // Comptabilité, qui a sa propre projection et d'autres règles.
  // `ajouter` : réservé à l'espace d'un enseignant indépendant et à l'école
  // publique, qui inscrivent leurs élèves ici faute de Comptabilité
  // (AjoutElevesModale).
  const { items: elevesBruts, chargement: cE0, modifierChamp: modChampE, ajouter: ajE, supprimer: supE } = useFirestore(cleEleves);
  // Année passée : les élèves des AUTRES sections aussi, car on a pu changer
  // de section depuis (maternelle → primaire, 6ème Année → collège). Hors
  // archive, ces lectures restent vides (collection nulle = rien chargé).
  const autreSection = (s) => (enModeArchive && s !== section ? CLES_ELEVES[s] : null);
  const elevesPre = useFirestore(autreSection("prescolaire"));
  const elevesPri = useFirestore(autreSection("primaire"));
  const elevesCol = useFirestore(autreSection("college"));
  const elevesLyc = useFirestore(autreSection("lycee"));
  const cE = cE0 || (enModeArchive && [elevesPre, elevesPri, elevesCol, elevesLyc].some((l) => l.chargement));
  const elevesTous = useMemo(
    () => (enModeArchive
      ? elevesDeLAnnee(
        [...elevesBruts, ...elevesPre.items, ...elevesPri.items, ...elevesCol.items, ...elevesLyc.items],
        anneeConsultee, section,
        { classesSection: classes.map((c) => c.nom), moisAnnee },
      )
      : elevesBruts.map((e) => {
        const classe = classePourAnnee(e, anneeConsultee);
        return classe === e.classe ? e : { ...e, classe };
      })),
    [enModeArchive, elevesBruts, elevesPre.items, elevesPri.items, elevesCol.items, elevesLyc.items, anneeConsultee, section, classes, moisAnnee],
  );
  // Ce que les écrans montrent : sans les non réinscrits sans paiement des
  // classes écartées par la comptabilité (réglage de l'école). Les actions
  // sur toute une classe (renommage) gardent la liste complète.
  const eleves = useMemo(
    () => sansNonReinscritsEcartes(elevesTous, schoolInfo, anneeConsultee),
    [elevesTous, schoolInfo, anneeConsultee],
  );
  const { items: absences, chargement: cAbs, ajouter: ajAbs, supprimer: supAbs } = useFirestore(cleEleves + "_absences");
  const { items: enseignements, chargement: cEng, ajouter: ajEng, modifier: modEng, supprimer: supEng } = useFirestore(cleEns + "_enseignements");
  const { items: matieresDuJour, chargement: cMat, ajouter: ajMat, modifier: modMat, supprimer: supMat } = useFirestore(cleClasses + "_matieres");
  // Une année close se calcule avec SES matières (coefficients, natures,
  // classes), figées à sa clôture — pas avec celles d'aujourd'hui.
  const matieresToutes = useMemo(
    () => matieresPourAnnee(matieresDuJour, infoDuJour, anneeConsultee, section),
    [matieresDuJour, infoDuJour, anneeConsultee, section],
  );
  // Notes, moyennes, bulletins, livrets : seules les matières ÉVALUÉES. Les
  // rubriques « enseignées seulement » (Vocabulaire, Orthographe…) ne vivent
  // que dans l'onglet Matières, l'emploi du temps et le cahier de textes,
  // qui reçoivent `matieresToutes`.
  const matieres = useMemo(() => matieresEvaluees(matieresToutes), [matieresToutes]);
  // Matières évaluées et périodes d'une AUTRE année que celle consultée, avec
  // ses réglages figés : l'attestation imprime les résultats de la dernière
  // classe suivie (l'année d'avant), qui doivent être ceux de son bulletin.
  const evaluationDe = useCallback(
    (an) => evaluationDeLAnnee({ infoDuJour, matieresDuJour, annee: an, section, moisAnnee }),
    [infoDuJour, matieresDuJour, section, moisAnnee],
  );
  const { items: emplois, chargement: cEmp, ajouter: ajEmp, modifier: modEmp, supprimer: supEmp } = useFirestore(cleClasses + "_emplois");
  const cleAppreciations = cleNotes.replace("notes", "appreciations");
  const { items: appreciations, ajouter: ajApp, modifier: modApp } = useFirestore(cleAppreciations, { annee: anneeConsultee });
  const getAppreciation = (eleveId, periode) => appreciations.find((a) => a.eleveId === eleveId && a.periode === periode);
  // L'appréciation est écrite sur l'année QU'ON REGARDE, pas sur l'année
  // courante de l'école. Les deux divergent dès qu'une clôture est passée :
  // on lisait alors les appréciations de l'année consultée (`anneeConsultee`
  // ci-dessus) mais on les enregistrait sur la nouvelle. Chaque appréciation
  // saisie ou générée disparaissait donc du bulletin sous les yeux de son
  // auteur — elle était partie dans l'année suivante.
  const saveAppreciation = (eleveId, periode, texte) =>
    saveAppreciationAction(eleveId, periode, texte, { getAppreciation, ajApp, modApp, annee: anneeConsultee });
  const appreciationsParEleveB = (periode) => Object.fromEntries(
    appreciations.filter((a) => a.periode === periode && a.texte).map((a) => [a.eleveId, a.texte]),
  );

  // Le surveillant général n'a pas l'onglet Aperçu (stats académiques) :
  // il arrive directement sur la Discipline, son espace de travail.
  const [tab, setTab] = useState(userRole === "surveillant" ? "discipline" : "apercu");
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [filtreClasse, setFiltreClasse] = useState("all");
  // Matières filtrées par classe : si la matière a des classes assignées, on filtre ; sinon elle s'applique à tout
  const matieresForClasse = useCallback((classe) => matieresForClasseFn(matieres, classe), [matieres]);
  const [rechercheMatricule, setRechercheMatricule] = useState("");
  const [ensCompte, setEnsCompte] = useState(null);
  const [formC, setFormC] = useState({});
  const [parentEleve, setParentEleve] = useState(null);
  const [importPreview, setImportPreview] = useState(null);
  const [importEnCours, setImportEnCours] = useState(false);
  const [notesVue, setNotesVue] = useState("classe"); // "classe" | "liste" | "grille"
  const [grilleClasse, setGrilleClasse] = useState("all");
  const [grilleChanges, setGrilleChanges] = useState({}); // {"eleveId|periode|matiere": note}
  const [grilleSaving, setGrilleSaving] = useState(false);
  // Mode de saisie de la grille (les 3 axes élève × matière × période ne
  // tiennent pas en 2D, donc un axe est figé selon le mode) :
  //   "periode" : période figée → lignes élèves, colonnes matières (défaut)
  //   "matiere" : matière figée → lignes élèves, colonnes périodes
  //   "eleve"   : élève figé    → lignes matières, colonnes périodes (bulletin)
  const [grilleMode, setGrilleMode] = useState("periode");
  const [grilleMatiere, setGrilleMatiere] = useState("");
  const [grilleEleve, setGrilleEleve] = useState("");
  const chg = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));
  // schoolInfo, périodes et période par défaut sont déclarés plus haut : le
  // chargement des notes en a besoin avant de partir.
  // L'année consultée peut avoir une autre périodicité (collège en semestres
  // en 2025-2026, en trimestres ensuite) : une période absente de l'année
  // revient à sa première période, au lieu d'afficher une période vide.
  const [periodeBChoisie, setPeriodeB] = useState(defaultPeriode);
  const periodeB = periodeBChoisie === PERIODE_ANNEE || periodes.includes(periodeBChoisie) ? periodeBChoisie : defaultPeriode;
  // Grille : rien de retenu tant qu'on n'a pas choisi. L'année et les réglages
  // de l'école arrivent après le premier affichage, la période du jour avec eux.
  const [grillePeriodeChoisie, setGrillePeriode] = useState("");
  const grillePeriode = periodes.includes(grillePeriodeChoisie) ? grillePeriodeChoisie : periodeSaisie;
  // Section précise : groupe « Primaire » de Paramètres → Évaluations pour
  // la maternelle.
  const noteForms = getActiveNoteForms(schoolInfo, section);
  const defaultNoteType = noteForms[0]?.value || "Devoir";
  const [grilleType, setGrilleType] = useState(defaultNoteType);
  const canCreate = !readOnly && !enModeArchive;
  const canEdit = !readOnly && !enModeArchive && (peutModifier(userRole) || verrouOuvert);
  // Photos et surnoms des élèves : quiconque écrit la section les prend et
  // les retouche — le chef de section comme la direction (RLS eleves_write :
  // has_module_write(section_module(section))). Le reste de la fiche reste
  // à la Comptabilité.
  const canPhoto = canCreate;
  // La Discipline a sa propre permission : un surveillant l'écrit sans avoir
  // l'écriture sur tout le module (notes, élèves, classes). L'ancien droit
  // reste valable — un poste qui écrit la section écrit toujours la
  // discipline —, donc aucun poste existant ne perd quoi que ce soit.
  const peutEcrireDiscipline = hasWrite(permissions, "discipline");
  const canCreateDiscipline = !enModeArchive && (canCreate || peutEcrireDiscipline);
  const canEditDiscipline = !enModeArchive && (canEdit || peutEcrireDiscipline);
  // Création de compte parent : gate plus large que canEdit pour inclure
  // le comptable (front-line inscription/paiement) et, via les postes
  // flexibles, tout poste qui écrit la compta. Ignore le verrou car
  // c'est une action de service au tuteur, pas une édition de données scolaires.
  // Jamais dans l'espace d'un enseignant indépendant : il n'a pas de comptes
  // parents (account-manage le refuse aussi).
  const canCreateParent = !readOnly && !enModeArchive && !estEspaceEnseignant(schoolInfo)
    && (peutCreerComptesParent(userRole) || hasWrite(permissions, "compta"));
  // Salaires des enseignants (forfait sur la carte) : réservés à qui lit la
  // Comptabilité — direction, admin, comptable. Jamais au chef de section,
  // à qui la base ne renvoie d'ailleurs aucune ligne de paie.
  const voitSalaires = hasRead(permissions, "compta");
  const paieDe = (enseignant) => (voitSalaires ? fusionnerPaie(enseignant, paieParId) : enseignant);
  const moy = computeMoyenne(notes);
  const classesUniq = [...new Set(eleves.map((e) => e.classe))].filter(Boolean);
  const sortAlphaEcole = (arr) => sortAlphaEcoleFn(arr, schoolInfo.triEleves);
  const elevesFiltres = sortAlphaEcole(filtreClasse === "all" ? eleves : eleves.filter((e) => e.classe === filtreClasse));
  const effectifReel = (nomClasse) => effectifReelFn(eleves, nomClasse);

  const saveClasse = () => {
    saveClasseAction({ form, modal, classes, eleves: elevesTous, ajC, modC, modChampE, ens, modEns });
    setModal(null);
  };

  // Élèves d'une classe partagés entre deux enseignants (onglet Classes).
  const partagerClasse = async (plan, resume) => {
    await partagerClasseAction(plan, { ajC, modC, modEns, modMat, modChampE });
    logAction("Élèves partagés entre deux classes", resume); // i18n-ignore — libellé du journal
  };

  const saveEnseignant = async () => {
    const ok = await saveEnseignantAction({ form, modal, ens, classes, toast, ajEns, modEns, modC, syncEmail: synchroniserEmailEnseignant });
    if (ok) setModal(null);
  };

  const anneesDispo = computeAnneesDispo(anneeCourante);

  return {
    isPrimarySection, anneeCourante, anneeConsultee, setAnneeConsultee, enModeArchive,
    classes, cC, ajC, modC, supC,
    ens, cEns, ajEns, modEns, supEns,
    notes, cN, ajN, supN,
    eleves, cE, modChampE, ajE, supE,
    absences, cAbs, ajAbs, supAbs,
    enseignements, cEng, ajEng, modEng, supEng,
    matieres, matieresToutes, matieresDuJour, evaluationDe, cMat, ajMat, modMat, supMat,
    emplois, cEmp, ajEmp, modEmp, supEmp,
    getAppreciation, saveAppreciation, appreciationsParEleveB,
    tab, setTab, modal, setModal, form, setForm, chg,
    filtreClasse, setFiltreClasse, matieresForClasse,
    rechercheMatricule, setRechercheMatricule,
    ensCompte, setEnsCompte, formC, setFormC,
    parentEleve, setParentEleve,
    importPreview, setImportPreview, importEnCours, setImportEnCours,
    notesVue, setNotesVue, grilleClasse, setGrilleClasse,
    grilleChanges, setGrilleChanges, grilleSaving, setGrilleSaving,
    grilleMode, setGrilleMode, grilleMatiere, setGrilleMatiere, grilleEleve, setGrilleEleve,
    schoolId, schoolInfo, moisAnnee, toast, logAction, envoyerPush,
    periodes, defaultPeriode, periodeSaisie, periodeB, setPeriodeB, grillePeriode, setGrillePeriode,
    noteForms, defaultNoteType, grilleType, setGrilleType,
    canCreate, canEdit, canPhoto, canCreateDiscipline, canEditDiscipline, canCreateParent, voitSalaires, paieDe, moy, classesUniq,
    elevesFiltres, effectifReel, saveClasse, partagerClasse, saveEnseignant, anneesDispo,
  };
}
