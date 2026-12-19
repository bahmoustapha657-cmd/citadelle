import { useState } from "react";
import { useTranslation } from "react-i18next";

// Bouton ⚡ posé sur l'aperçu de la caméra. Sur une caméra arrière sans lampe,
// il reste visible et dit pourquoi rien ne s'allume, au lieu de disparaître.
export function BoutonFlash({ type, allume, basculer, plusieursCameras = false }) {
  const { t } = useTranslation();
  const [avis, setAvis] = useState(false);
  if (!type) return null;
  const absent = type === "absent";
  const actif = allume && !absent;
  const aide = absent ? t("camera.flashAbsent") : t(type === "ecran" ? "camera.flashEcranAide" : "camera.flashAide");

  return (
    <>
      <button type="button" aria-pressed={actif} title={aide}
        onClick={() => { if (absent) setAvis((v) => !v); else { setAvis(false); basculer(); } }}
        style={{
          position: "absolute", top: 10, left: 10, height: 40, padding: "0 14px", borderRadius: 999, border: "none",
          background: actif ? "#facc15" : "rgba(15,23,42,0.6)", color: actif ? "#422006" : "#fff",
          opacity: absent ? 0.65 : 1, fontSize: 13, fontWeight: 800, lineHeight: 1, cursor: "pointer", whiteSpace: "nowrap",
        }}>
        ⚡ {t(actif ? "camera.flashAllume" : "camera.flash")}
      </button>
      {absent && avis && (
        <p role="status" style={{
          position: "absolute", top: 58, left: 10, right: 10, margin: 0, padding: "8px 10px", borderRadius: 8,
          background: "rgba(15,23,42,0.85)", color: "#fff", fontSize: 12, lineHeight: 1.4, textAlign: "start",
        }}>
          {t("camera.flashAbsent")}{plusieursCameras ? ` ${t("camera.flashChangerCamera")}` : ""}
        </p>
      )}
    </>
  );
}
