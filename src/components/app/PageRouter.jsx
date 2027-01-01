// ══════════════════════════════════════════════════════════════
//  Routeur de modules (mappe page → composant lazy)
// ══════════════════════════════════════════════════════════════
import { C, getRoleLabelForSchool } from "../../constants";
import {
  AdminPanel, Calendrier, Comptabilite, Fondation, GestionExamens,
  HistoriqueActions, MesClasses, MessageriePage, MessagesParents, ParametresEcole, Primaire, Secondaire,
  Statistiques, SuperAdminPanel, TableauDeBord,
} from "./lazy-pages";
import { PAGE_MES_CLASSES } from "../mes-classes/mes-classes";
import { estEspaceEnseignant } from "../../espace-enseignant";

export function PageRouter({
  page, annee, setAnnee, verrous, schoolId, utilisateur, readOnly,
  permissions, roleEffectif, abonnementExpire,
  schoolInfo, paramInitialTab, setParamInitialTab, setPage, deconnecter,
}) {
  // Clé de comportement métier : clé du poste (postes système = mêmes clés
  // que les rôles historiques), sinon rôle enum (legacy / Firebase).
  const userRole = roleEffectif || utilisateur.role;
  return (
    <>
      {page==="superadmin_panel" && <SuperAdminPanel/>}
      {page==="accueil"         && <TableauDeBord annee={annee} userRole={userRole} onOpenLegalSettings={()=>{setParamInitialTab("officiel");setPage("parametres");}} onOpenDispenses={()=>setPage("compta")} onOpenDepartsSignales={()=>setPage("compta")}/>}
      {page==="historique"      && <HistoriqueActions/>}
      {page==="statistiques"    && <Statistiques annee={annee}/>}
      {page==="parametres"      && <ParametresEcole utilisateurRole={userRole} onSchoolClosed={deconnecter} initialTab={paramInitialTab} onTabConsumed={()=>setParamInitialTab(null)}/>}
      {page==="admin_panel" && <AdminPanel annee={annee} setAnnee={setAnnee} verrous={verrous} schoolId={schoolId} userRole={userRole}/>}
      {page==="fondation"   && <Fondation readOnly={readOnly} annee={annee} userRole={userRole}/>}
      {/* `auteur` : nom de la personne connectée — signe les écritures du
          journal des paiements (« qui a encaissé »), et non son poste. */}
      {page==="compta"      && <Comptabilite readOnly={readOnly} annee={annee} userRole={userRole} permissions={permissions} verrouOuvert={!!verrous.comptable} auteur={utilisateur?.nom || ""}/>}
      {/* Dir. Primaire = préscolaire + primaire en sous-onglets (comme
          Secondaire = collège + lycée). */}
      {page==="primaire"    && <Primaire userRole={userRole} permissions={permissions} annee={annee} readOnly={readOnly} verrouOuvert={!!verrous.primaire}/>}
      {page==="secondaire"  && <Secondaire userRole={userRole} permissions={permissions} annee={annee} readOnly={readOnly} verrouOuvert={!!verrous.secondaire} collegeLabel={getRoleLabelForSchool("college", schoolInfo)}/>}
      {page==="calendrier"  && <Calendrier annee={annee} readOnly={readOnly} abonnementExpire={abonnementExpire}/>}
      {page==="examens"     && <GestionExamens/>}
      {page==="messages"    && <MessagesParents readOnly={readOnly}/>}
      {/* Messagerie interne : occupe toute la hauteur de la zone de contenu. */}
      {page==="messagerie"  && <MessageriePage utilisateur={utilisateur}/>}
      {/* Espace d'un enseignant indépendant : ses classes de tous ses établissements. */}
      {page===PAGE_MES_CLASSES && estEspaceEnseignant(schoolInfo) && <MesClasses setPage={setPage}/>}
    </>
  );
}
