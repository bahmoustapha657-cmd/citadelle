import { useTranslation } from "react-i18next";
import { C } from "../../constants";
import { Badge } from "../ui";
import { typeEv } from "./calendrier-data";
import { texteMoment, texteDates, texteNiveau } from "./textes-evenement";

// Encadré « Prochains événements » (masqué si vide).
export function CalendrierProchains({ prochains }) {
  const { t } = useTranslation();
  if (prochains.length === 0) return null;
  return (
    <div style={{background:"#e0ebf8",borderRadius:10,padding:"12px 16px",marginBottom:16}}>
      <p style={{margin:"0 0 10px",fontWeight:800,fontSize:13,color:C.blueDark}}>📌 {t("calendar.upcoming")}</p>
      <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
        {prochains.map(ev=>(
          <div key={ev._id} style={{background:"#fff",borderRadius:7,padding:"6px 12px",borderInlineStart:`3px solid ${typeEv(ev.type).color}`,fontSize:12}}>
            <span style={{fontWeight:700,color:C.blueDark}}>{ev.titre}</span>
            <span style={{color:"#6b7280"}}> · {texteDates(t,ev)} · <strong>{texteMoment(t,ev)}</strong></span>
            {texteNiveau(ev.niveau)&&<> <Badge color="blue">{texteNiveau(ev.niveau)}</Badge></>}
          </div>
        ))}
      </div>
    </div>
  );
}
