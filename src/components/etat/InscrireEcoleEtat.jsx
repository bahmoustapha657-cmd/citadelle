import { useState } from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../constants";
import { accesEcoleInscrite, inscrireEcole } from "../../backend/etat-supabase";
import { AccesRemis } from "./AccesRemis";
import { dateHeure } from "./format-etat";

const VIDE = { nom: "", ville: "", statut: "public", responsable: "", telephone: "" };
const chiffres = (tel) => tel.replace(/[^0-9]/g, "");

// Où en est une école inscrite : direction jamais connectée, accord attendu,
// chiffres partagés.
const etatDe = (e) => (e.partage ? "partage" : e.premiereCo ? "jamais" : "attente");

// Un agent de DSEE inscrit une école de son secteur, avec le compte de sa
// direction. Il ne donne pas l'accord de partage : c'est à la direction de le
// faire, une fois connectée. La fonction Edge `etat` range l'école sous la
// DSEE de l'agent, quoi que l'écran envoie.
export function InscrireEcoleEtat({ S, donnees, executer }) {
  const { t } = useTranslation();
  const [form, setForm] = useState(VIDE);
  const [acces, setAcces] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const champ = (cle) => (e) => setForm((f) => ({ ...f, [cle]: e.target.value }));
  const complet = ["nom", "ville", "responsable"].every((c) => form[c].trim().length >= 2) && chiffres(form.telephone).length >= 8;

  // Une école porte déjà ce nom : on demande, puis on inscrit quand même si
  // c'en est bien une autre.
  const inscrire = (fiche, confirme) => executer(async () => {
    try { return await inscrireEcole({ ...fiche, confirme }); } catch (e) {
      if (e.doublon && !confirme) return { doublon: e.doublon };
      throw e;
    }
  });
  const enregistrer = async (e) => {
    e.preventDefault();
    const fiche = { ...form, nom: form.nom.trim(), ville: form.ville.trim(), responsable: form.responsable.trim(), telephone: chiffres(form.telephone) };
    setEnCours(true);
    let r = await inscrire(fiche, false);
    if (r?.doublon) r = window.confirm(t(`etat.gestion.ecoles.doublon.${r.doublon}`, { nom: fiche.nom })) ? await inscrire(fiche, true) : null;
    setEnCours(false);
    if (r?.mdp) { setAcces({ nom: fiche.nom, ...r }); setForm(VIDE); }
  };
  const renouveler = async (ecole) => {
    if (!window.confirm(t("etat.gestion.ecoles.confirmerAcces", { nom: ecole.nom }))) return;
    setEnCours(true);
    const r = await executer(() => accesEcoleInscrite(ecole.id));
    setEnCours(false);
    if (r?.mdp) setAcces({ nom: ecole.nom, ...r });
  };

  const etiquette = { display: "flex", flexDirection: "column", gap: 4, fontSize: 11, fontWeight: 700, color: "#6b7280", flex: "1 1 200px" };
  return (<>
    {acces && <AccesRemis S={S} testId="acces-ecole" titre={t("etat.admin.agents.accesDe", { nom: acces.nom })}
      code={acces.code} login={acces.login} mdp={acces.mdp} aide={t("etat.gestion.ecoles.accesAide")} onFermer={() => setAcces(null)} />}
    <form onSubmit={enregistrer} style={{ ...S.card, padding: "16px 20px", marginBottom: 14 }}>
      <strong style={{ fontSize: 14 }}>{t("etat.gestion.ecoles.nouvelle")}</strong>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, margin: "12px 0" }}>
        <label style={etiquette}>{t("etat.gestion.ecoles.nom")}<input style={S.input} value={form.nom} onChange={champ("nom")} maxLength={120} required /></label>
        <label style={etiquette}>{t("etat.gestion.ecoles.ville")}<input style={S.input} value={form.ville} onChange={champ("ville")} maxLength={120} required /></label>
        <label style={etiquette}>{t("etat.gestion.ecoles.statut")}
          <select style={S.input} value={form.statut} onChange={champ("statut")}>
            {["public", "prive"].map((s) => <option key={s} value={s}>{t(`etat.statuts.${s}`)}</option>)}
          </select>
        </label>
        <label style={etiquette}>{t("etat.gestion.ecoles.responsable")}<input style={S.input} value={form.responsable} onChange={champ("responsable")} maxLength={120} required /></label>
        <label style={etiquette}>{t("etat.gestion.ecoles.telephone")}<input style={S.input} type="tel" value={form.telephone} onChange={champ("telephone")} maxLength={25} required /></label>
      </div>
      <p style={{ margin: "0 0 12px", fontSize: 12, color: "#6b7280" }}>{t("etat.gestion.ecoles.aide")}</p>
      <button type="submit" disabled={!complet || enCours} style={{ ...S.btn(C.blue), padding: "8px 16px", opacity: !complet || enCours ? 0.5 : 1 }}>
        {t("etat.gestion.ecoles.inscrire")}
      </button>
    </form>

    <div style={{ ...S.card, overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>{["ecole", "code", "etat"].map((c) => <th key={c} style={S.th}>{t(`etat.gestion.ecoles.colonnes.${c}`)}</th>)}</tr></thead>
        <tbody>{donnees.map((e) => (
          <tr key={e.id}>
            <td style={{ ...S.td, minWidth: 170 }}><strong>{e.nom}</strong>
              <div style={{ fontSize: 11, color: "#6b7280" }}>{[e.ville, dateHeure(e.inscriteLe)].filter(Boolean).join(" · ")}</div></td>
            <td style={S.td}>{e.code}</td>
            <td style={S.td}>{t(`etat.gestion.ecoles.etats.${etatDe(e)}`)}
              {etatDe(e) === "jamais" && (
                <button type="button" disabled={enCours} style={{ ...S.btn("#374151"), display: "block", marginTop: 6 }} onClick={() => renouveler(e)}>{t("etat.gestion.ecoles.nouvelAcces")}</button>
              )}
            </td>
          </tr>
        ))}</tbody>
      </table>
      {!donnees.length && <p style={{ padding: 20, margin: 0, textAlign: "center", color: "#6b7280", fontSize: 13 }}>{t("etat.gestion.ecoles.aucune")}</p>}
    </div>
  </>);
}
