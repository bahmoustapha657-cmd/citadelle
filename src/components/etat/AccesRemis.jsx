import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../constants";

// Accès à remettre en main propre (agent de l'État, direction d'une école) :
// code, identifiant et mot de passe temporaire, montrés une seule fois —
// EduGest ne garde pas le mot de passe.
export function AccesRemis({ S, testId, titre, code, login, mdp, aide, onFermer }) {
  const { t } = useTranslation();
  const [copie, setCopie] = useState(false);
  // Au-dessus du formulaire : sur un téléphone, il naîtrait hors de l'écran.
  const boite = useRef(null);
  useEffect(() => { boite.current?.scrollIntoView({ block: "center" }); }, [mdp]);
  const texte = [
    `${t("etat.admin.agents.codeEcole")} : ${code}`,
    `${t("etat.admin.agents.identifiant")} : ${login}`,
    `${t("etat.admin.agents.mdpTemporaire")} : ${mdp}`,
  ].join("\n");
  const copier = () => navigator.clipboard?.writeText(texte).then(() => setCopie(true)).catch(() => {});
  return (
    <div ref={boite} data-testid={testId} style={{ ...S.card, padding: "16px 20px", marginBottom: 14, borderInlineStart: `4px solid ${C.green}` }}>
      <strong style={{ fontSize: 14 }}>{titre}</strong>
      <pre style={{ margin: "10px 0", fontSize: 14, fontFamily: "ui-monospace,Consolas,monospace", whiteSpace: "pre-wrap" }}>{texte}</pre>
      <p style={{ margin: "0 0 10px", fontSize: 12, color: "#6b7280" }}>{aide}</p>
      <button type="button" style={S.btn(C.blue)} onClick={copier}>{t(copie ? "etat.admin.agents.copie" : "etat.admin.agents.copier")}</button>{" "}
      <button type="button" style={S.btn("#6b7280")} onClick={onFermer}>{t("etat.admin.agents.fermer")}</button>
    </div>
  );
}
