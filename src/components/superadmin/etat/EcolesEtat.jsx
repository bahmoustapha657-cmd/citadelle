import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { calculerEcole, rattacherEcole } from "../../../backend/etat-supabase";
import { territoiresOrdonnes } from "../../../etat-tableau";
import { dateHeure } from "../../etat/format-etat";

const sansAccents = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Écoles : leur territoire, et si l'État voit leurs chiffres. Le partage est
// toujours un geste volontaire, école par école.
export function EcolesEtat({ S, donnees, executer }) {
  const { t } = useTranslation();
  const [recherche, setRecherche] = useState("");
  const [occupee, setOccupee] = useState("");
  const territoires = useMemo(() => territoiresOrdonnes(donnees.territoires), [donnees.territoires]);
  const cherche = sansAccents(recherche.trim());
  const visibles = donnees.ecoles.filter((e) => !cherche || sansAccents(`${e.nom} ${e.declare}`).includes(cherche));

  const lancer = async (ecole, action, texte) => {
    setOccupee(ecole.id);
    await executer(action, texte);
    setOccupee("");
  };
  const partager = (ecole) => {
    if (ecole.partage) {
      return lancer(ecole, () => rattacherEcole(ecole.id, { territoireId: ecole.territoireId, partage: false }), t("etat.admin.ecoles.arrete", { ecole: ecole.nom }));
    }
    if (!window.confirm(t("etat.admin.ecoles.confirmer", { ecole: ecole.nom }))) return undefined;
    // Calcul tout de suite : sinon l'école resterait vide jusqu'à la nuit.
    return lancer(ecole, async () => {
      await rattacherEcole(ecole.id, { territoireId: ecole.territoireId, partage: true });
      await calculerEcole(ecole.id);
    }, t("etat.admin.ecoles.partagee", { ecole: ecole.nom }));
  };

  return (<>
    <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder={t("etat.admin.ecoles.rechercher")}
      aria-label={t("etat.admin.ecoles.rechercher")} style={{ ...S.input, width: "100%", maxWidth: 360, marginBottom: 12 }} />
    <div style={{ ...S.card, overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>{["ecole", "territoire", "partage", "calcul"].map((c) => <th key={c} style={S.th}>{t(`etat.admin.ecoles.colonnes.${c}`)}</th>)}</tr></thead>
        <tbody>{visibles.map((e) => (
          <tr key={e.id} style={{ opacity: occupee === e.id ? 0.5 : 1 }}>
            <td style={{ ...S.td, minWidth: 170 }}><strong>{e.nom}</strong>{e.declare && <div style={{ fontSize: 11, color: "#6b7280" }}>{e.declare}</div>}
              {e.inscritePar && <div style={{ fontSize: 11, color: "#6b7280" }}>{t("etat.admin.ecoles.inscritePar", { nom: e.inscritePar })}</div>}</td>
            <td style={S.td}>
              <select aria-label={t("etat.admin.ecoles.territoireDe", { ecole: e.nom })} value={e.territoireId || ""} disabled={!!occupee} style={{ ...S.input, maxWidth: 260 }}
                onChange={(ev) => lancer(e, () => rattacherEcole(e.id, { territoireId: ev.target.value, partage: e.partage }))}>
                <option value="" disabled>{t("etat.admin.ecoles.choisir")}</option>
                {territoires.map((x) => <option key={x.id} value={x.id}>{x.chemin}</option>)}
              </select>
            </td>
            <td style={S.td}>
              <button type="button" role="switch" aria-checked={e.partage} aria-label={t("etat.admin.ecoles.partageDe", { ecole: e.nom })}
                disabled={!e.territoireId || !!occupee} onClick={() => partager(e)}
                style={{ ...S.badge(e.partage), border: "none", cursor: e.territoireId ? "pointer" : "not-allowed", opacity: e.territoireId ? 1 : 0.5, padding: "6px 12px" }}>
                {t(e.partage ? "etat.admin.ecoles.oui" : "etat.admin.ecoles.non")}
              </button>
              {/* Accord donné par l'école elle-même (Paramètres → Suivi par l'État). */}
              {e.partage && <div style={{ fontSize: 11, color: "#6b7280", marginTop: 4 }}>
                {e.accordLe ? t("etat.admin.ecoles.accordDe", { nom: e.accordPar || "—", date: dateHeure(e.accordLe) }) : t("etat.admin.ecoles.sansAccord")}
              </div>}
            </td>
            <td style={{ ...S.td, whiteSpace: "nowrap" }}>
              {e.calculeLe ? `${e.annee} · ${dateHeure(e.calculeLe)}` : "—"}
              {e.partage && (
                <button type="button" disabled={!!occupee} style={{ ...S.btn("#374151"), display: "block", marginTop: 6 }}
                  onClick={() => lancer(e, () => calculerEcole(e.id), t("etat.admin.ecoles.recalculee", { ecole: e.nom }))}>{t("etat.admin.ecoles.recalculer")}</button>
              )}
            </td>
          </tr>
        ))}</tbody>
      </table>
      {!visibles.length && <p style={{ padding: 20, textAlign: "center", color: "#6b7280", fontSize: 13 }}>{t("etat.admin.ecoles.aucune")}</p>}
    </div>
  </>);
}
