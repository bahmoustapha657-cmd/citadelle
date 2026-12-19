import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { changerEspace, mesEspaces } from "../../backend/espaces-supabase";
import { autresEcoles } from "../../backend/ecoles-appareil";
import { libelleEspace } from "../../espaces-comptes";
import { choixDemande, EVENEMENT_MES_ECOLES, oublierChoix } from "./espaces-choix";
import { MesEcoles } from "./MesEcoles";

// Une personne, plusieurs espaces (enseignant + parent + personnel…) : si le
// compte connecté est relié à d'autres comptes (Comptes & Postes →
// « Relier »), un bouton « Espace » permet de passer de l'un à l'autre sans
// se déconnecter. Juste après une connexion par le formulaire, le choix est
// proposé d'office. Rien ne s'affiche pour un compte non relié.
// Affiché par App au-dessus des trois interfaces (personnel, portails
// enseignant et parent), qui n'ont rien à savoir de ces espaces.
//
// Enseignant dans plusieurs écoles qui utilisent EduGest : ses autres écoles,
// gardées sur ce téléphone (« Mes écoles », MesEcoles.jsx), s'ouvrent depuis
// la même fenêtre — que le portail enseignant ouvre aussi par son menu.

export function EspacesUtilisateur({ utilisateur, schoolInfo }) {
  const { t } = useTranslation();
  const uid = utilisateur?.uid || null;
  const bloque = !uid || utilisateur?.premiereCo;
  // Espaces lus pour un uid donné : un autre compte n'hérite pas de la liste.
  const [lus, setLus] = useState({ uid: null, liste: [] });
  const espaces = lus.uid === uid ? lus.liste : [];
  const [ouvert, setOuvert] = useState(false);
  const [enCours, setEnCours] = useState(null);
  const [erreur, setErreur] = useState("");
  // Relecture de « Mes écoles » après un ajout ou un retrait.
  const [, setVersionEcoles] = useState(0);
  const relireEcoles = () => setVersionEcoles((v) => v + 1);

  useEffect(() => {
    let actif = true;
    if (bloque) return undefined;
    mesEspaces().then((liste) => {
      if (!actif) return;
      setLus({ uid, liste });
      if ((liste.length > 1 || autresEcoles(uid).length > 0) && choixDemande()) setOuvert(true);
      oublierChoix();
    }).catch(() => {});
    return () => { actif = false; };
  }, [uid, bloque]);

  // « Mes écoles » ouvert depuis le menu du portail enseignant.
  useEffect(() => {
    const ouvrir = () => { setErreur(""); setOuvert(true); };
    window.addEventListener(EVENEMENT_MES_ECOLES, ouvrir);
    return () => window.removeEventListener(EVENEMENT_MES_ECOLES, ouvrir);
  }, []);

  if (bloque) return null;
  // Lu à chaque rendu : quelques lignes de stockage local, toujours à jour.
  const ecoles = autresEcoles(uid);
  const enseignant = utilisateur?.role === "enseignant";
  const avecEspaces = espaces.length >= 2;
  const avecEcoles = enseignant || ecoles.length > 0;
  if (!avecEspaces && !avecEcoles) return null;
  const actuel = espaces.find((e) => e.actuel) || espaces[0];
  const a = avecEspaces ? libelleEspace(actuel) : { icone: "🏫", titre: schoolInfo?.nom || utilisateur.schoolId };
  // Bouton flottant : seulement s'il y a ailleurs où aller.
  const bouton = avecEspaces || ecoles.length > 0;

  const choisir = async (e) => {
    if (e.actuel) { setOuvert(false); return; }
    setErreur("");
    setEnCours(e.id);
    try {
      // Autre établissement d'un enseignant : la session s'ouvre sur SON code.
      await changerEspace(e.id, e.ecole_code || utilisateur.schoolId);
      // Rechargement : l'app repart proprement sur le nouvel espace (page,
      // synchro hors ligne, données), comme après une connexion.
      window.location.reload();
    } catch (err) {
      setErreur(err.message || t("shell.spaces.error"));
      setEnCours(null);
    }
  };

  return (
    <>
      {bouton && <button type="button" onClick={() => setOuvert(true)} title={t("shell.spaces.switch")} style={{
        position: "fixed", left: 12, bottom: 12, zIndex: 900, display: "flex", alignItems: "center", gap: 6,
        border: "1px solid #c7d2fe", background: "#eef2ff", color: "#3730a3", borderRadius: 999,
        padding: "7px 12px", fontSize: 12, fontWeight: 800, cursor: "pointer", boxShadow: "0 2px 8px rgba(15,23,42,.15)",
      }}>
        <span>{a.icone}</span><span>{a.titre}</span><span style={{ opacity: 0.7 }}>⇄</span>
      </button>}
      {ouvert && (
        <div role="dialog" aria-modal="true" aria-label={t("shell.spaces.chooseMine")} onClick={() => !enCours && setOuvert(false)} style={{
          position: "fixed", inset: 0, zIndex: 1000, background: "rgba(15,23,42,.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
        }}>
          <div onClick={(ev) => ev.stopPropagation()} style={{ background: "#fff", borderRadius: 16, width: "100%", maxWidth: 380, padding: 20, boxShadow: "0 20px 50px rgba(15,23,42,.3)" }}>
            <div style={{ fontSize: 17, fontWeight: 900, color: "#0f172a" }}>{t(avecEspaces ? "shell.spaces.choose" : "shell.schools.title")}</div>
            <div style={{ fontSize: 12, color: "#64748b", margin: "4px 0 14px" }}>
              {avecEspaces ? t("shell.spaces.hint", { name: actuel.nom }) : t("shell.schools.hint")}
            </div>
            {avecEspaces && <div style={{ display: "grid", gap: 8 }}>
              {espaces.map((e) => {
                const l = libelleEspace(e);
                return (
                  <button key={e.id} type="button" disabled={Boolean(enCours)} onClick={() => choisir(e)} style={{
                    display: "flex", alignItems: "center", gap: 12, textAlign: "start", padding: "12px 14px", borderRadius: 12, cursor: enCours ? "wait" : "pointer",
                    border: `2px solid ${e.actuel ? "#6366f1" : "#e2e8f0"}`, background: e.actuel ? "#eef2ff" : "#fff",
                  }}>
                    <span style={{ fontSize: 24 }}>{l.icone}</span>
                    <span style={{ flex: 1 }}>
                      <span style={{ display: "block", fontSize: 14, fontWeight: 800, color: "#0f172a" }}>{l.titre}</span>
                      <span style={{ display: "block", fontSize: 11, color: "#64748b" }}>
                        {enCours === e.id ? t("shell.spaces.opening") : e.actuel ? t("shell.spaces.current") : t("shell.spaces.open")}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>}
            {erreur && <div style={{ marginTop: 12, fontSize: 12, color: "#b91c1c" }}>{erreur}</div>}
            {avecEcoles && (
              <MesEcoles
                utilisateur={utilisateur} schoolInfo={schoolInfo} ecoles={ecoles}
                afficherActuelle={!avecEspaces} avecTitre={avecEspaces}
                enCours={enCours} setEnCours={setEnCours} onChange={relireEcoles} onFermer={() => setOuvert(false)}
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}
