import { useState, useContext } from "react";
import { useTranslation } from "react-i18next";
import { SchoolContext } from "../contexts/SchoolContext";
import { signalerChangementCalendrier } from "../backend/calendrier-supabase";
import { estEspaceEnseignant } from "../espace-enseignant";
import { DESTINATAIRES, jourIso } from "../evenements-calendrier";
import { useFirestore } from "../hooks/useFirestore";
import { C } from "../constants";
import { Btn } from "./ui";
import { TYPES_EV, getEvParMois, getProchains } from "./calendrier/calendrier-data";
import { CalendrierProchains } from "./calendrier/CalendrierProchains";
import { CalendrierGrille } from "./calendrier/CalendrierGrille";
import { CalendrierModale } from "./calendrier/CalendrierModale";
import { texteType } from "./calendrier/textes-evenement";

// ══════════════════════════════════════════════════════════════
//  CALENDRIER SCOLAIRE
// ══════════════════════════════════════════════════════════════
// Chaque événement s'adresse à des destinataires (personnel, enseignants,
// parents) : un bandeau le fait défiler dans leurs comptes et portails
// (calendrier/BandeauCalendrier.jsx).
function Calendrier({annee}) {
  const { t } = useTranslation();
  const {toast,schoolInfo}=useContext(SchoolContext);
  const {items:evenements,ajouter,modifierChamp,supprimer}=useFirestore("evenements");
  // Événement ouvert dans la modale : nouveau (sans _id) ou à modifier.
  const [edite,setEdite]=useState(null);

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

  return (
    <div style={{padding:"22px 26px"}}>
      <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:18,flexWrap:"wrap"}}>
        {schoolInfo?.logo&&<img crossOrigin="anonymous" src={schoolInfo.logo} alt="" style={{width:48,height:48,objectFit:"contain"}}/>}
        <div style={{flex:1}}>
          <h2 style={{margin:0,fontSize:20,fontWeight:800,color:C.blueDark}}>{t("nav.calendar")}</h2>
          <p style={{margin:0,fontSize:12,color:C.green,fontWeight:700}}>{annee}</p>
        </div>
        <Btn onClick={()=>setEdite({date:jourIso(),destinataires:estEspaceEnseignant(schoolInfo)?["personnel"]:DESTINATAIRES})}>+ {t("common.add")}</Btn>
      </div>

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

      <CalendrierGrille evenements={evenements} evParMois={evParMois} modifier={setEdite}
        supprimer={(id)=>ecrire(()=>supprimer(id),t("calendar.deleted"))}/>

      {edite&&<CalendrierModale key={edite._id||"nouveau"} evenement={edite} enregistrer={enregistrer} fermer={()=>setEdite(null)} toast={toast}/>}
    </div>
  );
}

export { Calendrier };
