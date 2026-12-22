import { useTranslation } from "react-i18next";
import { NIVEAUX_ACQUISITION, niveauAcquisition, valeurApresChoix } from "../../notation-prescolaire";
import { libelleBilan, libelleNiveau, libelleNiveauCourt } from "../../i18n/libelles";

// Affichage et saisie d'une appréciation de maternelle (Acquis, En cours
// d'acquisition, À renforcer). La valeur reçue et rendue reste celle de la
// colonne `note` (cf. notation-prescolaire.js) : les écrans de notes gardent
// leur logique d'enregistrement.

// Pastille d'une note ou d'une moyenne. `court` : abréviation (A, EC, AR).
export function BadgeNiveau({ valeur, niveau, maxNote = 10, court = false, style }) {
  const n = niveau === undefined ? niveauAcquisition(valeur, maxNote) : niveau;
  if (!n) return <span style={{ color: "#94a3b8", ...style }}>—</span>;
  return (
    <span title={court ? libelleNiveau(n) : undefined} style={{
      display: "inline-block", background: n.fond, color: n.couleur, border: `1px solid ${n.bordure}`,
      borderRadius: 999, padding: "2px 9px", fontSize: 11, fontWeight: 800, whiteSpace: "nowrap", ...style,
    }}>{court ? libelleNiveauCourt(n) : libelleNiveau(n)}</span>
  );
}

// Liste de choix d'une cellule. `enregistree` : la valeur déjà en base ;
// y revenir ne la modifie pas.
export function SelectNiveau({ valeur, enregistree = "", maxNote = 10, onChange, modifiee = false, style, ...props }) {
  const { t } = useTranslation();
  const niveau = niveauAcquisition(valeur, maxNote);
  return (
    <select
      value={niveau?.id || ""}
      onChange={(e) => onChange(valeurApresChoix(e.target.value, enregistree, maxNote))}
      style={{
        border: `1.5px solid ${modifiee ? "#f59e0b" : niveau?.bordure || "#e2e8f0"}`, borderRadius: 6,
        padding: "5px 6px", fontSize: 12, fontWeight: 700, outline: "none", minWidth: 116, maxWidth: 170,
        background: niveau?.fond || "#fff", color: niveau?.couleur || "#64748b", ...style,
      }}
      aria-label={t("preschoolGrading.column")}
      {...props}
    >
      <option value="">—</option>
      {NIVEAUX_ACQUISITION.map((n) => <option key={n.id} value={n.id}>{libelleNiveau(n)}</option>)}
    </select>
  );
}

// « 5 acquis · 2 en cours · 1 à renforcer » : remplace la moyenne et la mention.
export function BilanNiveaux({ bilan, style }) {
  return <span style={{ fontSize: 12, fontWeight: 700, color: bilan?.evalues ? "#334155" : "#94a3b8", ...style }}>{libelleBilan(bilan)}</span>;
}
