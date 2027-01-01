import { useState, useContext } from "react";
import { useTranslation } from "react-i18next";
import { SchoolContext } from "../contexts/SchoolContext";
import { signalerChangementCalendrier } from "../backend/calendrier-supabase";
import { estEspaceEnseignant } from "../espace-enseignant";
import { DESTINATAIRES, jourIso } from "../evenements-calendrier";
import { calendrierOfficielConnu, calendrierSaisi } from "../calendrier-annee";
import { useFirestore } from "../hooks/useFirestore";
import { C, getSectionsActives } from "../constants";
import { Btn, Card } from "./ui";
import { TYPES_EV, getEvParMois, getProchains } from "./calendrier/calendrier-data";
import { CalendrierProchains } from "./calendrier/CalendrierProchains";
import { CalendrierGrille } from "./calendrier/CalendrierGrille";
import { CalendrierModale } from "./calendrier/CalendrierModale";
import { CalendrierAnnee } from "./calendrier/CalendrierAnnee";
import { texteType } from "./calendrier/textes-evenement";

// ══════════════════════════════════════════════════════════════
//  CALENDRIER SCOLAIRE
// ══════════════════════════════════════════════════════════════
// Chaque événement s'adresse à des destinataires (personnel, enseignants,
// parents) : un bandeau le fait défiler dans leurs comptes et portails
// (calendrier/BandeauCalendrier.jsx). Les dates de l'année se saisissent d'un
// coup (calendrier/CalendrierAnnee.jsx) ; le reste, un événement à la fois.
// `readOnly` : la base refuserait d'enregistrer ; l'écran dit qui saisit, sans
// proposer de bouton.
function Calendrier({annee,readOnly,abonnementExpire}) {
  const { t } = useTranslation();
  const {toast,schoolInfo}=useContext(SchoolContext);
  const {items:evenements,chargement,erreur,ajouter,modifierChamp,supprimer}=useFirestore("evenements");
  // Événement ouvert dans la modale : nouveau (sans _id) ou à modifier.
  const [edite,setEdite]=useState(null);
  const [saisieAnnee,setSaisieAnnee]=useState(false);
  const destinataires=estEspaceEnseignant(schoolInfo)?["personnel"]:DESTINATAIRES;
  // Liste pas encore lue : on ne sait pas si l'année est saisie.
  const lue=!chargement&&!erreur;
  const saisi=calendrierSaisi(evenements,annee);

  const evParMois=getEvParMois(evenements);
  const prochains=getProchains(evenements);

  const ecrire=async(operation,message)=>{
    try{
      await operation();
      signalerChangementCalendrier();
      toast(message,"success");
      return true;
    }catch(e){
      toast(t("calendar.errors.enregistrement",{message:e?.message||""}),"error");
      return false;
    }
  };
  const enregistrer=(champs)=>ecrire(
    ()=>(edite._id?modifierChamp(edite._id,champs):ajouter(champs)),
    t(champs.destinataires.length?"calendar.savedShown":"calendar.saved"),
  );

  // Une écriture du calendrier de l'année ; renvoie l'identifiant de l'événement.
  const ecrireAnnee=async({op,id,champs})=>{
    if(op==="ajouter") return (await ajouter(champs))._id;
    await (op==="modifier"?modifierChamp(id,champs):supprimer(id));
    return id;
  };

  if(saisieAnnee) return (
    <CalendrierAnnee annee={annee} evenements={evenements} sections={getSectionsActives(schoolInfo)} destinataires={destinataires}
      ecrire={ecrireAnnee} fermer={()=>setSaisieAnnee(false)} toast={toast}/>
  );

  return (
    <div style={{padding:"22px 26px"}}>
      <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:18,flexWrap:"wrap"}}>
        {schoolInfo?.logo&&<img crossOrigin="anonymous" src={schoolInfo.logo} alt="" style={{width:48,height:48,objectFit:"contain"}}/>}
        <div style={{flex:1}}>
          <h2 style={{margin:0,fontSize:20,fontWeight:800,color:C.blueDark}}>{t("nav.calendar")}</h2>
          <p style={{margin:0,fontSize:12,color:C.green,fontWeight:700}}>{annee}</p>
        </div>
        {lue&&!readOnly&&saisi&&<Btn v="ghost" onClick={()=>setSaisieAnnee(true)}>{t("calendar.year.edit")}</Btn>}
        {!readOnly&&<Btn v={lue&&!saisi?"ghost":"primary"} onClick={()=>setEdite({date:jourIso(),destinataires})}>+ {t("common.add")}</Btn>}
      </div>

      {readOnly&&(
        <p style={{margin:"0 0 16px",padding:"10px 14px",borderRadius:8,background:"#e0ebf8",fontSize:13,fontWeight:600,color:C.blueDark}}>
          {t(abonnementExpire?"subscription.portalReadOnly":"calendar.readOnly")}
        </p>
      )}

      {lue&&!readOnly&&!saisi&&(
        <Card style={{marginBottom:18}}><div style={{padding:"16px 18px"}}>
          <p style={{margin:"0 0 4px",fontSize:16,fontWeight:800,color:C.blueDark}}>{t("calendar.year.notSaved",{annee})}</p>
          <p style={{margin:"0 0 14px",fontSize:13,color:"var(--lc-text-muted)"}}>{t(calendrierOfficielConnu(annee)?"calendar.year.helpOfficial":"calendar.year.helpBlank")}</p>
          <Btn onClick={()=>setSaisieAnnee(true)}>📅 {t("calendar.year.enter")}</Btn>
        </div></Card>
      )}

      {/* Légende */}
      <div style={{display:"flex",gap:12,flexWrap:"wrap",marginBottom:16}}>
        {TYPES_EV.map(type=>(
          <div key={type.id} style={{display:"flex",alignItems:"center",gap:5,fontSize:12}}>
            <div style={{width:10,height:10,borderRadius:"50%",background:type.color,flexShrink:0}}/>
            <span style={{color:"#6b7280"}}>{texteType(t,type.id)}</span>
          </div>
        ))}
      </div>

      <CalendrierProchains prochains={prochains}/>

      <CalendrierGrille evenements={evenements} evParMois={evParMois} readOnly={readOnly} modifier={setEdite}
        supprimer={(id)=>ecrire(()=>supprimer(id),t("calendar.deleted"))}/>

      {edite&&<CalendrierModale key={edite._id||"nouveau"} evenement={edite} enregistrer={enregistrer} fermer={()=>setEdite(null)} toast={toast}/>}
    </div>
  );
}

export { Calendrier };
