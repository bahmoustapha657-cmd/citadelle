import { useTranslation } from "react-i18next";
import { nomAffiche } from "../../../ordre-eleves";
import { arrondi } from "../../../ajustement-notes";
import { libelleMoisCode } from "../../../i18n/libelles";
import { NoteSaisie, PastilleNote } from "./PastilleNote";
import { libelleEvaluation } from "./libelle-evaluation";

const FOND = "linear-gradient(135deg,var(--sc1),var(--sc1-dk))";
const enTete = {
  padding: "8px 10px", color: "rgba(255,255,255,0.92)", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap",
  background: FOND, position: "sticky", top: 0, zIndex: 3, textAlign: "center", verticalAlign: "bottom",
};
const sousTitre = { fontSize: 10, fontWeight: 500, opacity: 0.8, maxWidth: 130, marginInline: "auto", overflow: "hidden", textOverflow: "ellipsis" };
const lien = { background: "none", border: "none", padding: 0, font: "inherit", color: "inherit", cursor: "pointer", textDecoration: "underline dotted", textUnderlineOffset: 3 };

// Élèves en lignes. Sans `matiere` : une colonne par matière (moyenne, puis
// chaque note en petit). Avec : une colonne par évaluation de cette matière.
export function TableNotesClasse({ vue, matiere = "", maxNote, parAppreciations = false, triEleves, ouvrirEleve, ouvrirMatiere }) {
  const { t } = useTranslation();
  const choisie = matiere ? vue.matieres.find((m) => m.nom === matiere) : null;
  const avecMoyenne = !parAppreciations;
  const enseignants = (m) => m.enseignants.join(", ");

  return (
    <div>
      {choisie && (
        <p style={{ margin: "0 0 8px", fontSize: 13, color: "var(--lc-text)" }}>
          <strong>{choisie.nom}</strong>
          {choisie.enseignants.length > 0 && <span style={{ color: "var(--lc-text-muted)" }}> · {t("classGrades.enteredBy", { nom: enseignants(choisie) })}</span>}
          {choisie.horsClasse && <span style={{ color: "#b45309" }}> · {t("classGrades.outside")}</span>}
        </p>
      )}
      <div style={{ overflow: "auto", maxHeight: "calc(100vh - 300px)", minHeight: 240, border: "1px solid var(--lc-border)", borderRadius: 8 }}>
        <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0 }}>
          <thead>
            <tr>
              <th style={{ ...enTete, insetInlineStart: 0, zIndex: 4, textAlign: "start", minWidth: 140 }}>{t("classGrades.student")}</th>
              {avecMoyenne && <th style={enTete}>{t("classGrades.average")}<div dir="ltr" style={sousTitre}>/{maxNote}</div></th>}
              {choisie
                ? choisie.evaluations.map((ev) => (
                  <th key={ev.cle} style={enTete}>
                    {ev.libelle}
                    {(ev.mois || ev.sansMois) && <div style={sousTitre}>{ev.mois ? libelleMoisCode(ev.mois) : t("classGrades.noMonth")}</div>}
                  </th>
                ))
                : vue.matieres.map((m) => (
                  <th key={m.nom} style={{ ...enTete, fontStyle: m.horsClasse ? "italic" : "normal" }}>
                    <button type="button" style={lien} onClick={() => ouvrirMatiere(m.nom)} title={m.horsClasse ? t("classGrades.outside") : t("classGrades.openSubject")}>{m.nom}</button>
                    {m.enseignants.length > 0 && <div style={sousTitre} title={enseignants(m)}>{enseignants(m)}</div>}
                  </th>
                ))}
            </tr>
          </thead>
          <tbody>
            {vue.lignes.map((ligne, i) => {
              const fond = i % 2 ? "var(--lc-surface-alt, #f8fafc)" : "var(--lc-surface, #fff)";
              const cellule = { padding: "6px 10px", textAlign: "center", borderTop: "1px solid var(--lc-border-soft)", background: fond, fontSize: 12.5 };
              return (
                <tr key={ligne.eleve._id}>
                  <th scope="row" style={{ ...cellule, textAlign: "start", position: "sticky", insetInlineStart: 0, zIndex: 1, color: "var(--lc-text)", fontWeight: 700, minWidth: 140, maxWidth: 220 }}>
                    <button type="button" style={{ ...lien, textAlign: "start" }} onClick={() => ouvrirEleve(ligne.eleve._id)} title={t("classGrades.openStudent")}>{nomAffiche(ligne.eleve, triEleves)}</button>
                    {ligne.parti && <span style={{ marginInlineStart: 6, fontSize: 10, color: "#b45309", fontWeight: 600 }}>{t("classGrades.left")}</span>}
                  </th>
                  {avecMoyenne && (
                    <td style={cellule}>
                      <PastilleNote valeur={choisie ? ligne.matieres[choisie.nom]?.moyenne : ligne.moyenne} maxNote={maxNote} />
                    </td>
                  )}
                  {choisie
                    ? choisie.evaluations.map((ev) => {
                      const siennes = (ligne.matieres[choisie.nom]?.notes || []).filter((n) => n.evaluation.cle === ev.cle);
                      return (
                        <td key={ev.cle} style={cellule}>
                          {siennes.length === 0 ? <PastilleNote valeur={null} /> : (
                            <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 4, justifyContent: "center" }}>
                              {siennes.map(({ note }) => <NoteSaisie key={note._id} note={note} maxNote={maxNote} parAppreciations={parAppreciations} />)}
                            </span>
                          )}
                        </td>
                      );
                    })
                    : vue.matieres.map((m) => {
                      const sienne = ligne.matieres[m.nom];
                      return (
                        <td key={m.nom} style={cellule} title={sienne && !parAppreciations ? sienne.notes.map((n) => `${libelleEvaluation(n.evaluation)} : ${arrondi(n.note.note)}`).join("\n") : undefined}>
                          <PastilleNote valeur={sienne?.moyenne} maxNote={maxNote} parAppreciations={parAppreciations} court />
                          {!parAppreciations && sienne?.notes.length > 1 && (
                            <div dir="ltr" style={{ marginTop: 3, fontSize: 11, color: "var(--lc-text-muted)", whiteSpace: "nowrap" }}>
                              {sienne.notes.map((n) => arrondi(n.note.note)).join(" · ")}
                            </div>
                          )}
                        </td>
                      );
                    })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
