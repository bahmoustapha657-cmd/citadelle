import { useTranslation } from "react-i18next";
import { dateIso, renvoisEnCours } from "../../../absences-eleves";
import { jourCourt, periodeAnnonce } from "../../../absences-annoncees";
import { libelleSeance } from "../../portail-enseignant/seances";

// Renvois en cours ou à venir, en tête de la Discipline : ceux qu'un
// professeur prononce à l'appel (son cours) et ceux de plusieurs jours.
// `absences` : enrichies (nom et classe lus sur la fiche).
export function RenvoisEnCours({ absences = [], aujourdhui }) {
  const { t } = useTranslation();
  const renvois = renvoisEnCours(absences, aujourdhui);
  if (!renvois.length) return null;
  return (
    <div style={{ background: "#f5f3ff", border: "1px solid #c4b5fd", borderRadius: 10, padding: "12px 16px", marginBottom: 14 }}>
      <strong style={{ display: "block", fontSize: 13, color: "#5b21b6", marginBottom: 8 }}>
        🟣 {t("vieScolaire.renvoisEnCours", { count: renvois.length })}
      </strong>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {renvois.map((r) => {
          const debut = dateIso(r.date);
          const quand = periodeAnnonce(t, { du: debut, au: r.dateFin || debut });
          const cours = libelleSeance(r)
            ? ` · ${t("vieScolaire.coursDe", { subject: r.matiere || "", time: libelleSeance(r) })}`
            : "";
          return (
            <div key={r._id} style={{ background: "#fff", border: "1px solid #ddd6fe", borderRadius: 7, padding: "6px 10px", fontSize: 12 }}>
              <span style={{ fontWeight: 800, color: "#4c1d95" }}>{r.eleveNom || "—"}</span>
              <span style={{ color: "#6b7280" }}> · {r.classe || "—"} · {debut === aujourdhui && !r.dateFin ? t("vieScolaire.aujourdhui") : quand}{cours}</span>
              {r.motif ? <span style={{ color: "#374151" }}> — {r.motif}</span> : null}
              {r.signaledByEnseignantNom ? <span style={{ color: "#6b7280", fontStyle: "italic" }}> · {t("vieScolaire.par", { name: r.signaledByEnseignantNom })}</span> : null}
              {r.dateFin && r.dateFin >= aujourdhui && debut <= aujourdhui
                ? <span style={{ color: "#6d28d9", fontWeight: 700 }}> · {t("teacher.rollCall.until", { date: jourCourt(r.dateFin) })}</span> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
