import { useTranslation } from "react-i18next";
import { C } from "../../../constants";
import { Btn, Champ, Input, Modale, Selec } from "../../ui";
import { ficheDuTitulaire, nomEnseignant } from "../edt/edt-titulaire";
import { fichesALiberer, porteLaClasse } from "./partage-classe";

// Modale d'ajout / modification de classe (avec classes prédéfinies cliquables).
// Le titulaire (primaire, maternelle) ou professeur principal se CHOISIT parmi
// les fiches enseignants : c'est ce choix qui lui ouvre les élèves de la
// classe dans son portail. Une maîtresse peut ainsi tenir une seconde classe.
// Le nom autrefois tapé à la main reste tel quel tant qu'on ne choisit pas.
export function ClasseModale({ form, setForm, chg, modal, setModal, classes, classesPredefinies, saveClasse, ens = [], parTitulaire = false }) {
  const { t } = useTranslation();
  const dispo = (classesPredefinies||[]).filter(c=>!classes.find(cl=>cl.nom===c));
  const nomActuel = classes.find(c=>c._id===form._id)?.nom || form.nom || "";
  // Fiche choisie dans la modale, sinon titulaire actuel de la classe.
  const titulaireId = form.titulaireId !== undefined
    ? form.titulaireId
    : ficheDuTitulaire(nomActuel, ens, classes)?._id || "";
  const choisie = titulaireId ? ens.find(e=>e._id===titulaireId) : null;
  const fiches = [...ens].sort((a,b)=>nomEnseignant(a).localeCompare(nomEnseignant(b),"fr"));
  const liberees = choisie ? fichesALiberer(form.nom || nomActuel, choisie._id, ens) : [];
  const autreClasse = choisie && choisie.classeTitle && !porteLaClasse(choisie, form.nom || nomActuel) ? choisie.classeTitle : "";
  const texteSeul = form.titulaireId === undefined && !choisie && form.enseignant ? form.enseignant : "";
  return (
    <Modale titre={modal==="add_c"?t("school.classes.modalNew"):t("school.classes.modalEdit")} fermer={()=>setModal(null)}>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
        <div style={{gridColumn:"1/-1"}}>
        <Champ label={t("school.classes.className")}>
          <input value={form.nom||""} onChange={chg("nom")}
            style={{width:"100%",border:"1px solid #b0c4d8",borderRadius:7,padding:"7px 10px",fontSize:13,boxSizing:"border-box",outline:"none",marginBottom:8}}
            placeholder={t("school.classes.namePlaceholder")}/>
          <p style={{fontSize:10,fontWeight:700,color:C.blue,textTransform:"uppercase",margin:"0 0 5px"}}>{t("school.classes.predefined")}</p>
          <div style={{display:"flex",flexWrap:"wrap",gap:5}}>
            {dispo.map(c=>(
              <button key={c} onClick={()=>setForm(p=>({...p,nom:c}))}
                style={{padding:"4px 10px",borderRadius:6,fontSize:11,fontWeight:700,cursor:"pointer",
                  background:form.nom===c?C.green:"#e0ebf8",color:form.nom===c?"#fff":C.blue,border:"none"}}>
                {c}
              </button>
            ))}
            {dispo.length===0&&
              <span style={{fontSize:11,color:"#9ca3af",fontStyle:"italic"}}>{t("school.classes.allPredefinedCreated")}</span>}
          </div>
        </Champ>
      </div>
        <Input label={t("school.classes.students")} type="number" value={form.effectif||""} onChange={chg("effectif")}/>
        <Input label={t("school.classes.room")} value={form.salle||""} onChange={chg("salle")}/>
        <div style={{gridColumn:"1/-1"}}>
          <Selec label={parTitulaire?t("school.classes.titular"):t("school.classes.mainTeacher")} value={titulaireId}
            onChange={e=>{const id=e.target.value;setForm(p=>({...p,titulaireId:id}));}}>
            <option value="">{t("school.classes.noTeacher")}</option>
            {fiches.map(e=>{
              const sienne = e.classeTitle && !porteLaClasse(e, form.nom || nomActuel) ? e.classeTitle : "";
              return <option key={e._id} value={e._id}>{nomEnseignant(e)}{sienne?t("school.classes.alsoTitularOf",{class:sienne}):""}</option>;
            })}
          </Selec>
          {texteSeul && (
            <div style={{fontSize:11,color:"#b45309",marginTop:4}}>{t("school.classes.textOnly",{name:texteSeul})}</div>
          )}
          {autreClasse && (
            <div style={{fontSize:11,color:"#1d4ed8",marginTop:4}}>{t("school.classes.secondClass",{name:nomEnseignant(choisie),class:autreClasse})}</div>
          )}
          {liberees.length>0 && (
            <div style={{fontSize:11,color:"#b91c1c",marginTop:4}}>{t("school.classes.willFree",{names:liberees.map(nomEnseignant).join(", "),name:nomEnseignant(choisie)})}</div>
          )}
        </div>
      </div>
      <div style={{display:"flex",justifyContent:"flex-end",gap:8,marginTop:16}}>
        <Btn v="ghost" onClick={()=>setModal(null)}>{t("common.cancel")}</Btn>
        <Btn onClick={saveClasse}>{t("common.save")}</Btn>
      </div>
    </Modale>
  );
}
