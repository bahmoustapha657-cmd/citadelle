import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Btn, Modale } from "../ui";
import { lignesControles, sonderAppareil, texteControle, verdictControles } from "../../controles-appareil";
import { navigateurTropAncien } from "../../etat-synchro";
import { libelleAppareil } from "../../synchro-appareils";

const ICONE = { ok: "✅", attention: "⚠️", grave: "🔴", inconnu: "❔" };
const COULEUR = { ok: "#065f46", attention: "#92400e", grave: "#991b1b", inconnu: "#475569" };
const FOND = { pret: "#ecfdf5", attention: "#fffbeb", grave: "#fef2f2" };
const BORD = { pret: "#a7f3d0", attention: "#fde68a", grave: "#fecaca" };

// « 📶 Cet appareil » (menu latéral) : l'appareil se teste et dit en clair
// s'il peut travailler sans réseau, et sinon quoi faire
// (controles-appareil.js). Le même test part avec le signal de synchro
// vers la Direction.
export function CetAppareilModale({ fermer }) {
  const { t } = useTranslation();
  const [faits, setFaits] = useState(null);
  const [ancien] = useState(() => navigateurTropAncien().ancien);
  const [navigateur] = useState(() => libelleAppareil(globalThis.navigator?.userAgent || ""));

  const tester = useCallback(() => {
    setFaits(null);
    sonderAppareil().then(setFaits, () => setFaits({}));
  }, []);
  useEffect(() => {
    let actif = true;
    sonderAppareil().then((f) => { if (actif) setFaits(f); }, () => { if (actif) setFaits({}); });
    return () => { actif = false; };
  }, []);

  const lignes = faits ? lignesControles(faits, { ancien }) : [];
  const verdict = faits ? verdictControles(lignes) : null;

  return (
    <Modale titre={`📶 ${t("appareilsSynchro.cetAppareilTitre")}`} fermer={fermer}>
      <div data-testid="cet-appareil" style={{ display: "grid", gap: 12 }}>
        {navigateur && <div style={{ fontSize: 12, color: "#64748b" }}>{navigateur}</div>}
        {!faits ? (
          <p style={{ margin: 0, fontSize: 13, color: "#475569" }}>{t("appareilsSynchro.testEnCours")}</p>
        ) : (
          <>
            <div data-testid="cet-appareil-verdict" style={{ background: FOND[verdict], border: `1px solid ${BORD[verdict]}`, borderRadius: 10, padding: "10px 14px", fontSize: 14, fontWeight: 800, color: COULEUR[verdict === "pret" ? "ok" : verdict] }}>
              {t(`appareilsSynchro.verdict.${verdict}`)}
            </div>
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
              {lignes.map((l) => (
                <li key={l.cle} data-testid={`controle-${l.cle}`} data-niveau={l.niveau}
                  style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, color: COULEUR[l.niveau], lineHeight: 1.45 }}>
                  <span aria-hidden="true" style={{ flexShrink: 0 }}>{ICONE[l.niveau]}</span>
                  <span>{texteControle(t, l)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <p style={{ margin: 0, fontSize: 11.5, color: "#64748b" }}>{t("appareilsSynchro.testEnvoye")}</p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Btn v="ghost" onClick={fermer}>{t("common.close")}</Btn>
          <Btn onClick={tester} disabled={!faits}>{t("appareilsSynchro.refaireTest")}</Btn>
        </div>
      </div>
    </Modale>
  );
}
