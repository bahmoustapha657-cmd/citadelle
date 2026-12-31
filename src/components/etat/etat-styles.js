// Styles du tableau de bord de l'État. Couleurs en variables : le mode sombre
// de l'appareil (body.mode-sombre) a ses propres teintes. Filles et garçons
// gardent toujours la même couleur ; le bleu et l'orange restent distincts
// pour un daltonien (palette vérifiée), et chaque barre a ses chiffres à côté.
// i18n-ignore — feuille de style, aucun texte affiché
export const STYLES_ETAT = `
.etat { --fond:#f4f7fb; --carte:#fff; --encre:#191919; --encre2:#5f6368; --trait:#e7e7e7; --piste:#e8ecf1; --survol:#f6f8fb;
  --filles:#257de0; --garcons:#f47230; --reussite:#00b894; --neutre:#c2c2c2; --accent:#0A1628; --lien:#1d5fb0;
  min-height:100vh; background:var(--fond); color:var(--encre); font-family:'Inter','Segoe UI',system-ui,sans-serif; text-align:start; line-height:1.45; letter-spacing:normal; }
.etat h1, .etat h2, .etat h3 { font-family:inherit; letter-spacing:normal; line-height:1.25; color:inherit; }
body.mode-sombre .etat { --fond:#101010; --carte:#191919; --encre:#efefef; --encre2:#9c9c9c; --trait:#303030; --piste:#2b2b2b; --survol:#212121;
  --filles:#338ced; --garcons:#e76624; --reussite:#00a888; --neutre:#5c5c5c; --accent:#efefef; --lien:#7db4f5; }
.etat-tete { background:#0A1628; color:#fff; padding:14px 24px; display:flex; align-items:center; gap:16px; flex-wrap:wrap; }
.etat-tete h1 { margin:0; font-size:17px; font-weight:800; }
.etat-tete p { margin:2px 0 0; font-size:12px; color:rgba(255,255,255,.75); }
.etat-tete button { background:rgba(255,255,255,.14); border:1px solid rgba(255,255,255,.3); color:#fff; padding:6px 14px; border-radius:8px; font-size:12px; font-weight:700; cursor:pointer; }
.etat-corps { max-width:1200px; margin:0 auto; padding:20px 24px 48px; }
.etat-pages { display:flex; gap:6px; flex-wrap:wrap; margin:0 0 18px; }
.etat-pages button { background:var(--carte); border:1px solid var(--trait); color:var(--encre2); padding:8px 16px; border-radius:9px; font-size:13px; font-weight:700; cursor:pointer; }
.etat-pages button[aria-pressed="true"] { background:var(--accent); border-color:var(--accent); color:var(--carte); }
.etat-fil { display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:13px; margin:0 0 4px; color:var(--encre2); }
.etat-fil button, .etat-lien { background:none; border:none; padding:0; color:var(--lien); font:inherit; font-weight:700; cursor:pointer; text-align:start; min-height:0; }
.etat-fil button:hover, .etat-lien:hover { text-decoration:underline; }
.etat-titre { margin:0 0 14px; font-size:24px; font-weight:800; color:var(--encre); }
.etat-filtres { display:flex; gap:12px; flex-wrap:wrap; margin-bottom:18px; }
.etat-filtres label { font-size:11px; font-weight:700; color:var(--encre2); display:flex; flex-direction:column; gap:4px; }
.etat-filtres select { border:1px solid var(--trait); border-radius:8px; padding:8px 10px; font-size:13px; background:var(--carte); color:var(--encre); }
.etat-tuiles { display:grid; grid-template-columns:repeat(var(--tuiles,6),minmax(0,1fr)); gap:12px; margin-bottom:18px; }
.etat-tuile { margin:0; background:var(--carte); border:1px solid var(--trait); border-radius:12px; padding:14px 16px; }
.etat-tuile dt { font-size:12px; color:var(--encre2); font-weight:600; }
.etat-tuile dd { margin:4px 0 2px; font-size:28px; font-weight:800; line-height:1.1; }
.etat-tuile p { margin:0; font-size:12px; color:var(--encre2); }
.etat-carte { background:var(--carte); border:1px solid var(--trait); border-radius:12px; padding:18px 20px; margin-bottom:18px; }
.etat-carte h2 { margin:0 0 4px; font-size:16px; font-weight:800; }
.etat-carte > p { margin:0 0 12px; font-size:12px; color:var(--encre2); }
.etat-legende { display:flex; gap:16px; flex-wrap:wrap; font-size:12px; color:var(--encre2); margin:0 0 10px; }
.etat-legende span { display:inline-flex; align-items:center; gap:6px; }
.etat-legende i { width:10px; height:10px; border-radius:3px; display:inline-block; }
.etat-defile { overflow-x:auto; -webkit-overflow-scrolling:touch; }
.etat table { border-collapse:collapse; width:100%; font-size:13px; }
.etat th { text-align:end; font-size:11px; font-weight:700; color:var(--encre2); padding:6px 10px; border-bottom:1px solid var(--trait); vertical-align:bottom; }
.etat td { text-align:end; padding:8px 10px; border-bottom:1px solid var(--trait); font-variant-numeric:tabular-nums; white-space:nowrap; }
.etat th:first-child, .etat td:first-child { text-align:start; padding-inline-start:0; }
.etat td:first-child { min-width:200px; white-space:normal; }
.etat tbody tr:hover td { background:var(--survol); }
.etat tbody tr.etat-cycle td { font-weight:800; background:none; padding-top:16px; }
.etat tfoot td { font-weight:800; border-bottom:none; }
.etat-barre { display:flex; gap:2px; height:12px; margin-top:6px; width:100%; }
.etat-barre.piste { background:var(--piste); border-radius:4px; }
.etat-barre > i { display:block; height:100%; }
.etat-barre > i:last-of-type { border-start-end-radius:4px; border-end-end-radius:4px; }
.etat-bulle { position:fixed; z-index:5; background:var(--accent); color:var(--carte); border-radius:8px; padding:7px 10px; font-size:12px; line-height:1.5; white-space:nowrap; pointer-events:none; box-shadow:0 4px 16px rgba(0,0,0,.25); }
.etat-carte h3 { margin:0 0 6px; font-size:13px; font-weight:800; }
.etat-carte h3.suite { margin-top:26px; }
.etat-note { font-size:12px; color:var(--encre2); margin:0 0 14px; }
.etat-vide { background:var(--carte); border:1px dashed var(--trait); border-radius:12px; padding:40px 24px; text-align:center; color:var(--encre2); font-size:14px; }
.etat-vide button { margin-top:12px; background:#0A1628; color:#fff; border:none; border-radius:8px; padding:9px 18px; font-weight:700; cursor:pointer; }
@media (max-width:1100px) { .etat-tuiles { grid-template-columns:repeat(3,minmax(0,1fr)); } }
@media (max-width:640px) {
  .etat-corps { padding:16px 14px 40px; } .etat-tete { padding:12px 14px; } .etat-titre { font-size:20px; }
  .etat-carte { padding:14px; } .etat td:first-child { min-width:140px; } .etat-tete { gap:10px; } .etat-tete .etat-agent { flex:1 1 100%; text-align:start !important; } .etat-tuile dd { font-size:24px; } .etat-tuiles { grid-template-columns:repeat(2,minmax(0,1fr)); }
}
`;
