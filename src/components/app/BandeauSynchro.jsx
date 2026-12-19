// ══════════════════════════════════════════════════════════════
//  Bandeaux « synchro interrompue », « synchro de secours » et « navigateur
//  trop ancien »
// ══════════════════════════════════════════════════════════════
// Un appareil qui a du réseau mais ne reçoit plus rien montrait des données
// de plus en plus anciennes sans le dire (etat-synchro.js). Ces bandeaux le
// disent, avec l'heure des dernières données reçues, et rassurent sur les
// saisies de l'utilisateur : elles restent sur l'appareil. En secours
// (mode-secours.js), les données arrivent : simple information.
import { useMemo, useState } from "react";
import { powerSyncConfigured } from "../../backend/powersync/tables";
import { horsLigneAncien, navigateurTropAncien } from "../../etat-synchro";
import { momentTexte } from "./moment-synchro";

function texteNavigateur(nav, t) {
  if (nav.ios) return t("auth.oldBrowserIos");
  if (nav.chrome) return t("auth.oldBrowserChrome", { version: nav.chrome });
  return t("auth.oldBrowserOther");
}

const cadre = (fond, bord, texte) => ({
  background: fond, borderBottom: `1px solid ${bord}`, color: texte, padding: "8px 16px",
  fontSize: 12, fontWeight: 600, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap",
});

export function BandeauSynchro({ etatSynchro, t }) {
  // Une fois par ouverture : le navigateur ne change pas en cours de route.
  const nav = useMemo(() => (powerSyncConfigured ? navigateurTropAncien() : { ancien: false }), []);
  const [relance, setRelance] = useState(false);
  const enPanne = etatSynchro?.type === "panne";
  const enSecours = etatSynchro?.type === "secours";
  const ancienHorsLigne = horsLigneAncien(etatSynchro);
  // Le conseil « navigateur trop ancien » vaut pour tout compte du personnel
  // ou enseignant (ces écrans-là seulement) : il s'affiche même si la synchro
  // n'a pas pu s'ouvrir — c'est justement le cas à expliquer.
  if (!enPanne && !enSecours && !nav.ancien && !ancienHorsLigne) return null;

  const reessayer = async () => {
    setRelance(true);
    try {
      // Chargé à la demande : @powersync/web ne doit pas entrer dans le
      // paquet principal (cf. backend/powersync/tables.js).
      const { relancerSynchro } = await import("../../backend/powersync/client");
      await relancerSynchro();
    } catch { /* le prochain essai automatique reprendra */ }
    setTimeout(() => setRelance(false), 4000);
  };

  const moment = enPanne || ancienHorsLigne ? momentTexte(etatSynchro.fraiche, t) : null;
  return (
    <>
      {ancienHorsLigne && moment && (
        <div role="status" style={cadre("#fffbeb", "#fcd34d", "#92400e")}>
          <span style={{ fontSize: 15 }}>📡</span>
          <span style={{ flex: 1, minWidth: 0 }}>{t("auth.offlineDataAsOf", { moment })}</span>
        </div>
      )}
      {nav.ancien && (
        <div role="alert" style={cadre("#fff7ed", "#fdba74", "#9a3412")}>
          <span style={{ fontSize: 15 }}>🧭</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <strong>{t("auth.oldBrowserTitle")}</strong> — {texteNavigateur(nav, t)}
          </span>
        </div>
      )}
      {enSecours && (
        <div role="status" data-testid="bandeau-secours" style={cadre("#eff6ff", "#bfdbfe", "#1e3a8a")}>
          <span style={{ fontSize: 15 }}>🛟</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <strong>{t("auth.syncBackupTitle")}</strong> — {t("auth.syncBackup")}
          </span>
        </div>
      )}
      {enPanne && (
        <div role="alert" style={cadre("#fef2f2", "#fca5a5", "#991b1b")}>
          <span style={{ fontSize: 15 }}>⚠️</span>
          <span style={{ flex: 1, minWidth: 200 }}>
            <strong>{t("auth.syncStalledTitle")}</strong> — {moment
              ? t("auth.syncStalledSince", { moment })
              : t("auth.syncStalled")} {t("auth.syncStalledHint")}
          </span>
          <button type="button" onClick={reessayer} disabled={relance}
            style={{ background: "#fff", border: "1px solid #f87171", color: "#991b1b", borderRadius: 8, padding: "5px 12px", fontSize: 12, fontWeight: 700, cursor: relance ? "default" : "pointer", opacity: relance ? 0.6 : 1, flexShrink: 0 }}>
            {relance ? t("auth.syncRetrying") : t("auth.syncRetry")}
          </button>
        </div>
      )}
    </>
  );
}
