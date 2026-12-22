import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { SchoolContext, SCHOOL_INFO_DEFAUT } from "./contexts/SchoolContext";
import { calcMoisAnnee, calcMoisSalaire, getModulesForRole, isModuleOuvertPourEcole } from "./constants";
import { ROLES_HORS_POSTES, getSessionPermissions, readableModules } from "../shared/postes-config.js";
import { usePwaState } from "./hooks/use-pwa-state";
import { usePowerSyncStatus } from "./hooks/use-powersync-status";
import { useSchoolData } from "./hooks/use-school-data";
import { useKeyboardShortcuts } from "./hooks/use-keyboard-shortcuts";
import { useAuthSession } from "./hooks/use-auth-session";
import { usePhotosHorsLigne } from "./hooks/use-photos-hors-ligne";
import { useRecovery } from "./hooks/use-recovery";
import { useAppUiState } from "./components/app/use-app-ui-state";
import { useAppShell } from "./components/app/use-app-shell";
import { computeAppPermissions } from "./components/app/compute-permissions";
import { AuthGate } from "./components/app/AuthGate";
import { AppShell } from "./components/app/AppShell";
import { ResetPasswordScreen } from "./components/connexion/ResetPasswordScreen";
import { definirSignataireSession } from "./reports/signataire-session";
import { definirCalendrierNotes } from "./note-utils";
import { MessagerieProvider } from "./components/messagerie/MessagerieContext";
import { MODULE_MESSAGERIE, messagerieOuverteA } from "./components/messagerie/messagerie-logic";
import { EspacesUtilisateur } from "./components/app/EspacesUtilisateur";
import { InvitationInstallationIphone } from "./components/installation-iphone/InvitationInstallationIphone";
import { estEspaceEnseignant, premierModuleEspaceEnseignant } from "./espace-enseignant";
import { PAGE_MES_CLASSES } from "./components/mes-classes/mes-classes";
import { prendreDestination } from "./components/app/destination-espace";
import { reglagesComptableOuverts } from "./components/parametres/reglages-comptable";
import { estAgentEtat, sansEcole } from "./session-etat";

