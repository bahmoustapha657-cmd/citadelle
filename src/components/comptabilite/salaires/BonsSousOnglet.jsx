import React from "react";
import { Trans, useTranslation } from "react-i18next";
import { fmtN } from "../../../constants";
import { libelleMois, libelleSectionPaie } from "../../../i18n/libelles";
import { Badge, Btn, Card, TD, THead, TR, Vide } from "../../ui";
import { imprimerFicheBon } from "../../../reports/pieces-depenses";
import { bonRetenu, fichePayeeDuBon } from "../../../salary-utils";

export function BonsSousOnglet({ bonsMois, salaires = [], moisLabel, canEdit, supBon, setForm, setModal, schoolInfo, annee }) {
  const { t } = useTranslation();
  return (
    <>
      {bonsMois.length===0
        ?<Vide icone="📋" msg={t("accounting.bon.none",{month:moisLabel})}/>
        :<Card><div className="lc-sticky-wrap"><table className="lc-sticky-table" data-fix-left="1">
          <THead cols={[t("accounting.bon.teacher"),t("accounting.section"),t("accounting.month"),t("common.date"),t("accounting.bon.colAmount"),t("accounting.bon.reason"),t("common.actions")]}/>
          <tbody>{bonsMois.map(b=><TR key={b._id}>
            <TD bold>{b.nom}</TD>
            <TD><Badge color={b.section==="Primaire"?"vert":b.section==="Préscolaire"?"amber":"blue"}>{libelleSectionPaie(b.section)}</Badge></TD>
            <TD>{libelleMois(b.mois)}</TD>
            <TD>{b.date?b.date.split("-").reverse().join("/"):"—"}</TD>
            <TD center style={{color:"#b91c1c",fontWeight:700}}>{fmtN(b.montant||0)}</TD>
            <TD>{b.motif||"—"}</TD>
            <TD center>
              <Btn sm v="ghost" title={t("accounting.bon.printHint")} onClick={()=>imprimerFicheBon({bon:b,schoolInfo,annee})}>🖨️</Btn>
              {/* Bon porté sur un acte de salaire signé : il ne change plus. */}
              {bonRetenu(b,salaires)?<span title={t("accounting.bon.kept")}>🔒</span>:fichePayeeDuBon(b,salaires)&&<span title={t("accounting.bon.notKept")}>⚠️</span>}
              {canEdit&&!bonRetenu(b,salaires)&&<>
                <Btn sm v="ghost" onClick={()=>{setForm({...b});setModal("edit_b");}}>✏️</Btn>
                <Btn sm v="red" onClick={()=>confirm(t("accounting.bon.deleteConfirm"))&&supBon(b._id)}>🗑</Btn>
              </>}
            </TD>
          </TR>)}
          <tr style={{background:"#fce8e8",fontWeight:800}}>
            <td colSpan={4} style={{padding:"8px 12px",textAlign:"end",color:"#9b2020"}}>{t("accounting.bon.total",{month:moisLabel})}</td>
            <td style={{padding:"8px 12px",textAlign:"center",color:"#9b2020",fontSize:14}}>{fmtN(bonsMois.reduce((s,b)=>s+Number(b.montant||0),0))}</td>
            <td colSpan={2}></td>
          </tr>
          </tbody>
        </table></div></Card>
      }
      <div style={{marginTop:12,padding:"12px 16px",background:"#fef3e0",border:"1px solid #fbbf24",borderRadius:10,fontSize:13,color:"#92400e"}}>
        <Trans i18nKey="accounting.bon.howTo" components={{ b: <strong />, i: <em /> }} />
      </div>
    </>
  );
}
