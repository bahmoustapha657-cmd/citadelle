import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../../constants";
import { activerAgent, creerAgent, modifierAgent, reinitialiserAgent } from "../../../backend/etat-supabase";
import { territoiresOrdonnes } from "../../../etat-tableau";
import { CODE_ETAT, NIVEAUX_ETAT, TERRITOIRE_DU_NIVEAU } from "../../../session-etat";
import { dateHeure } from "../../etat/format-etat";

// i18n-ignore — exemple d'identifiant
const EXEMPLE_LOGIN = "dpe.boke";
const VIDE = { id: "", nom: "", fonction: "", login: "", niveau: "dpe", territoireId: "" };

// Accès remis à l'agent, montré une seule fois : EduGest ne garde pas le mot
// de passe.
function Acces({ acces, onFermer, S }) {
  const { t } = useTranslation();
  const [copie, setCopie] = useState(false);
  const texte = [
    `${t("etat.admin.agents.codeEcole")} : ${CODE_ETAT}`,
    `${t("etat.admin.agents.identifiant")} : ${acces.login}`,
    `${t("etat.admin.agents.mdpTemporaire")} : ${acces.mdp}`,
  ].join("\n");
  const copier = () => navigator.clipboard?.writeText(texte).then(() => setCopie(true)).catch(() => {});
  return (
    <div data-testid="acces-agent" style={{ ...S.card, padding: "16px 20px", marginBottom: 14, borderInlineStart: `4px solid ${C.green}` }}>
      <strong style={{ fontSize: 14 }}>{t("etat.admin.agents.accesDe", { nom: acces.nom })}</strong>
      <pre style={{ margin: "10px 0", fontSize: 14, fontFamily: "ui-monospace,Consolas,monospace", whiteSpace: "pre-wrap" }}>{texte}</pre>
      <p style={{ margin: "0 0 10px", fontSize: 12, color: "#6b7280" }}>{t("etat.admin.agents.accesAide")}</p>
      <button type="button" style={S.btn(C.blue)} onClick={copier}>{t(copie ? "etat.admin.agents.copie" : "etat.admin.agents.copier")}</button>{" "}
      <button type="button" style={S.btn("#6b7280")} onClick={onFermer}>{t("etat.admin.agents.fermer")}</button>
    </div>
  );
}

