import { useContext, useEffect, useMemo, useState } from "react";
import { annoncerAbsence, annulerAnnonce, lireAnnonces, notifierVieScolaire } from "../../backend/vie-scolaire-supabase";
import { erreurAnnonce, periodeAnnonce } from "../../absences-annoncees";
import { dateAbsence } from "../../absences-eleves";
import { useTranslation } from "react-i18next";
import { getSectionForClasse } from "../../constants";
import { getPeriodesForSection } from "../../period-utils";
import { SchoolContext } from "../../contexts/SchoolContext";
import { msgLectureSeulePortail } from "../app/app-shell-plan";
import { tranchesValides } from "../../paiements-scolarite";
import { sansComptabilite } from "../../ecole-publique";
import { getJoursOuvrablesPourClasse } from "../ecole/edt/edt-utils";
import { fetchParentPortal, envoyerMessageParent } from "./portail-parent-api";
import {
  filtrerNotes,
  filtrerAbsences,
  trierMessages,
  computeTarifInfos,
  computeBlocage,
  resumeFamille,
  sectionDeLEleve,
  emploisDeLEleve,
} from "./portail-parent-derive";

// Logique du portail parent : chargement des données via /parent-portal,
// dérivations par enfant courant (notes/absences/messages/tarifs/blocage),
// vue « famille » (tous les enfants), envoi de message et onglets.
export function usePortailParent({ utilisateur, schoolInfo }) {
  const { t } = useTranslation();
  const { toast, moisAnnee, planInfo } = useContext(SchoolContext);

  const [tab, setTab] = useState("dashboard");
  const [sujet, setSujet] = useState("");
  const [corps, setCorps] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [chargement, setChargement] = useState(true);
  const [portalData, setPortalData] = useState({
    eleves: [],
    notes: [],
    absences: [],
    messages: [],
    tarifs: [],
    annonces: [],
    emplois: [],
  });
  const [eleveActifId, setEleveActifId] = useState(utilisateur.eleveId || "");
  // Absences annoncées à l'école (maladie, absence prévue) : lues sur le
  // serveur, la RLS ne rend que celles de SES enfants.
  const [absencesAnnoncees, setAbsencesAnnoncees] = useState([]);
  const [annonceEnvoi, setAnnonceEnvoi] = useState(false);

  const eleves = portalData.eleves || [];
  const notes = portalData.notes;
  const absences = portalData.absences;
  const messages = portalData.messages;
  const tarifs = portalData.tarifs || [];
  const annonces = portalData.annonces || [];

  const eleve = eleves.find((item) => item._id === eleveActifId) || eleves[0] || {};
  const eleveId = eleve._id || utilisateur.eleveId || null;
  const eleveNom = `${eleve.prenom || ""} ${eleve.nom || ""}`.trim() || utilisateur.eleveNom || "";
  // Périodicité dépend de la section de l'enfant courant (primaire vs secondaire).
  // Détection par motif : fonctionne aussi pour les classes hors listes (3ème Année E…).
  const sectionPeriode = getSectionForClasse(eleve.classe);
  const periodes = getPeriodesForSection(schoolInfo, sectionPeriode, moisAnnee);
  const section = sectionDeLEleve(eleve);

  const mesNotes = useMemo(() => filtrerNotes(notes, eleveId), [notes, eleveId]);
  const mesAbsences = useMemo(() => filtrerAbsences(absences, eleveId), [absences, eleveId]);
  const mesMessages = useMemo(() => trierMessages(messages, eleveId), [messages, eleveId]);
  const mesAnnonces = useMemo(
    () => absencesAnnoncees.filter((a) => a.eleveId === eleveId).sort((a, b) => b.du.localeCompare(a.du) || b.creeLe.localeCompare(a.creeLe)),
    [absencesAnnoncees, eleveId],
  );
  const mesEmplois = useMemo(
    () => emploisDeLEleve(portalData.emplois, { classe: eleve.classe, section: eleve.section }),
    [portalData.emplois, eleve.classe, eleve.section],
  );
  // Jours ouvrés de la section de l’enfant (primaire souvent sans samedi).
  const joursOuvrables = getJoursOuvrablesPourClasse(schoolInfo, eleve.classe);
  const nonLus = mesMessages.filter((item) => item.expediteur === "ecole" && !item.lu).length;

  const { montantMensuel, estReinscription, montantInscription } = computeTarifInfos(tarifs, eleve);
  // Tranches de paiement de l'école : l'onglet Paiements y regroupe les mois.
  const tranches = tranchesValides(schoolInfo?.tranchesPaiement, moisAnnee);
  const matieres = [...new Set(mesNotes.map((item) => item.matiere).filter(Boolean))];

  const { moisImpayes, accesBloqueParPaiement } = computeBlocage(schoolInfo, eleve, moisAnnee, schoolInfo?.anneeScolaire);

  // Tous les enfants du compte, toutes sections confondues : total à payer
  // pour la famille (Aperçu, Paiements).
  const famille = useMemo(() => resumeFamille({
    eleves: portalData.eleves || [],
    absences: portalData.absences || [],
    messages: portalData.messages || [],
    tarifs: portalData.tarifs || [],
    moisAnnee,
    annee: schoolInfo?.anneeScolaire,
    schoolInfo,
  }), [portalData, moisAnnee, schoolInfo]);
  // Depuis la vue famille : passer à un enfant, et à l'un de ses onglets.
  const voirEnfant = (id, onglet) => {
    setEleveActifId(id);
    if (onglet) setTab(onglet);
  };

  const chargerPortail = async () => {
    setChargement(true);
    try {
      const data = await fetchParentPortal({ annee: schoolInfo?.anneeScolaire || "" });
      setPortalData(data);
      setEleveActifId((current) => current || utilisateur.eleveId || data.eleves?.[0]?._id || "");
    } catch (error) {
      toast(error.message || t("parent.err.load"), "error");
    } finally {
      setChargement(false);
    }
  };

  // Relu quand l'année officielle de l'école arrive ou change (clôture).
  useEffect(() => {
    chargerPortail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolInfo?.anneeScolaire]);

  const lireMesAnnonces = () => lireAnnonces({ depuis: dateAbsence({}, new Date(Date.now() - 60 * 86400000)) })
    .then(setAbsencesAnnoncees)
    .catch(() => {});
  useEffect(() => { lireMesAnnonces(); }, []);

  // Le parent annonce une absence de l'enfant affiché : la Direction, le chef
  // de section et ses professeurs sont prévenus. Renvoie true si c'est fait.
  const annoncerAbsenceEleve = async ({ du, au, motif, precision = "" }) => {
    if (planInfo?.planEstExpire) {
      toast(msgLectureSeulePortail(), "error");
      return false;
    }
    if (!eleveId) {
      toast(t("parent.err.noStudent"), "warning");
      return false;
    }
    const erreur = erreurAnnonce({ du, au: au || du, motif }, dateAbsence());
    if (erreur) {
      toast(t(`vieScolaire.erreurs.${erreur}`), "warning");
      return false;
    }
    setAnnonceEnvoi(true);
    try {
      await annoncerAbsence({ eleveId, du, au: au || du, motif, precision: precision.trim() });
      const name = eleveNom || t("teacher.incident.yourChild");
      notifierVieScolaire(eleveId, {
        enseignants: true,
        titre: `📩 ${t("vieScolaire.pushAnnonceTitre", { name, classe: eleve.classe || "" })}`,
        corps: t("vieScolaire.pushAnnonceCorps", {
          motif: t(`vieScolaire.motifs.${motif}`), periode: periodeAnnonce(t, { du, au: au || du }),
          precision: precision.trim() ? ` — ${precision.trim()}` : "",
        }),
      });
      toast(t("vieScolaire.annonceEnvoyee"), "success");
      await lireMesAnnonces();
      return true;
    } catch (error) {
      toast(error.message || t("vieScolaire.erreurs.envoi"), "error");
      return false;
    } finally {
      setAnnonceEnvoi(false);
    }
  };

  const annulerAnnonceEleve = async (id) => {
    if (!window.confirm(t("vieScolaire.annulerConfirm"))) return;
    try {
      await annulerAnnonce(id);
      await lireMesAnnonces();
    } catch (error) {
      toast(error.message || t("vieScolaire.erreurs.envoi"), "error");
    }
  };

  const envoyer = async () => {
    // Abonnement de l'école expiré : les parents gardent la consultation,
    // pas l'écriture (refusée aussi par la base, ecole-hors-service.sql).
    if (planInfo?.planEstExpire) {
      toast(msgLectureSeulePortail(), "error");
      return;
    }
    if (!sujet.trim() || !corps.trim()) {
      toast(t("parent.err.subjectBody"), "warning");
      return;
    }
    if (!eleveId) {
      toast(t("parent.err.noStudent"), "warning");
      return;
    }

    setEnvoi(true);
    try {
      await envoyerMessageParent({ eleveId, sujet: sujet.trim(), corps: corps.trim() });
      setSujet("");
      setCorps("");
      await chargerPortail();
    } catch (error) {
      toast(error.message || t("parent.err.send"), "error");
    } finally {
      setEnvoi(false);
    }
  };

  // École publique : la scolarité est gratuite, pas d'onglet Mensualités ni
  // de « reste à payer » (src/ecole-publique.js).
  const sansArgent = sansComptabilite(schoolInfo);
  const tabs = [
    { id: "dashboard", label: t("parent.tabs.overview") },
    { id: "notes", label: t("parent.tabs.grades"), bloque: accesBloqueParPaiement },
    { id: "edt", label: t("parent.tabs.schedule") },
    { id: "absences", label: t("parent.tabs.absences") },
    { id: "bulletins", label: t("parent.tabs.bulletin"), bloque: accesBloqueParPaiement },
    ...(sansArgent ? [] : [{ id: "paiements", label: t("parent.tabs.fees") }]),
    { id: "messages", label: `${t("parent.tabs.messages")}${nonLus > 0 ? ` (${nonLus})` : ""}`, labelBase: t("parent.tabs.messages") },
  ];

  return {
    tab, setTab,
    sujet, setSujet,
    corps, setCorps,
    envoi,
    chargement,
    eleves,
    annonces,
    eleve,
    eleveId,
    eleveNom,
    eleveActifId, setEleveActifId,
    periodes,
    section,
    mesNotes,
    mesAbsences,
    mesAnnonces, annonceEnvoi, annoncerAbsenceEleve, annulerAnnonceEleve,
    mesMessages,
    mesEmplois,
    joursOuvrables,
    nonLus,
    montantMensuel,
    tarifs,
    tranches,
    estReinscription,
    montantInscription,
    matieres,
    moisImpayes,
    accesBloqueParPaiement,
    moisAnnee,
    famille,
    sansArgent,
    voirEnfant,
    envoyer,
    chargerPortail,
    tabs,
  };
}
