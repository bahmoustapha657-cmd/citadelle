import { useState, useContext } from "react";
import { C } from "../../../constants";
import { SchoolContext } from "../../../contexts/SchoolContext";
import { Btn } from "../../ui";
import { imprimerBulletinsGroupes, imprimerFicheCompositions, PERIODE_ANNEE } from "../../../reports";
import { estBloquePourImpaye } from "../../../mensualite-utils";
import { correspondRechercheRapide } from "../../../recherche-eleves";
import { notationParAppreciations } from "../../../notation-prescolaire";

// Barre d'outils des bulletins : recherche, sélecteurs période/classe et
// boutons d'impression (résultats d'évaluation, bulletins groupés).
export function BulletinsToolbar({
  t, rechercheMatricule, setRechercheMatricule, periodeB, setPeriodeB, periodes,
  filtreClasse, setFiltreClasse, classesUniq, elevesFiltres, schoolInfo, moisAnnee,
  notes, matieres, maxNote, section = "college", matieresForClasse, appreciationsParEleveB,
  batchAppr, canGenererLot, absences = [], emplois = [],
}) {
  // Format de la fiche de résultats : "simple" (moyenne générale seule) ou
  // "matieres" (une colonne de moyenne par matière, imprimée en paysage).
  const [formatFiche, setFormatFiche] = useState("simple");
  // Génération d'appréciations : facturée au jeton → plan Premium (le serveur
  // refuse aussi). Bouton laissé VISIBLE mais verrouillé : l'école doit voir
  // ce que le Premium apporte.
  const { planInfo } = useContext(SchoolContext);
  const estPremium = !!planInfo?.estPremium;
  // La fiche de résultats classe les élèves sur leur moyenne : sans objet
  // dans une maternelle notée par appréciations.
  const avecResultats = !notationParAppreciations(schoolInfo, section);
  return (
    <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:16,flexWrap:"wrap"}}>
      <strong style={{fontSize:14,color:C.blueDark,flex:1}}>{t("school.bulletins.title")}</strong>
      <input placeholder={t("school.bulletins.searchByMatricule")}
        value={rechercheMatricule||""} onChange={e=>setRechercheMatricule(e.target.value)}
        style={{border:"1px solid #b0c4d8",borderRadius:7,padding:"6px 10px",fontSize:12,width:200}}/>
      <select value={periodeB} onChange={e=>setPeriodeB(e.target.value)}
        style={{border:"1px solid #b0c4d8",borderRadius:7,padding:"6px 10px",fontSize:12,background:"#fff"}}>
        {periodes.map(p=><option key={p} value={p}>{p}</option>)}
        <option value={PERIODE_ANNEE}>🏁 {t("reports.annual")}</option>
      </select>
      <select value={filtreClasse} onChange={e=>setFiltreClasse(e.target.value)}
        style={{border:"1px solid #b0c4d8",borderRadius:7,padding:"6px 10px",fontSize:12,background:"#fff"}}>
        <option value="all">{t("common.all")}</option>
        {classesUniq.map(c=><option key={c}>{c}</option>)}
      </select>
      {avecResultats && <><select value={formatFiche} onChange={e=>setFormatFiche(e.target.value)}
        title={t("school.bulletins.resultsFormatHelp")}
        style={{border:"1px solid #b0c4d8",borderRadius:7,padding:"6px 10px",fontSize:12,background:"#fff"}}>
        <option value="simple">{t("school.bulletins.resultsFormatSimple")}</option>
        <option value="matieres">{t("school.bulletins.resultsFormatDetailed")}</option>
      </select>
      <Btn v="success" onClick={()=>{
        const elevesC=(filtreClasse==="all"?elevesFiltres:elevesFiltres.filter(e=>e.classe===filtreClasse))
          .filter(e=>!estBloquePourImpaye(schoolInfo, e, moisAnnee, schoolInfo?.anneeScolaire));
        imprimerFicheCompositions(filtreClasse,periodeB,notes,matieres,elevesC,maxNote,schoolInfo,periodes,matieresForClasse,formatFiche);
      }}>
        {t("school.bulletins.evaluationResults")}
      </Btn></>}
      <Btn v="vert" onClick={()=>{
        const elevesBtn=elevesFiltres
          .filter(e=>correspondRechercheRapide(e, rechercheMatricule))
          .filter(e=>!estBloquePourImpaye(schoolInfo, e, moisAnnee, schoolInfo?.anneeScolaire));
        imprimerBulletinsGroupes(elevesBtn,notes,matieres,periodeB,section,maxNote,schoolInfo,filtreClasse==="all"?"Toutes classes":filtreClasse,matieresForClasse,appreciationsParEleveB(periodeB),periodes,{absences,emplois});
      }}>
        {t("school.bulletins.allBulletins")} {filtreClasse!=="all"?`— ${filtreClasse}`:""}
      </Btn>
      {canGenererLot && batchAppr && (
        <Btn v="vert" sm onClick={batchAppr.lancer} disabled={batchAppr.running || !estPremium}
          title={estPremium
            ? "Génère par IA une appréciation pour chaque élève affiché qui n'en a pas encore (période sélectionnée)"
            : "Fonctionnalité incluse dans le plan Premium."}>
          {batchAppr.running
            ? `✨ Génération… ${batchAppr.progress.done}/${batchAppr.progress.total}`
            : estPremium
              ? "✨ Générer les appréciations (IA)"
              : "🔒 Générer les appréciations (Premium)"}
        </Btn>
      )}
    </div>
  );
}
