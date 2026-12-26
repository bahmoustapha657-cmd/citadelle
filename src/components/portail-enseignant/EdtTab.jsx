import { useTranslation } from "react-i18next";
import { Btn } from "../ui";
import { EdtSemaine } from "../edt-portail/EdtSemaine";
import { heuresSemaine } from "../../edt-portail";

// Emploi du temps de l'enseignant : grille de la semaine (ou une journée à la
// fois sur téléphone), une couleur par classe.
// Titulaire (maternelle, primaire) : `invite` mène à la préparation de son
// emploi du temps, et les récréations de sa classe (`classesEdt`), qui ne
// portent aucun nom d'enseignant, complètent sa semaine.
// `ouvrirLecons` : Guinée Éducation range les leçons sur ce même emploi du temps.
export function EdtTab({ c1, matiere, emplois, joursOuvrables, imprimerEdt, classesEdt = [], invite = null, ouvrirLecons }) {
  const { t } = useTranslation();
  const cours = emplois.filter((c) => c.type !== "recreation");
  const classes = new Set(cours.map((c) => c.classe).filter(Boolean));
  const recreations = new Map(classesEdt.flatMap((c) => c.actuels)
    .filter((c) => c.type === "recreation").map((c) => [`${c.jour}-${c.heureDebut}`, c]));
  const semaine = emplois.length ? [...emplois, ...recreations.values()] : emplois;
  return (
    <>
      {invite}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: c1 }}>{t("teacher.edt.title")}</h2>
          {cours.length > 0 && (
            <div style={{ fontSize: 12, color: "#64748b", marginTop: 3 }}>
              {t("teacher.edt.summary", { count: cours.length, hours: heuresSemaine(emplois) })} · {t(classes.size > 1 ? "teacher.edt.classMany" : "teacher.edt.classOne", { count: classes.size })}
            </div>
          )}
        </div>
        {emplois.length > 0 && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {cours.length > 0 && <Btn sm onClick={ouvrirLecons}>📚 {t("edtProposition.mesLecons")} <span aria-hidden="true">↗</span></Btn>}
            <Btn sm v="ghost" onClick={imprimerEdt}>🖨️ {t("teacher.edt.print")}</Btn>
          </div>
        )}
      </div>
      <EdtSemaine emplois={semaine} joursOuvrables={joursOuvrables} mode="enseignant" matiereParDefaut={matiere} c1={c1} />
    </>
  );
}
