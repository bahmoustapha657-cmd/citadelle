import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { SchoolContext } from "../../contexts/SchoolContext";
import { C, getBaremeForSection } from "../../constants";
import { notationParAppreciations } from "../../notation-prescolaire";
import { getPeriodesForSection, periodeRetenue } from "../../period-utils";
import { getActiveNoteForms } from "../../evaluation-forms";
import { imprimerEdtEnseignant, imprimerPaiesEnseignant } from "../../reports";
import { isTitulaireSection } from "../../backend/teacher-scope";
import { presents } from "../../depart-utils";
import { sansNonReinscritsEcartes } from "../../ecartes-non-reinscrits";
import { trierElevesAlpha } from "../../ordre-eleves";
import { getJoursOuvrables } from "../ecole/edt/edt-utils";
import { enrichirNotes } from "../../notes-eleves";
import { msgLectureSeulePortail } from "../app/app-shell-plan";
import i18n from "../../i18n";
import {
  cellulesAjustees,
  construireGrille as construireGrilleHelper,
  enregistrerGrille as enregistrerGrilleAction,
  enregistrerNote as enregistrerNoteAction,
  supprimerNote as supprimerNoteAction,
} from "./notes-actions";
import {
  enregistrerIncident as enregistrerIncidentAction,
  enregistrerAppel as enregistrerAppelAction,
  supprimerIncident as supprimerIncidentAction,
} from "./incidents-actions";
import {
  autresCoursDuJour, compterAppel, heureAppelFait, marquesAvecAnnonces, noterAppelFait, planAppel, situationDuJour,
} from "./appel-logic";
import { cleSeance, heureDe, seanceParDefaut, seanceValide, seancesDuJour, sectionParCours } from "./seances";
import { dateAbsence } from "../../absences-eleves";
import { annoncesDuJour } from "../../absences-annoncees";
import { lireAnnoncesOuGardees } from "../../backend/vie-scolaire-supabase";
import { fetchTeacherPortal } from "./portail-api";
import { usePropositionsEdt } from "../edt-proposition/use-propositions-edt";
import { ecouterMiroir } from "../../backend/realtime-supabase";
import { saveNotesApi } from "./notes-api";
import { draftKey, draftKeyPeriodeProvisoire, loadDraft, saveDraft, clearDraft } from "./notes-draft";
import { moisSaisi, periodeDuJour } from "../../notes-mois";
import { enqueue, queueCount, processQueue } from "./notes-sync-queue";
import {
  formatEmploiHeure,
  buildFormNoteCreation,
  buildFormNoteEdition,
  buildFormIncidentCreation,
  buildFormIncidentEdition,
} from "./portail-forms";

// Tables lues par fetchTeacherPortal (teacher-portal-supabase.js).
const TABLES_PORTAIL = [
  "eleves", "classes", "matieres", "enseignants", "emplois",
  "enseignements", "notes", "absences", "salaires",
];

