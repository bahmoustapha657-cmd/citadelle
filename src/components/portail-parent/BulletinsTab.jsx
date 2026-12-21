import React from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../constants";
import { imprimerBulletin } from "../../reports";
import { bilanEleve, notationParAppreciations } from "../../notation-prescolaire";
import { BlocagePaiement } from "../BlocagePaiement";
import { BadgeNiveau, BilanNiveaux } from "../notation/NiveauAcquisition";
import { Badge, Card, TD, THead, TR, Vide } from "../ui";
import { computeBulletinPeriode } from "./portail-parent-derive";

// `section` = clé de section de l'enfant (cf. sectionDeLEleve) : elle part
// telle quelle à l'impression et fixe le barème affiché (maternelle et
// primaire sur 10).
export function BulletinsTab({ accesBloqueParPaiement, moisImpayes, schoolInfo, onPaiements, periodes, mesNotes, eleve, eleveNom, section, c1, c2 }) {
  const { t } = useTranslation();
  const parAppreciations = notationParAppreciations(schoolInfo, section);
  return (
    <>
      <h2 style={{ margin: "0 0 16px", fontSize: 16, fontWeight: 900, color: c1 }}>{t("parent.bullTab.title")}</h2>
      {accesBloqueParPaiement && <BlocagePaiement moisImpayes={moisImpayes} schoolInfo={schoolInfo} onPaiements={onPaiements} />}
      {!accesBloqueParPaiement && <>
        {periodes.map((periode) => {
          const notesPeriode = mesNotes.filter((item) => item.periode === periode);
          if (notesPeriode.length === 0) return null;
          const { matieres, moyenne, maxNote } = computeBulletinPeriode(notesPeriode, eleve, section);
          return (
            <Card key={periode} style={{ marginBottom: 12 }}>
              <div style={{ padding: "12px 18px", background: `linear-gradient(135deg,${c1},${c1}cc)`, borderRadius: "14px 14px 0 0", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <strong style={{ color: "#fff", fontSize: 14 }}>{t("parent.bullTab.period", { period: periode })}</strong>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  {parAppreciations
                    ? <BilanNiveaux bilan={bilanEleve(notesPeriode, eleve, matieres, { periode, maxNote, section })} style={{ color: "#fff" }} />
                    : <span style={{ background: c2, color: "#fff", fontWeight: 900, fontSize: 13, padding: "4px 14px", borderRadius: 20 }}>{t("parent.average", { value: (moyenne || 0).toFixed(1), max: maxNote })}</span>}
                  <button
                    onClick={() => imprimerBulletin(
                      { ...eleve, nom: eleve.nom || eleveNom.split(" ").slice(-1)[0] || eleveNom, prenom: eleve.prenom || eleveNom.split(" ").slice(0, -1).join(" ") },
                      notesPeriode,
                      matieres,
                      periode,
                      section,
                      maxNote,
                      schoolInfo,
                    )}
                    style={{ background: "rgba(255,255,255,0.2)", border: "1px solid rgba(255,255,255,0.4)", color: "#fff", padding: "4px 10px", borderRadius: 8, fontSize: 11, cursor: "pointer", fontWeight: 700 }}
                  >
                    {t("common.print")}
                  </button>
                </div>
              </div>
              <div className="lc-sticky-wrap"><table className="lc-sticky-table" data-fix-left="1">
                <THead cols={[t("parent.cols.subject"), t("parent.cols.type"), parAppreciations ? t("preschoolGrading.column") : t("parent.cols.gradeOutOf", { max: maxNote })]} />
                <tbody>
                  {notesPeriode.map((item, index) => (
                    <TR key={index}>
                      <TD bold>{item.matiere}</TD>
                      <TD><Badge color="blue">{item.type}</Badge></TD>
                      <TD center>{parAppreciations ? <BadgeNiveau valeur={item.note} maxNote={maxNote} />
                        : <strong style={{ color: Number(item.note) >= maxNote / 2 ? C.greenDk : "#b91c1c" }}>{item.note}/{maxNote}</strong>}</TD>
                    </TR>
                  ))}
                </tbody>
              </table></div>
            </Card>
          );
        })}
        {mesNotes.length === 0 && <Vide icone="📄" msg={t("parent.bullTab.none")} />}
      </>}
    </>
  );
}
