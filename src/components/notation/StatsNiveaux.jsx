import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { C } from "../../constants";
import { libelleNiveau } from "../../i18n/libelles";
import { NIVEAUX_ACQUISITION, bilanGroupe, bilansParMatiere, partsBilan } from "../../notation-prescolaire";
import { Card, Stat, Vide } from "../ui";

// Résultats d'une maternelle notée par appréciations : la part de chaque
// niveau (Acquis, En cours, À renforcer) par classe, par matière et par
// période. Remplace moyennes et taux de réussite dans l'Aperçu et les
// Statistiques.
const BARRES = { acquis: "#15803d", enCours: "#fbbf24", aRenforcer: "#dc2626" };
// Le champ `sexe` s'écrit M ou F, parfois en toutes lettres (import).
const deSexe = (eleves, lettre) => eleves.filter((e) => String(e.sexe || "").trim().toUpperCase().startsWith(lettre));
const GRILLE = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 };

function Repartition({ titre, donnees, hauteur = 230, couchee = false }) {
  const axe = { type: "category", dataKey: "nom", tick: { fontSize: 11 } };
  const pourcent = { type: "number", domain: [0, 100], tick: { fontSize: 10 } };
  return (
    <Card style={{ marginTop: 14 }}><div style={{ padding: "14px 16px" }}>
      <p style={{ margin: "0 0 10px", fontWeight: 800, fontSize: 13, color: C.blueDark }}>{titre}</p>
      <ResponsiveContainer width="100%" height={hauteur}>
        <BarChart data={donnees} layout={couchee ? "vertical" : "horizontal"} margin={couchee ? { left: 30 } : undefined}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e0ebf8" />
          {couchee ? <XAxis {...pourcent} /> : <XAxis {...axe} />}
          {couchee ? <YAxis {...axe} width={150} /> : <YAxis {...pourcent} />}
          <Tooltip formatter={(v) => `${v} %`} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          {NIVEAUX_ACQUISITION.map((n) => (
            <Bar key={n.id} dataKey={n.id} name={libelleNiveau(n)} stackId="niveaux" fill={BARRES[n.id]} maxBarSize={46} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div></Card>
  );
}

export function StatsNiveaux({ eleves, notes, matieresForClasse, classes, periode, periodes = [], maxNote = 10 }) {
  const { t } = useTranslation();
  const s = useMemo(() => {
    const options = { periode, maxNote };
    const bilan = (liste, opt = options) => bilanGroupe(liste, notes, matieresForClasse, opt);
    const ligne = (nom, b) => ({ nom, ...partsBilan(b) });
    return {
      total: bilan(eleves),
      filles: bilan(deSexe(eleves, "F")),
      garcons: bilan(deSexe(eleves, "M")),
      parClasse: classes.map((c) => [c.nom, bilan(eleves.filter((e) => e.classe === c.nom))])
        .filter(([, b]) => b.evalues).map(([nom, b]) => ligne(nom, b)),
      parMatiere: bilansParMatiere(eleves, notes, matieresForClasse, options).map((m) => ligne(m.matiere, m.bilan)),
      parPeriode: periodes.map((p) => [p, bilan(eleves, { ...options, periode: p })])
        .filter(([, b]) => b.evalues).map(([nom, b]) => ligne(nom, b)),
    };
  }, [eleves, notes, matieresForClasse, classes, periode, periodes, maxNote]);

  if (!s.total.evalues) return <Vide icone="🧸" msg={t("preschoolGrading.stats.none", { period: periode })} />;
  const acquis = (b) => (b.evalues ? `${partsBilan(b).acquis} %` : "—");
  return (
    <div>
      <div style={GRILLE}>
        <Stat label={t("preschoolGrading.stats.acquired")} value={acquis(s.total)} bg="#eaf4e0" />
        <Stat label={t("preschoolGrading.stats.evaluated")} value={s.total.evalues} sub={t("preschoolGrading.stats.hint")} bg="#f3f4f6" />
        <Stat label={t("preschoolGrading.stats.girls")} value={acquis(s.filles)} bg="#fdf2f8" />
        <Stat label={t("preschoolGrading.stats.boys")} value={acquis(s.garcons)} bg="#eff6ff" />
      </div>
      <Repartition titre={t("preschoolGrading.stats.byClass")} donnees={s.parClasse} />
      <Repartition titre={t("preschoolGrading.stats.bySubject")} donnees={s.parMatiere} couchee hauteur={Math.max(200, 70 + s.parMatiere.length * 32)} />
      {s.parPeriode.length > 1 && <Repartition titre={t("preschoolGrading.stats.evolution")} donnees={s.parPeriode} />}
    </div>
  );
}