// Toute la logique du portail enseignant : chargement des données via
// /teacher-portal, état des modales notes/incidents, et les wrappers
// qui injectent le contexte aux actions notes/incidents.
export function usePortailEnseignant({ utilisateur, annee, schoolInfo }) {
  const { moisAnnee, toast, envoyerPush, planInfo } = useContext(SchoolContext);
  // Abonnement expiré (après la grâce) : le portail passe en lecture seule,
  // comme le reste de l'établissement. La base refuse de toute façon ces
  // écritures (ecole-hors-service.sql) : on évite une saisie perdue.
  const lectureSeule = !!planInfo?.planEstExpire;
  const siModifiable = (action) => (...args) => {
    if (lectureSeule) { toast(msgLectureSeulePortail(), "error"); return undefined; }
    return action(...args);
  };
  // Réglages de l'école arrivés (`code` : présent sur toute fiche école, absent
  // des valeurs par défaut). Avant, les périodes sont provisoires : aucune note
  // ne doit s'ouvrir ni partir avec elles.
  const reglagesArrives = !!schoolInfo?.code;
  const siReglagesArrives = (action) => (...args) => {
    if (!reglagesArrives) { toast(i18n.t("teacher.notes.settingsLoading"), "warning"); return undefined; }
    return action(...args);
  };
  // Année des notes lues et saisies : l'année officielle de l'école (celle de
  // l'en-tête), jamais une valeur restée en cache sur l'appareil.
  const anneeNotes = schoolInfo?.anneeScolaire || annee || "";
  const c1 = schoolInfo.couleur1 || C.blue;
  const c2 = schoolInfo.couleur2 || C.green;
  const noteForms = getActiveNoteForms(schoolInfo, utilisateur.section || "secondaire");
  const defaultNoteType = noteForms[0]?.value || "Devoir";
  // Périodicité selon la section enseignée par le prof (primaire = trimestre, secondaire = trimestre ou semestre selon le DG).
  const sectionPeriode = utilisateur.section;
  const periodes = getPeriodesForSection(schoolInfo, sectionPeriode, moisAnnee);

  const [tab, setTab] = useState("dashboard");
  // Période choisie par l'enseignant ; celle qui sert (liste, nouvelle note,
  // grille) est toujours une période de l'école. Sans choix : celle du jour
  // (cf. periodeDuJour), recalculée quand les réglages de l'école arrivent.
  const [periodeChoisie, setPeriodeN] = useState("");
  const periodeN = periodes.includes(periodeChoisie) ? periodeChoisie : periodeDuJour({ periodes, moisAnnee, annee: anneeNotes });
  // Classe de travail de l’onglet Notes (enseignant de plusieurs classes,
  // titulaire compris) : liste, nouvelle note et grille s’y limitent.
  const [classeChoisie, setClasseNotes] = useState("");
  const [chargement, setChargement] = useState(true);
  const [portalData, setPortalData] = useState({
    section: utilisateur.section || "college",
    emplois: [],
    edtClasses: [],
    eleves: [],
    notes: [],
    matieres: [],
    enseignements: [],
    salaires: [],
    incidents: [],
  });
  const [modalNote, setModalNote] = useState(null);
  const [formNote, setFormNote] = useState({});
  const [gridForm, setGridForm] = useState({ classe: "", type: "", periode: "", notes: {}, initiales: {} });
  const [gridProgress, setGridProgress] = useState({ done: 0, total: 0 });
  const [modalIncident, setModalIncident] = useState(null);
  const [formIncident, setFormIncident] = useState({});
  const [enregistrement, setEnregistrement] = useState(false);
  // « Mes élèves » : vue choisie (liste, trombinoscope, appel) et appel en
  // cours. Gardés ici : changer d'onglet ne perd pas un appel commencé.
  const [vueEleves, setVueEleves] = useState("");
  const [appelClasseChoisie, setAppelClasse] = useState("");
  const [appelDate, setAppelDateBrute] = useState(() => dateAbsence());
  const [appelMarques, setAppelMarquesBrutes] = useState({});
  // Motif d'un renvoi, par élève (facultatif) ; repart à zéro avec les coches.
  const [appelMotifs, setAppelMotifs] = useState({});
  const setAppelMarques = (marques) => { setAppelMarquesBrutes(marques); setAppelMotifs({}); };
  const [appelFaitA, setAppelFaitA] = useState("");
  // Absences annoncées par les parents de SES élèves (la RLS borne), lues sur
  // le serveur à part du portail : un réseau lent ne retarde ni l'ouverture
  // ni les relectures. Sans réseau : la dernière liste lue sur l'appareil.
  const [annonces, setAnnonces] = useState([]);
  // D'où vient la liste : "" = le serveur, une heure ISO = l'appareil (lue à
  // cette heure), "aucune" = sans réseau et rien de gardé.
  const [annoncesLu, setAnnoncesLu] = useState("");
  // Appel par cours (secondaire) : cours choisi (clé « 08:00-10:00 ») ou
  // « autre » avec ses heures saisies ; "" = cours proposé d'office.
  const [appelSeanceChoisie, setAppelSeanceChoisie] = useState("");
  const [appelSeanceLibre, setAppelSeanceLibre] = useState(null);

  useEffect(() => {
    let actif = true;
    const lire = () => lireAnnoncesOuGardees({ depuis: dateAbsence({}, new Date(Date.now() - 31 * 86400000)) })
      .then(({ annonces: liste, lu }) => { if (actif) { setAnnonces(liste); setAnnoncesLu(lu); } })
      .catch(() => { if (actif) setAnnoncesLu((avant) => avant || "aucune"); });
    lire();
    const minuterie = setInterval(lire, 5 * 60 * 1000);
    return () => { actif = false; clearInterval(minuterie); };
  }, [utilisateur.uid]);

  const nomEns = utilisateur.enseignantNom || utilisateur.nom || "";
  const matiere = utilisateur.matiere || "";
  // En maternelle et au primaire, le titulaire saisit TOUTES les matières de
  // sa classe : la grille propose un sélecteur de matière (matières renvoyées
  // par le portail) et note sur 10. Au secondaire, le portail renvoie SA
  // matière et celles qui lui sont rattachées (Français → Dictée et
  // Questions, Rédaction) ; s'il y en a plusieurs, le même sélecteur
  // apparaît (cf. choixMatiere dans les modales).
  const isPrimaire = isTitulaireSection(portalData.section || utilisateur.section);
  // Barème de saisie, de validation et d'affichage, tiré de la même section
  // (maternelle et primaire sur 10, secondaire sur 20).
  const maxNote = getBaremeForSection(portalData.section || utilisateur.section);
  // Maternelle notée par appréciations (choix de l'école).
  const parAppreciations = notationParAppreciations(schoolInfo, portalData.section || utilisateur.section);
  const matieresDispo = portalData.matieres || [];
  const matiereParDefaut = matieresDispo[0]?.nom || (isPrimaire ? "" : matiere);
  const emplois = portalData.emplois || [];
  // Titulaire (maternelle, primaire) : il prépare l'emploi du temps de sa
  // classe et l'envoie au directeur (components/edt-proposition).
  const edtClasses = portalData.edtClasses || [];
  const suiviEdt = usePropositionsEdt({ actif: edtClasses.length > 0 });
  const [preparerEdt, setPreparerEdt] = useState(false);
  const ouvrirPreparationEdt = () => { setPreparerEdt(true); setTab("edt"); };
  // Élèves encore inscrits : un élève parti ne figure plus dans « Mes élèves »
  // ni dans les grilles de saisie de notes — pas plus qu'un non réinscrit sans
  // paiement d'une classe écartée par la comptabilité (réglage de l'école).
  // Dans l'ordre de Paramètres → Affichage, comme les listes de l'école :
  // « Mes élèves », l'appel et la saisie de notes en héritent.
  const eleves = useMemo(
    () => trierElevesAlpha(sansNonReinscritsEcartes(presents(portalData.eleves || []), schoolInfo, anneeNotes), schoolInfo?.triEleves),
    [portalData.eleves, schoolInfo, anneeNotes],
  );
  // Nom de l'élève lu sur sa fiche (la table notes n'a que eleve_id), y
  // compris pour les notes fusionnées après un enregistrement. Toutes les
  // fiches du périmètre, partis compris : leurs notes gardent un nom.
  const notes = useMemo(
    () => enrichirNotes(portalData.notes || [], portalData.eleves || []),
    [portalData.notes, portalData.eleves],
  );
  const enseignements = portalData.enseignements || [];
  const salaires = portalData.salaires || [];
  const salairesIndisponibles = Boolean(portalData.salairesIndisponibles);
  const incidents = useMemo(() => portalData.incidents || [], [portalData.incidents]);
  const enseignantId = utilisateur.enseignantId || null;

  // Classes du prof = union de l'emploi du temps ET des classes des élèves
  // renvoyés par le serveur (qui couvre titulaire/enseignements/EDT). Sans
  // cela, un titulaire du primaire (sans EDT) avait mesClasses vide → pas de
  // bouton « Saisie en grille » ni de sélecteur de classe dans la grille.
  const mesClasses = [...new Set([
    ...emplois.map((item) => item.classe),
    ...eleves.map((item) => item.classe),
  ].filter(Boolean))];
  // Toujours UNE classe active (la première par défaut) : la saisie ne
  // propose jamais les élèves de deux classes à la fois.
  const classeNotes = mesClasses.includes(classeChoisie) ? classeChoisie : (mesClasses[0] || "");
  const elevesClasseNotes = eleves.filter((item) => item.classe === classeNotes);
  // Classe d'une note = celle de la fiche de l'élève (partis compris).
  const classeParEleve = useMemo(
    () => new Map((portalData.eleves || []).map((item) => [item._id, item.classe])),
    [portalData.eleves],
  );
  const mesNotes = [...notes].sort((left, right) => Number(right.updatedAt || right.createdAt || 0) - Number(left.updatedAt || left.createdAt || 0));
  const mesEvenements = [...enseignements].sort((left, right) => Number(right.date || 0) - Number(left.date || 0));

  // `silencieux` : relecture déclenchée par la synchro, sans indicateur de
  // chargement ni message d'erreur (l'écran garde ses données en cas d'échec).
  // Seule la lecture la plus récente s'affiche : une plus ancienne qui aboutit
  // après elle n'écrase pas des données plus fraîches.
  const derniereLecture = useRef(0);
  const chargerPortail = async ({ silencieux = false } = {}) => {
    const lecture = ++derniereLecture.current;
    if (!silencieux) setChargement(true);
    try {
      const donnees = await fetchTeacherPortal(utilisateur, { annee: anneeNotes });
      if (lecture === derniereLecture.current) setPortalData(donnees);
      // Mode Supabase : le contexte d'écriture des notes n'existe qu'après ce
      // fetch — la synchro de la file hors-ligne tentée au montage a pu échouer,
      // on la retente maintenant. (Sans effet si la file est vide.)
      synchroniserRef.current?.();
    } catch (error) {
      if (!silencieux) toast(error.message || i18n.t("teacher.notes.loadError"), "error");
    } finally {
      if (!silencieux) setChargement(false);
    }
  };

  // Relu quand l'année officielle arrive ou change (clôture d'année).
  useEffect(() => {
    chargerPortail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anneeNotes]);

  // Mode hors ligne (PowerSync) : le portail lit le miroir local, encore vide
  // juste après la connexion. On le relit dès que la synchro livre les
  // données (puis à chaque saisie arrivée d'un autre poste), au lieu d'attendre
  // un rechargement de la page. Les saisies en cours (grille, modales) vivent
  // dans leur propre état et ne sont pas touchées.
  const rechargerDepuisMiroir = useRef(null);
  rechargerDepuisMiroir.current = () => chargerPortail({ silencieux: true });
  useEffect(() => {
    let minuteur = null;
    const arreter = ecouterMiroir(TABLES_PORTAIL, () => {
      clearTimeout(minuteur);
      minuteur = setTimeout(() => rechargerDepuisMiroir.current?.(), 600);
    });
    return () => { clearTimeout(minuteur); arreter(); };
  }, []);

  const ouvrirCreationNote = siReglagesArrives(() => {
    setFormNote(buildFormNoteCreation({ defaultNoteType, periodeN, matiere: matiereParDefaut }));
    setModalNote("add");
  });

  // Noms des matières disponibles (colonnes du mode multi-matières au primaire).
  const nomsMatieres = matieresDispo.map((m) => m.nom).filter(Boolean);

  // Wrapper : injecte eleves/notes/schoolInfo/utilisateur au helper.
  // ctx = { classe, type, periode, mois, matiere, multiPeriode, multiMatiere }.
  const donneesGrille = (ctx) => ({
    classe: ctx.classe, type: ctx.type, periode: ctx.periode, mois: ctx.mois || "", matiere: ctx.matiere || "",
    periodes, matieres: nomsMatieres, moisAnnee, multiPeriode: !!ctx.multiPeriode, multiMatiere: !!ctx.multiMatiere,
    eleves,
    mesNotes, schoolInfo, utilisateur,
  });

  // Mois de la grille à période figée (oraux et écrits du secondaire) : gardé
  // tant qu'il appartient à la période, sinon le mois en cours s'il en fait
  // partie (notes-mois.js). "" quand la forme ne porte pas de mois.
  const moisGrille = (ctx) => moisSaisi({
    type: ctx.type, section: utilisateur.section || "secondaire", periode: ctx.periode, mois: ctx.mois, moisAnnee,
  });

  // Identité de l'enseignant pour la clé de brouillon local (par appareil).
  const ownerId = utilisateur.enseignantId || utilisateur.login || utilisateur.uid || "";
  const cleBrouillon = (ctx) => draftKey({ ownerId, ...ctx });
  // Brouillon de la même grille, gardé sous la période provisoire (« T1 »).
  const cleProvisoire = (ctx) => draftKeyPeriodeProvisoire({ ownerId, ...ctx, periodes });

  // Préremplit la grille depuis le serveur PUIS superpose l'éventuel brouillon
  // local (la saisie en cours non encore enregistrée gagne sur le prérempli).
  // Renvoie aussi `initiales` = le prérempli SEUL : à l'enregistrement, seules
  // les cellules qui en diffèrent sont envoyées (cf. collectGridNotes).
  // `ajustees` : cellules ajustées par le chef de section, en lecture seule.
  const construireGrilleAvecBrouillon = (ctx) => {
    const base = ctx.classe
      ? construireGrilleHelper(donneesGrille(ctx))
      : {};
    const ajustees = ctx.classe ? cellulesAjustees(donneesGrille(ctx)) : {};
    const brouillon = loadDraft(cleBrouillon(ctx)) || loadDraft(cleProvisoire(ctx));
    return { initiales: base, ajustees, notes: brouillon ? { ...base, ...brouillon.notes } : base };
  };

  const ouvrirGrille = siReglagesArrives(() => {
    const ctx = {
      classe: classeNotes,
      type: defaultNoteType,
      periode: periodeN,
      matiere: matiereParDefaut,
      multiPeriode: false,
      multiMatiere: false,
    };
    ctx.mois = moisGrille(ctx);
    setGridForm({ ...ctx, ...construireGrilleAvecBrouillon(ctx) });
    setGridProgress({ done: 0, total: 0 });
    setModalNote("grid");
  });

  const majGrid = (patch) => {
    setGridForm((current) => {
      const next = { ...current, ...patch };
      next.mois = moisGrille(next);
      // Reconstruit le tableau si classe/type/période/mois/matière/mode change.
      if (patch.classe !== undefined || patch.type !== undefined || patch.periode !== undefined || patch.mois !== undefined
          || patch.matiere !== undefined || patch.multiPeriode !== undefined || patch.multiMatiere !== undefined) {
        const grille = next.classe ? construireGrilleAvecBrouillon(next) : { notes: {}, initiales: {}, ajustees: {} };
        next.notes = grille.notes;
        next.initiales = grille.initiales;
        next.ajustees = grille.ajustees;
      }
      return next;
    });
  };

  // Autosave du brouillon au fil de la frappe (anti-rebond 400 ms). Ne touche
  // au stockage que tant que la grille est ouverte.
  useEffect(() => {
    if (modalNote !== "grid" || !gridForm.classe) return undefined;
    const key = cleBrouillon(gridForm);
    const id = setTimeout(() => saveDraft(key, gridForm.notes), 400);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridForm, modalNote, ownerId]);

  // ── File de synchro hors-ligne (étape B) ───────────────────────────────
  const [pendingSync, setPendingSync] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const synchroniser = async () => {
    if (!ownerId || syncing) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    if (queueCount(ownerId) === 0) return;
    setSyncing(true);
    try {
      const r = await processQueue(ownerId, (notes) => saveNotesApi(notes));
      setPendingSync(queueCount(ownerId));
      if (r.saved > 0) {
        await chargerPortail();
        toast(i18n.t("teacher.notes.synced", { count: r.saved }), "success");
      }
      if (r.failed > 0) {
        toast(i18n.t("teacher.notes.rejected", { count: r.failed }), "warning");
      }
    } finally {
      setSyncing(false);
    }
  };

  // Ref vers la dernière version de synchroniser : l'effet de montage n'a ainsi
  // pas à dépendre de la fonction (recréée à chaque render), ce qui évite une
  // ré-exécution en boucle.
  const synchroniserRef = useRef(synchroniser);
  synchroniserRef.current = synchroniser;

  // Au montage : reflète la file et tente une synchro ; rejoue au retour réseau.
  useEffect(() => {
    setPendingSync(queueCount(ownerId));
    const onOnline = () => synchroniserRef.current();
    if (typeof window !== "undefined") window.addEventListener("online", onOnline);
    synchroniserRef.current();
    return () => {
      if (typeof window !== "undefined") window.removeEventListener("online", onOnline);
    };
  }, [ownerId]);

  // Fusionne les notes renvoyées par le serveur dans l'état local (par _id) :
  // évite un rechargement complet du portail après chaque enregistrement.
  const fusionnerNotes = (nouvelles) => {
    if (!Array.isArray(nouvelles) || nouvelles.length === 0) return;
    setPortalData((cur) => {
      const parId = new Map((cur.notes || []).map((n) => [n._id, n]));
      nouvelles.forEach((n) => { if (n && n._id) parId.set(n._id, n); });
      return { ...cur, notes: [...parId.values()] };
    });
  };

  // La période enregistrée est celle que montre le sélecteur, même si l'école a
  // changé de périodicité pendant que la fenêtre était ouverte.
  const effacerBrouillons = () => {
    clearDraft(cleBrouillon(gridForm));
    const provisoire = cleProvisoire(gridForm);
    if (provisoire) clearDraft(provisoire);
  };
  const enregistrerGrille = siModifiable(siReglagesArrives(() => enregistrerGrilleAction({
    gridForm: { ...gridForm, periode: periodeRetenue(gridForm.periode, periodes) },
    mesNotes, schoolInfo, utilisateur, maxNote, annee: anneeNotes, moisAnnee,
    setEnregistrement, setGridProgress, setModalNote, chargerPortail, toast,
    // Enregistrement complet réussi → le brouillon local n'a plus de raison d'être.
    onSuccess: effacerBrouillons,
    // Hors-ligne → mise en file pour synchro auto ; le brouillon devient inutile
    // (les données sont dans la file persistante).
    onQueued: (notesPayload) => {
      setPendingSync(enqueue(ownerId, notesPayload));
      effacerBrouillons();
    },
    // Mise à jour locale (pas de rechargement) avec les notes renvoyées.
    onSavedNotes: fusionnerNotes,
  })));

  const ouvrirEditionNote = (note) => {
    setFormNote(buildFormNoteEdition(note, { defaultNoteType, periodeN, moisAnnee }));
    setModalNote("edit");
  };

  const enregistrerNote = siModifiable(siReglagesArrives(() => enregistrerNoteAction({
    formNote: { ...formNote, periode: periodeRetenue(formNote.periode, periodes) },
    defaultNoteType, schoolInfo, utilisateur, maxNote, annee: anneeNotes, moisAnnee,
    setEnregistrement, setModalNote, chargerPortail, toast,
  })));
  const supprimerNote = siModifiable((noteId) => supprimerNoteAction(noteId, {
    setEnregistrement, chargerPortail, toast,
  }));

  const ouvrirSignalementEleve = (eleve) => {
    setFormIncident(buildFormIncidentCreation(eleve));
    setModalIncident("add");
  };

  const ouvrirEditionIncident = (inc) => {
    setFormIncident(buildFormIncidentEdition(inc));
    setModalIncident("edit");
  };

  // Relecture discrète après un signalement : l'écran reste en place, la
  // liste ne remonte pas en haut (l'enseignant reprenait sa recherche à zéro
  // après chaque absence signalée).
  const relireSansBouger = () => chargerPortail({ silencieux: true });

  const enregistrerIncident = siModifiable(() => enregistrerIncidentAction({
    formIncident, envoyerPush, setEnregistrement, setModalIncident, chargerPortail: relireSansBouger, toast,
  }));
  const supprimerIncident = siModifiable((incidentId) => supprimerIncidentAction(incidentId, {
    setEnregistrement, chargerPortail: relireSansBouger, toast,
  }));

  // ── Appel de la classe ─────────────────────────────────────────────────
  // Une classe et un jour à la fois ; tout le monde est présent par défaut.
  const appelClasse = mesClasses.includes(appelClasseChoisie) ? appelClasseChoisie : (mesClasses[0] || "");
  const aujourdhui = dateAbsence();
  const elevesAppel = useMemo(
    () => eleves.filter((item) => item.classe === appelClasse), // déjà dans l'ordre de l'école
    [eleves, appelClasse],
  );
  // Au secondaire, l'appel se fait par cours : ceux du professeur dans cette
  // classe ce jour-là (emploi du temps), le cours en cours proposé d'office ;
  // « autre heure » pour un cours absent de l'emploi du temps.
  const parCours = sectionParCours(portalData.section || utilisateur.section);
  const seancesAppel = parCours ? seancesDuJour(emplois, appelClasse, appelDate) : [];
  const maintenant = new Date();
  const heureMaintenant = heureDe(maintenant.getHours() * 60 + maintenant.getMinutes());
  const seanceLibreParDefaut = {
    heureDebut: heureDe(maintenant.getHours() * 60),
    heureFin: heureDe(Math.min(23, maintenant.getHours() + 1) * 60),
  };
  const seanceLibre = appelSeanceLibre || seanceLibreParDefaut;
  const seanceAppel = !parCours ? null
    : appelSeanceChoisie === "autre" || !seancesAppel.length
      ? (seanceValide(seanceLibre) ? { ...seanceLibre, matiere } : null)
      : seancesAppel.find((s) => cleSeance(s) === appelSeanceChoisie)
        || seanceParDefaut(seancesAppel, appelDate === aujourdhui ? heureMaintenant : "");
  const situationAppel = useMemo(
    () => situationDuJour(incidents, appelDate, enseignantId, seanceAppel),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [incidents, appelDate, enseignantId, cleSeance(seanceAppel)],
  );
  const autresCours = useMemo(
    () => autresCoursDuJour(incidents, appelDate, seanceAppel),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [incidents, appelDate, cleSeance(seanceAppel)],
  );
  // Tous les élèves cochés, même d'une autre classe : rien de coché ne reste
  // de côté à l'enregistrement.
  // Élève de la classe annoncé absent par ses parents ce jour-là : coché
  // absent d'office (un appui le remet présent).
  const annoncesAppel = useMemo(() => {
    const ids = new Set(elevesAppel.map((e) => e._id));
    return new Map([...annoncesDuJour(annonces, appelDate)].filter(([id]) => ids.has(id)));
  }, [annonces, appelDate, elevesAppel]);
  const marquesAppel = marquesAvecAnnonces(appelMarques, annoncesAppel, situationAppel);
  const planDeLAppel = planAppel({
    eleves, incidents, date: appelDate, marques: marquesAppel, motifs: appelMotifs, enseignantId, seance: seanceAppel,
  });
  // Un autre jour = un autre appel : les coches du précédent ne s'y reportent pas.
  const setAppelDate = (date) => {
    setAppelDateBrute(!date || date > aujourdhui ? aujourdhui : date);
    setAppelMarques({});
    setAppelSeanceChoisie("");
  };
  // Un autre cours = un autre appel, lui aussi.
  const choisirSeance = (cle) => { setAppelSeanceChoisie(cle); setAppelMarques({}); };
  const changerSeanceLibre = (champ, valeur) => {
    setAppelSeanceLibre((cur) => ({ ...(cur || seanceLibreParDefaut), [champ]: valeur }));
    setAppelMarques({});
  };
  // « Appel fait à 08:12 » : par cours au secondaire.
  const cleFaitAppel = seanceAppel ? `${appelDate}@${cleSeance(seanceAppel)}` : appelDate;
  const marquerAppel = (eleveId, etat) => setAppelMarquesBrutes((cur) => ({ ...cur, [eleveId]: etat }));
  const noterMotifRenvoi = (eleveId, motif) => setAppelMotifs((cur) => ({ ...cur, [eleveId]: motif }));
  useEffect(() => {
    setAppelFaitA(heureAppelFait(ownerId, appelClasse, cleFaitAppel));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appelClasse, cleFaitAppel]);
  const enregistrerAppel = siModifiable(async () => {
    if (parCours && !seanceAppel) {
      toast(i18n.t("teacher.rollCall.courseRequired"), "warning");
      return;
    }
    const fait = await enregistrerAppelAction({
      plan: planDeLAppel, date: appelDate, seance: seanceAppel,
      bilan: compterAppel(elevesAppel, situationAppel, marquesAppel),
      classe: appelClasse, eleves,
      envoyerPush, setEnregistrement, chargerPortail: relireSansBouger, toast,
    });
    if (!fait) return;
    setAppelMarques({});
    const heure = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    noterAppelFait(ownerId, appelClasse, cleFaitAppel, heure);
    setAppelFaitA(heure);
  });
  const ouvrirAppel = () => { setVueEleves("appel"); setTab("eleves"); };

  const notesPeriode = useMemo(
    () => mesNotes.filter((item) => item.periode === periodeN
      && (!classeNotes || (classeParEleve.get(item.eleveId) || item.classe) === classeNotes)),
    [mesNotes, periodeN, classeNotes, classeParEleve],
  );

  // Jours ouvrés de la section de l’enseignant (Paramètres → Identité) ; un
  // jour où il a cours s’ajoute de toute façon à la grille.
  const joursOuvrables = getJoursOuvrables(schoolInfo, portalData.section || utilisateur.section || "secondaire");
  // Documents de classe : au primaire et à la maternelle seulement. Au
  // secondaire, beaucoup de professeurs pour une même classe : seul le bureau du
  // chef de section les tient (module École ; même règle en base pour les
  // équipes de balayage, maitre_de_classe).
  const documentsOuverts = isTitulaireSection(portalData.section || utilisateur.section);
  const imprimerEdt = () => imprimerEdtEnseignant({ emplois, nomEns, matiere, schoolInfo, annee, joursOuvrables });
  const imprimerPaies = () => imprimerPaiesEnseignant({ salaires, nomEns, matiere, schoolInfo, annee });

  return {
    c1, c2, nomEns, matiere, noteForms, defaultNoteType, periodes,
    isPrimaire, matieresDispo, maxNote, parAppreciations,
    tab, setTab, documentsOuverts, periodeN, setPeriodeN, chargement, portalData,
    emplois, joursOuvrables, edtClasses, suiviEdt, preparerEdt, setPreparerEdt, ouvrirPreparationEdt, eleves, salaires, salairesIndisponibles, incidents, enseignantId,
    mesClasses, mesNotes, mesEvenements, notesPeriode,
    classeNotes, setClasseNotes, elevesClasseNotes,
    modalNote, setModalNote, formNote, setFormNote,
    gridForm, setGridForm, gridProgress,
    modalIncident, setModalIncident, formIncident, setFormIncident,
    enregistrement,
    pendingSync, syncing, synchroniser,
    formatEmploiHeure,
    ouvrirCreationNote, ouvrirGrille, majGrid, enregistrerGrille,
    ouvrirEditionNote, enregistrerNote, supprimerNote,
    ouvrirSignalementEleve, ouvrirEditionIncident, enregistrerIncident, supprimerIncident,
    vueEleves, setVueEleves, ouvrirAppel,
    appel: {
      classe: appelClasse, setClasse: setAppelClasse, date: appelDate, setDate: setAppelDate, aujourdhui,
      eleves: elevesAppel, situation: situationAppel, marques: marquesAppel, marquer: marquerAppel,
      motifs: appelMotifs, noterMotif: noterMotifRenvoi, annonces: annoncesAppel, annoncesLu,
      plan: planDeLAppel, enregistrer: enregistrerAppel, faitA: appelFaitA,
      parCours, seances: seancesAppel, seance: seanceAppel, autresCours,
      seanceChoisie: appelSeanceChoisie === "autre" || (parCours && !seancesAppel.length) ? "autre" : cleSeance(seanceAppel),
      choisirSeance, seanceLibre, changerSeanceLibre,
    },
    imprimerEdt, imprimerPaies,
    lectureSeule,
    // Vue d'ouverture de « Mes élèves » (trombinoscope en maternelle).
    section: portalData.section || utilisateur.section || "", anneeNotes,
  };
}
