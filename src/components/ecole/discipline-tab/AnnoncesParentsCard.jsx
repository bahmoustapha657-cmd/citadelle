import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Btn } from "../../ui";
import { periodeAnnonce, quandLu, trierAnnonces } from "../../../absences-annoncees";
import { lireAnnoncesOuGardees, traiterAnnonce } from "../../../backend/vie-scolaire-supabase";
import { localeCourante } from "../../../i18n";
import { nomEleve } from "../../../absences-eleves";

const COULEUR_STATUT = { en_attente: "amber", acceptee: "green", refusee: "red", annulee: "gray" };
const JOUR = 86400000;
const jourLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Absences annoncées par les parents (portail parent) pour les élèves de la
// section : la Direction ou le chef de section accepte (les absences de ces
// jours deviennent justifiées) ou refuse. Lues sur le serveur ; sans réseau,
// la dernière liste lue sur l'appareil, sans accepter ni refuser (il faut le
// réseau), ou « lecture impossible » si rien n'a été gardé.
export function AnnoncesParentsCard({ eleves = [], peutTraiter = false }) {
  const { t } = useTranslation();
  const [annonces, setAnnonces] = useState([]);
  const [etat, setEtat] = useState("chargement"); // chargement | pret | erreur
  // Heure de lecture (ISO) quand la liste vient de l'appareil, sinon "".
  const [lu, setLu] = useState("");
  const [enCours, setEnCours] = useState("");
  const [message, setMessage] = useState("");
  const parId = useMemo(() => new Map(eleves.map((e) => [e._id, e])), [eleves]);

  const lire = useCallback(async () => {
    try {
      const { annonces: liste, lu: heure } = await lireAnnoncesOuGardees({ depuis: jourLocal(new Date(Date.now() - 30 * JOUR)) });
      setAnnonces(liste);
      setLu(heure);
      setEtat("pret");
    } catch {
      setEtat("erreur");
    }
  }, []);
  useEffect(() => { lire(); }, [lire]);

  // Seulement les élèves de cette section (la carte est celle d'une section).
  const visibles = trierAnnonces(annonces.filter((a) => parId.has(a.eleveId)));
  const enAttente = visibles.filter((a) => a.statut === "en_attente").length;

  const traiter = async (annonce, acceptee) => {
    setEnCours(annonce._id);
    setMessage("");
    try {
      const n = await traiterAnnonce(annonce._id, acceptee);
      setMessage(acceptee ? t("vieScolaire.accepteeMsg", { count: Number(n) || 0 }) : t("vieScolaire.refuseeMsg"));
      await lire();
    } catch (e) {
      setMessage(e.message || t("vieScolaire.erreurs.envoi"));
    } finally {
      setEnCours("");
    }
  };

  if (etat === "pret" && visibles.length === 0) return null;
  return (
    <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10, padding: "12px 16px", marginBottom: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
        <strong style={{ fontSize: 13, color: "#1e3a8a" }}>📩 {t("vieScolaire.annoncesTitre")}</strong>
        {enAttente > 0 && <Badge color="amber">{t("vieScolaire.enAttenteCount", { count: enAttente })}</Badge>}
        <Btn sm v="ghost" style={{ marginInlineStart: "auto" }} onClick={lire}>🔄 {t("vieScolaire.actualiser")}</Btn>
      </div>
      {etat === "chargement" && <div style={{ fontSize: 12, color: "#64748b" }}>{t("vieScolaire.chargement")}</div>}
      {etat === "erreur" && <div style={{ fontSize: 12, color: "#b91c1c" }}>{t("vieScolaire.horsLigne")}</div>}
      {etat === "pret" && lu && (
        <div data-testid="annonces-gardees" style={{ fontSize: 12, fontWeight: 700, color: "#92400e", marginBottom: 8 }}>
          📴 {t("vieScolaire.listeGardee", { when: quandLu(lu, localeCourante()) })}
        </div>
      )}
      {message && <div style={{ fontSize: 12, fontWeight: 700, color: "#1e40af", marginBottom: 8 }}>{message}</div>}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {visibles.map((a) => {
          const eleve = parId.get(a.eleveId);
          return (
            <div key={a._id} style={{ background: "#fff", border: "1px solid #dbeafe", borderRadius: 7, padding: "8px 10px", fontSize: 12, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                <span style={{ fontWeight: 800, color: "#1e3a8a" }}>{nomEleve(eleve)}</span>
                <span style={{ color: "#6b7280" }}> · {eleve?.classe || "—"} · {periodeAnnonce(t, a)}</span>
                <div style={{ color: "#374151" }}>
                  <strong>{t(`vieScolaire.motifs.${a.motif}`)}</strong>{a.precision ? ` — ${a.precision}` : ""}
                  <span style={{ color: "#6b7280", fontStyle: "italic" }}> · {t("vieScolaire.par", { name: a.parentNom })}</span>
                </div>
                {a.traitePar && <div style={{ fontSize: 11, color: "#6b7280" }}>{t("vieScolaire.traitePar", { name: a.traitePar })}</div>}
              </div>
              <Badge color={COULEUR_STATUT[a.statut] || "gray"}>{t(`vieScolaire.statuts.${a.statut}`)}</Badge>
              {peutTraiter && !lu && a.statut === "en_attente" && (
                <span style={{ display: "inline-flex", gap: 6 }}>
                  <Btn sm v="success" disabled={enCours === a._id} onClick={() => traiter(a, true)}>✓ {t("vieScolaire.accepter")}</Btn>
                  <Btn sm v="danger" disabled={enCours === a._id} onClick={() => traiter(a, false)}>✕ {t("vieScolaire.refuser")}</Btn>
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
