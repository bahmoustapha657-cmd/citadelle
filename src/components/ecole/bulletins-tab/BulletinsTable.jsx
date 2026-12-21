import { useMemo } from "react";
import { C } from "../../../constants";
import { Badge, Btn, Card, TD, TR, Vide } from "../../ui";
import { imprimerBulletin } from "../../../reports";
import { getGeneralAverage, getSubjectAverage } from "../../../note-utils";
import { estBloquePourImpaye } from "../../../mensualite-utils";
import { indexerNotesParEleve, notesDeLEleve } from "../../../note-index";
import { getMention } from "../../../reports/bulletins/bulletin-format";
import { creerMatieresComptees } from "../../../reports/bulletins/bulletin-helpers";
import { nomAffiche } from "../../../ordre-eleves";
import { bilanEleve, notationParAppreciations } from "../../../notation-prescolaire";
import { BilanNiveaux } from "../../notation/NiveauAcquisition";
import { PERIODE_ANNEE } from "../../../reports/bulletins/annual-notes";
import { consigneNiveaux } from "./consigne-niveaux";

// Table des bulletins : moyenne générale, mention, accès à l'appréciation et
// impression individuelle (bloquée si frais impayés).
//
// `section` part à l'impression comme niveau. Il valait `avecEns ? "college"
// : "primaire"`, donc TOUJOURS "college" — le bulletin imprimé du primaire
// calculait ses moyennes avec la formule du secondaire (cours + 2×compo)/3 et
// portait le code statistique du secondaire, alors que la moyenne affichée
// juste à côté, elle, déduit la section de la classe. Deux chiffres pour un
// même élève.
export function BulletinsTable({
  t, elevesB, notes, notesStats, matieresForClasse, periodeB, periodes, schoolInfo, moisAnnee,
  maxNote, section = "college", eleves, canCreate, canEdit, getAppreciation, setForm, setModal,
  absences = [], emplois = [],
}) {
  // notesStats = notes réelles en mode période ; notes annuelles synthétiques
  // en mode « fin d'année » (pour l'affichage des moyennes et le contexte IA).
  // `notes` reste les notes réelles (impression, qui gère l'annuel elle-même).
  const notesAff = notesStats || notes;
  // Maternelle par appréciations : le bilan des niveaux remplace moyenne et
  // mention, sur les notes réelles (l'année = ses seules périodes notées).
  const parAppreciations = notationParAppreciations(schoolInfo, section);
  const optionsNiveaux = { periode: periodeB === PERIODE_ANNEE ? null : periodeB, maxNote, section };
  // Index eleveId → notes de la période : construit une seule fois par jeu de
  // données au lieu d'un filter complet par élève (cf. src/note-index.js).
  const notesParEleve = useMemo(
    () => indexerNotesParEleve(notesAff, periodeB),
    [notesAff, periodeB],
  );
  // Moyenne affichée = moyenne du bulletin : seules les matières notées dans
  // la classe sur la période comptent.
  const matieresComptees = useMemo(
    () => creerMatieresComptees({ eleves, notes: notesAff, periode: periodeB, matieresForClasse }),
    [eleves, notesAff, periodeB, matieresForClasse],
  );
  if (elevesB.length===0) return <Vide icone="📊" msg={t("school.bulletins.noStudent")}/>;
  return (
    <Card><div style={{maxHeight:"calc(100vh - 320px)",minHeight:280,overflow:"auto"}}>
      <table style={{width:"100%",borderCollapse:"separate",borderSpacing:0}}>
        {(()=>{
          const cols = [t("school.bulletins.matricule"),t("school.bulletins.student"),t("school.bulletins.class"),...(parAppreciations?[t("preschoolGrading.levelsColumn")]:[t("school.bulletins.average"),t("school.bulletins.mention")]),t("school.bulletins.appreciation"),t("school.bulletins.bulletin")];
          const thBase = {textAlign:"start",padding:"10px 13px",fontSize:10,fontWeight:700,color:"rgba(255,255,255,0.9)",textTransform:"uppercase",letterSpacing:"0.08em",whiteSpace:"nowrap",borderBottom:"2px solid var(--sc2)",background:"linear-gradient(135deg,var(--sc1),var(--sc1-dk))",position:"sticky",top:0};
          return (
            <thead>
              <tr>
                <th style={{...thBase,left:0,zIndex:4}}>{cols[0]}</th>
                <th style={{...thBase,left:95,zIndex:4}}>{cols[1]}</th>
                {cols.slice(2).map((c,i)=>(<th key={i} style={{...thBase,zIndex:3}}>{c}</th>))}
              </tr>
            </thead>
          );
        })()}
      <tbody>{elevesB.map((e,rowIdx)=>{
        const notesE=notesDeLEleve(notesParEleve,e._id);
        const moyenneGenerale = getGeneralAverage(notesE, matieresComptees(e.classe), e.classe);
        const moyGene=moyenneGenerale!=null?moyenneGenerale.toFixed(2):"—";
        // Mention EN POURCENTAGE du barème : le primaire et le préscolaire
        // sont notés sur 10, pas sur 20. Les seuils figés à 16/14/12/10
        // rendaient « Insuffisant » un élève de primaire à 8,5/10.
        const mention=moyGene==="—"?"—":getMention(moyGene,maxNote);
        // Fiche courante = année officielle : un élève parti n'y doit que ses mois
        // d'avant le départ.
        const eleveImpayeBloq = estBloquePourImpaye(schoolInfo, e, moisAnnee, schoolInfo?.anneeScolaire);
        const apprec=getAppreciation(e._id,periodeB);
        const apprecTexte=apprec?.texte||"";
        // Background sticky alterné pour préserver le zébrage
        const stickyBg = rowIdx%2===0 ? "var(--lc-surface)" : "var(--lc-surface-alt, #f8fafc)";
        return <TR key={e._id}>
          <TD style={{position:"sticky",left:0,zIndex:1,background:stickyBg}}><span style={{fontSize:11,fontFamily:"monospace",background:"#e0ebf8",padding:"2px 5px",borderRadius:4,color:C.blue,fontWeight:700}}>{e.matricule||"—"}</span></TD>
          <TD bold style={{position:"sticky",left:95,zIndex:1,background:stickyBg,boxShadow:"inset -1px 0 0 var(--lc-border-soft)"}}>{nomAffiche(e, schoolInfo?.triEleves)}</TD>
          <TD><Badge color="blue">{e.classe}</Badge></TD>
          {parAppreciations
            ? <TD><BilanNiveaux bilan={bilanEleve(notes,e,matieresForClasse(e.classe),optionsNiveaux)}/></TD>
            : <>
              <TD><span style={{fontWeight:800,fontSize:14,color:moyGene!=="—"&&Number(moyGene)>=maxNote/2?C.greenDk:"#b91c1c"}}>{moyGene}/{maxNote}</span></TD>
              <TD><Badge color={mention==="Très Bien"||mention==="Bien"?"vert":mention==="Assez Bien"||mention==="Passable"?"blue":"red"}>{mention}</Badge></TD>
            </>}
          <TD>
            {(canCreate||canEdit)
              ? <Btn sm v={apprecTexte?"vert":"ghost"} title={apprecTexte||t("school.bulletins.addAppreciation")} onClick={()=>{
                  const matieresE=matieresForClasse(e.classe);
                  const notesMatieres=matieresE.map(m=>({matiere:m.nom,moyenne:getSubjectAverage(notesE.filter(n=>n.matiere===m.nom),e.classe)})).filter(x=>x.moyenne!=null);
                  setForm({eleveId:e._id,nomComplet:`${e.nom} ${e.prenom}`,classe:e.classe,texte:apprecTexte,
                    ...(parAppreciations
                      ? {moyenne:"—",mention:"",notesMatieres:[],niveaux:consigneNiveaux(notes,e,matieresE,optionsNiveaux)}
                      : {moyenne:moyGene,mention,notesMatieres,niveaux:""})});
                  setModal("apprec");
                }}>
                  {apprecTexte?t("school.bulletins.editAppreciation"):t("school.bulletins.addAppreciation")}
                </Btn>
              : (apprecTexte
                  ? <span title={apprecTexte} style={{fontSize:11,color:"#374151",fontStyle:"italic",display:"inline-block",maxWidth:200,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{apprecTexte}</span>
                  : <span style={{fontSize:11,color:"#9ca3af",fontStyle:"italic"}}>—</span>)
            }
          </TD>
          <TD>{eleveImpayeBloq
            ? <span title="Frais impayés — impression bloquée" style={{fontSize:18}}>🔒</span>
            : <Btn sm v="amber" onClick={()=>imprimerBulletin(e,notes,matieresForClasse(e.classe),periodeB,section,maxNote,schoolInfo,{allEleves:eleves,allNotes:notes,appreciation:apprecTexte,periodes,absences,emplois})}>{t("school.bulletins.printBulletin")}</Btn>
          }</TD>
        </TR>;
      })}</tbody>
      </table>
    </div></Card>
  );
}
