// Grandes réponses à toucher : une seule à la fois, celle choisie est cochée.
export function Question({ numero, titre, children }) {
  return (
    <fieldset style={{ border: "none", margin: "0 0 20px", padding: 0, minWidth: 0 }}>
      <legend style={{ fontSize: 16, fontWeight: 800, color: "var(--lc-text)", padding: 0, marginBottom: 9 }}>
        {numero && <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 26, height: 26, borderRadius: "50%", background: "var(--sc1)", color: "#fff", fontSize: 14, marginInlineEnd: 8 }}>{numero}</span>}
        {titre}
      </legend>
      {children}
    </fieldset>
  );
}

export function Reponses({ options, valeur, choisir }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 9 }}>
      {options.map(({ v, icone, titre, aide }) => {
        const actif = valeur === v;
        return (
          <button key={String(v)} type="button" aria-pressed={actif} onClick={() => choisir(v)} style={{
            display: "flex", alignItems: "center", gap: 11, minHeight: 62, padding: "10px 13px", textAlign: "start", cursor: "pointer", font: "inherit", borderRadius: 13,
            border: `2.5px solid ${actif ? "#16a34a" : "var(--lc-border)"}`, background: actif ? "#f0fdf4" : "var(--lc-surface)", color: actif ? "#14532d" : "var(--lc-text)",
          }}>
            <span aria-hidden="true" style={{ fontSize: 23 }}>{icone}</span>
            <span style={{ flex: 1 }}>
              <strong style={{ display: "block", fontSize: 15 }}>{titre}</strong>
              {aide && <span style={{ fontSize: 12.5, opacity: 0.8 }}>{aide}</span>}
            </span>
            {actif && <span aria-hidden="true" style={{ fontSize: 17, fontWeight: 900, color: "#16a34a" }}>✓</span>}
          </button>
        );
      })}
    </div>
  );
}

// Étiquette à toucher (une classe, un nom de matière) ; `barre` : écartée.
export function Puce({ actif, barre = false, onClick, children }) {
  return (
    <button type="button" aria-pressed={actif} onClick={onClick} style={{
      minHeight: 40, padding: "7px 14px", borderRadius: 20, cursor: "pointer", font: "inherit", fontSize: 14, fontWeight: 700,
      border: `2px solid ${actif ? "#16a34a" : "var(--lc-border)"}`, background: actif ? "#f0fdf4" : "var(--lc-surface)",
      color: actif ? "#14532d" : "var(--lc-text-muted)", textDecoration: barre ? "line-through" : "none",
    }}>{actif ? "✓ " : ""}{children}</button>
  );
}
