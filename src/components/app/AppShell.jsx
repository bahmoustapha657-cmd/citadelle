import { Suspense } from "react";
import ToastContainerView from "../ToastContainer";
import { GlobalStyles } from "../../styles";
import { RechercheGlobale } from "./lazy-pages";
import { OverlayFallback, PageFallback } from "./fallbacks";
import { PageErrorBoundary } from "./PageErrorBoundary";
import { InstallBanner } from "./InstallBanner";
import { Sidebar } from "./Sidebar";
import { AppHeader } from "./AppHeader";
import { BandeauPremiereSynchro } from "./BandeauPremiereSynchro";
import { BandeauSynchro } from "./BandeauSynchro";
import { BandeauARegulariser } from "./BandeauARegulariser";
import { BandeauARenvoyer } from "./BandeauARenvoyer";
import { PageRouter } from "./PageRouter";
import { ModuleHorsLignePlaceholder } from "./ModuleHorsLignePlaceholder";
import { AppShellOverlays } from "./app-shell/AppShellOverlays";
import { powerSyncConfigured, moduleDisponibleHorsLigne } from "../../backend/powersync/tables";
import { useMessagerie } from "../messagerie/messagerie-contexte";
import { BandeauAnnonces } from "../messagerie/BandeauAnnonces";
import { BandeauReunions } from "../messagerie/BandeauReunions";
import { MODULE_MESSAGERIE } from "../messagerie/messagerie-logic";
import { estEspaceEnseignant } from "../../espace-enseignant";
import { estEcolePublique } from "../../ecole-publique";
import { PAGE_MES_CLASSES } from "../mes-classes/mes-classes";
import { BandeauCalendrier } from "../calendrier/BandeauCalendrier";
import { BandeauRattachements } from "../rattachement/BandeauRattachements";

