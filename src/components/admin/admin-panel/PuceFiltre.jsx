import { C } from "../../../constants";

// Filtre en forme de pastille : « Enseignants (24) ».
export function PuceFiltre({ actif, onClick, children }) {
  return (
    <button type="button" aria-pressed={actif} onClick={onClick} style={{
      padding: "6px 12px", borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: "pointer",
      border: `1.5px solid ${actif ? C.blue : "var(--lc-border, #e2e8f0)"}`,
      background: actif ? C.blue : "var(--lc-surface, #fff)", color: actif ? "#fff" : "var(--lc-text, #1f2937)",
    }}>{children}</button>
  );
}
