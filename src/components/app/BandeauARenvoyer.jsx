import { useEffect, useState } from "react";
import { EVENEMENT_A_RENVOYER, saisiesARenvoyer } from "../../backend/powersync/a-renvoyer";
import { lireProprietaire } from "../../backend/powersync/proprietaire";

// ══════════════════════════════════════════════════════════════
//  Bandeau « notes et absences refusées, gardées sur cet appareil »
// ══════════════════════════════════════════════════════════════
// Une note ou une absence refusée par le serveur disparaissait à la synchro
// suivante (incident du professeur d'ECM, novembre 2026). Elle est désormais
// gardée sur l'appareil de son auteur et renvoyée toute seule
// (powersync/a-renvoyer.js, client.js) : ce bandeau la montre tant qu'elle
// n'est pas acceptée, avec le motif du serveur à montrer à la direction.
// Le moteur de synchro n'est chargé qu'au clic (import dynamique).
const client = () => import("../../backend/powersync/client");

const dateCourte = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.toLocaleDateString("fr-FR")} ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
};
const dateIso = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v || "");
};

// La saisie telle que l'enseignant la reconnaît : élève, évaluation, note.
function libelleEntree(entree, t) {
  const r = entree?.resume || {};
  const eleve = `${r.nom || "?"}${r.classe ? ` (${r.classe})` : ""}`;
  let saisie;
  if (entree?.table === "absences") {
    const valeurs = { eleve, type: r.type || "", date: dateIso(r.date) };
    saisie = r.heure ? t("aRenvoyer.absenceHeure", { ...valeurs, heure: r.heure }) : t("aRenvoyer.absence", valeurs);
  } else {
    saisie = t("aRenvoyer.note", {
      eleve, matiere: r.matiere || "", evaluation: [r.type, r.periode, r.mois].filter(Boolean).join(" "),
      note: r.note === undefined || r.note === "" ? "—" : String(r.note).replace(".", ","),
    });
  }
  if (entree?.op === "PATCH") return t("aRenvoyer.modification", { saisie });
  if (entree?.op === "DELETE") return t("aRenvoyer.suppression", { saisie });
  return saisie;
}

// Saisies gardées du compte dont le miroir est ouvert sur cet appareil.
const lire = () => saisiesARenvoyer(lireProprietaire());

export function BandeauARenvoyer({ t }) {
  const [entrees, setEntrees] = useState(lire);
  const [ouvert, setOuvert] = useState(true);
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const relire = () => setEntrees(lire());
    window.addEventListener(EVENEMENT_A_RENVOYER, relire);
    window.addEventListener("storage", relire);
    return () => {
      window.removeEventListener(EVENEMENT_A_RENVOYER, relire);
      window.removeEventListener("storage", relire);
    };
  }, []);

  if (!entrees.length) return null;

  const renvoyer = async () => {
    setEnCours(true);
    setMessage("");
    try {
      const r = await (await client()).renvoyerRefusMaintenant();
      setMessage(r
        ? t("aRenvoyer.resultat", { acceptees: r.acceptees.length + r.remplacees.length, restantes: r.restantes })
        : t("aRenvoyer.resultatRien"));
    } catch {
      setMessage(t("aRenvoyer.resultatRien"));
    } finally {
      setEnCours(false);
      setEntrees(lire());
    }
  };

  const retirer = async (entree) => {
    if (!window.confirm(t("aRenvoyer.confirmRetirer", { saisie: libelleEntree(entree, t) }))) return;
    await (await client()).retirerRefus(entree).catch(() => false);
    setEntrees(lire());
  };

  const bouton = {
    border: "1px solid #fdba74", background: "#fff", color: "#9a3412", borderRadius: 6,
    padding: "3px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer", flexShrink: 0,
  };

  return (
    <div role="alert" style={{ background: "#fff7ed", borderBottom: "1px solid #fdba74", color: "#9a3412", padding: "8px 16px", fontSize: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 800, flexWrap: "wrap" }}>
        <span style={{ fontSize: 15 }} aria-hidden="true">⏳</span>
        <span style={{ flex: 1, minWidth: 180 }}>{t("aRenvoyer.titre", { nombre: entrees.length })}</span>
        <button type="button" style={bouton} disabled={enCours} onClick={renvoyer}>
          {enCours ? t("aRenvoyer.enCours") : `↻ ${t("aRenvoyer.renvoyer")}`}
        </button>
        <button type="button" style={bouton} onClick={() => setOuvert((o) => !o)}>
          {ouvert ? t("aRenvoyer.masquer") : t("aRenvoyer.afficher")}
        </button>
      </div>
      {message && <p style={{ margin: "6px 0 0", fontWeight: 700 }}>{message}</p>}
      {ouvert && (
        <>
          <p style={{ margin: "6px 0", fontWeight: 600, lineHeight: 1.45 }}>{t("aRenvoyer.consigne")}</p>
          <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 6, maxHeight: 240, overflowY: "auto" }}>
            {entrees.map((e) => (
              <li key={`${e.table}:${e.id}`} style={{ background: "#fff", border: "1px solid #fed7aa", borderRadius: 8, padding: "6px 10px", display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 200, lineHeight: 1.45 }}>
                  <div style={{ fontWeight: 800 }}>{libelleEntree(e, t)}</div>
                  {e.motif && <div style={{ color: "#7c2d12" }}>{t("aRenvoyer.motif", { motif: e.motif })}</div>}
                  <div style={{ color: "#9a3412", opacity: 0.8 }}>
                    {t("aRenvoyer.essais", { nombre: e.essais || 1, date: dateCourte(e.dernierEssai || e.le) })}
                  </div>
                </div>
                <button type="button" style={bouton} title={t("aRenvoyer.retirerAide")} onClick={() => retirer(e)}>
                  {t("aRenvoyer.retirer")}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
