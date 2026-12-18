import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../../constants";
import { Badge, Btn, Card, Chargement, TD, THead, TR } from "../../ui";
import { momentTexte } from "../../app/moment-synchro";

// Données plus vieilles que ça : la date s'affiche en orange.
const DONNEES_ANCIENNES_MS = 3 * 24 * 3600_000;

const BADGE_PROBLEME = { saisies: "red", panne: "red", ancien: "orange" };
const ETAT_PROBLEME = {
  saisies: "comptesPostes.appareils.etatSaisies",
  panne: "comptesPostes.appareils.etatPanne",
  ancien: "comptesPostes.appareils.etatAncien",
};

// Onglet « 📶 Appareils » de Comptes & Postes : l'état de synchro signalé par
// chaque téléphone ou ordinateur (synchro-appareils.js). En tête, ce qu'il
// faut vérifier — des saisies restées sur un appareil, une synchro en panne,
// un navigateur trop ancien — avec ce qu'il faut faire ; puis tous les
// appareils, les données les plus anciennes d'abord.
export function AppareilsOnglet({ appareils = [], chargement, erreur, maintenant, recharger, comptes = [] }) {
  const { t } = useTranslation();
  const parId = useMemo(() => new Map(comptes.map((c) => [c._id, c])), [comptes]);
  const nomCompte = (id) => { const c = parId.get(id); return c ? (c.nom || c.login) : "—"; };
  const roleCompte = (id) => parId.get(id)?.label || "";
  const moment = (ts) => (ts ? momentTexte(ts, t, maintenant) : t("comptesPostes.appareils.jamais"));
  const navigateur = (a) => a.navigateur || t("comptesPostes.appareils.navigateurInconnu");
  const aVerifier = appareils.filter((a) => a.problemes.length > 0);

  const texteProbleme = (a, p) => {
    if (p.type === "saisies") return {
      titre: t("comptesPostes.appareils.probSaisies", { n: p.n, moment: moment(p.depuis) }),
      conseil: t("comptesPostes.appareils.probSaisiesConseil"),
    };
    if (p.type === "panne") return {
      titre: t("comptesPostes.appareils.probPanne", { moment: moment(p.depuis) }),
      conseil: t("comptesPostes.appareils.probPanneConseil"),
    };
    return {
      titre: t("comptesPostes.appareils.probAncien", { navigateur: navigateur(a) }),
      conseil: t("comptesPostes.appareils.probAncienConseil"),
    };
  };

  const entete = (
    <div style={{ display: "flex", gap: 12, alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", marginBottom: 12 }}>
      <p style={{ margin: 0, fontSize: 12, color: "#64748b", lineHeight: 1.5, flex: 1, minWidth: 240 }}>
        {t("comptesPostes.appareils.intro")} {t("comptesPostes.appareils.introApparition")}
      </p>
      <Btn sm v="ghost" onClick={recharger} disabled={chargement}>{t("comptesPostes.appareils.actualiser")}</Btn>
    </div>
  );

  if (chargement) return <>{entete}<Chargement /></>;
  if (erreur) return (
    <>
      {entete}
      <Card style={{ padding: "16px 20px" }}>
        <p role="alert" style={{ margin: 0, fontSize: 13, color: erreur === "hors_ligne" ? "#92400e" : "#991b1b" }}>
          {erreur === "hors_ligne" ? t("comptesPostes.appareils.horsLigne") : t("comptesPostes.appareils.erreur", { message: erreur })}
        </p>
      </Card>
    </>
  );
  if (appareils.length === 0) return (
    <>
      {entete}
      <Card style={{ padding: "18px 20px", textAlign: "center" }}>
        <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>{t("comptesPostes.appareils.aucun")}</p>
      </Card>
    </>
  );

  return (
    <>
      {entete}
      {aVerifier.length > 0 ? (
        <section aria-label={t("comptesPostes.appareils.aVerifier", { n: aVerifier.length })} style={{ marginBottom: 16 }}>
          <h3 style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 800, color: "#991b1b" }}>
            {t("comptesPostes.appareils.aVerifier", { n: aVerifier.length })}
          </h3>
          <div style={{ display: "grid", gap: 8 }}>
            {aVerifier.map((a) => (
              <div key={a._id} data-testid="appareil-a-verifier"
                style={{ background: "#fff7f7", border: "1px solid #fecaca", borderInlineStart: "4px solid #dc2626", borderRadius: 10, padding: "10px 14px" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 14, color: "#1f2937" }}>{nomCompte(a.compteId)}</strong>
                  {roleCompte(a.compteId) && <span style={{ fontSize: 12, color: "#64748b" }}>{roleCompte(a.compteId)}</span>}
                  <span style={{ fontSize: 12, color: "#64748b" }}>· {navigateur(a)}</span>
                </div>
                <ul style={{ margin: "6px 0 4px", paddingInlineStart: 18 }}>
                  {a.problemes.map((p) => {
                    const { titre, conseil } = texteProbleme(a, p);
                    return (
                      <li key={p.type} style={{ fontSize: 13, color: "#7f1d1d", marginBottom: 4 }}>
                        <strong>{titre}</strong>
                        <div style={{ fontSize: 12, color: "#475569", fontWeight: 400 }}>{conseil}</div>
                      </li>
                    );
                  })}
                </ul>
                <div style={{ fontSize: 11, color: "#64748b" }}>{t("comptesPostes.appareils.dernierSignal", { moment: moment(a.vuLe) })}</div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <Card style={{ padding: "12px 16px", marginBottom: 16 }}>
          <p style={{ margin: 0, fontSize: 13, color: "#065f46", fontWeight: 600 }}>{t("comptesPostes.appareils.rienAVerifier")}</p>
        </Card>
      )}

      <h3 style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 800, color: C.blueDark }}>
        {t("comptesPostes.appareils.tous", { n: appareils.length })}
      </h3>
      <Card>
        <div className="lc-sticky-wrap"><table className="lc-sticky-table" data-fix-left="1">
          <THead cols={[
            t("comptesPostes.appareils.colCompte"), t("comptesPostes.appareils.colAppareil"), t("comptesPostes.appareils.colEtat"),
            t("comptesPostes.appareils.colDonnees"), t("comptesPostes.appareils.colAttente"), t("comptesPostes.appareils.colSignal"),
          ]} />
          <tbody>
            {appareils.map((a) => {
              const ancienne = !a.derniereSynchro || maintenant - a.derniereSynchro >= DONNEES_ANCIENNES_MS;
              return (
                <TR key={a._id}>
                  <TD bold>
                    {nomCompte(a.compteId)}
                    {roleCompte(a.compteId) && <div style={{ fontSize: 11, fontWeight: 400, color: "#64748b" }}>{roleCompte(a.compteId)}</div>}
                  </TD>
                  <TD>
                    {navigateur(a)}
                    {a.version && <div style={{ fontSize: 11, color: "#94a3b8" }}>v {a.version}</div>}
                  </TD>
                  <TD>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {a.problemes.length === 0
                        ? <Badge color="green">{t("comptesPostes.appareils.etatOk")}</Badge>
                        : a.problemes.map((p) => <Badge key={p.type} color={BADGE_PROBLEME[p.type]}>{t(ETAT_PROBLEME[p.type])}</Badge>)}
                    </div>
                  </TD>
                  <TD style={ancienne ? { color: "#c2410c", fontWeight: 600 } : undefined}>{moment(a.derniereSynchro)}</TD>
                  <TD center>
                    {a.enAttente > 0
                      ? <Badge color={a.problemes.some((p) => p.type === "saisies") ? "red" : "amber"}>{a.enAttente}</Badge>
                      : <span style={{ color: "#9ca3af" }}>0</span>}
                  </TD>
                  <TD>{moment(a.vuLe)}</TD>
                </TR>
              );
            })}
          </tbody>
        </table></div>
      </Card>
    </>
  );
}
