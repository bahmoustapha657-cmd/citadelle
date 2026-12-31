import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../constants";
import { declarerEtatEcole, lireEtatEcole } from "../../backend/etat-supabase";
import { enfantsDe, etagesDuTerritoire, territoireDesEtages } from "../../etat-tableau";
import { dateHeure } from "../etat/format-etat";

const champ = { width: "100%", boxSizing: "border-box", border: "1px solid var(--lc-border)", borderRadius: 8, padding: "9px 12px", fontSize: 13, background: "var(--lc-surface)", color: "var(--lc-text)" };
const parNom = (a, b) => a.nom.localeCompare(b.nom, "fr", { sensitivity: "base" });

function Etage({ nom, valeur, options, onChange, lbl, facultatif = false }) {
  const { t } = useTranslation();
  return (
    <label style={{ ...lbl, display: "flex", flexDirection: "column", gap: 4, flex: "1 1 200px" }}>{nom}
      <select style={champ} value={valeur} onChange={(e) => onChange(e.target.value)} disabled={!options.length}>
        <option value="" disabled={!facultatif}>{t(facultatif ? "etat.ecole.sansSecteur" : "etat.ecole.choisir")}</option>
        {options.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
      </select>
    </label>
  );
}

// ══════════════════════════════════════════════════════════════
//  Paramètres → Suivi par l'État (direction)
// ══════════════════════════════════════════════════════════════
// La direction range son école sous son territoire, jusqu'à sa DSEE, et
// donne (ou retire) l'accord pour que les agents de l'État de ce territoire
// voient ses chiffres. L'accord est daté et porte le nom de la direction. La
// base vérifie qu'il s'agit bien de la direction (etat_ecole_declarer).
export function EtatEcoleTab({ sec, lbl, toast }) {
  const { t } = useTranslation();
  const [lu, setLu] = useState(null); // { territoires, ecole }
  const [erreur, setErreur] = useState("");
  const [etages, setEtages] = useState({ region: "", milieu: "", secteur: "" });
  const [accord, setAccord] = useState(false);
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    let actif = true;
    lireEtatEcole().then((r) => {
      if (!actif) return;
      setLu(r);
      setEtages(etagesDuTerritoire(r.territoires, r.ecole?.territoire));
      setAccord(r.ecole?.partage === true);
    }).catch((e) => { if (actif) setErreur(e.message); });
    return () => { actif = false; };
  }, []);

  const territoires = useMemo(() => lu?.territoires || [], [lu]);
  const enfants = (id) => (id ? enfantsDe(territoires, id).sort(parNom) : []);
  const regions = useMemo(() => enfantsDe(territoires, null).sort(parNom), [territoires]);

  if (erreur) return <div style={sec}><p role="alert" style={{ margin: 0, fontSize: 13, color: "#b91c1c" }}>{t("etat.ecole.erreur", { message: erreur })}</p></div>;
  if (!lu) return <div style={sec}><p style={{ margin: 0, fontSize: 13 }}>{t("etat.chargement")}</p></div>;

  const ecole = lu.ecole;
  const choisi = territoireDesEtages(etages);
  const inchange = choisi === (ecole?.territoire || "") && accord === (ecole?.partage === true);
  const etage = (cle) => (id) => setEtages((x) => ({
    ...x, [cle]: id, ...(cle === "region" ? { milieu: "", secteur: "" } : {}), ...(cle === "milieu" ? { secteur: "" } : {}),
  }));

  const enregistrer = async () => {
    if (ecole?.partage && !accord && !window.confirm(t("etat.ecole.confirmerArret"))) return;
    setEnCours(true);
    try {
      const r = await declarerEtatEcole(choisi, accord);
      setLu((x) => ({ ...x, ecole: r }));
      toast(t(r.partage ? "etat.ecole.partage" : ecole?.partage ? "etat.ecole.arrete" : "etat.ecole.enregistre"), "success");
    } catch (e) {
      toast(t("etat.ecole.erreur", { message: e.message }), "error");
    } finally {
      setEnCours(false);
    }
  };

  return (
    <div style={sec} data-testid="parametres-etat">
      <p style={{ margin: "0 0 14px", fontSize: 13, lineHeight: 1.6, color: "var(--lc-text-muted)" }}>{t("etat.ecole.intro")}</p>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 6 }}>
        <Etage lbl={lbl} nom={t("etat.types.region")} valeur={etages.region} options={regions} onChange={etage("region")} />
        <Etage lbl={lbl} nom={t("etat.ecole.milieu")} valeur={etages.milieu} options={enfants(etages.region)} onChange={etage("milieu")} />
        <Etage lbl={lbl} nom={t("etat.types.secteur")} valeur={etages.secteur} options={enfants(etages.milieu)} onChange={etage("secteur")} facultatif />
      </div>
      <p style={{ margin: "0 0 16px", fontSize: 12, color: "var(--lc-text-muted)" }}>
        {t(etages.milieu && !enfants(etages.milieu).length ? "etat.ecole.aucunSecteur" : "etat.ecole.aideSecteur")}
      </p>

      <div style={{ background: "var(--lc-surface-alt)", border: "1px solid var(--lc-border)", borderRadius: 10, padding: "12px 16px", marginBottom: 14, fontSize: 12.5, lineHeight: 1.6 }}>
        <p style={{ margin: "0 0 6px" }}><strong>{t("etat.ecole.voitTitre")}</strong> {t("etat.ecole.voit")}</p>
        <p style={{ margin: 0 }}><strong>{t("etat.ecole.voitPasTitre")}</strong> {t("etat.ecole.voitPas")}</p>
      </div>

      <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 13, fontWeight: 600, cursor: "pointer", marginBottom: 14 }}>
        <input type="checkbox" checked={accord} onChange={(e) => setAccord(e.target.checked)} style={{ marginTop: 3 }} />
        <span>{t("etat.ecole.accord")}</span>
      </label>

      <p role="status" style={{ margin: "0 0 14px", fontSize: 12.5, color: ecole?.partage ? "#065f46" : "var(--lc-text-muted)" }}>
        {!ecole?.partage ? t("etat.ecole.nonPartage")
          : ecole.accordLe ? t("etat.ecole.accordDe", { nom: ecole.accordPar || "—", date: dateHeure(ecole.accordLe) })
            : t("etat.ecole.ouvertParEduGest", { date: dateHeure(ecole.partageLe) })}
      </p>

      <button type="button" onClick={enregistrer} disabled={!choisi || inchange || enCours}
        style={{ background: C.blue, color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: !choisi || inchange || enCours ? 0.5 : 1 }}>
        {t("etat.ecole.enregistrer")}
      </button>
      {!choisi && <p style={{ margin: "8px 0 0", fontSize: 12, color: "var(--lc-text-muted)" }}>{t("etat.ecole.choisirMilieu")}</p>}
    </div>
  );
}
