import { useState } from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../constants";
import { dureeDefilement } from "../../evenements-calendrier";
import { Modale } from "../ui";
import { typeEv } from "./calendrier-data";
import { texteDates, texteMoment, texteNiveau, texteType } from "./textes-evenement";
import { useBandeauCalendrier } from "./use-bandeau-calendrier";

// Vitesse constante quelle que soit la longueur du texte : la durée est
// réglée sur la largeur réelle de la piste. Délai négatif : au premier
// affichage, le texte a déjà traversé l'écran et se lit tout de suite.
const reglerVitesse = (piste) => {
  if (!piste) return;
  const duree = dureeDefilement(piste.offsetWidth);
  const dejaFait = piste.offsetWidth ? (piste.parentElement.offsetWidth * 0.95) / piste.offsetWidth : 0;
  piste.style.animationDuration = `${duree}s`;
  piste.style.animationDelay = `-${(duree * dejaFait).toFixed(1)}s`;
};

// Bandeau défilant du calendrier : évaluations, compositions, congés… adressés
// à ce compte (src/evenements-calendrier.js). Il s'arrête sous la souris ; un
// toucher ouvre la liste avec les dates et les consignes. Masquable : il
// revient au rechargement, ou dès qu'un nouvel événement arrive.
export function BandeauCalendrier() {
  const { t } = useTranslation();
  const { evenements, jour } = useBandeauCalendrier();
  const [masque, setMasque] = useState("");
  const [ouvert, setOuvert] = useState(false);

  const signature = evenements.map((ev) => `${ev._id}|${ev.titre}|${ev.date}|${ev.dateFin || ""}`).join("\n");
  if (!evenements.length) return null;

  return (
    <>
      {masque !== signature && (
        <div role="region" aria-label={t("calendar.schoolCalendar")} className="lc-bandeau-calendrier"
          style={{ display: "flex", alignItems: "stretch", flexShrink: 0, background: C.blueDark, color: "#fff", fontSize: 13, minHeight: 36 }}>
          <button type="button" onClick={() => setOuvert(true)} aria-label={t("calendar.openList", { count: evenements.length })}
            style={{ flexShrink: 0, border: "none", background: "#facc15", color: "#422006", fontWeight: 800, fontSize: 12, padding: "0 12px", cursor: "pointer", whiteSpace: "nowrap" }}>
            📅 {evenements.length}
          </button>
          <div className="lc-defile" onClick={() => setOuvert(true)}>
            {/* key : un nouveau texte repart du début, à la bonne vitesse. */}
            <div key={signature} ref={reglerVitesse} className="lc-defile-piste">
              {evenements.map((ev) => (
                <span key={ev._id} className="lc-defile-item">
                  <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: "50%", background: typeEv(ev.type).color, flexShrink: 0 }} />
                  <strong><bdi>{ev.titre}</bdi></strong>
                  {texteNiveau(ev.niveau) && <span>({texteNiveau(ev.niveau)})</span>}
                  <span>{texteDates(t, ev)}</span>
                  <span style={{ color: "#fde68a", fontWeight: 700 }}>{texteMoment(t, ev, jour)}</span>
                </span>
              ))}
            </div>
          </div>
          <button type="button" onClick={() => setMasque(signature)} aria-label={t("auth.hide")}
            style={{ flexShrink: 0, width: 40, border: "none", background: "none", color: "#fff", fontSize: 16, cursor: "pointer" }}>✕</button>
        </div>
      )}

      {ouvert && (
        <Modale titre={`📅 ${t("calendar.schoolCalendar")}`} fermer={() => setOuvert(false)}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, textAlign: "start" }}>
            {evenements.map((ev) => {
              const type = typeEv(ev.type);
              return (
                <div key={ev._id} style={{ borderInlineStart: `4px solid ${type.color}`, background: "var(--lc-bg)", borderRadius: 8, padding: "10px 14px" }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 14, flex: 1, minWidth: 160 }}><bdi>{ev.titre}</bdi></strong>
                    <span style={{ fontSize: 12, fontWeight: 800, color: type.color }}>{texteMoment(t, ev, jour)}</span>
                  </div>
                  <p style={{ margin: "4px 0 0", fontSize: 13 }}>{texteDates(t, ev)}</p>
                  <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--lc-text-muted)" }}>
                    {texteType(t, ev.type)} · {texteNiveau(ev.niveau) || t("calendar.allLevels")}
                  </p>
                  {ev.description && <p style={{ margin: "6px 0 0", fontSize: 13, whiteSpace: "pre-wrap" }}><bdi>{ev.description}</bdi></p>}
                </div>
              );
            })}
          </div>
        </Modale>
      )}
    </>
  );
}
