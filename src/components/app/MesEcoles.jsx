import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ajouterEcole, ouvrirEcole, retirerEcoleAppareil } from "../../backend/ecoles-appareil-supabase";
import { codeEcoleSaisi } from "../connexion/code-ecole";

// « Mes écoles » : les autres écoles où l'enseignant connecté enseigne,
// gardées sur ce téléphone (backend/ecoles-appareil.js). Un appui en ouvre
// une ; il en ajoute une avec le code de l'école, son identifiant et son mot
// de passe de là-bas, demandés une seule fois sur ce téléphone.
// Affiché dans la fenêtre d'EspacesUtilisateur.

const champ = {
  width: "100%", boxSizing: "border-box", padding: "9px 11px", borderRadius: 10,
  border: "1px solid #cbd5e1", fontSize: 14, marginTop: 4,
};

function LigneEcole({ icone, titre, sousTitre, actuelle, disabled, onClick, onRetirer, libelleRetirer }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <button type="button" disabled={disabled} onClick={onClick} style={{
        flex: 1, display: "flex", alignItems: "center", gap: 12, textAlign: "start", padding: "12px 14px", borderRadius: 12,
        cursor: disabled ? "wait" : "pointer",
        border: `2px solid ${actuelle ? "#6366f1" : "#e2e8f0"}`, background: actuelle ? "#eef2ff" : "#fff",
      }}>
        <span style={{ fontSize: 24 }}>{icone}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 14, fontWeight: 800, color: "#0f172a" }}>{titre}</span>
          <span style={{ display: "block", fontSize: 11, color: "#64748b" }}>{sousTitre}</span>
        </span>
      </button>
      {onRetirer && (
        <button type="button" disabled={disabled} onClick={onRetirer} title={libelleRetirer} aria-label={libelleRetirer} style={{
          border: "none", background: "none", color: "#94a3b8", fontSize: 18, cursor: "pointer", padding: 6,
        }}>×</button>
      )}
    </div>
  );
}

export function MesEcoles({
  utilisateur, schoolInfo, ecoles, afficherActuelle, avecTitre, enCours, setEnCours, onChange, onFermer,
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState(null);
  const [ajoutEnCours, setAjoutEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");
  const enseignant = utilisateur?.role === "enseignant";
  const occupe = Boolean(enCours) || ajoutEnCours;

  const ouvrir = async (e) => {
    setErreur(""); setMessage("");
    setEnCours(e.uid);
    try {
      await ouvrirEcole(e.uid, utilisateur.uid);
      // Rechargement : l'app repart proprement sur l'autre école (page,
      // synchro hors ligne, données), comme après une connexion.
      window.location.reload();
    } catch (err) {
      setErreur(err.message || t("shell.schools.errSwitch"));
      setEnCours(null);
      onChange();
    }
  };

  const retirer = async (e) => {
    if (!window.confirm(t("shell.schools.removeConfirm", { name: e.ecoleNom }))) return;
    setErreur(""); setMessage("");
    await retirerEcoleAppareil(e.uid, utilisateur.uid).catch(() => {});
    onChange();
  };

  const ajouter = async (ev) => {
    ev.preventDefault();
    setErreur(""); setMessage("");
    setAjoutEnCours(true);
    try {
      const fiche = await ajouterEcole(
        { codeEcole: codeEcoleSaisi(form.code), identifiant: form.identifiant, mdp: form.mdp },
        utilisateur, { code: utilisateur.schoolId, nom: schoolInfo?.nom },
      );
      setForm(null);
      setMessage(t("shell.schools.added", { name: fiche.ecoleNom }));
      onChange();
    } catch (err) {
      setErreur(err.message || t("shell.schools.errAdd"));
    } finally {
      setAjoutEnCours(false);
    }
  };

  const maj = (cle) => (ev) => setForm((f) => ({ ...f, [cle]: ev.target.value }));

  return (
    <div style={{ marginTop: avecTitre ? 18 : 0 }}>
      {avecTitre && <div style={{ fontSize: 14, fontWeight: 900, color: "#0f172a", marginBottom: 8 }}>🏫 {t("shell.schools.title")}</div>}
      <div style={{ display: "grid", gap: 8 }}>
        {afficherActuelle && (
          <LigneEcole icone="🏫" titre={schoolInfo?.nom || utilisateur?.schoolId} sousTitre={t("shell.schools.current")}
            actuelle disabled={occupe} onClick={onFermer} />
        )}
        {ecoles.map((e) => (
          <LigneEcole key={e.uid} icone="🏫" titre={e.ecoleNom}
            sousTitre={enCours === e.uid ? t("shell.schools.opening") : t("shell.schools.open")}
            disabled={occupe} onClick={() => ouvrir(e)}
            onRetirer={() => retirer(e)} libelleRetirer={t("shell.schools.remove", { name: e.ecoleNom })} />
        ))}
      </div>

      {enseignant && !form && (
        <button type="button" disabled={occupe} onClick={() => { setErreur(""); setMessage(""); setForm({ code: "", identifiant: "", mdp: "" }); }} style={{
          marginTop: 10, width: "100%", padding: "10px 14px", borderRadius: 12, border: "2px dashed #a5b4fc",
          background: "#f8fafc", color: "#3730a3", fontWeight: 800, fontSize: 13, cursor: "pointer",
        }}>➕ {t("shell.schools.add")}</button>
      )}

      {enseignant && form && (
        <form onSubmit={ajouter} style={{ marginTop: 12, padding: 12, borderRadius: 12, background: "#f8fafc", border: "1px solid #e2e8f0" }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>{t("shell.schools.addTitle")}</div>
          <div style={{ fontSize: 11, color: "#64748b", margin: "4px 0 8px" }}>{t("shell.schools.addHint")}</div>
          <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155" }}>
            {t("shell.schools.code")}
            <input value={form.code} onChange={maj("code")} autoComplete="off" autoCapitalize="none" spellCheck={false} required style={champ} />
          </label>
          <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginTop: 8 }}>
            {t("shell.schools.login")}
            <input value={form.identifiant} onChange={maj("identifiant")} autoComplete="username" autoCapitalize="none" spellCheck={false} required style={champ} />
          </label>
          <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginTop: 8 }}>
            {t("shell.schools.password")}
            <input type="password" value={form.mdp} onChange={maj("mdp")} autoComplete="current-password" required style={champ} />
          </label>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button type="submit" disabled={ajoutEnCours} style={{
              flex: 1, padding: "10px 12px", borderRadius: 10, border: "none", background: "#4f46e5", color: "#fff", fontWeight: 800, cursor: ajoutEnCours ? "wait" : "pointer",
            }}>{ajoutEnCours ? t("shell.schools.adding") : t("shell.schools.confirmAdd")}</button>
            <button type="button" disabled={ajoutEnCours} onClick={() => { setForm(null); setErreur(""); }} style={{
              padding: "10px 12px", borderRadius: 10, border: "1px solid #cbd5e1", background: "#fff", color: "#334155", fontWeight: 700, cursor: "pointer",
            }}>{t("shell.schools.cancel")}</button>
          </div>
        </form>
      )}

      {message && <div role="status" style={{ marginTop: 10, fontSize: 12, color: "#047857", fontWeight: 700 }}>{message}</div>}
      {erreur && <div role="alert" style={{ marginTop: 10, fontSize: 12, color: "#b91c1c" }}>{erreur}</div>}
      {(enseignant || ecoles.length > 0) && (
        <div style={{ marginTop: 10, fontSize: 11, color: "#64748b" }}>{t("shell.schools.deviceNote")}</div>
      )}
    </div>
  );
}
