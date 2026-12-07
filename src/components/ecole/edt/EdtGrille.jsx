import { C } from "../../../constants";
import { affNom, planifierJour } from "./edt-utils";
import { memeEnseignant } from "./edt-titulaire";

// Vue grille de l'emploi du temps : tableau horaires × jours, cellules cliquables
// pour créer/modifier un créneau, avec détection de conflit enseignant.
// Les rubriques peuvent avoir des durées DIFFÉRENTES dans une même journée
// (15/30/45/60 min…) : chaque créneau occupe autant de lignes que sa durée
// réelle (rowSpan), et les lignes qu'il recouvre ne rendent pas de cellule.
export function EdtGrille({ h, emplois, canCreate, canEdit, setForm }) {
  const { TRANCHES, matCouleur, findEns, classeEdtActuelle, setEdtCellule, emploisClasse, jours: JOURS, titulaire, multigrade } = h;
  // Plan de chaque colonne (un jour) : où commence chaque créneau et sur
  // combien de lignes il s'étend.
  const plans = {};
  for (const jour of JOURS) {
    plans[jour] = planifierJour(emploisClasse.filter((e) => e.jour === jour), TRANCHES);
  }
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "collapse", minWidth: 700, width: "100%", fontSize: 12 }}>
        <thead>
          <tr>
            <th style={{ background: C.blueDark, color: "#fff", padding: "8px 10px", width: 72, fontSize: 11 }}>Horaire</th>
            {JOURS.map(j => <th key={j} style={{ background: C.blueDark, color: "#fff", padding: "8px 10px", textAlign: "center", fontSize: 11, fontWeight: 700 }}>{j}</th>)}
          </tr>
        </thead>
        <tbody>
          {TRANCHES.slice(0, -1).map((hd, i) => {
            const hf = TRANCHES[i + 1];
            return <tr key={hd}>
              <td style={{ padding: "6px 8px", background: "#f0f4f8", fontWeight: 700, fontSize: 11, color: C.blueDark, textAlign: "center", borderBottom: "1px solid #e2e8f0", whiteSpace: "nowrap" }}>
                {hd.slice(0, 5)}–{hf.slice(0, 5)}
              </td>
              {JOURS.map(jour => {
                const { debuts, occupees } = plans[jour];
                // Ligne recouverte par un créneau démarré plus haut : on ne
                // rend rien, sinon la colonne se décalerait d'une case.
                if (occupees.has(i)) return null;
                const debut = debuts.get(i);
                const cr = debut?.creneau || null;
                const span = debut?.span || 1;
                const conflit = cr && emplois.some(x => x._id !== cr._id && x.enseignant && x.enseignant === cr.enseignant && x.jour === jour && x.heureDebut === cr.heureDebut && !multigrade?.(cr, x));
                return <td key={jour} rowSpan={span}
                  onClick={() => {
                    if (!canCreate && !canEdit) return;
                    if (cr) { setForm({ ...cr }); setEdtCellule({ jour, heureDebut: cr.heureDebut, heureFin: cr.heureFin, existing: cr }); }
                    // Primaire et maternelle : le titulaire est pré-attribué.
                    else { setForm({ classe: classeEdtActuelle, jour, heureDebut: hd, heureFin: hf, matiere: "", enseignant: titulaire || "", salle: "" }); setEdtCellule({ jour, heureDebut: hd, heureFin: hf, existing: null }); }
                  }}
                  style={{
                    padding: "4px 5px",
                    border: `1px solid ${cr?.type === "revision" ? "#fdba74" : cr?.type === "recreation" ? "#6ee7b7" : "#e2e8f0"}`,
                    cursor: canCreate || canEdit ? "pointer" : "default",
                    background: cr
                      ? (cr.type === "revision" ? "#fff7ed" : cr.type === "recreation" ? "#ecfdf5" : matCouleur[cr.matiere] || "#e0ebf8")
                      : "#fafcff",
                    minWidth: 90, verticalAlign: cr?.type === "recreation" ? "middle" : "top",
                    textAlign: cr?.type === "recreation" ? "center" : "start",
                    position: "relative", transition: "filter .15s",
                  }}>
                  {cr && cr.type === "recreation" ? (
                    // Récréation / pause : pas de matière ni d'enseignant, un
                    // bandeau lisible d'un coup d'œil au milieu de la journée.
                    <div style={{ fontWeight: 800, fontSize: 11, color: "#047857" }}>
                      🍎 {cr.matiere || "Récréation"}
                      <div style={{ fontSize: 9, fontWeight: 700, color: "#059669", opacity: 0.85 }}>
                        {String(cr.heureDebut).slice(0, 5)}–{String(cr.heureFin || "").slice(0, 5)}
                      </div>
                    </div>
                  ) : cr ? <>
                    {conflit && <span title="Conflit enseignant" style={{ position: "absolute", top: 2, right: 3, fontSize: 10 }}>⚠️</span>}
                    {cr.type === "revision" && <span style={{ position: "absolute", top: 2, left: 3, background: "#f97316", color: "#fff", fontSize: 8, fontWeight: 900, padding: "1px 4px", borderRadius: 3, lineHeight: 1.4 }}>RÉV</span>}
                    <div style={{ fontWeight: 800, fontSize: 11, color: cr.type === "revision" ? "#9a3412" : "#1e3a5f", lineHeight: 1.3, marginTop: cr.type === "revision" ? 10 : 0 }}>{cr.matiere || "—"}</div>
                    {/* Horaire réel rappelé quand la rubrique ne couvre pas
                        toute la ligne (durées mélangées dans la journée). */}
                    {cr.heureFin && (cr.heureDebut !== hd || cr.heureFin !== TRANCHES[i + span]) && (
                      <div style={{ fontSize: 9, color: "#64748b", fontWeight: 700 }}>
                        {String(cr.heureDebut).slice(0, 5)}–{String(cr.heureFin).slice(0, 5)}
                      </div>
                    )}
                    {/* Le titulaire, nommé au-dessus de la grille, n'est pas
                        répété dans chaque case : seuls les intervenants le sont. */}
                    {cr.enseignant && !(titulaire && memeEnseignant(cr.enseignant, titulaire)) && (() => {
                      const e = findEns(cr.enseignant);
                      return <div style={{ fontSize: 10, color: "#475569", marginTop: 1 }}>
                        <div>{affNom(cr.enseignant)}</div>
                        {e?.telephone && <div style={{ fontSize: 9, color: "#00876a", fontWeight: 600 }}>{e.telephone}</div>}
                      </div>;
                    })()}
                    {cr.salle && <div style={{ fontSize: 9, color: "#94a3b8", marginTop: 1 }}>📍{cr.salle}</div>}
                  </> : (canCreate && <div style={{ fontSize: 18, color: "#c7d7e9", textAlign: "center", lineHeight: "40px" }}>+</div>)}
                </td>;
              })}
            </tr>;
          })}
        </tbody>
      </table>
      <p style={{ fontSize: 11, color: "#9ca3af", marginTop: 8 }}>💡 Cliquez sur une cellule pour ajouter ou modifier un créneau</p>
    </div>
  );
}
