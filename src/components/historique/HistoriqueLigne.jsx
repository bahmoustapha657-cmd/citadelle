import React from "react";
import { useTranslation } from "react-i18next";
import { localeCourante } from "../../i18n";
import { C } from "../../constants";
import { ICONES, detailDe, valeurLisible } from "./historique-categories";

// Une ligne de l'historique. Les traces de suppression embarquent le document
// supprimé (champ `suppression`), celles d'un refus du serveur la donnée
// refusée et son motif (champ `refus`) : cliquer sur la ligne déplie le tout.
// La case à cocher choisit la ligne pour l'impression.

function Champs({ donnees }) {
  const { t } = useTranslation();
  const cles = Object.keys(donnees || {}).sort();
  if (cles.length === 0) {
    return <div style={{ fontSize: 12, color: "#9ca3af", fontStyle: "italic" }}>{t("historiqueActions.nonCapture")}</div>;
  }
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(110px,max-content) 1fr", gap: "4px 14px" }}>
      {cles.map((cle) => (
        <React.Fragment key={cle}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b" }}>{cle}</div>
          <div style={{ fontSize: 12, color: "#1f2937", wordBreak: "break-word" }}>{valeurLisible(donnees[cle])}</div>
        </React.Fragment>
      ))}
    </div>
  );
}

const cadreDetail = {
  marginTop: 10, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "12px 14px",
};
const titreDetail = {
  fontSize: 11, fontWeight: 800, color: "#b91c1c", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8,
};

function Detail({ detail }) {
  const { t } = useTranslation();
  if (detail.genre === "suppression") {
    return (
      <div style={cadreDetail}>
        <div style={titreDetail}>
          🗑 {t("historiqueActions.docSupprime", { collection: detail.collection, id: detail.id })}
        </div>
        <Champs donnees={detail.donnees} />
      </div>
    );
  }
  return (
    <div style={cadreDetail}>
      <div style={titreDetail}>⛔ {t("historiqueActions.donneeRefusee", { table: detail.table })}</div>
      {detail.motif && (
        <div style={{ fontSize: 12, color: "#7f1d1d", marginBottom: 8 }}>{t("historiqueActions.motif", { motif: detail.motif })}</div>
      )}
      <Champs donnees={detail.donnees} />
    </div>
  );
}

const heure = (ts) => (ts ? new Date(ts).toLocaleTimeString(localeCourante(), { hour: "2-digit", minute: "2-digit" }) : "—");

// `libelleCategorie` : affiché seulement dans la vue « Tout », où les
// catégories se mêlent.
export function HistoriqueLigne({ ligne, ouvert, basculer, libelleCategorie, coche, cocher }) {
  const { t } = useTranslation();
  const { h, ts, categorie } = ligne;
  const detail = detailDe(h);
  const rouge = categorie === "suppressions" || categorie === "refus";
  return (
    <div
      onClick={detail ? basculer : undefined}
      style={{
        padding: "11px 18px", borderBottom: "1px solid #f1f5f9", cursor: detail ? "pointer" : "default",
        background: ouvert ? "#fef2f2" : coche ? "rgba(59,130,246,0.07)" : "transparent",
      }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
        {/* La case ne déplie pas la ligne : son clic s'arrête à elle. Une
            ligne sans identifiant (très ancienne) ne se coche pas. */}
        {cocher ? (
          <input type="checkbox" checked={!!coche} onChange={cocher} onClick={(e) => e.stopPropagation()}
            aria-label={t("historiqueActions.impression.cocherLigne")}
            style={{ width: 16, height: 16, marginTop: 3, flexShrink: 0, cursor: "pointer", accentColor: C.blue }} />
        ) : <span style={{ width: 16, flexShrink: 0 }} />}
        <div style={{ fontSize: 19, flexShrink: 0, marginTop: 1 }} aria-hidden="true">{ICONES[categorie]}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: rouge ? "#b91c1c" : C.blue, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 8px" }}>
            <span>{h.action || t("historiqueActions.actionDefaut")}</span>
            {libelleCategorie && (
              <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b", background: "rgba(100,116,139,0.12)", borderRadius: 999, padding: "2px 8px" }}>
                {libelleCategorie}
              </span>
            )}
            {detail && (
              <span style={{ fontSize: 11, fontWeight: 700, color: "#9ca3af" }}>
                {ouvert ? t("historiqueActions.replier") : t("historiqueActions.detail")}
              </span>
            )}
          </div>
          {h.details && <div style={{ fontSize: 12, color: "#6b7280", marginTop: 2, wordBreak: "break-word" }}>{h.details}</div>}
          {h.auteur && <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 2 }}>{t("historiqueActions.par", { auteur: h.auteur })}</div>}
        </div>
        <div style={{ fontSize: 11, color: "#9ca3af", flexShrink: 0, marginTop: 2 }}>{heure(ts)}</div>
      </div>
      {ouvert && detail && <Detail detail={detail} />}
    </div>
  );
}
