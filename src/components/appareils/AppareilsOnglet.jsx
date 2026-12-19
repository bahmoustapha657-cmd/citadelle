import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../constants";
import { Badge, Btn, Card, Chargement, TD, THead, TR } from "../ui";
import { momentTexte } from "../app/moment-synchro";
import { lignesControles, texteControle } from "../../controles-appareil";

// Données plus vieilles que ça : la date s'affiche en orange.
const DONNEES_ANCIENNES_MS = 3 * 24 * 3600_000;

const BADGE_PROBLEME = { saisies: "red", panne: "red", ancien: "orange", appli: "orange", iphone: "orange", espace: "orange" };
const ETAT_PROBLEME = {
  saisies: "appareilsSynchro.etatSaisies",
  panne: "appareilsSynchro.etatPanne",
  ancien: "appareilsSynchro.etatAncien",
  appli: "appareilsSynchro.etatAppli",
  iphone: "appareilsSynchro.etatIphone",
  espace: "appareilsSynchro.etatEspace",
};

// Colonne « Test hors ligne » : prêt, ou les points à régler (détail au
// survol), ou pas encore testé (version d'EduGest plus ancienne).
function ResumeTest({ a, t }) {
  if (!a.controles) return <span style={{ color: "#9ca3af", fontSize: 12 }}>{t("appareilsSynchro.testAucun")}</span>;
  const aRegler = lignesControles(a.controles, { ancien: a.ancien }).filter((l) => l.niveau === "attention" || l.niveau === "grave");
  if (aRegler.length === 0) return <Badge color="green">{t("appareilsSynchro.testPret")}</Badge>;
  const grave = aRegler.some((l) => l.niveau === "grave");
  return (
    <span title={aRegler.map((l) => texteControle(t, l)).join("\n")} data-testid="test-a-regler">
      <Badge color={grave ? "red" : "amber"}>{t("appareilsSynchro.testARegler", { n: aRegler.length })}</Badge>
    </span>
  );
}

