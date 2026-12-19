import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../../constants";
import { ajouterTerritoire, renommerTerritoire, supprimerTerritoire } from "../../../backend/etat-supabase";
import { territoiresOrdonnes } from "../../../etat-tableau";

// Type → types de territoire qui peuvent le contenir (même règle que le
// déclencheur etat_territoire_verifier, qui fait foi).
const PARENTS = { region: [], prefecture: ["region"], commune: ["region"], secteur: ["prefecture", "commune"] };
const TYPES = Object.keys(PARENTS);

// Découpage du pays. Il change (nouvelles régions et préfectures de 2026) :
// EduGest l'ajuste ici, sans mise à jour de l'application.
export function TerritoiresEtat({ S, donnees, executer }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ type: "secteur", parent: "", nom: "" });
  const [enCours, setEnCours] = useState(false);
  const liste = useMemo(() => territoiresOrdonnes(donnees.territoires), [donnees.territoires]);
  const parents = liste.filter((x) => PARENTS[form.type].includes(x.type));
  const complet = form.nom.trim().length >= 2 && (!PARENTS[form.type].length || form.parent);

  const lancer = async (action, texte) => {
    setEnCours(true);
    const r = await executer(action, texte);
    setEnCours(false);
    return r;
  };
  const ajouter = async (e) => {
    e.preventDefault();
    const nom = form.nom.trim();
    if (await lancer(() => ajouterTerritoire({ ...form, nom }), t("etat.admin.territoires.ajoute", { nom }))) setForm((f) => ({ ...f, nom: "" }));
  };
  const renommer = (x) => {
    const nom = window.prompt(t("etat.admin.territoires.nouveauNom", { nom: x.nom }), x.nom)?.trim();
    if (nom && nom !== x.nom) lancer(() => renommerTerritoire(x.id, nom), t("etat.admin.territoires.renomme", { nom }));
  };
  // La base refuse de supprimer un territoire qui contient des écoles, des
  // agents ou d'autres territoires : rien ne se perd.
  const supprimer = (x) => {
    if (window.confirm(t("etat.admin.territoires.confirmer", { nom: x.nom }))) lancer(() => supprimerTerritoire(x.id), t("etat.admin.territoires.supprime", { nom: x.nom }));
  };

  return (<>
    <form onSubmit={ajouter} style={{ ...S.card, padding: "16px 20px", marginBottom: 14, display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
      <select aria-label={t("etat.admin.territoires.type")} style={S.input} value={form.type} onChange={(e) => setForm({ type: e.target.value, parent: "", nom: form.nom })}>
        {TYPES.map((x) => <option key={x} value={x}>{t(`etat.types.${x}`)}</option>)}
      </select>
      {PARENTS[form.type].length > 0 && (
        <select aria-label={t("etat.admin.territoires.dans")} style={{ ...S.input, maxWidth: 260 }} value={form.parent} onChange={(e) => setForm({ ...form, parent: e.target.value })}>
          <option value="" disabled>{t("etat.admin.territoires.dans")}</option>
          {parents.map((x) => <option key={x.id} value={x.id}>{x.chemin}</option>)}
        </select>
      )}
      <input aria-label={t("etat.admin.territoires.nom")} placeholder={t("etat.admin.territoires.nom")} style={S.input} value={form.nom} maxLength={80} onChange={(e) => setForm({ ...form, nom: e.target.value })} />
      <button type="submit" disabled={!complet || enCours} style={{ ...S.btn(C.blue), padding: "8px 16px", opacity: !complet || enCours ? 0.5 : 1 }}>{t("etat.admin.territoires.ajouter")}</button>
    </form>
    <p style={{ margin: "0 0 12px", fontSize: 12, color: "#6b7280" }}>{t("etat.admin.territoires.aide")}</p>
    <div style={{ ...S.card, overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <tbody>{liste.map((x) => (
          <tr key={x.id}>
            <td style={{ ...S.td, paddingInlineStart: 14 + 22 * (x.chemin.split(" › ").length - 1), fontWeight: x.type === "region" ? 800 : 500 }}>{x.nom}</td>
            <td style={{ ...S.td, color: "#6b7280" }}>{t(`etat.types.${x.type}`)}</td>
            <td style={{ ...S.td, whiteSpace: "nowrap", textAlign: "end" }}>
              <button type="button" disabled={enCours} style={S.btn("#374151")} onClick={() => renommer(x)}>{t("etat.admin.territoires.renommer")}</button>{" "}
              <button type="button" disabled={enCours} style={S.btn("#b91c1c")} onClick={() => supprimer(x)}>{t("etat.admin.territoires.supprimer")}</button>
            </td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  </>);
}
