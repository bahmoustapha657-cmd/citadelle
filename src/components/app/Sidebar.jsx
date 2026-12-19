// ══════════════════════════════════════════════════════════════
//  Barre latérale de navigation (shell principal)
// ══════════════════════════════════════════════════════════════
import { useState } from "react";
import { createPortal } from "react-dom";
import Logo from "../../Logo";
import { C, getAnnee } from "../../constants";
import { lienMesFiches } from "../../backend/pedagogue-supabase";
import { useMessagerie } from "../messagerie/messagerie-contexte";
import { moduleLabel, moduleDesc } from "./module-i18n";
import { VERSION_APP } from "../../version-app";
import { PLATEFORMES_DGECS, lienDgecsOuvert } from "../../dgecs";
import { powerSyncConfigured } from "../../backend/powersync/tables";
import { CetAppareilModale } from "../appareils/CetAppareil";

// Comptes qui configurent Pédagogue et y lisent les fiches partagées par leurs
// enseignants (rôles de pedagogue-ticket). Un enseignant passe par son portail.
const ROLES_FICHES_ECOLE = ["admin", "primaire", "college"];

function LienFichesEcole({ uid, t }) {
  const [ouverture, setOuverture] = useState(false);
  const [erreur, setErreur] = useState("");

  // Même onglet : une fenêtre ouverte depuis ici serait coupée par notre COOP.
  const ouvrir = async () => {
    setOuverture(true);
    setErreur("");
    try {
      window.location.assign(await lienMesFiches(uid));
    } catch (e) {
      setErreur(e.message);
    } finally {
      setOuverture(false);
    }
  };

  return (
    <div style={{padding:"0 8px 8px"}}>
      <button onClick={ouvrir} disabled={ouverture} style={{display:"flex",alignItems:"center",gap:9,padding:"9px 11px",borderRadius:8,border:"1px solid rgba(255,255,255,0.12)",cursor:"pointer",textAlign:"start",width:"100%",background:"transparent",opacity:ouverture?0.6:1}}>
        <span style={{fontSize:15}}>📚</span>
        <span style={{flex:1,minWidth:0,fontSize:12,fontWeight:800,color:"rgba(255,255,255,0.82)"}}>{t("auth.schoolLessonPlans")}</span>
        <span aria-hidden="true" style={{color:"rgba(255,255,255,0.5)"}}>↗</span>
      </button>
      {erreur&&<p role="alert" style={{margin:"6px 0 0",fontSize:10,fontWeight:600,color:"#fecaca"}}>{erreur}</p>}
    </div>
  );
}

// Accès direct aux plateformes du ministère (PLATEFORMES_DGECS), chacune dans
// un nouvel onglet : on s'y connecte avec les identifiants DGECS de l'école.
// Repliées sous une ligne (quatre liens toujours ouverts serraient la liste
// des modules sur un petit écran) ; l'appareil se souvient de l'état choisi.
const CLE_LIENS_DGECS = "LC_liensDgecsOuverts";

