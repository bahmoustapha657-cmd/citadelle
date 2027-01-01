import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modale } from "../../ui";
import { nomAffiche } from "../../../ordre-eleves";
import { localeCourante } from "../../../i18n";
import { NoteSaisie, PastilleNote } from "./PastilleNote";
import { libelleEvaluation } from "./libelle-evaluation";
import { preparerNotesClasse } from "./notes-par-classe";

const jour = (ms) => (ms ? new Date(ms).toLocaleDateString(localeCourante()) : "");

// Toutes les notes d'un élève sur une période, matière par matière : chaque
// évaluation, qui l'a saisie et quand. Période changeable sur place.
export function DetailEleveModale({ fermer, eleveId, source, periodes, periodeInitiale, maxNote, parAppreciations = false }) {
  const { t } = useTranslation();
  const [periode, setPeriode] = useState(periodeInitiale);
  const { eleves, notes, matieresForClasse, classe, section, schoolInfo, moisAnnee } = source;
  const vue = useMemo(
    () => preparerNotesClasse({ eleves, notes, matieresForClasse, classe, periode, section, schoolInfo, moisAnnee }),
    [eleves, notes, matieresForClasse, classe, periode, section, schoolInfo, moisAnnee],
  );
  // Un élève parti n'a pas de ligne sur une période où il n'a pas de note.
  const eleve = eleves.find((e) => e._id === eleveId);
  const ligne = vue.lignes.find((l) => l.eleve._id === eleveId);
  const manquantes = vue.matieres.filter((m) => !m.horsClasse && !ligne?.matieres[m.nom]).map((m) => m.nom);

  return (
    <Modale titre={`${nomAffiche(eleve, schoolInfo?.triEleves)} · ${classe}`} fermer={fermer} large>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 14 }}>
        <select aria-label={t("classGrades.period")} value={periode} onChange={(e) => setPeriode(e.target.value)}
          style={{ border: "1px solid #b0c4d8", borderRadius: 7, padding: "7px 10px", fontSize: 13, background: "var(--lc-input-bg)", color: "var(--lc-text)" }}>
          {periodes.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        {!parAppreciations && ligne?.moyenne != null && (
          <span style={{ fontSize: 13, fontWeight: 700 }}>{t("classGrades.average")} <PastilleNote valeur={ligne.moyenne} maxNote={maxNote} grande /> <span dir="ltr">/{maxNote}</span></span>
        )}
      </div>

      {!ligne?.nb && <p style={{ fontSize: 13, color: "var(--lc-text-muted)" }}>{t("classGrades.noneStudent", { periode })}</p>}

      {ligne?.nb > 0 && manquantes.length > 0 && (
        <p style={{ margin: "0 0 12px", padding: "8px 12px", borderRadius: 8, background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", fontSize: 12 }}>
          <strong>{t("classGrades.missing")}</strong> {manquantes.join(", ")}
        </p>
      )}

      {ligne?.nb > 0 && vue.matieres.filter((m) => ligne.matieres[m.nom]).map((m) => (
        <section key={m.nom} style={{ border: "1px solid var(--lc-border)", borderRadius: 10, marginBottom: 10, overflow: "hidden" }}>
          <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "8px 12px", background: "var(--lc-surface-alt, #f8fafc)" }}>
            <strong style={{ fontSize: 13 }}>{m.nom}{m.horsClasse && <span style={{ fontWeight: 500, fontSize: 11, color: "#b45309" }}> · {t("classGrades.outside")}</span>}</strong>
            <PastilleNote valeur={ligne.matieres[m.nom].moyenne} maxNote={maxNote} parAppreciations={parAppreciations} />
          </header>
          {ligne.matieres[m.nom].notes.map(({ note, evaluation }) => (
            <div key={note._id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "7px 12px", borderTop: "1px solid var(--lc-border-soft)" }}>
              <div style={{ fontSize: 12.5 }}>
                {libelleEvaluation(evaluation)}{evaluation.sansMois && ` · ${t("classGrades.noMonth")}`}
                <div style={{ fontSize: 11, color: "var(--lc-text-muted)" }}>
                  {/* <bdi> : en arabe, la date et le nom se mélangeraient. */}
                  {note.enseignantNom && <bdi>{t("classGrades.enteredBy", { nom: note.enseignantNom })}</bdi>}
                  {note.enseignantNom && note.createdAt && " · "}
                  <bdi>{jour(note.createdAt)}</bdi>
                </div>
              </div>
              <NoteSaisie note={note} maxNote={maxNote} parAppreciations={parAppreciations} />
            </div>
          ))}
        </section>
      ))}
    </Modale>
  );
}
