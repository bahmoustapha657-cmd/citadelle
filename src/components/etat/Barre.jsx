import { useState } from "react";

// Barre horizontale à un ou plusieurs segments, avec le détail au survol, au
// toucher ou au clavier. `max` : valeur de la barre pleine. `piste` : fond
// visible jusqu'au bout (un taux sur 100).
export function Barre({ segments, max, piste = false, titre }) {
  const [place, setPlace] = useState(null); // position du détail, null : fermé
  // Placé par rapport à la fenêtre : un tableau qui défile le couperait.
  const ouvrir = (ev) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const cote = document.documentElement.dir === "rtl" ? { right: window.innerWidth - r.right } : { left: r.left };
    const enBas = r.bottom + 100 < window.innerHeight;
    setPlace({ ...cote, ...(enBas ? { top: r.bottom + 6 } : { bottom: window.innerHeight - r.top + 6 }) });
  };
  const fermer = () => setPlace(null);
  const visibles = segments.filter((s) => s.valeur > 0);
  const detail = segments.map((s) => `${s.nom} : ${s.texte}`).join(" · ");
  return (
    <div className={`etat-barre${piste ? " piste" : ""}`} role="img" tabIndex={0} aria-label={`${titre} — ${detail}`}
      onMouseEnter={ouvrir} onMouseLeave={fermer} onFocus={ouvrir} onBlur={fermer}>
      {max > 0 && visibles.map((s) => (
        <i key={s.nom} style={{ width: `${(s.valeur / max) * 100}%`, background: s.couleur }} />
      ))}
      {place && (
        <div className="etat-bulle" style={place}>
          <strong>{titre}</strong>
          {segments.map((s) => <div key={s.nom}>{s.nom} : {s.texte}</div>)}
        </div>
      )}
    </div>
  );
}

export function Legende({ series }) {
  return (
    <div className="etat-legende">
      {series.map((s) => <span key={s.nom}><i style={{ background: s.couleur }} aria-hidden />{s.nom}</span>)}
    </div>
  );
}
