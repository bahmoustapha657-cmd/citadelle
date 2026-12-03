import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { NB_BADGES_MAX, aUnePhoto, correspondEnfant, nomAppel, nomOfficiel } from "../../identite-enfant";

const styleBouton = { width: 26, height: 26, borderRadius: 6, border: "1px solid var(--lc-border)", background: "var(--lc-surface)", color: "var(--lc-text)", cursor: "pointer", fontSize: 15, fontWeight: 800, lineHeight: "22px", padding: 0 };
const styleLien = { background: "none", border: "none", padding: 0, color: "var(--sc1)", fontSize: 12, fontWeight: 700, cursor: "pointer", textDecoration: "underline" };

// − n + : badges d'un élève, de 1 à NB_BADGES_MAX (pour n'en imprimer
// aucun, on le décoche).
export function CompteurBadges({ valeur, changer, libelle, attenue = false }) {
  const { t } = useTranslation();
  return (
    <span role="group" aria-label={libelle} style={{ display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0, opacity: attenue ? 0.45 : 1 }}>
      <button type="button" style={styleBouton} aria-label={t("trombinoscope.badgeSelLess")}
        disabled={valeur <= 1} onClick={() => changer(valeur - 1)}>−</button>
      <strong aria-live="polite" style={{ minWidth: 18, textAlign: "center", fontSize: 14 }}>{valeur}</strong>
      <button type="button" style={styleBouton} aria-label={t("trombinoscope.badgeSelMore")}
        disabled={valeur >= NB_BADGES_MAX} onClick={() => changer(valeur + 1)}>+</button>
    </span>
  );
}

// Case d'une classe : cochée si tous ses élèves (visibles) le sont, à demi
// si une partie seulement.
function CaseClasse({ tous, aucun, onChange, libelle }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = !tous && !aucun; }, [tous, aucun]);
  return <input ref={ref} type="checkbox" checked={tous} onChange={onChange} aria-label={libelle}/>;
}

// Sélecteur des badges à imprimer : les élèves dans l'ordre où sortent leurs
// badges (classe par classe, ceux qui ont leur photo d'abord : `groupes`
// vient de grouperParClasse), une case par élève et par classe, et le
// nombre de badges de chacun — un par tenue. Un élève coché porte la ou
// les feuilles où tombent ses badges (`feuilleDe[_id]` = [première,
// dernière]) dès qu'il y a plus d'une feuille.
export function SelecteurBadges({ groupes = [], coches, setCoches, nombres, changerNombre, feuilleDe = {}, plusieursFeuilles = false }) {
  const { t } = useTranslation();
  const [recherche, setRecherche] = useState("");
  const tous = groupes.flatMap(([, enfants]) => enfants);
  const visibles = groupes
    .map(([classe, enfants]) => [classe, enfants.filter((e) => correspondEnfant(e, recherche))])
    .filter(([, enfants]) => enfants.length);
  const idsVisibles = visibles.flatMap(([, enfants]) => enfants.map((e) => e._id));
  const avecPhoto = tous.filter(aUnePhoto);

  const marquer = (ids, valeur) => setCoches((avant) => {
    const apres = new Set(avant);
    ids.forEach((id) => (valeur ? apres.add(id) : apres.delete(id)));
    return apres;
  });
  const basculer = (id) => marquer([id], !coches.has(id));
  const etiquetteFeuille = (id) => {
    const f = feuilleDe[id];
    if (!plusieursFeuilles || !f) return null;
    return f[0] === f[1] ? t("trombinoscope.badgeSelSheet", { n: f[0] }) : t("trombinoscope.badgeSelSheets", { a: f[0], b: f[1] });
  };

  return (
    <div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 6 }}>
        <button type="button" style={styleLien} onClick={() => marquer(idsVisibles, true)}>{t("trombinoscope.badgeSelAll")}</button>
        <button type="button" style={styleLien} onClick={() => marquer(idsVisibles, false)}>{t("trombinoscope.badgeSelNone")}</button>
        {avecPhoto.length > 0 && avecPhoto.length < tous.length && (
          <button type="button" style={styleLien} onClick={() => setCoches(new Set(avecPhoto.map((e) => e._id)))}>
            {t("trombinoscope.badgeSelWithPhoto", { n: avecPhoto.length })}
          </button>
        )}
        {tous.length > 8 && (
          <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder={t("trombinoscope.badgeSelSearch")}
            style={{ flex: "1 1 180px", minWidth: 0, border: "1.5px solid var(--lc-border)", borderRadius: 8, padding: "6px 10px", fontSize: 12, background: "var(--lc-input-bg)", color: "var(--lc-text)" }}/>
        )}
      </div>

      <div style={{ marginTop: 8, maxHeight: 300, overflowY: "auto", border: "1px solid var(--lc-border)", borderRadius: 10 }}>
        {visibles.length === 0 && (
          <div style={{ padding: 12, fontSize: 12, color: "var(--lc-text-muted)" }}>{t("trombinoscope.badgeSelNoMatch")}</div>
        )}
        {visibles.map(([classe, enfants]) => {
          const nbCoches = enfants.filter((e) => coches.has(e._id)).length;
          return (
            <div key={classe}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", background: "var(--lc-surface-alt, #f1f5f9)", fontSize: 12, fontWeight: 800, cursor: "pointer", position: "sticky", top: 0, zIndex: 1 }}>
                <CaseClasse tous={nbCoches === enfants.length} aucun={nbCoches === 0}
                  libelle={t("trombinoscope.badgeSelClass", { classe })}
                  onChange={() => marquer(enfants.map((e) => e._id), nbCoches !== enfants.length)}/>
                <span style={{ flex: 1 }}>{classe}</span>
                <span style={{ fontWeight: 600, color: "var(--lc-text-muted)" }}>{nbCoches}/{enfants.length}</span>
              </label>
              {enfants.map((e) => {
                const coche = coches.has(e._id);
                const appel = nomAppel(e);
                const officiel = nomOfficiel(e);
                const feuille = coche ? etiquetteFeuille(e._id) : null;
                return (
                  <div key={e._id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 10px", borderTop: "1px solid var(--lc-border)" }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0, cursor: "pointer", fontSize: 13, opacity: coche ? 1 : 0.6 }}>
                      <input type="checkbox" checked={coche} onChange={() => basculer(e._id)}/>
                      <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                        <strong>{officiel}</strong>
                        {appel && !officiel.toLowerCase().includes(appel.toLowerCase()) && <span style={{ color: "var(--lc-text-muted)" }}> « {appel} »</span>}
                        {!aUnePhoto(e) && (
                          <span style={{ marginInlineStart: 6, fontSize: 10.5, color: "#92400e", background: "#fffbeb", border: "1px solid #fcd34d", borderRadius: 10, padding: "0 6px", whiteSpace: "nowrap" }}>
                            {t("trombinoscope.badgeSelNoPhoto")}
                          </span>
                        )}
                      </span>
                    </label>
                    {feuille && <span style={{ fontSize: 10.5, color: "var(--lc-text-muted)", whiteSpace: "nowrap" }}>{feuille}</span>}
                    <CompteurBadges valeur={nombres[e._id] || 1} changer={(n) => changerNombre(e._id, n)} attenue={!coche}
                      libelle={t("trombinoscope.badgeSelCount", { nom: officiel })}/>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
