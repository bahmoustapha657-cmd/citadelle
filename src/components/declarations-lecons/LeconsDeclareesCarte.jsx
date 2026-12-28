import { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { SchoolContext } from "../../contexts/SchoolContext";
import { grouperParJour } from "../../declarations-lecons";
import { Badge, Btn } from "../ui";
import { BoutonClair } from "./BoutonClair";
import { jourCourt, messageEchec } from "./textes";

const LIGNE = { background: "var(--lc-surface)", color: "var(--lc-text)", border: "1px solid var(--lc-border)", borderRadius: 9, padding: "10px 12px", fontSize: 13 };
const DISCRET = { color: "var(--lc-text-muted)", fontSize: 12.5 };

function Cours({ d }) {
  return (
    <div style={{ fontSize: 13, marginTop: 3 }}>
      <span style={{ whiteSpace: "nowrap" }}>{d.heure}</span> · <bdi>{d.classe} · {d.matiere}</bdi>
      {d.titre && <span style={{ color: "var(--lc-text-muted)" }}> · <bdi>« {d.titre} »</bdi></span>}
    </div>
  );
}

// École → Enseignements : ce que les enseignants ont déclaré dans Pédagogue et
// qui demande l'œil du chef de section. Rien ne s'affiche dans une section où
// personne ne déclare.
export function LeconsDeclareesCarte({ suivi, peutDecider, payeeALHeure }) {
  const { t } = useTranslation();
  const { toast } = useContext(SchoolContext);
  const [enCours, setEnCours] = useState(false);
  const [separes, setSepares] = useState([]);
  if (!suivi?.actif || !suivi.utilise) return null;

  const groupes = grouperParJour(suivi.aVerifier)
    .flatMap((g) => (separes.includes(g.cle) ? g.lecons.map((d) => ({ ...g, cle: d._id, lecons: [d] })) : [g]));
  const nbOubliees = suivi.oubliees.reduce((n, e) => n + e.seances.length, 0);
  const alerte = suivi.aVerifier.length > 0;

  const decider = async (g, decision, confirmation = "") => {
    if (confirmation && !confirm(confirmation)) return;
    setEnCours(true);
    const echec = await suivi.decider(g.lecons, decision);
    setEnCours(false);
    toast(echec ? messageEchec(echec, t) : t("lessonReports.saved"), echec ? "error" : "success");
  };
  const avertir = (g) => [
    t("lessonReports.confirmCount", { count: g.lecons.length, nom: g.enseignantNom, jour: jourCourt(g.date) }),
    payeeALHeure ? t("lessonReports.confirmPay") : "",
  ].filter(Boolean).join("\n");

  return (
    <section aria-label={t("lessonReports.title")} data-testid="lecons-declarees"
      style={{ background: alerte ? "#fffbeb" : "var(--lc-surface)", color: alerte ? "#1f2937" : "var(--lc-text)", border: `1px solid ${alerte ? "#fcd34d" : "var(--lc-border)"}`, borderRadius: 12, padding: "12px 16px", marginBottom: 14, textAlign: "start" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <strong style={{ fontSize: 14 }}>{t("lessonReports.title")}</strong>
        {alerte && <Badge color="amber">{t("lessonReports.toCheck", { count: suivi.aVerifier.length })}</Badge>}
        <span style={{ marginInlineStart: "auto" }}>
          <BoutonClair onClick={suivi.recharger}>🔄 {t("common.refresh")}</BoutonClair>
        </span>
      </div>
      {suivi.erreur && <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "#b91c1c" }}>{t("lessonReports.readError")}</p>}
      {!alerte && !suivi.erreur && <p style={{ ...DISCRET, margin: "6px 0 0" }}>{t("lessonReports.nothing")}</p>}

      {groupes.length > 0 && (
        <ul style={{ listStyle: "none", margin: "10px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          {groupes.map((g) => (
            <li key={g.cle} style={LIGNE}>
              <strong>{g.enseignantNom}</strong> · {jourCourt(g.date)}
              {g.lecons.map((d) => <Cours key={d._id} d={d} />)}
              <p style={{ margin: "6px 0 0", fontSize: 13, fontWeight: 600, color: "var(--lc-text)" }}>
                {g.aRevoir ? t(`lessonReports.review.${g.etat}`) : t("lessonReports.notDone")}
              </p>
              {peutDecider && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                  {g.aRevoir ? <>
                    <Btn sm v="success" disabled={enCours} onClick={() => decider(g, "")}>{t("lessonReports.uncount")}</Btn>
                    <Btn sm v="amber" disabled={enCours} onClick={() => decider(g, "non_effectue")}>{t("lessonReports.keepCount")}</Btn>
                  </> : <>
                    <Btn sm v="success" disabled={enCours} onClick={() => decider(g, "justifie")}>{t("lessonReports.excused")}</Btn>
                    <Btn sm v="amber" disabled={enCours} onClick={() => decider(g, "a_rattraper")}>{t("lessonReports.makeUp")}</Btn>
                    <Btn sm v="danger" disabled={enCours} onClick={() => decider(g, "non_effectue", avertir(g))}>{t("lessonReports.count")}</Btn>
                  </>}
                  {g.lecons.length > 1 && <BoutonClair disabled={enCours} onClick={() => setSepares((s) => [...s, g.cle])}>{t("lessonReports.oneByOne")}</BoutonClair>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {suivi.aRattraper.length > 0 && (
        <details style={{ marginTop: 10 }}>
          <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 600 }}>{t("lessonReports.toMakeUp", { count: suivi.aRattraper.length })}</summary>
          {grouperParJour(suivi.aRattraper).map((g) => (
            <div key={g.cle} style={{ ...LIGNE, marginTop: 6 }}>
              <strong>{g.enseignantNom}</strong> · {jourCourt(g.date)}
              {g.lecons.map((d) => <Cours key={d._id} d={d} />)}
            </div>
          ))}
        </details>
      )}

      {nbOubliees > 0 && (
        <details style={{ marginTop: 10 }}>
          <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 600 }}>{t("lessonReports.notReported", { count: nbOubliees })}</summary>
          <p style={{ margin: "4px 0 0", fontSize: 12.5 }}>{t("lessonReports.notReportedHelp")}</p>
          {suivi.oubliees.map((e) => (
            <div key={e.enseignantNom} style={{ ...LIGNE, marginTop: 6 }}>
              <strong>{e.enseignantNom}</strong> ({e.seances.length})
              {e.seances.map((s) => (
                <div key={`${s.date}${s.heure}${s.classe}`} style={{ fontSize: 13, marginTop: 3 }}>{jourCourt(s.date)} · {s.heure} · <bdi>{s.classe} · {s.matiere}</bdi></div>
              ))}
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
