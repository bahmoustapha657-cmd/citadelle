import { BadgeNiveau } from "../../notation/NiveauAcquisition";
import { NoteAjustee } from "../../notation/NoteAjustee";
import { arrondi } from "../../../ajustement-notes";
import { couleurNote } from "./notes-helpers";

// Note ou moyenne en couleur, comme dans la grille ; le mot, jamais le
// chiffre, pour une maternelle notée par appréciations.
export function PastilleNote({ valeur, maxNote, parAppreciations = false, court = false, grande = false }) {
  if (valeur === null || valeur === undefined) return <span style={{ color: "#94a3b8" }}>—</span>;
  if (parAppreciations) return <BadgeNiveau valeur={valeur} maxNote={maxNote} court={court} />;
  return (
    <span dir="ltr" style={{ display: "inline-block", padding: "2px 8px", borderRadius: 6, fontSize: grande ? 14 : 12.5, fontWeight: 800, ...couleurNote(valeur, maxNote) }}>
      {arrondi(valeur)}
    </span>
  );
}

// Une note saisie, avec celle de l'enseignant si elle a été ajustée depuis.
export function NoteSaisie({ note, maxNote, parAppreciations = false, court = false }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
      <PastilleNote valeur={note.note} maxNote={maxNote} parAppreciations={parAppreciations} court={court} />
      {!parAppreciations && <NoteAjustee note={note} style={{ fontSize: 10 }} />}
    </span>
  );
}
