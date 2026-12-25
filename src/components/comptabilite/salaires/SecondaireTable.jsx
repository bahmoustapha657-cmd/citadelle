import React from "react";
import { useTranslation } from "react-i18next";
import { C, fmtN, getAnnee } from "../../../constants";
import { Btn } from "../../ui";
import { estPayee } from "../../../salary-utils";
import { EtatPaiement } from "./EtatPaiement";

export function SecondaireTable({ salairesSec, canEdit, canCreate, ouvrirPaiement, calcExecute, calcMontant, calcNet, modS, supS, setForm, setModal, totNetSec, moisLabel, annee }) {
  const { t } = useTranslation();
  return (
    <>
      <div style={{background:C.blue,color:"#fff",padding:"8px 14px",borderRadius:"8px 8px 0 0",fontWeight:700,fontSize:13}}>
        {t("accounting.section").toUpperCase()} {t("accounting.payGroup.secondary").toUpperCase()} — {moisLabel} {annee||getAnnee()}
      </div>
      {/* Sticky : header (top) + colonnes N° et Nom (left). Le wrapper passe
          en overflow:auto avec une hauteur max pour activer le sticky-top
          sans dépendre du scroll de la page. */}
      <div style={{overflow:"auto",marginBottom:16,maxHeight:"calc(100vh - 360px)",minHeight:280}}>
        <table style={{width:"100%",borderCollapse:"separate",borderSpacing:0,minWidth:900}}>
          {(()=>{
            const thBase = {padding:"7px 10px",fontSize:10,fontWeight:700,color:C.blueDark,border:"1px solid #b0c4d8",background:"#e0ebf8"};
            // Hauteur approx d'une ligne de header (10px font + padding) → 2e ligne sticky en dessous.
            const ROW1_H = 34;
            return (
              <thead>
                <tr>
                  <th rowSpan={2} style={{...thBase,textAlign:"center",position:"sticky",top:0,left:0,zIndex:4}}>{t("accounting.sal.cols.n")}</th>
                  <th rowSpan={2} style={{...thBase,position:"sticky",top:0,left:40,zIndex:4}}>{t("accounting.sal.cols.fullName")}</th>
                  <th rowSpan={2} style={{...thBase,position:"sticky",top:0,zIndex:3}}>{t("accounting.sal.cols.subject")}</th>
                  <th rowSpan={2} style={{...thBase,position:"sticky",top:0,zIndex:3}}>{t("accounting.sal.cols.level")}</th>
                  <th rowSpan={2} style={{...thBase,textAlign:"center",position:"sticky",top:0,zIndex:3}}>{t("accounting.sal.cols.vh")}<br/>{t("accounting.sal.cols.weekly")}</th>
                  <th colSpan={4} style={{...thBase,textAlign:"center",position:"sticky",top:0,zIndex:3}}>{t("accounting.sal.cols.vhMonthly")}</th>
                  <th rowSpan={2} style={{...thBase,textAlign:"center",position:"sticky",top:0,zIndex:3}}>{t("accounting.sal.cols.rateA")}<br/>{t("accounting.sal.cols.rateB")}</th>
                  <th rowSpan={2} style={{...thBase,textAlign:"center",position:"sticky",top:0,zIndex:3}}>{t("common.amount")}</th>
                  <th rowSpan={2} style={{...thBase,textAlign:"center",position:"sticky",top:0,zIndex:3}}>{t("accounting.salaryBonus")}</th>
                  <th rowSpan={2} style={{...thBase,textAlign:"center",position:"sticky",top:0,zIndex:3}}>{t("accounting.sal.cols.abs")}</th>
                  <th rowSpan={2} style={{...thBase,textAlign:"center",background:"#fef3e0",position:"sticky",top:0,zIndex:3}}>{t("accounting.salaryRevision")}</th>
                  <th rowSpan={2} style={{...thBase,textAlign:"center",background:"#eaf4e0",position:"sticky",top:0,zIndex:3}}>{t("accounting.sal.cols.netA")}<br/>{t("accounting.sal.cols.netB")}</th>
                  <th rowSpan={2} style={{...thBase,textAlign:"center",position:"sticky",top:0,zIndex:3}}>{t("accounting.sal.payment.column")}</th>
                  <th rowSpan={2} style={{...thBase,position:"sticky",top:0,zIndex:3}}>{t("accounting.sal.cols.obsShort")}</th>
                  {canEdit&&<th rowSpan={2} style={{...thBase,position:"sticky",top:0,zIndex:3}}>{t("accounting.sal.cols.actShort")}</th>}
                </tr>
                <tr>
                  {["planned","fifthWeek","notDone","done"].map(h=><th key={h} style={{...thBase,padding:"5px 8px",textAlign:"center",position:"sticky",top:ROW1_H,zIndex:3}}>{t(`accounting.sal.cols.${h}`)}</th>)}
                </tr>
              </thead>
            );
          })()}
          <tbody>
            {salairesSec.length===0?
              <tr><td colSpan={canEdit?17:16} style={{padding:"20px",textAlign:"center",color:"#9ca3af",fontStyle:"italic"}}>{t("accounting.sal.noSecondary")}</td></tr>
              :salairesSec.map((s,i)=>{
                const rowBg = i%2===0?"#fff":"#f9fbf9";
                // Salaire payé : fiche verrouillée (cf. salary/paiement.ts).
                const modifiable = canEdit&&!estPayee(s);
                return (
                <tr key={s._id} style={{borderBottom:"1px solid #e8f0e8",background:rowBg}}>
                  <td style={{padding:"7px 10px",textAlign:"center",fontSize:12,border:"1px solid #e8f0e8",position:"sticky",left:0,background:rowBg,zIndex:1}}>{i+1}</td>
                  <td style={{padding:"7px 10px",fontWeight:700,fontSize:12,color:C.blueDark,border:"1px solid #e8f0e8",position:"sticky",left:40,background:rowBg,zIndex:1,boxShadow:"inset -1px 0 0 #d1dce8"}}>{s.nom}</td>
                  <td style={{padding:"7px 10px",fontSize:12,border:"1px solid #e8f0e8"}}>{s.matiere}</td>
                  <td style={{padding:"7px 10px",fontSize:12,border:"1px solid #e8f0e8"}}>{s.niveau}</td>
                  <td style={{padding:"7px 10px",textAlign:"center",fontSize:12,border:"1px solid #e8f0e8"}}>{s.vhHebdo||0}</td>
                  <td style={{padding:"7px 10px",textAlign:"center",fontSize:12,border:"1px solid #e8f0e8"}}>{s.vhPrevu||0}</td>
                  <td style={{padding:"7px 10px",textAlign:"center",fontSize:12,border:"1px solid #e8f0e8"}}>{s.cinqSem||0}</td>
                  <td style={{padding:"7px 10px",textAlign:"center",fontSize:12,border:"1px solid #e8f0e8"}}>{s.nonExecute||0}</td>
                  <td style={{padding:"7px 10px",textAlign:"center",fontWeight:700,fontSize:12,border:"1px solid #e8f0e8",background:"#f0f8ff"}}>{calcExecute(s)}</td>
                  <td style={{padding:"7px 10px",textAlign:"right",fontSize:12,border:"1px solid #e8f0e8"}} title={s.primesVariables?t("accounting.sal.variableHint"):""}>{s.primesVariables?<span style={{color:"#9a3412",fontWeight:700,fontSize:11}}>{t("accounting.sal.variable")}</span>:fmtN(s.primeHoraire)}</td>
                  <td style={{padding:"7px 10px",textAlign:"right",fontSize:12,border:"1px solid #e8f0e8"}}>{fmtN(calcMontant(s))}</td>
                  <td style={{padding:"7px 10px",textAlign:"right",fontSize:12,color:"#b91c1c",border:"1px solid #e8f0e8"}}>{fmtN(s.bon||0)}</td>
                  <td style={{padding:"7px 10px",textAlign:"right",fontSize:12,color:"#b91c1c",border:"1px solid #e8f0e8"}} title={s.detailAbsences||""}>{Number(s.retenueAbsences||0)?`-${fmtN(s.retenueAbsences)}`:"—"}</td>
                  <td style={{padding:"4px 6px",textAlign:"center",border:"1px solid #e8f0e8",background:"#fffbeb"}}
                    title={Number(s.revisionEdt||0)>0?t("accounting.sal.revisionEdt",{amount:fmtN(s.revisionEdt)}):""}>
                    {modifiable
                      ?<input type="number" value={s.revision||0} onChange={e=>modS({...s,revision:Number(e.target.value)})}
                        style={{width:80,border:"1px solid #fbbf24",borderRadius:5,padding:"3px 5px",fontSize:11,textAlign:"right"}}/>
                      :<span style={{fontSize:12}}>{fmtN(s.revision||0)}</span>}
                    {Number(s.revisionEdt||0)>0&&<div style={{fontSize:9,color:"#9a3412",marginTop:2,whiteSpace:"nowrap"}}>📝 {fmtN(s.revisionEdt)}</div>}
                  </td>
                  <td style={{padding:"7px 10px",textAlign:"right",fontWeight:800,fontSize:13,color:C.greenDk,background:"#eaf4e0",border:"1px solid #b0c4d8"}}>{fmtN(calcNet(s))}</td>
                  <td style={{padding:"5px 8px",textAlign:"center",border:"1px solid #e8f0e8"}}><EtatPaiement fiche={s} canCreate={canCreate} ouvrir={ouvrirPaiement}/></td>
                  <td
                    title={s.observation||""}
                    style={{padding:"7px 10px",fontSize:11,color:"#6b7280",border:"1px solid #e8f0e8",maxWidth:280,whiteSpace:"normal",lineHeight:1.4}}
                  >
                    {s.observation}
                  </td>
                  {canEdit&&<td style={{padding:"7px 6px",border:"1px solid #e8f0e8"}}>
                    {!modifiable?<span title={t("accounting.sal.payment.locked")}>🔒</span>:<div style={{display:"flex",gap:4}}>
                      <Btn sm v="ghost" onClick={()=>{setForm({...s});setModal("edit_s");}}>✏️</Btn>
                      <Btn sm v="danger" onClick={()=>{if(confirm(t("accounting.deleteConfirm")))supS(s._id);}}>×</Btn>
                    </div>}
                  </td>}
                </tr>
              );})}
            <tr style={{background:"#e0ebf8",fontWeight:800}}>
              <td colSpan={14} style={{padding:"8px 12px",textAlign:"end",color:C.blueDark,border:"1px solid #b0c4d8"}}>{t("accounting.sal.totalNetSecondary")}</td>
              <td style={{padding:"8px 12px",textAlign:"right",color:C.greenDk,fontSize:14,border:"1px solid #b0c4d8"}}>{fmtN(totNetSec)}</td>
              <td colSpan={canEdit?3:2} style={{border:"1px solid #b0c4d8"}}></td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
