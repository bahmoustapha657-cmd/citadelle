import { useContext, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../constants";
import { SchoolContext } from "../../contexts/SchoolContext";
import { Btn } from "../ui";
import { EnseignementsStats } from "./enseignements-tab/EnseignementsStats";
import { EnseignementsTable } from "./enseignements-tab/EnseignementsTable";
import { EnseignementsModale } from "./enseignements-tab/EnseignementsModale";
import { LeconsDeclareesCarte } from "../declarations-lecons/LeconsDeclareesCarte";
import { BoutonClair } from "../declarations-lecons/BoutonClair";
import { jourCourt, messageEchec } from "../declarations-lecons/textes";

export function EnseignementsTab({
  enseignements, cEng, ajEng, modEng, supEng, classes, ens, matieres,
  form, setForm, modal, setModal, canCreate, canEdit,
  // Leçons déclarées dans Pédagogue (use-declarations-lecons) ; `payeeALHeure` :
  // une heure « Non effectué » se retire de la paie dans cette section.
  declarees = null, payeeALHeure = false,
}) {
  const { t } = useTranslation();
  const { toast } = useContext(SchoolContext);
  const chg = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));
  const declarations = declarees?.cahier;
  // Le chef reprend une décision : la leçon redevient « à vérifier ».
  const reprendre = async (declaration) => {
    const echec = await declarees.decider([declaration], "");
    toast(echec ? messageEchec(echec, t) : t("lessonReports.saved"), echec ? "error" : "success");
  };
  const lignes = useMemo(() => [...enseignements, ...(declarations || [])], [enseignements, declarations]);

  return (
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
        <strong style={{fontSize:14,color:C.blueDark}}>{t("school.teachings.title")} ({lignes.length})</strong>
        {canCreate&&<Btn onClick={()=>{setForm({type:"Cours",statut:"Effectué"});setModal("add_eng");}}>+ {t("common.add")}</Btn>}
      </div>

      <LeconsDeclareesCarte suivi={declarees} peutDecider={canCreate} payeeALHeure={payeeALHeure}/>

      <EnseignementsStats enseignements={enseignements}/>

      <EnseignementsTable enseignements={lignes} cEng={cEng} supEng={supEng} canEdit={canEdit} setForm={setForm} setModal={setModal}
        reprendre={canCreate&&declarees?.actif?reprendre:null}/>
      {declarees?.actif&&declarees.utilise&&declarees.depuis&&<div style={{textAlign:"center",marginTop:10}}>
        <BoutonClair disabled={declarees.chargement} onClick={declarees.voirAvant}>{t("lessonReports.older",{jour:jourCourt(declarees.depuis)})}</BoutonClair>
      </div>}

      {(modal==="add_eng"&&canCreate||(modal==="edit_eng"&&canEdit))&&<EnseignementsModale
        form={form} chg={chg} modal={modal} setModal={setModal}
        ens={ens} matieres={matieres} classes={classes} ajEng={ajEng} modEng={modEng}
      />}
    </div>
  );
}