// Coquille de l'application après authentification : toasts, recherche globale,
// bannière d'installation, sidebar, en-tête, routeur de pages et modales/dropdowns.
export function AppShell(p) {
  // Mode hors ligne (vague 1) : sans réseau, un module non couvert par le
  // miroir local enchaînerait des requêtes Supabase en échec → on affiche un
  // état « indisponible hors ligne » au lieu de monter le module. Sans effet
  // en ligne ou si PowerSync est désactivé.
  const bloqueHorsLigne = powerSyncConfigured
    && p.estHorsLigne && !moduleDisponibleHorsLigne(p.page);
  // Messagerie interne : entrée de menu ajoutée aux modules du poste pour
  // tout compte de son périmètre (null sinon).
  // Espace d'un enseignant indépendant : il en est le seul compte, la
  // messagerie n'y a personne à joindre.
  const messagerie = useMessagerie();
  const avecMessagerie = !!messagerie && !estEspaceEnseignant(p.schoolInfo);
  // Espace enseignant : « Toutes mes classes » (tous ses établissements) en
  // tête du menu — page hors carte de permissions, comme la messagerie.
  // École publique : pas de comptabilité, le module ne garde que les
  // présences du personnel (src/ecole-publique.js) et en prend le nom.
  const modulesEcole = estEcolePublique(p.schoolInfo)
    ? p.modulesVisibles.map((m) => (m.id === "compta"
      ? { ...m, icon: "🕘", libelle: p.t("accounting.att.title"), desc: p.t("publicSchool.attendanceMenuDesc") } : m))
    : p.modulesVisibles;
  const modulesBase = estEspaceEnseignant(p.schoolInfo)
    ? [{ id: PAGE_MES_CLASSES, icon: "📚", libelle: p.t("shell.myClasses.menu"), desc: p.t("shell.myClasses.menuDesc") }, ...modulesEcole]
    : modulesEcole;
  const modulesMenu = avecMessagerie ? [...modulesBase, MODULE_MESSAGERIE] : modulesBase;
  const pageMessagerie = p.page === MODULE_MESSAGERIE.id;

  return (
    <>
      <GlobalStyles />

      <ToastContainerView toasts={p.toasts} />

      {p.rechercheOuverte && (
        <Suspense fallback={<OverlayFallback />}>
          <RechercheGlobale
            modules={modulesMenu}
            onNaviguer={id => { p.setPage(id); p.setRechercheOuverte(false); }}
            onFermer={() => p.setRechercheOuverte(false)}
          />
        </Suspense>
      )}

      {p.installVisible && <InstallBanner onInstall={p.installerApp} onDismiss={() => p.setInstallVisible(false)} />}

      <div className="lc-app-root" style={{ overflow: "hidden", display: "flex", background: "var(--lc-bg)" }}>
        {/* Overlay mobile */}
        {p.sidebarOuvert && <div onClick={() => p.setSidebarOuvert(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 40 }} />}

        <Sidebar
          schoolInfo={p.schoolInfo} couleur2={p.couleur2} annee={p.annee}
          modulesVisibles={modulesMenu} page={p.page} setPage={p.setPage}
          isMobile={p.isMobile} sidebarOuvert={p.sidebarOuvert} setSidebarOuvert={p.setSidebarOuvert}
          msgsNonLus={p.msgsNonLus} utilisateur={p.utilisateur} utilisateurLabel={p.utilisateurLabel}
          deconnecter={p.deconnecter} estHorsLigne={p.estHorsLigne} t={p.t}
        />

        <main style={{ flex: 1, marginInlineStart: p.isMobile ? 0 : 228, minWidth: 0, display: "flex", flexDirection: "column", height: "100dvh", overflow: "hidden" }}>
          <AppHeader
            isMobile={p.isMobile} setSidebarOuvert={p.setSidebarOuvert}
            modulesVisibles={modulesMenu} page={p.page} readOnly={p.readOnly} abonnementExpire={p.abonnementExpire} t={p.t}
            estHorsLigne={p.estHorsLigne} syncPendantes={p.syncPendantes} etatSynchro={p.etatSynchro} planInfo={p.planInfo}
            utilisateur={p.utilisateur} setUtilisateur={p.setUtilisateur} utilisateurLabel={p.utilisateurLabel} schoolInfo={p.schoolInfo}
            setRechercheOuverte={p.setRechercheOuverte} modeSombre={p.modeSombre} setModeSombre={p.setModeSombre}
            notifOuvert={p.notifOuvert} setNotifOuvert={p.setNotifOuvert}
            notifNonLues={p.notifNonLues} marquerNotifLues={p.marquerNotifLues} notifListe={p.notifListe} nowTs={p.nowTs}
            profilOuvert={p.profilOuvert} setProfilOuvert={p.setProfilOuvert}
            setPage={p.setPage} setAideOuverte={p.setAideOuverte} setCentreAideOuvert={p.setCentreAideOuvert} deconnecter={p.deconnecter}
          />
          <BandeauPremiereSynchro premiereSynchro={p.premiereSynchro} estHorsLigne={p.estHorsLigne} t={p.t} />
          <BandeauSynchro etatSynchro={p.etatSynchro} t={p.t} />
          <BandeauARegulariser t={p.t} />
          <BandeauARenvoyer t={p.t} />
          <BandeauRattachements utilisateur={p.utilisateur} schoolInfo={p.schoolInfo} estHorsLigne={p.estHorsLigne} />
          {!pageMessagerie && <BandeauAnnonces />}
          <BandeauReunions />
          {!pageMessagerie && <BandeauCalendrier />}
          {/* La messagerie gère son propre défilement (liste / fil) : la zone
              de contenu ne défile pas pour elle. */}
          <div style={{ flex: 1, minHeight: 0, overflowY: pageMessagerie ? "hidden" : "auto" }}>
            <PageErrorBoundary key={p.page}>
              {bloqueHorsLigne ? (
                <ModuleHorsLignePlaceholder
                  page={p.page} modulesVisibles={modulesMenu} setPage={p.setPage}
                />
              ) : (
                <Suspense fallback={<PageFallback />}>
                  <PageRouter
                    page={p.page} annee={p.annee} setAnnee={p.setAnnee} verrous={p.verrous}
                    schoolId={p.schoolId} utilisateur={p.utilisateur} readOnly={p.readOnly}
                    permissions={p.permissions} roleEffectif={p.roleEffectif} abonnementExpire={p.abonnementExpire}
                    schoolInfo={p.schoolInfo} paramInitialTab={p.paramInitialTab}
                    setParamInitialTab={p.setParamInitialTab} setPage={p.setPage} deconnecter={p.deconnecter}
                  />
                </Suspense>
              )}
            </PageErrorBoundary>
          </div>
        </main>
      </div>

      <AppShellOverlays p={p} />
    </>
  );
}
