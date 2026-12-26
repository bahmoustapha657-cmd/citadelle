import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Btn } from "../ui";
import { etatsDesClasses } from "../../propositions-edt";
import { ExaminerProposition } from "./ExaminerProposition";

const COULEURS_ETAT = { a_valider: "amber", vide: "red", renvoye: "orange", en_place: "gray", valide: "green" };

// École → Emploi du temps (maternelle, primaire) : où en est chaque classe, et
// les propositions des maîtres à valider. Repliée quand rien n'attend.
export function PropositionsCarte({ suivi, section, classes, ens, emplois, matieres, jours, annee, toast, voirClasse }) {
  const { t } = useTranslation();
  const [toutVoir, setToutVoir] = useState(false);
  const [examinee, setExaminee] = useState(null);
  const etats = useMemo(
    () => etatsDesClasses({ classes, ens, emplois, propositions: suivi.propositions, avecCompte: suivi.avecCompte, annee }),
    [classes, ens, emplois, suivi.propositions, suivi.avecCompte, annee],
  );
  if (suivi.chargement && !suivi.propositions.length) return null;
  const enAttente = etats.filter((e) => e.etat === "a_valider");
  const visibles = toutVoir ? etats : enAttente;
  const nombre = (etat) => etats.filter((e) => e.etat === etat).length;

  return (
    <div style={{ background: enAttente.length ? "#fffbeb" : "var(--lc-surface)", border: `1px solid ${enAttente.length ? "#fcd34d" : "var(--lc-border)"}`, borderRadius: 12, padding: "12px 16px", marginBottom: 14, textAlign: "start", color: enAttente.length ? "#1f2937" : "var(--lc-text)" }} data-testid="edt-propositions">
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <strong style={{ fontSize: 13.5 }}>🗓️ {t("edtProposition.carteTitre")}</strong>
        {["a_valider", "vide", "renvoye"].filter((etat) => nombre(etat) > 0).map((etat) => (
          <Badge key={etat} color={COULEURS_ETAT[etat]}>{t(`edtProposition.compte.${etat}`, { count: nombre(etat) })}</Badge>
        ))}
        <span style={{ marginInlineStart: "auto", display: "inline-flex", gap: 6 }}>
          <Btn sm v="ghost" onClick={() => setToutVoir(!toutVoir)}>{t(toutVoir ? "edtProposition.replier" : "edtProposition.toutesLesClasses", { count: etats.length })}</Btn>
          <Btn sm v="ghost" onClick={suivi.recharger}>🔄 {t("common.refresh")}</Btn>
        </span>
      </div>
      {!enAttente.length && !toutVoir && <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "var(--lc-text-muted)" }}>{t("edtProposition.carteAide")}</p>}
      {suivi.erreur && <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "#b91c1c" }}>{t("edtProposition.lectureImpossible")}</p>}
      {visibles.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
          {visibles.map((e) => (
            <div key={e.classe} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", background: "var(--lc-surface)", color: "var(--lc-text)", border: "1px solid var(--lc-border)", borderRadius: 9, padding: "8px 11px", fontSize: 13 }}>
              <span style={{ flex: "1 1 220px", minWidth: 0 }}>
                <strong>{e.classe}</strong>
                <span style={{ color: "var(--lc-text-muted)" }}> · {e.titulaire || t("edtProposition.sansTitulaire")}</span>
                {e.titulaire && e.peutProposer === false && <span style={{ display: "block", fontSize: 11.5, color: "#92400e" }}>{t("edtProposition.sansCompte")}</span>}
                {e.etat === "renvoye" && <span style={{ display: "block", fontSize: 11.5, color: "var(--lc-text-muted)" }}>« {e.proposition.motif} »</span>}
              </span>
              <Badge color={COULEURS_ETAT[e.etat]}>{t(`edtProposition.etats.${e.etat}`)}</Badge>
              {e.etat === "a_valider"
                ? <Btn sm v="success" onClick={() => setExaminee(e.proposition)}>{t("edtProposition.examiner")}</Btn>
                : <Btn sm v="ghost" onClick={() => voirClasse(e.classe)}>{t("edtProposition.voir")}</Btn>}
            </div>
          ))}
        </div>
      )}
      {examinee && (
        <ExaminerProposition key={`${examinee._id}-${examinee.version}`} proposition={examinee} section={section} classes={classes} ens={ens} emplois={emplois}
          matieres={matieres} jours={jours} toast={toast}
          fermer={() => setExaminee(null)}
          fini={() => { voirClasse(examinee.classe); setExaminee(null); suivi.recharger(); }}
          recharger={suivi.recharger} />
      )}
    </div>
  );
}
