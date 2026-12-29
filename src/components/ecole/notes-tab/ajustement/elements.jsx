import { useTranslation } from "react-i18next";
import { Badge, Btn, Textarea } from "../../../ui";

// Petits blocs communs aux deux outils (ajuster la classe, repêcher).

const TONS = {
  info: { background: "#f0f7ff", border: "1px solid #bfdbfe", color: "#1e40af" },
  attention: { background: "#fffbeb", border: "1px solid #fcd34d", color: "#92400e" },
  danger: { background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b" },
};
export const Avis = ({ ton = "info", children }) => (
  <div style={{ ...TONS[ton], borderRadius: 8, padding: "9px 12px", fontSize: 12.5, lineHeight: 1.5 }}>{children}</div>
);

const deux = (v) => (v == null ? "—" : v.toFixed(2));

// « 9.40 → 10.00 », toujours lu de gauche à droite (arabe compris).
export const AvantApres = ({ avant, apres }) => (
  <span dir="ltr" style={{ whiteSpace: "nowrap" }}>
    <span style={{ color: "var(--lc-text-muted)" }}>{avant}</span> → <strong>{apres}</strong>
  </span>
);

const Chiffre = ({ label, children }) => (
  <div style={{ flex: "1 1 150px", border: "1px solid var(--lc-border)", borderRadius: 10, padding: "9px 12px" }}>
    <div style={{ fontSize: 11, color: "var(--lc-text-muted)", marginBottom: 2 }}>{label}</div>
    <div style={{ fontSize: 16, fontWeight: 800, color: "var(--lc-text)" }}>{children}</div>
  </div>
);

// Aperçu chiffré : ce que la classe devient.
export function Bilan({ bilan, lignes }) {
  const { t } = useTranslation();
  const eleves = new Set(lignes.map((l) => l.eleveId)).size;
  return (
    <div data-testid="ajustement-bilan" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      <Chiffre label={t("gradeAdjust.gradesChanged")}>{lignes.length} <small style={{ fontSize: 11, fontWeight: 500 }}>{t("gradeAdjust.forStudents", { nb: eleves })}</small></Chiffre>
      <Chiffre label={t("gradeAdjust.classAverage")}><AvantApres avant={deux(bilan.classeAvant)} apres={deux(bilan.classeApres)} /></Chiffre>
      <Chiffre label={t("gradeAdjust.passing", { seuil: bilan.seuil, total: bilan.evalues })}><AvantApres avant={bilan.admisAvant} apres={bilan.admisApres} /></Chiffre>
    </div>
  );
}

// Moyenne de chaque élève, avant et après : ceux qui franchissent la moyenne
// d'abord. `nom` : fiche → nom affiché.
export function ElevesAvantApres({ bilan, nom }) {
  const { t } = useTranslation();
  const lignes = [...bilan.eleves].sort((a, b) => Number(b.passe || b.descend) - Number(a.passe || a.descend));
  return (
    <div style={{ maxHeight: 230, overflowY: "auto", border: "1px solid var(--lc-border)", borderRadius: 8 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
        <tbody>{lignes.map((x) => (
          <tr key={x.eleve._id} style={{ borderBottom: "1px solid var(--lc-border-soft)" }}>
            <td style={{ padding: "6px 10px", fontWeight: 600 }}>{nom(x.eleve)}</td>
            <td style={{ padding: "6px 10px", textAlign: "end" }}>
              {x.passe && <Badge color="green">{t("gradeAdjust.nowPasses")}</Badge>}
              {x.descend && <Badge color="red">{t("gradeAdjust.nowFails")}</Badge>}
            </td>
            <td style={{ padding: "6px 10px", textAlign: "end", width: 120 }}><AvantApres avant={deux(x.avant)} apres={deux(x.apres)} /></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export const MOTIF_MIN = 3;

// Motif obligatoire et bouton d'enregistrement.
export function Validation({ motif, setMotif, bloque, envoi, libelle, valider }) {
  const { t } = useTranslation();
  const sansMotif = motif.trim().length < MOTIF_MIN;
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <Textarea label={t("gradeAdjust.reason")} value={motif} maxLength={300}
        placeholder={t("gradeAdjust.reasonPlaceholder")} onChange={(e) => setMotif(e.target.value)} />
      <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        {!bloque && sansMotif && <span style={{ fontSize: 12, color: "#92400e" }}>{t("gradeAdjust.reasonRequired")}</span>}
        <Btn onClick={valider} disabled={bloque || sansMotif || envoi}>{envoi ? t("gradeAdjust.saving") : libelle}</Btn>
      </div>
    </div>
  );
}
