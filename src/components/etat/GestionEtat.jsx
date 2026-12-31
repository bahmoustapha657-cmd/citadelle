import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../constants";
import { ajouterSecteur, lireMesAgents, renommerSecteur, supprimerSecteur } from "../../backend/etat-supabase";
import { GERE_SES_SECTEURS } from "../../session-etat";
import { S_STYLES } from "../superadmin/constants";
import { AgentsEtat } from "../superadmin/etat/AgentsEtat";

// Refus de la base ou de la fonction Edge → phrase ; le reste tel quel.
// Territoire encore occupé : 23503 jusqu'à Postgres 17 (la production), 23001
// à partir de Postgres 18.
const REFUS = { 23503: "etat.gestion.secteurs.occupe", 23001: "etat.gestion.secteurs.occupe", 23505: "etat.admin.existe", 23514: "etat.gestion.secteurs.tropCourt" };

// Les DSEE (secteurs) de la préfecture ou de la commune de l'agent.
function SecteursEtat({ S, donnees, executer }) {
  const { t } = useTranslation();
  const [nom, setNom] = useState("");
  const [edition, setEdition] = useState(null); // { id, nom }
  const [enCours, setEnCours] = useState(false);
  const secteurs = donnees.territoires.filter((x) => x.type === "secteur");

  const lancer = async (action, texte) => {
    setEnCours(true);
    const r = await executer(action, texte);
    setEnCours(false);
    return r;
  };
  const ajouter = async (e) => {
    e.preventDefault();
    const propre = nom.trim();
    if (await lancer(() => ajouterSecteur(propre), t("etat.gestion.secteurs.ajoute", { nom: propre }))) setNom("");
  };
  const renommer = async (e) => {
    e.preventDefault();
    const propre = edition.nom.trim();
    if (await lancer(() => renommerSecteur(edition.id, propre), t("etat.gestion.secteurs.renomme", { nom: propre }))) setEdition(null);
  };
  const supprimer = (s) => {
    if (!window.confirm(t("etat.gestion.secteurs.confirmerSupprimer", { nom: s.nom }))) return;
    lancer(() => supprimerSecteur(s.id), t("etat.gestion.secteurs.supprime", { nom: s.nom }));
  };

  return (<>
    <form onSubmit={ajouter} style={{ ...S.card, padding: "16px 20px", marginBottom: 14 }}>
      <strong style={{ fontSize: 14 }}>{t("etat.gestion.secteurs.nouveau")}</strong>
      <p style={{ margin: "6px 0 12px", fontSize: 12, color: "#6b7280" }}>{t("etat.gestion.secteurs.aide")}</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input style={{ ...S.input, flex: "1 1 220px" }} value={nom} onChange={(e) => setNom(e.target.value)} maxLength={120}
          aria-label={t("etat.gestion.secteurs.nom")} placeholder={t("etat.gestion.secteurs.nom")} required />
        <button type="submit" disabled={nom.trim().length < 2 || enCours} style={{ ...S.btn(C.blue), padding: "8px 16px", opacity: nom.trim().length < 2 || enCours ? 0.5 : 1 }}>
          {t("etat.gestion.secteurs.ajouter")}
        </button>
      </div>
    </form>
    <div style={S.card}>
      {secteurs.map((s) => (
        <div key={s.id} style={{ ...S.td, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {edition?.id === s.id ? (
            <form onSubmit={renommer} style={{ display: "flex", gap: 8, flex: 1, flexWrap: "wrap" }}>
              <input style={{ ...S.input, flex: "1 1 200px" }} value={edition.nom} maxLength={120} autoFocus
                aria-label={t("etat.gestion.secteurs.nom")} onChange={(e) => setEdition({ ...edition, nom: e.target.value })} />
              <button type="submit" disabled={edition.nom.trim().length < 2 || enCours} style={S.btn(C.blue)}>{t("etat.admin.enregistrer")}</button>
              <button type="button" style={S.btn("#6b7280")} onClick={() => setEdition(null)}>{t("etat.admin.annuler")}</button>
            </form>
          ) : (<>
            <strong style={{ flex: 1 }}>{s.nom}</strong>
            <button type="button" disabled={enCours} style={S.btn("#374151")} onClick={() => setEdition({ id: s.id, nom: s.nom })}>{t("etat.admin.agents.boutonModifier")}</button>
            <button type="button" disabled={enCours} style={S.btn("#b91c1c")} onClick={() => supprimer(s)}>{t("etat.gestion.secteurs.supprimer")}</button>
          </>)}
        </div>
      ))}
      {!secteurs.length && <p style={{ padding: 20, margin: 0, textAlign: "center", color: "#6b7280", fontSize: 13 }}>{t("etat.gestion.secteurs.aucun")}</p>}
    </div>
  </>);
}

// « Mes agents » d'un agent de l'État : les comptes du niveau juste en dessous
// du sien, dans son territoire — le ministère ses IRE, une IRE ses DPE et DCE,
// une DPE ou une DCE ses DSEE (et le découpage de ses DSEE). La base décide
// de ce qu'il voit et la fonction Edge `etat` de ce qu'il peut faire.
export function GestionEtat({ utilisateur, vue }) {
  const { t } = useTranslation();
  const [donnees, setDonnees] = useState(null);
  const [message, setMessage] = useState(null); // { texte, erreur }

  const lire = useCallback(() => lireMesAgents().then(setDonnees), []);
  useEffect(() => {
    lire().catch((e) => setMessage({ texte: t("etat.admin.erreurLecture", { message: e.message }), erreur: true }));
  }, [lire, t]);

  // Même conduite que l'onglet du superadmin (EtatTab) : l'écran est relu
  // après chaque action, réussie ou non.
  const executer = async (action, texte) => {
    setMessage(null);
    let resultat;
    let echec = null;
    try { resultat = (await action()) ?? true; } catch (e) { echec = e; }
    try { await lire(); } catch { /* l'écran garde ce qu'il montrait */ }
    if (echec) setMessage({ texte: t("etat.admin.echec", { message: REFUS[echec.code] ? t(REFUS[echec.code]) : echec.message }), erreur: true });
    else if (texte) setMessage({ texte, erreur: false });
    return resultat;
  };

  const S = S_STYLES;
  const secteurs = vue === "secteurs" && GERE_SES_SECTEURS.has(utilisateur.niveauEtat);
  return (
    <div data-testid={secteurs ? "gestion-secteurs" : "gestion-agents"}>
      <h2 className="etat-titre">{t(secteurs ? "etat.gestion.secteurs.titre" : "etat.gestion.titre", { territoire: utilisateur.territoire || t("etat.pays") })}</h2>
      <p className="etat-note" style={{ maxWidth: 760 }}>{t(secteurs ? "etat.gestion.secteurs.intro" : "etat.gestion.intro")}</p>
      {message && (
        <div role={message.erreur ? "alert" : "status"} style={{ borderRadius: 8, padding: "10px 14px", marginBottom: 14, fontSize: 13, fontWeight: 600,
          background: message.erreur ? "#fee2e2" : "#d1fae5", color: message.erreur ? "#991b1b" : "#065f46" }}>{message.texte}</div>
      )}
      {!donnees ? (!message && <div className="etat-vide">{t("etat.chargement")}</div>)
        : secteurs ? <SecteursEtat S={S} donnees={donnees} executer={executer} />
          : donnees.niveaux.length > 0 && (
            <AgentsEtat S={S} donnees={donnees} executer={executer} niveaux={donnees.niveaux} sansTerritoire="etat.gestion.sansSecteur" />
          )}
    </div>
  );
}
