import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "../../../ui";
import { bilanAjustement, candidatsRepechage, lireNombre, zoneParDefaut } from "../../../../ajustement-notes";
import { AvantApres, Avis, Bilan, Validation } from "./elements";

// Élèves proches de la moyenne : le chef de section coche ceux qu'il retient,
// eux seuls montent à la moyenne visée.
export function OngletRepechage({ contexte, plafond, section, nom, motif, setMotif, envoi, enregistrer }) {
  const { t } = useTranslation();
  const defaut = zoneParDefaut(section);
  const [saisieBas, setSaisieBas] = useState(String(defaut.bas));
  const [saisieCible, setSaisieCible] = useState(String(defaut.cible));
  const [choisis, setChoisis] = useState([]);

  const bas = lireNombre(saisieBas);
  const cible = lireNombre(saisieCible);
  const zoneValide = bas != null && cible != null && bas >= 0 && bas < cible && cible <= contexte.bareme;
  const candidats = useMemo(
    () => (zoneValide ? candidatsRepechage(contexte, { bas, cible, plafond }) : []),
    [contexte, zoneValide, bas, cible, plafond],
  );
  const possibles = candidats.filter((c) => c.points != null);
  const retenus = possibles.filter((c) => choisis.includes(c.eleve._id));
  const lignes = retenus.flatMap((c) => c.lignes);
  const bilan = bilanAjustement(contexte, lignes);
  const tousCoches = possibles.length > 0 && retenus.length === possibles.length;
  const basculer = (id) => setChoisis((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  const valider = () => enregistrer({ genre: "repechage", lignes, bilan, cible });

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
        <Input label={t("gradeAdjust.zoneFrom")} inputMode="decimal" value={saisieBas} onChange={(e) => setSaisieBas(e.target.value)} />
        <Input label={t("gradeAdjust.zoneTo")} inputMode="decimal" value={saisieCible} onChange={(e) => setSaisieCible(e.target.value)} />
      </div>
      <div style={{ fontSize: 12, color: "var(--lc-text-muted)" }}>{t("gradeAdjust.rescueHint")} {t("gradeAdjust.cap", { max: plafond })}</div>

      {!zoneValide && <Avis ton="danger">{t("gradeAdjust.zoneInvalid", { max: contexte.bareme })}</Avis>}
      {zoneValide && candidats.length === 0 && <Avis>{t("gradeAdjust.zoneEmpty")}</Avis>}
      {candidats.length > 0 && (
        <div data-testid="repechage-liste" style={{ border: "1px solid var(--lc-border)", borderRadius: 8, maxHeight: 300, overflowY: "auto" }}>
          {possibles.length > 1 && (
            <label style={{ display: "flex", gap: 10, padding: "8px 12px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", borderBottom: "1px solid var(--lc-border)", background: "var(--lc-surface-alt, #f8fafc)" }}>
              <input type="checkbox" checked={tousCoches} onChange={() => setChoisis(tousCoches ? [] : possibles.map((c) => c.eleve._id))} />
              {t("gradeAdjust.checkAll", { nb: possibles.length })}
            </label>
          )}
          {candidats.map(({ eleve, moyenne, points, apres, atteignable }) => {
            const coche = choisis.includes(eleve._id) && points != null;
            return (
              <label key={eleve._id} style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", padding: "8px 12px", fontSize: 13, borderBottom: "1px solid var(--lc-border-soft)", cursor: points == null ? "not-allowed" : "pointer", background: coche ? "#f0fdf4" : "transparent" }}>
                <input type="checkbox" checked={coche} disabled={points == null} onChange={() => basculer(eleve._id)} />
                <span style={{ flex: "1 1 150px", fontWeight: 600 }}>{nom(eleve)}</span>
                {points == null
                  ? <span style={{ fontSize: 12, color: "#92400e" }}>{moyenne.toFixed(2)} · {t("gradeAdjust.unreachable", { max: atteignable == null ? "—" : atteignable.toFixed(2) })}</span>
                  : <>
                    <span style={{ fontSize: 12, color: "var(--lc-text-muted)" }}>{t("gradeAdjust.pointsEach", { points })}</span>
                    <AvantApres avant={moyenne.toFixed(2)} apres={apres.toFixed(2)} />
                  </>}
              </label>
            );
          })}
        </div>
      )}

      {retenus.length > 0 && (
        <>
          <Bilan bilan={bilan} lignes={lignes} />
          <Avis ton="attention">{t("gradeAdjust.beforeReports")}</Avis>
        </>
      )}
      <Validation motif={motif} setMotif={setMotif} envoi={envoi} valider={valider} bloque={!lignes.length}
        libelle={t("gradeAdjust.applyRescue", { nb: retenus.length })} />
    </div>
  );
}
