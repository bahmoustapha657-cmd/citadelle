import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { SchoolContext } from "../../../contexts/SchoolContext";
import { estEnseignee, estEvaluee } from "../../../matiere-nature";
import { Btn } from "../../ui";

// Matières de l'école en deux groupes lisibles d'un coup d'œil : avec des
// notes, sans note. Sous chaque nom, ses classes et ce qu'elle a de particulier.
export function MatieresListe({ matieres, notesDe, canEdit, changer, supMat }) {
  const { t } = useTranslation();
  const { toast } = useContext(SchoolContext);

  const enlever = async (m) => {
    const count = notesDe(m.nom);
    if (!window.confirm(t(count ? "matieresEcole.liste.enleverNotes" : "matieresEcole.liste.enleverConfirm", { nom: m.nom, count }))) return;
    try {
      await supMat(m._id);
      toast(t("matieresEcole.liste.enlevee", { nom: m.nom }), "success");
    } catch (e) {
      toast(t("matieresEcole.liste.echec", { erreur: e?.message || "" }), "error");
    }
  };
  const details = (m) => [
    m.classes?.length ? m.classes.join(", ") : t("matieresEcole.liste.toutes"),
    estEvaluee(m) && Number(m.coefficient) > 1 && t("matieresEcole.liste.compte", { count: Number(m.coefficient) }),
    !estEnseignee(m) && t("matieresEcole.liste.sansHeure"),
    estEvaluee(m) && m.rattachement && t("matieresEcole.liste.prof", { nom: m.rattachement }),
  ].filter(Boolean).join(" · ");

  const groupe = (titre, liste) => liste.length > 0 && (
    <section style={{ marginBottom: 18 }}>
      <h3 style={{ margin: "0 0 8px", fontSize: 15, fontWeight: 800, color: "var(--lc-text)" }}>{titre} ({liste.length})</h3>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 330px), 1fr))", gap: 8 }}>
        {liste.map((m) => (
          <div key={m._id} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", background: "var(--lc-surface)", border: "1px solid var(--lc-border)", borderRadius: 12, padding: "10px 13px" }}>
            <div style={{ flex: "1 1 150px", minWidth: 0 }}>
              <strong style={{ display: "block", fontSize: 15, color: "var(--lc-text)", overflowWrap: "anywhere" }}>{m.nom}</strong>
              <span style={{ fontSize: 12.5, color: "var(--lc-text-muted)" }}>{details(m)}</span>
            </div>
            {canEdit && (
              <span style={{ display: "flex", gap: 6 }}>
                <Btn sm v="ghost" aria-label={`${t("matieresEcole.liste.changer")} : ${m.nom}`} onClick={() => changer(m)}>✏️ {t("matieresEcole.liste.changer")}</Btn>
                <Btn sm v="ghost" aria-label={`${t("matieresEcole.liste.enlever")} : ${m.nom}`} onClick={() => enlever(m)}>🗑️ {t("matieresEcole.liste.enlever")}</Btn>
              </span>
            )}
          </div>
        ))}
      </div>
    </section>
  );

  return (
    <div style={{ textAlign: "start" }}>
      {groupe(`📝 ${t("matieresEcole.liste.avecNotes")}`, matieres.filter(estEvaluee))}
      {groupe(`📖 ${t("matieresEcole.liste.sansNote")}`, matieres.filter((m) => !estEvaluee(m)))}
    </div>
  );
}
