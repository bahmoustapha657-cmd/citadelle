import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Btn, Chargement } from "../../../ui";
import { annulerAjustement, lireAjustements } from "../../../../backend/ajustement-notes-supabase";
import { getEvaluationLabel } from "../../../../evaluation-forms";
import { localeCourante } from "../../../../i18n";
import { AvantApres, Avis } from "./elements";

const deux = (v) => (v == null ? "—" : Number(v).toFixed(2));
const quand = (iso) => new Date(iso).toLocaleString(localeCourante(), { dateStyle: "medium", timeStyle: "short" });
const signe = (n) => (n > 0 ? `+${n}` : String(n));

// Tous les ajustements de la section pour l'année : qui, quand, pourquoi, et
// le bouton pour remettre les notes d'avant. La Direction voit la même liste.
export function OngletHistorique({ section, annee, eleves, nom, schoolInfo, peutAnnuler, surAnnulation, toast }) {
  const { t } = useTranslation();
  const [liste, setListe] = useState(null);
  const [echec, setEchec] = useState(false);
  const [tour, setTour] = useState(0);
  const [enCours, setEnCours] = useState("");

  useEffect(() => {
    let abandonne = false;
    lireAjustements({ section, annee }).then(
      (l) => { if (!abandonne) { setListe(l); setEchec(false); } },
      () => { if (!abandonne) setEchec(true); },
    );
    return () => { abandonne = true; };
  }, [section, annee, tour]);

  const annuler = async (a) => {
    if (!confirm(t("gradeAdjust.undoConfirm", { nb: a.nbNotes, classe: a.classe }))) return;
    setEnCours(a._id);
    try {
      const { remises = 0, laissees = 0 } = await annulerAjustement(a._id) || {};
      toast(laissees ? t("gradeAdjust.undonePartly", { nb: remises, laissees }) : t("gradeAdjust.undone", { nb: remises }), laissees ? "warning" : "success");
      surAnnulation?.();
    } catch (e) {
      toast(e.sansReponse ? t("gradeAdjust.noAnswer") : e.message, "error");
    } finally {
      setEnCours("");
      setTour((n) => n + 1);
    }
  };

  if (echec) {
    return <Avis ton="danger">{t("gradeAdjust.historyFailed")} <Btn sm v="ghost" onClick={() => setTour((n) => n + 1)}>{t("gradeAdjust.retry")}</Btn></Avis>;
  }
  if (!liste) return <Chargement />;
  if (!liste.length) return <Avis>{t("gradeAdjust.historyEmpty")}</Avis>;

  const fiches = new Map(eleves.map((e) => [e._id, e]));
  return (
    <div data-testid="ajustements-historique" style={{ display: "grid", gap: 10 }}>
      {liste.map((a) => (
        <div key={a._id} style={{ border: "1px solid var(--lc-border)", borderRadius: 10, padding: "12px 14px", opacity: a.annuleLe ? 0.65 : 1 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <strong style={{ fontSize: 13.5 }}>{a.classe} · {a.periode}</strong>
            <Badge color={a.genre === "repechage" ? "green" : a.points < 0 ? "red" : "blue"}>
              {a.genre === "repechage" ? t("gradeAdjust.rescueLabel", { nb: a.nbEleves, cible: a.cible }) : t("gradeAdjust.classLabel", { points: signe(a.points) })}
            </Badge>
            {a.annuleLe && <Badge>{t("gradeAdjust.cancelled")}</Badge>}
            <span style={{ flex: 1 }} />
            {peutAnnuler && !a.annuleLe && (
              <Btn sm v="ghost" disabled={!!enCours} onClick={() => annuler(a)}>↩️ {enCours === a._id ? t("gradeAdjust.saving") : t("gradeAdjust.undo")}</Btn>
            )}
          </div>
          <div style={{ fontSize: 12, color: "var(--lc-text-muted)", marginTop: 4 }}>{a.auteur} · {quand(a.createdAt)}</div>
          <div style={{ fontSize: 13, margin: "6px 0" }}>« {a.motif} »</div>
          <div style={{ fontSize: 12, color: "var(--lc-text-muted)", lineHeight: 1.7 }}>
            {a.genre === "classe" && <>{a.matiere || t("gradeAdjust.allSubjects")} · {a.type ? getEvaluationLabel(a.type, schoolInfo, { section }) : t("gradeAdjust.allEvaluations")} · </>}
            {t("gradeAdjust.counts", { notes: a.nbNotes, eleves: a.nbEleves })}
            {a.resume.classeAvant != null && <> · {t("gradeAdjust.classAverage")} <AvantApres avant={deux(a.resume.classeAvant)} apres={deux(a.resume.classeApres)} /></>}
          </div>
          {a.genre === "repechage" && (a.resume.eleves || []).length > 0 && (
            <ul style={{ margin: "6px 0 0", paddingInlineStart: 18, fontSize: 12.5 }}>
              {a.resume.eleves.map((x) => (
                <li key={x.id}>{fiches.has(x.id) ? nom(fiches.get(x.id)) : t("gradeAdjust.goneStudent")} <AvantApres avant={deux(x.avant)} apres={deux(x.apres)} /></li>
              ))}
            </ul>
          )}
          {a.annuleLe && <div style={{ fontSize: 12, marginTop: 6 }}>{t("gradeAdjust.cancelledBy", { nom: a.annulePar, date: quand(a.annuleLe) })}</div>}
        </div>
      ))}
    </div>
  );
}