// État de synchro signalé par chaque téléphone ou ordinateur
// (synchro-appareils.js). En tête, ce qu'il faut vérifier — des saisies
// restées sur un appareil, une synchro en panne, un navigateur trop ancien —
// avec ce qu'il faut faire ; puis tous les appareils, les données les plus
// anciennes d'abord. Deux portées :
//   • "ecole"   : Comptes & Postes → 📶 Appareils (Direction), noms lus dans
//                 la liste des comptes ;
//   • "section" : module École → 📶 Appareils des enseignants (chef de
//                 section), noms donnés par la base avec chaque appareil.
export function AppareilsOnglet({ appareils = [], chargement, erreur, maintenant, recharger, comptes = [], portee = "ecole" }) {
  const { t } = useTranslation();
  const parId = useMemo(() => new Map(comptes.map((c) => [c._id, c])), [comptes]);
  const nomCompte = (a) => { const c = parId.get(a.compteId); return a.nom || (c ? (c.nom || c.login) : "—"); };
  const roleCompte = (a) => a.libelle || parId.get(a.compteId)?.label || "";
  const moment = (ts) => (ts ? momentTexte(ts, t, maintenant) : t("appareilsSynchro.jamais"));
  const navigateur = (a) => a.navigateur || t("appareilsSynchro.navigateurInconnu");
  const section = portee === "section";
  const aVerifier = appareils.filter((a) => a.problemes.length > 0);

  const texteProbleme = (a, p) => {
    if (p.type === "saisies") return {
      titre: t("appareilsSynchro.probSaisies", { n: p.n, moment: moment(p.depuis) }),
      conseil: t("appareilsSynchro.probSaisiesConseil"),
    };
    if (p.type === "panne") return {
      titre: t("appareilsSynchro.probPanne", { moment: moment(p.depuis) }),
      conseil: t("appareilsSynchro.probPanneConseil"),
    };
    if (p.type === "appli") return {
      titre: t("appareilsSynchro.probAppli", { moment: moment(p.depuis) }),
      conseil: t("appareilsSynchro.probAppliConseil"),
    };
    if (p.type === "iphone") return {
      titre: t("appareilsSynchro.probIphone"),
      conseil: t("appareilsSynchro.probIphoneConseil"),
    };
    if (p.type === "espace") return {
      titre: t("appareilsSynchro.probEspace", { mo: p.mo }),
      conseil: t("appareilsSynchro.probEspaceConseil"),
    };
    return {
      titre: t("appareilsSynchro.probAncien", { navigateur: navigateur(a) }),
      conseil: t("appareilsSynchro.probAncienConseil"),
    };
  };

  const entete = (
    <div style={{ display: "flex", gap: 12, alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", marginBottom: 12 }}>
      <p style={{ margin: 0, fontSize: 12, color: "#64748b", lineHeight: 1.5, flex: 1, minWidth: 240 }}>
        {section ? t("appareilsSynchro.introSection") : `${t("appareilsSynchro.intro")} ${t("appareilsSynchro.introApparition")}`}
      </p>
      <Btn sm v="ghost" onClick={recharger} disabled={chargement}>{t("appareilsSynchro.actualiser")}</Btn>
    </div>
  );

  if (chargement) return <>{entete}<Chargement /></>;
  if (erreur) return (
    <>
      {entete}
      <Card style={{ padding: "16px 20px" }}>
        <p role="alert" style={{ margin: 0, fontSize: 13, color: erreur === "hors_ligne" ? "#92400e" : "#991b1b" }}>
          {erreur === "hors_ligne" ? t("appareilsSynchro.horsLigne") : t("appareilsSynchro.erreur", { message: erreur })}
        </p>
      </Card>
    </>
  );
  if (appareils.length === 0) return (
    <>
      {entete}
      <Card style={{ padding: "18px 20px", textAlign: "center" }}>
        <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>{t(section ? "appareilsSynchro.aucunSection" : "appareilsSynchro.aucun")}</p>
      </Card>
    </>
  );

  return (
    <>
      {entete}
      {aVerifier.length > 0 ? (
        <section aria-label={t("appareilsSynchro.aVerifier", { n: aVerifier.length })} style={{ marginBottom: 16 }}>
          <h3 style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 800, color: "#991b1b" }}>
            {t("appareilsSynchro.aVerifier", { n: aVerifier.length })}
          </h3>
          <div style={{ display: "grid", gap: 8 }}>
            {aVerifier.map((a) => (
              <div key={a._id} data-testid="appareil-a-verifier"
                style={{ background: "#fff7f7", border: "1px solid #fecaca", borderInlineStart: "4px solid #dc2626", borderRadius: 10, padding: "10px 14px" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 14, color: "#1f2937" }}>{nomCompte(a)}</strong>
                  {roleCompte(a) && <span style={{ fontSize: 12, color: "#64748b" }}>{roleCompte(a)}</span>}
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
                <div style={{ fontSize: 11, color: "#64748b" }}>{t("appareilsSynchro.dernierSignal", { moment: moment(a.vuLe) })}</div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <Card style={{ padding: "12px 16px", marginBottom: 16 }}>
          <p style={{ margin: 0, fontSize: 13, color: "#065f46", fontWeight: 600 }}>{t("appareilsSynchro.rienAVerifier")}</p>
        </Card>
      )}

      <h3 style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 800, color: C.blueDark }}>
        {t("appareilsSynchro.tous", { n: appareils.length })}
      </h3>
      <Card>
        <div className="lc-sticky-wrap"><table className="lc-sticky-table" data-fix-left="1">
          <THead cols={[
            t("appareilsSynchro.colCompte"), t("appareilsSynchro.colAppareil"), t("appareilsSynchro.colEtat"),
            t("appareilsSynchro.colDonnees"), t("appareilsSynchro.colAttente"), t("appareilsSynchro.colTest"),
            t("appareilsSynchro.colSignal"),
          ]} />
          <tbody>
            {appareils.map((a) => {
              const ancienne = !a.derniereSynchro || maintenant - a.derniereSynchro >= DONNEES_ANCIENNES_MS;
              return (
                <TR key={a._id}>
                  <TD bold>
                    {nomCompte(a)}
                    {roleCompte(a) && <div style={{ fontSize: 11, fontWeight: 400, color: "#64748b" }}>{roleCompte(a)}</div>}
                  </TD>
                  <TD>
                    {navigateur(a)}
                    {a.version && <div style={{ fontSize: 11, color: "#94a3b8" }}>v {a.version}</div>}
                  </TD>
                  <TD>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {a.problemes.length === 0
                        ? <Badge color="green">{t("appareilsSynchro.etatOk")}</Badge>
                        : a.problemes.map((p) => <Badge key={p.type} color={BADGE_PROBLEME[p.type]}>{t(ETAT_PROBLEME[p.type])}</Badge>)}
                    </div>
                  </TD>
                  <TD style={ancienne ? { color: "#c2410c", fontWeight: 600 } : undefined}>{moment(a.derniereSynchro)}</TD>
                  <TD center>
                    {a.enAttente > 0
                      ? <Badge color={a.problemes.some((p) => p.type === "saisies") ? "red" : "amber"}>{a.enAttente}</Badge>
                      : <span style={{ color: "#9ca3af" }}>0</span>}
                  </TD>
                  <TD><ResumeTest a={a} t={t} /></TD>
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
