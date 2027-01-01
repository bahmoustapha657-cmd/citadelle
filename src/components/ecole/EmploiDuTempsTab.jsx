import { useTranslation } from "react-i18next";
import { Btn, Vide, Chargement } from "../ui";
import { useEdtTab } from "./edt/use-edt-tab";
import { EdtToolbar } from "./edt/EdtToolbar";
import { EdtGrille } from "./edt/EdtGrille";
import { EdtListe } from "./edt/EdtListe";
import { CelluleModale } from "./edt/CelluleModale";
import { EdtGeneralModale } from "./edt/EdtGeneralModale";
import { EdtModeleModale } from "./edt/EdtModeleModale";
import { EdtTitulaireBandeau } from "./edt/EdtTitulaireBandeau";
import { getJoursOuvrables } from "./edt/edt-utils";
import { PropositionsCarte } from "../edt-proposition/PropositionsCarte";

// Onglet emploi du temps : consomme useEdtTab puis aiguille vers la barre
// d'outils, la vue grille ou liste, et les modales (cellule + EDT général).
export function EmploiDuTempsTab({
  maxNote,
  section,
  canCreate,
  canEdit,
  isPrimarySection,
  form,
  setForm,
  chg,
  filtreClasse,
  setFiltreClasse,
  classes,
  matieres,
  ens,
  emplois,
  cEmp,
  ajEmp,
  modEmp,
  supEmp,
  propositionsEdt = null,
  annee = "",
}) {
  const { t } = useTranslation();
  const h = useEdtTab({ maxNote, section, classes, matieres, ens, emplois, filtreClasse, ajEmp, supEmp });

  return <div>
    {/* Maternelle et primaire : emplois du temps proposés par les titulaires. */}
    {propositionsEdt?.actif && classes.length > 0 && !cEmp && (
      <PropositionsCarte suivi={propositionsEdt} section={section} classes={classes} ens={ens} emplois={emplois} matieres={matieres}
        jours={getJoursOuvrables(h.schoolInfo, section)} annee={annee} toast={h.toast} voirClasse={setFiltreClasse} />
    )}
    <EdtToolbar h={h} maxNote={maxNote} canCreate={canCreate} setFiltreClasse={setFiltreClasse} setEdtDuree={h.setEdtDuree} edtDuree={h.edtDuree} />

    {classes.length > 0 && !cEmp && h.parTitulaire && <EdtTitulaireBandeau h={h} canEdit={canEdit} modEmp={modEmp} />}

    {canCreate && !cEmp && h.avecModele && !h.emploisClasse.some((c) => c.type !== "recreation") && (
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", background: "#eaf4e0", border: "1px solid #86efac", color: "#14532d", borderRadius: 10, padding: "11px 15px", marginBottom: 12, fontSize: 13, textAlign: "start" }}>
        <span style={{ flex: "1 1 260px" }}>📘 {t("modeleEdt.vide", { classe: h.classeEdtActuelle })}</span>
        <Btn v="success" onClick={() => h.setModeleOuvert(true)}>{t("modeleEdt.voir")}</Btn>
      </div>
    )}

    {classes.length === 0
      ? <Vide icone="📅" msg="Créez d'abord des classes" />
      : cEmp ? <Chargement />
      : h.edtVueGrille
        ? <EdtGrille h={h} emplois={emplois} canCreate={canCreate} canEdit={canEdit} setForm={setForm} />
        : <EdtListe h={h} canEdit={canEdit} setForm={setForm} supEmp={supEmp} />}

    <CelluleModale
      edtCellule={h.edtCellule} setEdtCellule={h.setEdtCellule} canCreate={canCreate} canEdit={canEdit}
      form={form} setForm={setForm} chg={chg}
      classeEdtActuelle={h.classeEdtActuelle} matieres={matieres} ens={ens} emplois={emplois} isPrimarySection={isPrimarySection}
      parTitulaire={h.parTitulaire} titulaire={h.titulaire} emploisClasse={h.emploisClasse} multigrade={h.multigrade}
      ajEmp={ajEmp} modEmp={modEmp} supEmp={supEmp} toast={h.toast}
    />

    {h.modeleOuvert && canCreate && h.avecModele && !cEmp && (
      <EdtModeleModale key={h.classeEdtActuelle} h={h} classes={classes} ens={ens} emplois={emplois} matieres={matieres}
        ajEmp={ajEmp} supEmp={supEmp} canEdit={canEdit} fermer={() => h.setModeleOuvert(false)} />
    )}

    <EdtGeneralModale
      edtGeneralOuvert={h.edtGeneralOuvert} setEdtGeneralOuvert={h.setEdtGeneralOuvert}
      classes={classes} classesTriees={h.classesTriees} emplois={emplois}
      TRANCHES={h.TRANCHES_GENERAL} nbTranches={h.nbTranchesGeneral}
      matCouleur={h.matCouleur} findEns={h.findEns} schoolInfo={h.schoolInfo} jours={h.joursGeneral}
    />
  </div>;
}
