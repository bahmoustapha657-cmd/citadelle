import { C } from "../../../constants";
import { Vide } from "../../ui";
import { BadgeNiveau, SelectNiveau } from "../../notation/NiveauAcquisition";
import { NoteAjustee } from "../../notation/NoteAjustee";
import { couleurNote } from "./notes-helpers";

// Tableau de saisie générique : lignes (élèves OU matières selon le mode)
// × colonnes (matières OU périodes). Moyenne par ligne sur les colonnes
// renseignées. Cellules éditables (canCreate). `libelleColonne` : en-tête
// d'une colonne (« T1 · Oct » pour une colonne de période et de mois).
// `parAppreciations` (maternelle) : une liste Acquis / En cours / À renforcer
// par cellule, sans barème ni moyenne chiffrée.
export function NotesGrilleTable({
  lignes, colonnes, libelleColonne = (col) => col, ligneHeader = "Élève", maxNote, canCreate,
  valeurCellule, valeurEnregistree = () => "", noteAjusteeCellule = () => null, cleCellule, grilleChanges, setGrilleChanges, parAppreciations = false,
}) {
  // Revenir à l'appréciation déjà enregistrée retire la modification.
  const choisirNiveau = (key, enregistree) => (valeur) => setGrilleChanges((p) => {
    if (valeur !== String(enregistree)) return { ...p, [key]: valeur };
    const reste = { ...p };
    delete reste[key];
    return reste;
  });
  if (lignes.length === 0) return <Vide icone="📝" msg="Rien à afficher" />;
  if (colonnes.length === 0) return <Vide icone="📚" msg="Sélectionnez un élément à saisir" />;
  return (
    <div style={{ overflow: "auto", maxHeight: "calc(100vh - 360px)", minHeight: 280, border: "1px solid var(--lc-border)", borderRadius: 8 }}>
      <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0, minWidth: 600 }}>
        <thead>
          <tr>
            <th style={{ padding: "8px 12px", textAlign: "left", color: "rgba(255,255,255,0.9)", fontSize: 11, fontWeight: 700, textTransform: "uppercase", whiteSpace: "nowrap", minWidth: 150, background: "linear-gradient(135deg,var(--sc1),var(--sc1-dk))", position: "sticky", top: 0, left: 0, zIndex: 4 }}>{ligneHeader}</th>
            {colonnes.map(col => (
              <th key={col} style={{ padding: "8px 10px", textAlign: "center", color: "rgba(255,255,255,0.9)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", whiteSpace: "nowrap", borderLeft: "1px solid rgba(255,255,255,0.1)", background: "linear-gradient(135deg,var(--sc1),var(--sc1-dk))", position: "sticky", top: 0, zIndex: 3 }}>
                {libelleColonne(col)}{!parAppreciations && <div style={{ fontSize: 9, opacity: 0.6, fontWeight: 400 }}>/{maxNote}</div>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((ligne, ri) => {
            const nbRemplies = colonnes.filter(col => valeurCellule(ligne.key, col) !== "").length;
            const moy = colonnes.reduce((s, col) => {
              const v = Number(valeurCellule(ligne.key, col));
              return s + (isNaN(v) ? 0 : v);
            }, 0) / (nbRemplies || 1);
            const rowBg = ri % 2 === 0 ? "#fff" : "#f8fafc";
            return (
              <tr key={ligne.key} style={{ background: rowBg, borderBottom: "1px solid #f1f5f9" }}>
                <td style={{ padding: "6px 12px", fontSize: 12, fontWeight: 700, color: C.blueDark, whiteSpace: "nowrap", position: "sticky", left: 0, zIndex: 1, background: rowBg, boxShadow: "inset -1px 0 0 var(--lc-border-soft)" }}>
                  {ligne.label}
                  {ligne.sub ? <span style={{ fontSize: 10, color: "#94a3b8", marginLeft: 6 }}>{ligne.sub}</span> : null}
                  {parAppreciations && nbRemplies > 0 && <BadgeNiveau valeur={moy} maxNote={maxNote} court style={{ marginInlineStart: 8 }} />}
                  {!parAppreciations && nbRemplies > 0 && moy > 0 && <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 900, ...couleurNote(moy, maxNote) }}>{moy.toFixed(1)}</span>}
                </td>
                {colonnes.map(col => {
                  const key = cleCellule(ligne.key, col);
                  const val = valeurCellule(ligne.key, col);
                  const modif = key in grilleChanges;
                  if (parAppreciations) {
                    const enregistree = valeurEnregistree(ligne.key, col);
                    return (
                      <td key={col} style={{ padding: "4px 6px", textAlign: "center", borderLeft: "1px solid #f1f5f9" }}>
                        {canCreate
                          ? <SelectNiveau valeur={val} enregistree={enregistree} maxNote={maxNote} modifiee={modif} onChange={choisirNiveau(key, enregistree)} />
                          : <BadgeNiveau valeur={val} maxNote={maxNote} />}
                      </td>
                    );
                  }
                  return (
                    <td key={col} style={{ padding: "4px 6px", textAlign: "center", borderLeft: "1px solid #f1f5f9" }}>
                      {canCreate
                        ? <input
                          type="number" min="0" max={maxNote} step="0.25"
                          value={val}
                          onChange={ev => setGrilleChanges(p => ({ ...p, [key]: ev.target.value }))}
                          style={{
                            width: 54, textAlign: "center", border: `1.5px solid ${modif ? "#f59e0b" : "#e2e8f0"}`,
                            borderRadius: 6, padding: "3px 4px", fontSize: 12, fontWeight: 700,
                            outline: "none", ...couleurNote(val, maxNote),
                            background: modif ? "#fffbeb" : couleurNote(val, maxNote).background || "#fff",
                          }}
                        />
                        : <span style={{ ...couleurNote(val, maxNote), padding: "2px 6px", borderRadius: 6, fontSize: 12, fontWeight: 700 }}>{val || "—"}</span>
                      }
                      <NoteAjustee note={noteAjusteeCellule(ligne.key, col)} style={{ display: "block", fontSize: 10, marginTop: 2 }} />
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
