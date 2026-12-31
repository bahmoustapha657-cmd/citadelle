import React from "react";
import { C } from "./constants";

// ── Styles globaux injectés une seule fois ──
const GLOBAL_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');
  *, *::before, *::after { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; padding: 0; }
  body { font-family: 'Inter', 'Segoe UI', system-ui, sans-serif; background: var(--lc-bg, ${C.bg}); -webkit-text-size-adjust: 100%; }

  /* ── Couleurs école (surchargées dynamiquement via JS) ── */
  :root {
    --sc1: ${C.blue};
    --sc2: ${C.green};
    --sc1-dk: color-mix(in srgb, var(--sc1) 80%, #000);
    --sc1-lt: color-mix(in srgb, var(--sc1) 12%, #fff);
    --sc2-dk: color-mix(in srgb, var(--sc2) 80%, #000);
    --sc2-lt: color-mix(in srgb, var(--sc2) 12%, #fff);
  }

  /* Hauteur viewport dynamique (iOS Safari compatible) */
  .lc-app-root { height: 100dvh; height: 100vh; } /* dvh = dynamic viewport height */
  @supports (height: 100dvh) { .lc-app-root { height: 100dvh; } }

  /* Scrollbar fine */
  ::-webkit-scrollbar { width: 5px; height: 5px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: #b0c4d8; border-radius: 4px; }
  ::-webkit-scrollbar-thumb:hover { background: #0A1628; }

  /* Transitions boutons */
  button { transition: filter .15s ease, transform .12s ease, box-shadow .15s ease; touch-action: manipulation; }
  button:hover:not(:disabled) { filter: brightness(1.09); transform: translateY(-1px); box-shadow: 0 4px 12px rgba(0,0,0,0.15); }
  button:active:not(:disabled) { transform: translateY(0px); box-shadow: none; }

  /* Hover lignes tableau — var pour rester lisible en mode sombre */
  tbody tr { transition: background .1s; }
  tbody tr:hover td { background: var(--lc-surface-hov, #f0f7ff) !important; }

  /* Focus inputs */
  input:focus, select:focus, textarea:focus {
    border-color: var(--sc2) !important;
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--sc2) 18%, transparent) !important;
    outline: none;
  }

  /* Bandeau défilant du calendrier : le texte entre par un bord et sort par
     l'autre ; arrêté sous la souris, fixe si l'appareil demande moins
     d'animations. En arabe, il défile dans l'autre sens. */
  @keyframes lc-defile { to { transform: translateX(-100%); } }
  @keyframes lc-defile-rtl { to { transform: translateX(100%); } }
  .lc-defile { flex: 1; min-width: 0; overflow: hidden; display: flex; align-items: center; cursor: pointer; }
  .lc-defile-piste { display: inline-flex; flex-shrink: 0; gap: 56px; white-space: nowrap; padding-inline-start: 100%; animation: lc-defile 30s linear infinite; will-change: transform; }
  .lc-defile-item { display: inline-flex; align-items: center; gap: 8px; }
  [dir="rtl"] .lc-defile-piste { animation-name: lc-defile-rtl; }
  .lc-bandeau-calendrier:hover .lc-defile-piste { animation-play-state: paused; }
  @media (prefers-reduced-motion: reduce) {
    .lc-defile { overflow-x: auto; }
    .lc-defile-piste { animation: none; padding-inline: 12px; }
  }
  @media print { .lc-bandeau-calendrier { display: none !important; } }

  /* Calendrier de l'année : une ligne par date, empilée sur téléphone ; le
     bouton d'enregistrement reste sous les yeux. */
  .lc-annee-ligne { display: grid; grid-template-columns: minmax(180px, 1fr) 150px 150px 170px 40px; gap: 8px; align-items: end; padding: 10px 0; border-bottom: 1px solid var(--lc-border-soft); }
  .lc-annee-ligne label > span, .lc-annee-pour > span { display: block; margin-bottom: 3px; font-size: 11px; color: var(--lc-text-muted); }
  .lc-annee-ligne input:not([type="checkbox"]), .lc-annee-ligne select, .lc-annee-ligne button { width: 100%; min-height: 40px; box-sizing: border-box; border: 1.5px solid var(--lc-border); border-radius: 8px; padding: 6px 10px; font-size: 14px; font-family: inherit; background: var(--lc-input-bg); color: var(--lc-text); }
  .lc-annee-ligne button { cursor: pointer; text-align: start; font-size: 13px; line-height: 1.25; }
  .lc-annee-ligne .lc-annee-oter { text-align: center; padding: 0; }
  .lc-annee-niveaux { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 6px 18px; padding: 8px 12px; border-radius: 8px; background: var(--lc-bg); }
  .lc-annee-niveaux label { display: flex; align-items: center; gap: 7px; min-height: 32px; font-size: 14px; cursor: pointer; }
  .lc-annee-ajout { margin-top: 10px; min-height: 40px; border: none; background: none; padding: 0 4px; font: inherit; font-size: 14px; font-weight: 700; color: var(--sc1); text-decoration: underline; cursor: pointer; }
  .lc-annee-bas { position: sticky; bottom: 0; z-index: 5; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 10px; margin: 0 -26px; padding: 12px 16px; background: var(--lc-surface); border-top: 1px solid var(--lc-border); }
  @media (max-width: 820px) {
    .lc-annee-ligne { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); padding: 14px 0; }
    .lc-annee-nom { grid-column: 1 / -1; }
    .lc-annee-vide { display: none; }
    .lc-annee-ligne .lc-annee-oter { width: 44px; justify-self: end; grid-column: 2; }
  }

  /* Spinner animation */
  @keyframes spin { to { transform: rotate(360deg); } }
  .lc-spinner {
    width: 36px; height: 36px; border-radius: 50%;
    border: 3px solid var(--lc-border, #d0dce8);
    border-top-color: var(--sc2);
    animation: spin .7s linear infinite;
    margin: 0 auto 12px;
  }

  /* Skeleton shimmer */
  @keyframes shimmer {
    0%   { background-position: -600px 0; }
    100% { background-position:  600px 0; }
  }
  .lc-skeleton {
    background: linear-gradient(90deg, #e8f0f7 25%, #f4f8fb 50%, #e8f0f7 75%);
    background-size: 600px 100%;
    animation: shimmer 1.4s ease-in-out infinite;
    border-radius: 6px;
  }
  body.mode-sombre .lc-skeleton {
    background: linear-gradient(90deg, #1c2030 25%, #262b3a 50%, #1c2030 75%);
    background-size: 600px 100%;
  }

  /* Fade-in modales */
  @keyframes fadeUp { from { opacity:0; transform: translateY(16px); } to { opacity:1; transform: translateY(0); } }
  .lc-modal-box { animation: fadeUp .2s ease; }

  /* ── RESPONSIVE MOBILE ── */
  @media (max-width: 767px) {
    /* Empêche le zoom iOS sur les inputs (iOS zoome si font-size < 16px) */
    input, select, textarea { font-size: 16px !important; }

    /* Modales adaptées mobile : plein écran en bas */
    .lc-modal-overlay { align-items: flex-end !important; padding: 0 !important; }
    .lc-modal-box {
      border-radius: 20px 20px 0 0 !important;
      max-height: 92dvh !important;
      max-height: 92vh !important;
      overflow-y: auto !important;
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 !important;
    }
    @supports (max-height: 92dvh) { .lc-modal-box { max-height: 92dvh !important; } }

    /* Tables : scroll horizontal */
    .lc-table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; }
    table { font-size: 12px !important; }
    td, th { padding: 8px 10px !important; }

    /* Boutons plus grands pour le touch */
    button { min-height: 36px; }

    /* Header compact */
    .lc-header-actions span { display: none; }
  }

  /* ─────────────────────────────────────────────────────────
     Sticky tables — pattern utilitaire
     ─────────────────────────────────────────────────────────
     Usage :
       <div className="lc-sticky-wrap">
         <table className="lc-sticky-table" data-fix-left="2">
           ...
         </table>
       </div>

     - .lc-sticky-wrap : conteneur scrollable (max-height viewport)
     - .lc-sticky-table : table avec border-collapse separate (requis sticky)
     - data-fix-left="N" : N premières colonnes figées à gauche (1 ou 2).
       La 2e colonne sticky utilise la variable --col2-left (défaut 95px).
       Override possible via style={{"--col2-left":"120px"}} sur la table.

     Le background des cellules sticky est piloté par la CSS variable
     --row-bg propagée depuis le tr (zébrage natural via :nth-child).
     Pour conserver un zébrage inline, appliquer le tr-style background
     ET définir explicitement --row-bg de la même couleur.
  */
  .lc-sticky-wrap {
    overflow: auto;
    max-height: calc(100vh - 320px);
    min-height: 280px;
    border: 1px solid var(--lc-border, #e2e8f0);
    border-radius: 8px;
  }
  .lc-sticky-table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
  }
  .lc-sticky-table thead th {
    position: sticky;
    top: 0;
    z-index: 3;
  }
  .lc-sticky-table[data-fix-left="1"] thead th:first-child,
  .lc-sticky-table[data-fix-left="2"] thead th:first-child {
    left: 0;
    z-index: 4;
  }
  .lc-sticky-table[data-fix-left="2"] thead th:nth-child(2) {
    left: var(--col2-left, 95px);
    z-index: 4;
  }
  .lc-sticky-table tbody tr {
    --row-bg: var(--lc-surface, #fff);
  }
  .lc-sticky-table tbody tr:nth-child(even) {
    --row-bg: var(--lc-surface-alt, #f8fafc);
  }
  .lc-sticky-table[data-fix-left="1"] tbody td:first-child,
  .lc-sticky-table[data-fix-left="2"] tbody td:first-child {
    position: sticky;
    left: 0;
    z-index: 1;
    background: var(--row-bg);
  }
  .lc-sticky-table[data-fix-left="2"] tbody td:nth-child(2) {
    position: sticky;
    left: var(--col2-left, 95px);
    z-index: 1;
    background: var(--row-bg);
    box-shadow: inset -1px 0 0 var(--lc-border-soft, #e2e8f0);
  }

  /* Mode sombre : la palette et les overrides sont gérés dans
     index.css (CSS variables). Cette feuille ne contient plus
     le filtre invert (technique abandonnée — voir commit). */
`;
const GlobalStyles = () => <style>{GLOBAL_CSS}</style>;

export { GlobalStyles };
