import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { elevesPourPeriode } from "../../../depart-utils";
import { periodeRetenue } from "../../../period-utils";
import { StatsNiveaux } from "../../notation/StatsNiveaux";

// Tableau de bord de la maternelle notée par appréciations : même place et
// mêmes élèves comptés que ApercuAnalytics, les niveaux à la place des
// moyennes.
export function ApercuNiveaux({ classes, eleves, notes, matieresForClasse, periodes = [], maxNote }) {
  const { t } = useTranslation();
  const [choisie, setPeriode] = useState("");
  const periode = periodeRetenue(choisie, periodes);
  const comptes = useMemo(
    () => elevesPourPeriode(eleves.filter((e) => e.statut !== "Inactif"), notes, periode),
    [eleves, notes, periode],
  );
  if (classes.length === 0) return null;
  return (
    <div style={{ marginTop: 18 }}>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
        <select value={periode} onChange={(e) => setPeriode(e.target.value)} aria-label={t("teacher.grid.period")}
          style={{ border: "1.5px solid #e2e8f0", borderRadius: 8, padding: "7px 12px", fontSize: 13, background: "#fff" }}>
          {periodes.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </div>
      <StatsNiveaux eleves={comptes} notes={notes} matieresForClasse={matieresForClasse} classes={classes}
        periode={periode} periodes={periodes} maxNote={maxNote} />
    </div>
  );
}
