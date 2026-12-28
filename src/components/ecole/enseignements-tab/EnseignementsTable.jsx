import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Btn, Card, Chargement, Selec, TD, THead, TR, Vide } from "../../ui";
import { normalizeSalaryName } from "../../../salary-utils";
import { BoutonClair } from "../../declarations-lecons/BoutonClair";
import { jourCourt } from "../../declarations-lecons/textes";

const COULEURS = { "Effectué": "vert", "Absent": "red", "Retard": "amber" };
const COULEURS_DECLARATION = { effectue: "vert", rattrape: "teal", a_verifier: "amber", a_rattraper: "orange", justifie: "gray", non_effectue: "purple" };
// Avec les leçons déclarées, le cahier compte des centaines de lignes : un
// téléphone n'en dessine pas autant d'un coup.
const PAR_PAGE = 100;

// Table des enseignements (cours, compositions, absences enseignants…) : les
// lignes du cahier de l'école, et celles que les enseignants ont déclarées
// (`declaration`), qui ne se modifient pas ici.
export function EnseignementsTable({ enseignements, cEng, supEng, canEdit, setForm, setModal, reprendre = null }) {
  const { t } = useTranslation();
  const [enseignant, setEnseignant] = useState("");
  const [visibles, setVisibles] = useState(PAR_PAGE);
  const noms = useMemo(
    () => [...new Map(enseignements.filter(e=>e.enseignantNom).map(e=>[normalizeSalaryName(e.enseignantNom),e.enseignantNom])).entries()].sort((a,b)=>a[1].localeCompare(b[1],"fr")),
    [enseignements],
  );
  const lignes = useMemo(
    () => enseignements.filter(e=>!enseignant||normalizeSalaryName(e.enseignantNom)===enseignant)
      .sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))||String(b.heure||"").localeCompare(String(a.heure||""))),
    [enseignements, enseignant],
  );
  if (cEng) return <Chargement/>;
  if (enseignements.length === 0) return <Vide icone="📚" msg="Aucun enseignement enregistré"/>;
  return (<>
    {noms.length>1&&<div style={{maxWidth:320,marginBottom:10}}>
      <Selec aria-label={t("lessonReports.allTeachers")} value={enseignant} onChange={ev=>{setEnseignant(ev.target.value);setVisibles(PAR_PAGE);}}>
        <option value="">{t("lessonReports.allTeachers")}</option>
        {noms.map(([cle,nom])=><option key={cle} value={cle}>{nom}</option>)}
      </Selec>
    </div>}
    <Card><div className="lc-sticky-wrap"><table className="lc-sticky-table" data-fix-left="1">
      <THead cols={["Enseignant","Matière","Classe","Date","Heure","Type","Statut","Observation",canEdit||reprendre?"Actions":""]}/>
      <tbody>{lignes.slice(0,visibles).map(e=><TR key={e._id}>
        <TD bold>{e.enseignantNom}</TD>
        <TD>{e.matiere}</TD>
        <TD><Badge color="blue">{e.classe}</Badge></TD>
        <TD><span style={{whiteSpace:"nowrap"}}>{e.date}</span></TD>
        <TD>{e.heure||"—"}</TD>
        <TD><Badge color="gray">{e.type}</Badge></TD>
        <TD>{e.declaration
          ?<Badge color={COULEURS_DECLARATION[e.statut]}>{t(`lessonReports.status.${e.statut}`)}</Badge>
          :<Badge color={COULEURS[e.statut]||"purple"}>{e.statut}</Badge>}</TD>
        <TD><span style={{display:"block",minWidth:180,fontSize:11,color:"#6b7280"}}>{e.observation||"—"}
          {e.declaration&&<span style={{display:"block"}}>{e.declaration.etat==="rattrapee"&&e.declaration.rattrapeeLe
            ?t("lessonReports.madeUpOn",{jour:jourCourt(e.declaration.rattrapeeLe)}):t("lessonReports.declaredBy")}</span>}
        </span></TD>
        {(canEdit||reprendre)&&<TD>{e.declaration
          ?reprendre&&["justifie","a_rattraper"].includes(e.statut)&&<BoutonClair onClick={()=>reprendre(e.declaration)}>{t("lessonReports.change")}</BoutonClair>
          :canEdit&&<div style={{display:"flex",gap:6}}>
            <Btn sm v="ghost" onClick={()=>{setForm({...e});setModal("edit_eng");}}>Modifier</Btn>
            <Btn sm v="danger" onClick={()=>{if(confirm("Supprimer ?"))supEng(e._id);}}>Suppr.</Btn>
          </div>}</TD>}
      </TR>)}</tbody>
    </table></div></Card>
    {lignes.length>visibles&&<div style={{textAlign:"center",marginTop:10}}>
      <BoutonClair onClick={()=>setVisibles(v=>v+PAR_PAGE)}>{t("lessonReports.showMore",{count:lignes.length-visibles})}</BoutonClair>
    </div>}
  </>);
}
