import React from "react";
import { useTranslation } from "react-i18next";
import { C, getBaremeForSection } from "../../constants";
import { getSubjectAverage } from "../../note-utils";
import { notationParAppreciations } from "../../notation-prescolaire";
import { BlocagePaiement } from "../BlocagePaiement";
import { BadgeNiveau } from "../notation/NiveauAcquisition";
import { Badge, Card, TD, THead, TR, Vide } from "../ui";

// `section` = clé de section de l'enfant (cf. sectionDeLEleve) : elle fixe le
// barème affiché (maternelle et primaire sur 10) et la formule de moyenne,
// les mêmes que sur le bulletin.
export function NotesTab({ accesBloqueParPaiement, moisImpayes, schoolInfo, onPaiements, mesNotes, matieres, eleve, eleveNom, section, c1 }) {
  const { t } = useTranslation();
  const maxNote = getBaremeForSection(section);
  const parAppreciations = notationParAppreciations(schoolInfo, section);
  return (
    <>
      <h2 style={{ margin: "0 0 16px", fontSize: 16, fontWeight: 900, color: c1 }}>{t("parent.notesTab.title", { name: eleveNom })}</h2>
      {accesBloqueParPaiement ? (
        <BlocagePaiement moisImpayes={moisImpayes} schoolInfo={schoolInfo} onPaiements={onPaiements} />
      ) : mesNotes.length === 0 ? (
        <Vide icone="📝" msg={t("parent.notesTab.none")} />
      ) : (
        matieres.map((matiere) => {
          const notesMatiere = mesNotes.filter((item) => item.matiere === matiere);
          const valeur = getSubjectAverage(notesMatiere, eleve.classe, section);
          const moyenne = (valeur || 0).toFixed(1);
          return (
            <Card key={matiere} style={{ marginBottom: 12 }}>
              <div style={{ padding: "12px 18px", borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center", gap: 10 }}>
                <strong style={{ fontSize: 13, color: c1, flex: 1 }}>{matiere}</strong>
                {parAppreciations ? <BadgeNiveau valeur={valeur} maxNote={maxNote} style={{ fontSize: 13, padding: "4px 12px" }} />
                  : <span style={{ background: Number(moyenne) >= maxNote / 2 ? "#dcfce7" : "#fee2e2", color: Number(moyenne) >= maxNote / 2 ? "#166534" : "#b91c1c", fontWeight: 900, fontSize: 13, padding: "4px 12px", borderRadius: 20 }}>{t("parent.average", { value: moyenne, max: maxNote })}</span>}
              </div>
              <div style={{ overflowX: "auto" }}>
                <div className="lc-sticky-wrap"><table className="lc-sticky-table" data-fix-left="1">
                  <THead cols={[t("parent.cols.type"), t("parent.cols.period"), parAppreciations ? t("preschoolGrading.column") : t("parent.cols.gradeOutOf", { max: maxNote })]} />
                  <tbody>
                    {notesMatiere.map((item, index) => (
                      <TR key={index}>
                        <TD><Badge color="blue">{item.type}</Badge></TD>
                        <TD>{item.periode}</TD>
                        <TD center>{parAppreciations ? <BadgeNiveau valeur={item.note} maxNote={maxNote} />
                          : <strong style={{ color: Number(item.note) >= maxNote / 2 ? C.greenDk : "#b91c1c" }}>{item.note}/{maxNote}</strong>}</TD>
                      </TR>
                    ))}
                  </tbody>
                </table></div>
              </div>
            </Card>
          );
        })
      )}
    </>
  );
}