function LiensDgecs({ t }) {
  const titre = t("dgecs.platforms.title");
  const [ouvert, setOuvert] = useState(() => {
    try { return localStorage.getItem(CLE_LIENS_DGECS) === "1"; } catch { return false; }
  });
  const basculer = () => {
    const suivant = !ouvert;
    setOuvert(suivant);
    try { localStorage.setItem(CLE_LIENS_DGECS, suivant ? "1" : "0"); } catch { /* stockage indisponible : l'état vaut le temps de la page */ }
  };
  return (
    <div style={{padding:"0 8px 8px"}}>
      <div role="group" aria-label={titre} style={{borderRadius:8,border:"1px solid rgba(255,255,255,0.12)"}}>
        <button type="button" onClick={basculer} aria-expanded={ouvert}
          style={{display:"flex",alignItems:"center",gap:9,padding:"9px 11px",border:"none",background:"transparent",cursor:"pointer",textAlign:"start",width:"100%"}}>
          <span style={{fontSize:15}}>🇬🇳</span>
          <span style={{flex:1,minWidth:0,fontSize:12,fontWeight:800,color:"rgba(255,255,255,0.82)"}}>{titre}</span>
          <span aria-hidden="true" style={{fontSize:10,color:"rgba(255,255,255,0.5)"}}>{ouvert ? "▴" : "▾"}</span>
        </button>
        {ouvert && (
          <div style={{padding:"0 4px 4px"}}>
            {PLATEFORMES_DGECS.map((p) => (
              <a key={p.id} href={p.url} target="_blank" rel="noopener noreferrer" title={t(`dgecs.platforms.${p.id}Hint`)}
                style={{display:"flex",alignItems:"center",gap:8,padding:"5px 7px",paddingInlineStart:31,borderRadius:6,textDecoration:"none",textAlign:"start",fontSize:11.5,fontWeight:700,color:"rgba(255,255,255,0.82)"}}>
                <span style={{flex:1,minWidth:0}}>{t(`dgecs.platforms.${p.id}`)}</span>
                <span aria-hidden="true" style={{color:"rgba(255,255,255,0.5)"}}>↗</span>
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function Sidebar({
  schoolInfo, couleur2, annee, modulesVisibles, page, setPage,
  isMobile, sidebarOuvert, setSidebarOuvert, msgsNonLus,
  utilisateur, utilisateurLabel, deconnecter, estHorsLigne, t,
}) {
  const messagerie = useMessagerie();
  // « 📶 Cet appareil » : le test hors ligne de l'appareil (personnel et
  // enseignants ; les parents n'ont pas de hors ligne).
  const [cetAppareil, setCetAppareil] = useState(false);
  const testAppareil = powerSyncConfigured && utilisateur.role !== "parent";
  // Repli sur téléphone par le bord de départ (gauche, ou droite en arabe) :
  // un translateX(-100%) laissait le menu fermé à moitié visible en RTL.
  return (
    <aside style={{position:"fixed",top:0,bottom:0,insetInlineStart:isMobile&&!sidebarOuvert?-228:0,width:228,zIndex:50,background:schoolInfo.couleur1||C.sidebar,display:"flex",flexDirection:"column",
      transition:"inset-inline-start 0.25s ease"}}>
      <div style={{padding:"18px 16px 14px",borderBottom:"1px solid rgba(255,255,255,0.1)",textAlign:"center"}}>
        <Logo width={140} height={46} variant="light"/>
        <div style={{marginTop:10,paddingTop:8,borderTop:"1px solid rgba(255,255,255,0.08)"}}>
          {schoolInfo.logo
            ? <img crossOrigin="anonymous" src={schoolInfo.logo} alt="" style={{width:32,height:32,objectFit:"contain",borderRadius:6,marginBottom:4,display:"block",margin:"0 auto 4px"}}/>
            : null}
          <p style={{margin:0,fontSize:12,fontWeight:800,color:couleur2}}>{schoolInfo.nom}</p>
          {/* i18n-ignore : ville par défaut (nom propre) */}
          <p style={{margin:"2px 0 0",fontSize:9,color:"rgba(255,255,255,0.3)"}}>{schoolInfo.ville||"Kindia"} · {annee||getAnnee()}</p>
        </div>
      </div>
      <nav style={{flex:1,padding:"10px 8px",display:"flex",flexDirection:"column",gap:3,overflowY:"auto",minHeight:0}}>
        {modulesVisibles.map(m=>{
          const actif=page===m.id;
          const badge=m.id==="messages"?msgsNonLus:m.id==="messagerie"?(messagerie?.nonLus||0):0;
          return <button key={m.id} onClick={()=>{setPage(m.id);if(isMobile)setSidebarOuvert(false);}} style={{
            display:"flex",alignItems:"center",gap:9,padding:"9px 11px",borderRadius:8,border:"none",cursor:"pointer",textAlign:"start",width:"100%",
            background:actif?`${C.green}22`:"transparent",transition:"background .15s"}}>
            <span style={{fontSize:15}}>{m.icon}</span>
            <div style={{flex:1,minWidth:0}}>
              <p style={{margin:0,fontSize:12,fontWeight:800,color:actif?C.green:"rgba(255,255,255,0.82)"}}>{moduleLabel(m,t)}</p>
              <p style={{margin:0,fontSize:9,color:"rgba(255,255,255,0.35)"}}>{moduleDesc(m,t)}</p>
            </div>
            {badge>0&&(
              <span style={{background:"#ef4444",color:"#fff",borderRadius:"50%",minWidth:18,height:18,display:"flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:900,padding:"0 4px",flexShrink:0}}>
                {badge>99?"99+":badge}
              </span>
            )}
            {actif&&badge===0&&<div style={{marginInlineStart:"auto",width:5,height:5,borderRadius:"50%",background:C.green,flexShrink:0}}/>}
          </button>;
        })}
      </nav>
      {ROLES_FICHES_ECOLE.includes(utilisateur.role) && <LienFichesEcole uid={utilisateur.uid} t={t}/>}
      {lienDgecsOuvert(schoolInfo, { role: utilisateur.role, modules: modulesVisibles.map((m) => m.id) }) && <LiensDgecs t={t}/>}
      <div style={{padding:"12px 14px",borderTop:"1px solid rgba(255,255,255,0.08)"}}>
        <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8}}>
          <div style={{width:30,height:30,borderRadius:"50%",background:C.green,display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:800,color:"#fff",flexShrink:0}}>
            {utilisateur.nom[0]}
          </div>
          <div>
            <p style={{margin:0,fontSize:11,fontWeight:800,color:"rgba(255,255,255,0.9)"}}>{utilisateur.nom}</p>
            <p style={{margin:0,fontSize:9,color:"rgba(255,255,255,0.4)"}}>{utilisateurLabel}</p>
          </div>
        </div>
        {testAppareil&&(
          <button type="button" onClick={()=>setCetAppareil(true)} data-testid="ouvrir-cet-appareil"
            style={{width:"100%",background:"rgba(255,255,255,0.08)",border:"none",color:"rgba(255,255,255,0.75)",padding:"6px",borderRadius:6,fontSize:11,cursor:"pointer",fontWeight:700,marginBottom:6}}>
            📶 {t("appareilsSynchro.cetAppareil")}
          </button>
        )}
        <button onClick={deconnecter} style={{width:"100%",background:"rgba(255,255,255,0.08)",border:"none",color:"rgba(255,255,255,0.5)",padding:"6px",borderRadius:6,fontSize:11,cursor:"pointer",fontWeight:600}}>
          ⬅ {t("auth.logoutAction")}
        </button>
        {estHorsLigne&&(
          <div style={{marginTop:8,background:"rgba(245,158,11,0.15)",border:"1px solid rgba(245,158,11,0.3)",borderRadius:6,padding:"6px 10px",display:"flex",alignItems:"center",gap:6}}>
            <span style={{fontSize:14}}>📡</span>
            <div>
              <p style={{margin:0,fontSize:10,fontWeight:800,color:"#fbbf24"}}>{t("auth.offlineMode")}</p>
              <p style={{margin:0,fontSize:9,color:"rgba(255,255,255,0.4)"}}>{t("auth.offlineNav")}</p>
            </div>
          </div>
        )}
        {/* Commit en ligne : permet au support de savoir quelle version
            l'utilisateur a réellement (PWA en cache, mise à jour pas reçue…). */}
        <p title={VERSION_APP.date ? t("shell.versionOf", { date: new Date(VERSION_APP.date).toLocaleString() }) : undefined}
          style={{margin:"8px 0 0",fontSize:9,color:"rgba(255,255,255,0.25)",textAlign:"center",fontFamily:"monospace"}}>
          v {VERSION_APP.court}
        </p>
      </div>
      {/* Hors du menu (qui a son propre z-index) : la fenêtre couvre tout l'écran. */}
      {cetAppareil&&createPortal(<CetAppareilModale fermer={()=>setCetAppareil(false)}/>, document.body)}
    </aside>
  );
}
