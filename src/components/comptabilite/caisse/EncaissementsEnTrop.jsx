import { useState } from "react";
import { useTranslation } from "react-i18next";
import { fmt } from "../../../constants";
import { localeCourante } from "../../../i18n";
import { Btn, Card } from "../../ui";
import { totalEnTrop } from "../encaissements-doubles";
import { formatJour, parseDateSouple } from "./caisse-utils";

// Postes comptés plusieurs fois en caisse (cf. encaissements-doubles) : en
// tête du journal de caisse, avec de quoi vérifier (date, montant, auteur de
// chaque encaissement) et, pour qui peut décocher un mois payé, de quoi
// corriger. `corriger(poste)` absent : lecture seule (année archivée, pas
// d'autorisation).
export function EncaissementsEnTrop({ postes = [], corriger = null }) {
  const { t } = useTranslation();
  const [enCours, setEnCours] = useState(null);
  if (!postes.length) return null;

  const quand = (l) => (l.createdAt
    ? new Date(l.createdAt).toLocaleString(localeCourante(), { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : (parseDateSouple(l.date) ? formatJour(parseDateSouple(l.date)) : l.date || "—"));
  const libellePoste = (p) => (p.type === "mensualite" ? t(`months.${p.mois}`, p.mois)
    : p.type === "inscription" ? t("accounting.mens.enrolment") : p.libelle);
  const lancer = async (p) => {
    setEnCours(p.cle);
    try { await corriger(p); } finally { setEnCours(null); }
  };

  return (
    <Card>
      <div data-testid="encaissements-en-trop" style={{ padding: "14px 16px", borderInlineStart: "4px solid #dc2626", background: "#fef2f2" }}>
        <p style={{ margin: "0 0 4px", fontWeight: 800, fontSize: 14, color: "#991b1b" }}>
          ⚠️ {t("accounting.doubles.title", { n: postes.length })}
        </p>
        <p style={{ margin: "0 0 4px", fontSize: 13, fontWeight: 700, color: "#991b1b" }}>
          {t("accounting.doubles.total", { amount: fmt(totalEnTrop(postes)) })}
        </p>
        <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "#7f1d1d", lineHeight: 1.5 }}>{t("accounting.doubles.intro")}</p>

        <div style={{ display: "grid", gap: 10 }}>
          {postes.map((p) => (
            <div key={p.cle} data-testid="poste-en-trop" style={{ background: "#fff", border: "1px solid #fecaca", borderRadius: 10, padding: "10px 12px" }}>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "4px 10px" }}>
                <strong style={{ fontSize: 13.5, color: "var(--lc-text)" }}>{p.eleveNom}</strong>
                <span style={{ fontSize: 12, color: "#64748b" }}>{[p.classe, libellePoste(p)].filter(Boolean).join(" · ")}</span>
              </div>
              <p style={{ margin: "4px 0 6px", fontSize: 12.5, color: "#991b1b", fontWeight: 700 }}>
                {t("accounting.doubles.line", { counted: fmt(p.compte), kept: fmt(p.fiche), extra: fmt(p.enTrop) })}
              </p>
              <ul style={{ margin: "0 0 8px", paddingInlineStart: 18, fontSize: 12, color: "var(--lc-text-muted)" }}>
                {p.encaissements.map((l) => (
                  <li key={l._id}>
                    {t("accounting.doubles.entry", { when: quand(l), amount: fmt(Number(l.montant) || 0), author: l.auteur || t("accounting.doubles.unknownAuthor") })}
                  </li>
                ))}
              </ul>
              {corriger ? (
                <Btn sm v="danger" disabled={enCours === p.cle} onClick={() => lancer(p)}>
                  {t("accounting.doubles.fix", { amount: fmt(p.enTrop) })}
                </Btn>
              ) : null}
            </div>
          ))}
        </div>
        <p style={{ margin: "10px 0 0", fontSize: 11.5, color: "#7f1d1d", lineHeight: 1.5 }}>
          {corriger ? t("accounting.doubles.fixHelp") : t("accounting.doubles.needsAdmin")}
        </p>
      </div>
    </Card>
  );
}