// Comptes des agents de l'État : création, territoire, mot de passe, accès
// coupé ou rétabli. Un agent ne se supprime pas : il se désactive.
// Sert au superadmin (tous les niveaux) et à un agent, pour le niveau juste
// en dessous du sien (`niveaux`, territoires déjà limités au sien) — la
// fonction Edge `etat` refuse le reste.
export function AgentsEtat({ S, donnees, executer, niveaux = NIVEAUX_ETAT, sansTerritoire = "etat.admin.agents.aucunTerritoire" }) {
  const { t } = useTranslation();
  const vide = () => ({ ...VIDE, niveau: niveaux.includes(VIDE.niveau) ? VIDE.niveau : niveaux[0] });
  const [form, setForm] = useState(vide);
  const [acces, setAcces] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const territoires = useMemo(() => territoiresOrdonnes(donnees.territoires), [donnees.territoires]);
  const nomTerritoire = new Map(territoires.map((x) => [x.id, x.chemin]));
  const type = TERRITOIRE_DU_NIVEAU[form.niveau];
  const possibles = territoires.filter((x) => x.type === type);
  const complet = form.nom.trim().length >= 2 && (form.id || form.login.trim().length >= 3) && (!type || form.territoireId);
  const champ = (cle) => (e) => setForm((f) => ({ ...f, [cle]: e.target.value, ...(cle === "niveau" ? { territoireId: "" } : {}) }));

  const lancer = async (action, texte) => {
    setEnCours(true);
    const r = await executer(action, texte);
    setEnCours(false);
    return r;
  };
  const enregistrer = async (e) => {
    e.preventDefault();
    const fiche = { nom: form.nom.trim(), fonction: form.fonction.trim(), niveau: form.niveau, territoireId: type ? form.territoireId : null };
    if (form.id) {
      if (await lancer(() => modifierAgent(form.id, fiche), t("etat.admin.agents.modifie", { nom: fiche.nom }))) setForm(vide());
      return;
    }
    const r = await lancer(() => creerAgent({ ...fiche, login: form.login.trim() }));
    if (r) { setAcces({ nom: fiche.nom, login: r.login, mdp: r.mdp }); setForm(vide()); }
  };
  const reinitialiser = async (a) => {
    if (!window.confirm(t("etat.admin.agents.confirmerMdp", { nom: a.nom }))) return;
    const r = await lancer(() => reinitialiserAgent(a.id));
    if (r) setAcces({ nom: a.nom, login: r.login, mdp: r.mdp });
  };
  const activer = (a) => {
    if (a.actif && !window.confirm(t("etat.admin.agents.confirmerDesactiver", { nom: a.nom }))) return;
    lancer(() => activerAgent(a.id, !a.actif), t(a.actif ? "etat.admin.agents.desactive" : "etat.admin.agents.reactive", { nom: a.nom }));
  };

  const etiquette = { display: "flex", flexDirection: "column", gap: 4, fontSize: 11, fontWeight: 700, color: "#6b7280", flex: "1 1 180px" };
  return (<>
    {acces && <Acces acces={acces} S={S} onFermer={() => setAcces(null)} />}
    <form onSubmit={enregistrer} style={{ ...S.card, padding: "16px 20px", marginBottom: 14 }}>
      <strong style={{ fontSize: 14 }}>{t(form.id ? "etat.admin.agents.modifier" : "etat.admin.agents.nouveau")}</strong>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, margin: "12px 0" }}>
        <label style={etiquette}>{t("etat.admin.agents.nom")}<input style={S.input} value={form.nom} onChange={champ("nom")} maxLength={120} required /></label>
        <label style={etiquette}>{t("etat.admin.agents.fonction")}<input style={S.input} value={form.fonction} onChange={champ("fonction")} maxLength={120} /></label>
        {!form.id && <label style={etiquette}>{t("etat.admin.agents.identifiant")}<input style={S.input} value={form.login} onChange={champ("login")} maxLength={40} autoCapitalize="none" autoComplete="off" placeholder={EXEMPLE_LOGIN} required /></label>}
        <label style={etiquette}>{t("etat.admin.agents.niveau")}
          <select style={S.input} value={form.niveau} onChange={champ("niveau")}>
            {niveaux.map((n) => <option key={n} value={n}>{t(`etat.niveaux.${n}`)}</option>)}
          </select>
        </label>
        {type && <label style={etiquette}>{t(`etat.types.${type}`)}
          <select style={S.input} value={form.territoireId} onChange={champ("territoireId")} required>
            <option value="" disabled>{t("etat.admin.ecoles.choisir")}</option>
            {possibles.map((x) => <option key={x.id} value={x.id}>{x.chemin}</option>)}
          </select>
        </label>}
      </div>
      <p style={{ margin: "0 0 12px", fontSize: 12, color: "#6b7280" }}>{type && !possibles.length ? t(sansTerritoire) : t(`etat.admin.agents.voit.${form.niveau}`)}</p>
      <button type="submit" disabled={!complet || enCours} style={{ ...S.btn(C.blue), padding: "8px 16px", opacity: !complet || enCours ? 0.5 : 1 }}>
        {t(form.id ? "etat.admin.enregistrer" : "etat.admin.agents.creer")}
      </button>{" "}
      {form.id && <button type="button" style={{ ...S.btn("#6b7280"), padding: "8px 16px" }} onClick={() => setForm(vide())}>{t("etat.admin.annuler")}</button>}
    </form>

    <div style={{ ...S.card, overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>{["agent", "perimetre", "visite", "acces", "actions"].map((c) => <th key={c} style={S.th}>{t(`etat.admin.agents.colonnes.${c}`)}</th>)}</tr></thead>
        <tbody>{donnees.agents.map((a) => (
          <tr key={a.id}>
            <td style={{ ...S.td, minWidth: 150 }}><strong>{a.nom}</strong><div style={{ fontSize: 11, color: "#6b7280" }}>{[a.login, a.fonction].filter(Boolean).join(" · ")}</div>
              {a.creePar && <div style={{ fontSize: 11, color: "#6b7280" }}>{t("etat.admin.agents.creePar", { nom: a.creePar })}</div>}</td>
            <td style={S.td}>{t(`etat.niveaux.${a.niveau}`)}{a.territoireId && <div style={{ fontSize: 11, color: "#6b7280" }}>{nomTerritoire.get(a.territoireId)}</div>}</td>
            <td style={S.td}>{a.vuLe ? dateHeure(a.vuLe) : t("etat.admin.agents.jamais")}</td>
            <td style={S.td}><span style={S.badge(a.actif)}>{t(a.actif ? "etat.admin.agents.actif" : "etat.admin.agents.inactif")}</span></td>
            <td style={{ ...S.td, whiteSpace: "nowrap" }}>
              <button type="button" disabled={enCours} style={S.btn("#374151")} onClick={() => setForm({ id: a.id, nom: a.nom, fonction: a.fonction, login: a.login, niveau: a.niveau, territoireId: a.territoireId || "" })}>{t("etat.admin.agents.boutonModifier")}</button>{" "}
              <button type="button" disabled={enCours} style={S.btn("#374151")} onClick={() => reinitialiser(a)}>{t("etat.admin.agents.boutonMdp")}</button>{" "}
              <button type="button" disabled={enCours} style={S.btn(a.actif ? "#b91c1c" : "#166534")} onClick={() => activer(a)}>{t(a.actif ? "etat.admin.agents.boutonDesactiver" : "etat.admin.agents.boutonReactiver")}</button>
            </td>
          </tr>
        ))}</tbody>
      </table>
      {!donnees.agents.length && <p style={{ padding: 20, textAlign: "center", color: "#6b7280", fontSize: 13 }}>{t("etat.admin.agents.aucun")}</p>}
    </div>
  </>);
}
