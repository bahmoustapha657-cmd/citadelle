import { useTranslation } from "react-i18next";
import { C } from "../../constants";
import { destinatairesDe } from "../../evenements-calendrier";
import { libelleMois } from "../../i18n/libelles";
import { Btn, Card, Vide } from "../ui";
import { typeEv } from "./calendrier-data";
import { texteBandeau, texteDates, texteNiveau, texteType } from "./textes-evenement";

// Grille des événements par mois (ou état vide). Chaque événement dit à qui
// il s'affiche, et quand : la Direction vérifie d'un coup d'œil.
export function CalendrierGrille({ evenements, evParMois, readOnly, modifier, supprimer }) {
  const { t } = useTranslation();
  if (evenements.length === 0) return <Vide icone="📅" msg={t(readOnly?"calendar.emptyReadOnly":"calendar.empty")} sansBouton={readOnly}/>;
  return (
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(300px,1fr))",gap:14}}>
      {evParMois.map(({mois,evs})=>(
        <Card key={mois}><div style={{padding:"12px 16px"}}>
          <p style={{margin:"0 0 10px",fontWeight:800,fontSize:14,color:C.blueDark,borderBottom:"2px solid #e0ebf8",paddingBottom:6}}>{libelleMois(mois)}</p>
          {evs.map(ev=>{
            const type=typeEv(ev.type);
            const pour=destinatairesDe(ev);
            return <div key={ev._id} style={{display:"flex",alignItems:"flex-start",gap:8,marginBottom:8,padding:"8px 10px",borderRadius:7,background:"#f8fafc",borderInlineStart:`3px solid ${type.color}`}}>
              <div style={{flex:1,minWidth:0}}>
                <p style={{margin:0,fontWeight:700,fontSize:12,color:C.blueDark}}>{ev.titre}</p>
                <p style={{margin:"2px 0 0",fontSize:11,color:"#6b7280"}}>
                  {texteDates(t,ev)} · <span style={{color:type.color,fontWeight:600}}>{texteType(t,ev.type)}</span>
                  {texteNiveau(ev.niveau)&&<span> · {texteNiveau(ev.niveau)}</span>}
                </p>
                {ev.description&&<p style={{margin:"3px 0 0",fontSize:11,color:"#6b7280",fontStyle:"italic"}}>{ev.description}</p>}
                <p style={{margin:"4px 0 0",fontSize:11,fontWeight:600,color:pour.length?"#0f766e":"#6b7280"}}>
                  {pour.length
                    ?<>📢 {pour.map(d=>t(`calendar.audienceShort.${d}`)).join(", ")} · {texteBandeau(t,ev)}</>
                    :<>🔕 {t("calendar.noBanner")}</>}
                </p>
              </div>
              {!readOnly&&<div style={{display:"flex",flexDirection:"column",gap:4}}>
                <Btn sm v="ghost" onClick={()=>modifier(ev)} title={t("common.edit")} aria-label={t("common.edit")}>✏️</Btn>
                <Btn sm v="danger" onClick={()=>{if(confirm(t("calendar.confirmDelete")))supprimer(ev._id);}} title={t("common.delete")} aria-label={t("common.delete")}>×</Btn>
              </div>}
            </div>;
          })}
        </div></Card>
      ))}
    </div>
  );
}