export default function App() {
  const { t } = useTranslation();

  // Retour d'un lien « mot de passe oublié » : prime sur tout le reste.
  const { recovery, terminerRecovery } = useRecovery();
  const {
    page, setPage, paramInitialTab, setParamInitialTab,
    rechercheOuverte, setRechercheOuverte, notifOuvert, setNotifOuvert,
    profilOuvert, setProfilOuvert, aideOuverte, setAideOuverte,
    centreAideOuvert, setCentreAideOuvert,
    schoolId, setSchoolId, onboardingOuvert, setOnboardingOuvert,
    sidebarOuvert, setSidebarOuvert,
  } = useAppUiState();

  // Shell PWA : nowTs, online/offline, install prompt, isMobile, mode sombre.
  const {
    nowTs, estHorsLigne, installVisible, setInstallVisible, installerApp,
    isMobile, modeSombre, setModeSombre,
  } = usePwaState();

  // Nb de changements locaux (notes/absences saisies hors ligne) en attente
  // de synchronisation — no-op hors mode Supabase/PowerSync.
  const { syncPendantes, premiereSynchro, etatSynchro } = usePowerSyncStatus();

  // Session Supabase → utilisateur courant.
  // Appelé avant useSchoolData qui dépend d'utilisateur (visibilité des
  // listeners back-office vs portails enseignant/parent).
  const { utilisateur, setUtilisateur } = useAuthSession({ setSchoolId, setPage });

  // Photos d'élèves prises hors ligne : envoi au retour du réseau ; photos et
  // logo gardés sur l'appareil pour l'affichage hors ligne.
  usePhotosHorsLigne(utilisateur);

  // Listeners Firestore liés à l'école courante (schoolInfo, verrous,
  // legal profile, badges messages/élèves/notifs).
  const {
    schoolInfoState, setSchoolInfo, verrous,
    msgsNonLus, totalElevesActifs, notifListe, notifNonLues, marquerNotifLues,
  } = useSchoolData({ schoolId, utilisateur });

  const schoolInfo = sansEcole(schoolId) ? SCHOOL_INFO_DEFAUT : schoolInfoState;
  const moisAnnee = calcMoisAnnee(schoolInfo.moisDebut || "Octobre");
  // Calendrier des notes : le mois tiré de la date de saisie d'une ancienne
  // note (sans mois) doit tomber dans sa période — cf. moisDeNote. Réglé dès
  // le rendu, avant que les modules enfants ne calculent leurs moyennes.
  definirCalendrierNotes(schoolInfo.moisDebut);
  const moisSalaire = calcMoisSalaire(schoolInfo.moisDebut || "Octobre");

  // Logique transverse : toasts, journal, push, plan, année, connexion.
  const {
    toasts, toast, logAction, annee, setAnnee, planInfo, envoyerPush, connecter, deconnecter,
  } = useAppShell({
    schoolId, setSchoolId, schoolInfo, schoolInfoState,
    utilisateur, setUtilisateur, setPage, nowTs, totalElevesActifs, t,
  });

  // `auteur` : nom de la personne connectée. Le journal des actions le laissait
  // vide (152 entrées anonymes sur 203 à La Citadelle, dont 53 suppressions
  // d'élèves et de classes) — on ne pouvait pas savoir qui avait supprimé quoi.
  // `compteId` : son compte (comptes.id), gardé sur les fiches élèves qu'il crée.
  // `etatSynchro` : le Bilan prévient quand ses chiffres ne sont pas à jour.
  const schoolContextValue = { schoolId, setSchoolId, schoolInfo, setSchoolInfo, moisAnnee, moisSalaire, toast, logAction, envoyerPush, planInfo, auteur: utilisateur?.nom || "", compteId: utilisateur?.compteDocId || null, etatSynchro };

  // Signataire des documents imprimés pendant la session : poste du compte
  // connecté et nom qu'il imprime. Sur un poste à plusieurs comptes (deux
  // comptables), chacun signe ainsi à son nom — voir reports/signataire-session.
  // Le cachet et la signature personnels sont chargés une fois dès la
  // connexion : le service worker les garde alors pour imprimer hors ligne.
  useEffect(() => {
    definirSignataireSession(utilisateur
      ? { cle: utilisateur.posteCle || utilisateur.role, nom: utilisateur.nomSignature, cachet: utilisateur.cachetUrl,
          taille: utilisateur.cachetTaille, decalage: utilisateur.cachetDecalage, signature: utilisateur.signatureUrl,
          signatureTaille: utilisateur.signatureTaille, signatureDecalage: utilisateur.signatureDecalage }
      : null);
    for (const url of [utilisateur?.cachetUrl, utilisateur?.signatureUrl]) {
      if (!url) continue;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = url;
    }
  }, [utilisateur]);

  // Ctrl+K / ? / Escape — voir use-keyboard-shortcuts pour le détail.
  useKeyboardShortcuts({
    utilisateur, setRechercheOuverte, setAideOuverte, setNotifOuvert, setProfilOuvert,
  });

  // Garde-fou : si la page courante n'est pas un module du compte, on rabat
  // sur son premier module. En mode Supabase (postes flexibles), la référence
  // est la carte de permissions du poste — MÊME source que la sidebar
  // (compute-permissions). getModulesForRole (rôle enum) sous-évaluait les
  // modules des comptes à poste (role_settings vide ⇒ seuls les modules
  // requis) et éjectait la direction des pages académiques. Un module de
  // section que l'école n'a pas (Secondaire sans collège ni lycée) est écarté
  // comme dans la sidebar.
  useEffect(() => {
    // Un agent de l'État n'a qu'un écran, hors des modules (AuthGate).
    if (!utilisateur || estAgentEtat(utilisateur)) return;
    // La messagerie n'est pas un module de poste : ouverte à tout compte du
    // périmètre (personnel), hors carte de permissions.
    if (page === MODULE_MESSAGERIE.id && messagerieOuverteA(utilisateur)) return;
    // Le comptable a SON écran de réglages (monnaie, numéro sur les reçus),
    // hors carte de permissions — cf. reglages-comptable.js.
    if (reglagesComptableOuverts(page, utilisateur)) return;
    const modulesCourants = (!ROLES_HORS_POSTES.includes(utilisateur.role)
      ? readableModules(getSessionPermissions(utilisateur, schoolInfo))
      : getModulesForRole(utilisateur.role, schoolInfo))
      .filter((moduleId) => isModuleOuvertPourEcole(moduleId, schoolInfo));
    if (estEspaceEnseignant(schoolInfo)) {
      // Classe d'un autre établissement ouverte depuis « Toutes mes classes » :
      // après le changement d'espace, droit au module de cette classe.
      const destination = prendreDestination(modulesCourants);
      if (destination) { if (destination !== page) setPage(destination); return; }
      // « Toutes mes classes » : page de l'espace enseignant, hors carte de permissions.
      if (page === PAGE_MES_CLASSES) return;
    }
    // Espace enseignant : on arrive sur sa classe, pas sur les paramètres.
    const fallbackPage = estEspaceEnseignant(schoolInfo)
      ? premierModuleEspaceEnseignant(modulesCourants)
      : (modulesCourants[0] || null);
    if (fallbackPage && !modulesCourants.includes(page)) {
      setPage(fallbackPage);
    }
  }, [page, schoolInfo, utilisateur, setPage]);

  // Récupération de mot de passe : écran dédié avant tout le reste. En
  // sortant, formulaire de connexion direct, code école pré-rempli
  // (useConnexion le lit dans LC_schoolId).
  if (recovery) {
    return (
      <ResetPasswordScreen
        retour={recovery}
        onTermine={(compte) => {
          if (compte?.schoolId) localStorage.setItem("LC_schoolId", compte.schoolId);
          setPage("connexion");
          terminerRecovery();
        }}
      />
    );
  }

  // Écrans avant le shell : landing/démo, portail public, connexion,
  // changement de mot de passe, portails enseignant/parent.
  const ecranAuth = AuthGate({
    utilisateur, page, schoolInfo, schoolId, schoolContextValue,
    annee, connecter, deconnecter, setPage, setUtilisateur, premiereSynchro, etatSynchro, estHorsLigne, toasts,
  });
  // Bouton « Espace » des comptes reliés (enseignant + parent + personnel).
  // iPhone : installer EduGest sur l'écran d'accueil pour recevoir les appels.
  // Un agent de l'État n'a ni espaces reliés, ni appels.
  const espaces = estAgentEtat(utilisateur) ? null : <><EspacesUtilisateur utilisateur={utilisateur} schoolInfo={schoolInfo} />{utilisateur && <InvitationInstallationIphone />}</>;
  if (ecranAuth) return <>{ecranAuth}{espaces}</>;

  const { modulesVisibles, permissions, roleEffectif, estAdmin, readOnly, abonnementExpire, couleur2, utilisateurLabel } =
    computeAppPermissions({ utilisateur, schoolInfo, page, planInfo });

  return (
    <SchoolContext.Provider value={schoolContextValue}>
      <MessagerieProvider utilisateur={utilisateur} schoolCode={schoolId} onOuvrir={() => setPage(MODULE_MESSAGERIE.id)}>
      <AppShell
        toasts={toasts}
        rechercheOuverte={rechercheOuverte} setRechercheOuverte={setRechercheOuverte}
        modulesVisibles={modulesVisibles}
        installVisible={installVisible} setInstallVisible={setInstallVisible} installerApp={installerApp}
        sidebarOuvert={sidebarOuvert} setSidebarOuvert={setSidebarOuvert}
        schoolInfo={schoolInfo} couleur2={couleur2} annee={annee} setAnnee={setAnnee}
        page={page} setPage={setPage} isMobile={isMobile}
        msgsNonLus={msgsNonLus} utilisateur={utilisateur} setUtilisateur={setUtilisateur} utilisateurLabel={utilisateurLabel}
        deconnecter={deconnecter} estHorsLigne={estHorsLigne} syncPendantes={syncPendantes} premiereSynchro={premiereSynchro} etatSynchro={etatSynchro} t={t}
        readOnly={readOnly} permissions={permissions} roleEffectif={roleEffectif} abonnementExpire={abonnementExpire} planInfo={planInfo} modeSombre={modeSombre} setModeSombre={setModeSombre}
        notifOuvert={notifOuvert} setNotifOuvert={setNotifOuvert}
        notifNonLues={notifNonLues} marquerNotifLues={marquerNotifLues} notifListe={notifListe} nowTs={nowTs}
        profilOuvert={profilOuvert} setProfilOuvert={setProfilOuvert}
        setAideOuverte={setAideOuverte} aideOuverte={aideOuverte}
        centreAideOuvert={centreAideOuvert} setCentreAideOuvert={setCentreAideOuvert}
        verrous={verrous} schoolId={schoolId}
        paramInitialTab={paramInitialTab} setParamInitialTab={setParamInitialTab}
        estAdmin={estAdmin} onboardingOuvert={onboardingOuvert} setOnboardingOuvert={setOnboardingOuvert}
      />
      </MessagerieProvider>
      {espaces}
    </SchoolContext.Provider>
  );
}
