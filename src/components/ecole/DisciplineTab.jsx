import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { C, estSorti, getSectionSlug } from "../../constants";
import { dateAbsence, enrichirAbsences } from "../../absences-eleves";
import { Btn } from "../ui";
import { exportExcel } from "../../reports";
import { DisciplineAlertes } from "./discipline-tab/DisciplineAlertes";
import { DisciplineTable } from "./discipline-tab/DisciplineTable";
import { DisciplineModale } from "./discipline-tab/DisciplineModale";
import { RegistresAppelCard } from "./discipline-tab/RegistresAppelCard";
import { RenvoisEnCours } from "./discipline-tab/RenvoisEnCours";
import { AnnoncesParentsCard } from "./discipline-tab/AnnoncesParentsCard";

export function DisciplineTab({
  absences: absencesBrutes, cAbs, ajAbs, supAbs, eleves: tousEleves, section = "college",
  form, setForm, modal, setModal, canCreate, canEdit, envoyerPush, peutImprimerRegistres = false,
  ens = [], classesEcole = [], emplois = [],
}) {
  const { t } = useTranslation();
  const chg = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));
  // Un surveillant travaille classe par classe : sans ce filtre, il devait
  // lire toute l'école pour retrouver les absences d'une seule.
  const [classeFiltre, setClasseFiltre] = useState("all");
  // Un élève parti ne reçoit plus d'absence et ne déclenche plus d'alerte.
  // Ses absences passées restent listées, sous sa dernière classe.
  const eleves = tousEleves.filter((e) => !estSorti(e));
  // Nom et classe lus sur la fiche (la table n'a que eleve_id) : partis
  // compris, sans quoi leurs absences passées perdraient leur nom.
  const absences = useMemo(() => enrichirAbsences(absencesBrutes, tousEleves), [absencesBrutes, tousEleves]);

  // Classes tirées des ÉLÈVES, pas des absences : une classe sans incident
  // doit rester sélectionnable (c'est même l'information utile).
  const classes = [...new Set(eleves.map((e) => e.classe).filter(Boolean))]
    .sort((a, b) => String(a).localeCompare(String(b), "fr", { numeric: true }));
  const elevesFiltres = classeFiltre === "all" ? eleves : eleves.filter((e) => e.classe === classeFiltre);
  // Par élève actuel de la classe ; la classe de l'absence (dernière classe
  // d'un élève parti, ou portée par une absence d'avant la migration) en repli.
  const idsClasse = new Set(elevesFiltres.map((e) => e._id));
  const absencesFiltrees = classeFiltre === "all"
    ? absences
    : absences.filter((a) => idsClasse.has(a.eleveId) || a.classe === classeFiltre);

  return (
    <div>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12,flexWrap:"wrap"}}>
        <strong style={{fontSize:14,color:C.blueDark,flex:1}}>
          {t("school.discipline.title")} & {t("dashboard.absences")} ({absencesFiltrees.length}
          {classeFiltre!=="all"?` / ${absences.length}`:""})
        </strong>
        {classes.length>0&&(
          <select value={classeFiltre} onChange={(e)=>setClasseFiltre(e.target.value)}
            style={{border:"1px solid #b0c4d8",borderRadius:7,padding:"6px 10px",fontSize:12,
              background:"#fff",color:C.blueDark,fontWeight:600}}>
            <option value="all">Toutes les classes ({eleves.length} élèves)</option>
            {classes.map((c)=>(
              <option key={c} value={c}>{c} ({eleves.filter((e)=>e.classe===c).length})</option>
            ))}
          </select>
        )}
        <Btn sm v="ghost" onClick={()=>exportExcel(
          `${t("reports.excel.files.discipline")}_${getSectionSlug(section)}${classeFiltre!=="all"?`_${classeFiltre}`:""}`,
          [t("reports.excel.headers.student"),t("reports.excel.headers.class"),t("reports.excel.headers.type"),t("reports.excel.headers.date"),t("reports.excel.headers.motive"),t("reports.excel.headers.justified")],
          absencesFiltrees.map(a=>[a.eleveNom,a.classe,a.type,a.heureDebut?`${a.date} ${a.heureDebut}–${a.heureFin}`:a.date,a.motif||"",a.justifie])
        )}>📥 {t("common.export")} Excel</Btn>
        {canCreate&&<Btn onClick={()=>{setForm({type:"Absence",justifie:"Non",classe:classeFiltre==="all"?"":classeFiltre});setModal("add_abs");}}>+ Enregistrer</Btn>}
      </div>

      {/* Renvois en cours et absences annoncées par les parents : en tête. */}
      <RenvoisEnCours absences={absencesFiltrees} aujourdhui={dateAbsence()}/>
      <AnnoncesParentsCard eleves={elevesFiltres} peutTraiter={canCreate}/>

      <RegistresAppelCard eleves={eleves} absences={absencesBrutes} section={section}
        peutImprimer={peutImprimerRegistres} couleur={C.blueDark} ens={ens} classesEcole={classesEcole} emplois={emplois}/>

      <DisciplineAlertes eleves={elevesFiltres} absences={absencesFiltrees} t={t}/>

      <DisciplineTable absences={absencesFiltrees} cAbs={cAbs} supAbs={supAbs} canEdit={canEdit}/>

      {modal==="add_abs"&&canCreate&&<DisciplineModale form={form} setForm={setForm} chg={chg} eleves={elevesFiltres} ajAbs={ajAbs} setModal={setModal} envoyerPush={envoyerPush}/>}
    </div>
  );
}
