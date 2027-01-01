import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { comparerClassesParNiveau, estSorti } from "../../../constants";
import { Chargement, Vide } from "../../ui";
import { NIVEAUX_ACQUISITION } from "../../../notation-prescolaire";
import { libelleNiveau, libelleNiveauCourt } from "../../../i18n/libelles";
import { periodeAConsulter, preparerNotesClasse } from "./notes-par-classe";
import { TableNotesClasse } from "./TableNotesClasse";
import { DetailEleveModale } from "./DetailEleveModale";

// Consultation des notes d'une classe (direction, chefs de section) : toutes
// les matières d'un coup d'œil, ou une seule avec chacune de ses évaluations ;
// le nom d'un élève ouvre ses notes. Rien ne se modifie ici.
// La classe est celle de la grille : on passe de la lecture à la saisie sans la
// rechoisir. La période, non : relire T1 ne doit pas faire saisir sous T1.
export function NotesParClasse({
  cN, eleves, notes, matieresForClasse, periodes, periodeSaisie, moisAnnee = [], section, schoolInfo,
  maxNote, parAppreciations = false, grilleClasse, setGrilleClasse, consultation, setConsultation,
}) {
  const { t } = useTranslation();
  const [eleveOuvert, setEleveOuvert] = useState(null);

  const effectifs = useMemo(() => {
    const parClasse = new Map();
    for (const e of eleves) if (e.classe && !estSorti(e)) parClasse.set(e.classe, (parClasse.get(e.classe) || 0) + 1);
    return new Map([...parClasse].sort(([a], [b]) => comparerClassesParNiveau(a, b)));
  }, [eleves]);
  const classes = [...effectifs.keys()];
  const classe = effectifs.has(grilleClasse) ? grilleClasse : classes[0] || "";
  const periode = periodes.includes(consultation.periode)
    ? consultation.periode : periodeAConsulter({ periodes, notes, periodeSaisie });

  const source = { eleves, notes, matieresForClasse, classe, section, schoolInfo, moisAnnee };
  const vue = useMemo(
    () => preparerNotesClasse({ eleves, notes, matieresForClasse, classe, periode, section, schoolInfo, moisAnnee }),
    [eleves, notes, matieresForClasse, classe, periode, section, schoolInfo, moisAnnee],
  );

  if (cN) return <Chargement />;
  if (!classe) return <Vide icone="👥" msg={t("classGrades.noClass")} sansBouton />;

  // Matière choisie dans une autre classe et absente de celle-ci : toutes.
  const nomsMatieres = [...vue.matieres.map((m) => m.nom), ...vue.sansNote];
  const matiere = nomsMatieres.includes(consultation.matiere) ? consultation.matiere : "";
  const choisir = (champs) => setConsultation((c) => ({ ...c, ...champs }));
  const selStyle = { border: "1px solid #b0c4d8", borderRadius: 7, padding: "7px 10px", fontSize: 13, background: "var(--lc-input-bg)", color: "var(--lc-text)", maxWidth: "100%" };

  // Alignement explicite : #root centre le texte par défaut (index.css).
  return (
    <div style={{ textAlign: "start" }}>
      <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap", alignItems: "center" }}>
        <select aria-label={t("classGrades.class")} value={classe} onChange={(e) => setGrilleClasse(e.target.value)} style={{ ...selStyle, fontWeight: 700 }}>
          {classes.map((c) => <option key={c} value={c}>{`${c} (${effectifs.get(c)})`}</option>)}
        </select>
        <select aria-label={t("classGrades.period")} value={periode} onChange={(e) => choisir({ periode: e.target.value })} style={selStyle}>
          {periodes.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select aria-label={t("classGrades.subject")} value={matiere} onChange={(e) => choisir({ matiere: e.target.value })} style={selStyle}>
          <option value="">{t("classGrades.allSubjects")}</option>
          {nomsMatieres.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <span style={{ fontSize: 12, color: "var(--lc-text-muted)", fontWeight: 600 }}>
          {t("classGrades.summary", { eleves: vue.lignes.length, notes: vue.nbNotes })}
          {vue.nbNotes > 0 && vue.nbElevesSansNote > 0 && (
            <span style={{ color: "#b45309" }}> · {t("classGrades.studentsWithout", { nb: vue.nbElevesSansNote })}</span>
          )}
        </span>
      </div>

      {vue.nbNotes > 0 && vue.sansNote.length > 0 && !matiere && (
        <p style={{ margin: "0 0 10px", padding: "8px 12px", borderRadius: 8, background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", fontSize: 12 }}>
          <strong>{t("classGrades.subjectsWithout", { periode })}</strong> {vue.sansNote.join(", ")}
        </p>
      )}

      {vue.nbNotes === 0
        ? <Vide icone="📝" msg={t("classGrades.none", { classe, periode })} sansBouton />
        : matiere && vue.sansNote.includes(matiere)
          ? <Vide icone="📝" msg={t("classGrades.noneSubject", { matiere, classe, periode })} sansBouton />
          : (
            <>
              <TableNotesClasse
                vue={vue} matiere={matiere} maxNote={maxNote} parAppreciations={parAppreciations} triEleves={schoolInfo?.triEleves}
                ouvrirEleve={setEleveOuvert} ouvrirMatiere={(nom) => choisir({ matiere: nom })}
              />
              <p style={{ fontSize: 11, color: "var(--lc-text-muted)", margin: "8px 2px 0" }}>
                {t(matiere ? "classGrades.hintSubject" : "classGrades.hint")}{!parAppreciations && !matiere && ` ${t("classGrades.averageHint")}`}
                {/* Abréviations des pastilles : sur un téléphone, l'infobulle ne s'ouvre pas. */}
                {parAppreciations && !matiere && ` ${NIVEAUX_ACQUISITION.map((n) => `${libelleNiveauCourt(n)} : ${libelleNiveau(n)}`).join(" · ")}`}
              </p>
            </>
          )}

      {eleveOuvert && (
        <DetailEleveModale
          fermer={() => setEleveOuvert(null)} eleveId={eleveOuvert} source={source} periodes={periodes} periodeInitiale={periode}
          maxNote={maxNote} parAppreciations={parAppreciations}
        />
      )}
    </div>
  );
}
