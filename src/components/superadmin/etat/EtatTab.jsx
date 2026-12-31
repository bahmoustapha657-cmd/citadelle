import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../../constants";
import { chargerAdministrationEtat } from "../../../backend/etat-supabase";
import { AgentsEtat } from "./AgentsEtat";
import { EcolesEtat } from "./EcolesEtat";
import { TerritoiresEtat } from "./TerritoiresEtat";

const VUES = ["ecoles", "agents", "territoires"];
// Refus de la base → phrase ; les autres messages s'affichent tels quels.
// 23503 et 23001 : même refus, selon la version de Postgres (GestionEtat.jsx).
const REFUS = { refus: "etat.admin.refus", 23503: "etat.admin.contient", 23001: "etat.admin.contient", 23505: "etat.admin.existe" };

// Onglet « État » du panel super-admin : écoles partagées avec l'État, comptes
// des agents (ministère, IRE, DPE, DCE, DSEE) et découpage du pays.
export function EtatTab({ S }) {
  const { t } = useTranslation();
  const [vue, setVue] = useState("ecoles");
  const [donnees, setDonnees] = useState(null);
  const [message, setMessage] = useState(null); // { texte, erreur }

  useEffect(() => {
    let actif = true;
    chargerAdministrationEtat().then(
      (lues) => { if (actif) setDonnees(lues); },
      (e) => { if (actif) setMessage({ texte: t("etat.admin.erreurLecture", { message: e.message }), erreur: true }); },
    );
    return () => { actif = false; };
  }, [t]);

  // Lance une action et dit ce qui s'est passé. Renvoie son résultat, ou
  // undefined en cas d'échec. L'écran est relu dans les deux cas : une action
  // en deux temps (partager puis calculer) peut s'arrêter au milieu. Une
  // relecture manquée n'efface pas le résultat — le mot de passe d'un nouvel
  // agent ne s'affiche qu'une fois.
  const executer = async (action, texte) => {
    setMessage(null);
    let resultat;
    let echec = null;
    try { resultat = (await action()) ?? true; } catch (e) { echec = e; }
    try { setDonnees(await chargerAdministrationEtat()); } catch { /* l'écran garde ce qu'il montrait */ }
    if (echec) setMessage({ texte: t("etat.admin.echec", { message: REFUS[echec.code] ? t(REFUS[echec.code]) : echec.message }), erreur: true });
    else if (texte) setMessage({ texte, erreur: false });
    return resultat;
  };

  const props = { S, donnees, executer };
  return (
    <div data-testid="admin-etat" style={{ textAlign: "start", lineHeight: 1.45 }}>
      <p style={{ margin: "0 0 14px", maxWidth: 760, fontSize: 13, color: "#6b7280" }}>{t("etat.admin.intro")}</p>
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        {VUES.map((v) => (
          <button key={v} type="button" aria-pressed={vue === v} onClick={() => { setVue(v); setMessage(null); }}
            style={{ padding: "7px 14px", borderRadius: 8, border: `1px solid ${vue === v ? C.blue : "#d1d5db"}`, background: vue === v ? "#eff6ff" : "#fff", color: vue === v ? C.blue : "#6b7280", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
            {t(`etat.admin.vues.${v}`)}{donnees ? ` (${donnees[v].length})` : ""}
          </button>
        ))}
      </div>
      {message && (
        <div role={message.erreur ? "alert" : "status"} style={{ borderRadius: 8, padding: "10px 14px", marginBottom: 14, fontSize: 13, fontWeight: 600,
          background: message.erreur ? "#fee2e2" : "#d1fae5", color: message.erreur ? "#991b1b" : "#065f46" }}>{message.texte}</div>
      )}
      {!donnees ? (!message && <p style={{ fontSize: 13, color: "#6b7280" }}>{t("etat.chargement")}</p>) : (<>
        {vue === "ecoles" && <EcolesEtat {...props} />}
        {vue === "agents" && <AgentsEtat {...props} />}
        {vue === "territoires" && <TerritoiresEtat {...props} />}
      </>)}
    </div>
  );
}
