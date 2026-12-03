// ══════════════════════════════════════════════════════════════
//  Historique des actions imprimé — écran Historique
// ══════════════════════════════════════════════════════════════
// Deux usages :
//  • la liste affichée : catégorie et filtres de l'écran, TOUTES ses lignes
//    (pas seulement les 100 visibles avant « Afficher plus ») ;
//  • les lignes cochées une à une, quels que soient les filtres.
// Lignes : preparerHistorique (components/historique/historique-categories.js),
// rangées par jour, des plus récentes aux plus anciennes. Sous chaque
// suppression ou refus, si demandé, son détail : document supprimé, ou
// donnée refusée et motif.

import { today } from "../constants.js";
import { localeCourante } from "../i18n";
import { detailDe, grouperParJour, valeurLisible } from "../components/historique/historique-categories.js";
import { echapper, ouvrir, pageListe } from "./listes-mensualites.js";
import { tr } from "./print-helpers.js";

// Texte traduit, prêt pour le HTML : les valeurs interpolées (motif, nom de
// table, saisies) viennent des données.
const trh = (cle, opts) => echapper(tr(cle, opts));

const dateLongue = (jour) => {
  if (!jour) return tr("historiqueActions.sansDate");
  const [a, m, j] = jour.split("-").map(Number);
  const texte = new Date(a, m - 1, j).toLocaleDateString(localeCourante(), {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
  return texte.charAt(0).toUpperCase() + texte.slice(1);
};
const heure = (ts) => (ts ? new Date(ts).toLocaleTimeString(localeCourante(), { hour: "2-digit", minute: "2-digit" }) : "—");
// « 2026-12-03 » → « 03/12/2026 ».
const dateCourte = (jour) => String(jour || "").split("-").reverse().join("/");

/**
 * Ce que montre la feuille, en une ligne sous le titre : catégorie, personne,
 * période, recherche — ou « actions choisies une à une ».
 * @param {{ categorie?: string, auteur?: string, du?: string, au?: string, recherche?: string, selection?: boolean }} filtres
 */
export function perimetreHistorique({ categorie = "tout", auteur = "", du = "", au = "", recherche = "", selection = false } = {}) {
  if (selection) return tr("historiqueActions.impression.perimetreSelection");
  const morceaux = [tr("historiqueActions.impression.perimetreCategorie", {
    categorie: tr(`historiqueActions.categories.${categorie}`),
  })];
  if (auteur) morceaux.push(tr("historiqueActions.impression.perimetrePersonne", { personne: auteur }));
  if (du && au) morceaux.push(tr("historiqueActions.impression.periodeDuAu", { du: dateCourte(du), au: dateCourte(au) }));
  else if (du) morceaux.push(tr("historiqueActions.impression.periodeDepuis", { du: dateCourte(du) }));
  else if (au) morceaux.push(tr("historiqueActions.impression.periodeJusquau", { au: dateCourte(au) }));
  if (recherche.trim()) morceaux.push(tr("historiqueActions.impression.perimetreRecherche", { recherche: recherche.trim() }));
  return morceaux.join(" · ");
}

function blocDetail(detail) {
  const titre = detail.genre === "suppression"
    ? trh("historiqueActions.docSupprime", { collection: detail.collection, id: detail.id })
    : trh("historiqueActions.donneeRefusee", { table: detail.table });
  const motif = detail.motif ? `<div class="motif">${trh("historiqueActions.motif", { motif: detail.motif })}</div>` : "";
  const cles = Object.keys(detail.donnees || {}).sort();
  const champs = cles.length
    ? cles.map((cle) => `<span class="champ"><b>${echapper(cle)}</b> : ${echapper(valeurLisible(detail.donnees[cle]))}</span>`).join(" ")
    : `<i>${trh("historiqueActions.nonCapture")}</i>`;
  return `<div class="detail"><div class="dt">${titre}</div>${motif}<div>${champs}</div></div>`;
}

/**
 * Feuille A4 de l'historique.
 * @param {{ h: Record<string, any>, ts: number, jour: string, categorie: string }[]} lignes — déjà triées
 * @param {{ schoolInfo?: Record<string, any>, perimetre?: string, selection?: boolean, avecDetails?: boolean }} options
 */
export function historiqueHTML(lignes = [], { schoolInfo = {}, perimetre = "", selection = false, avecDetails = true } = {}) {
  let numero = 0;
  const ligne = (l) => {
    numero += 1;
    const detail = avecDetails ? detailDe(l.h) : null;
    const rouge = l.categorie === "suppressions" || l.categorie === "refus";
    return `<tr${rouge ? ` class="rouge"` : ""}>
      <td class="c">${numero}</td>
      <td class="c">${heure(l.ts)}</td>
      <td>${trh(`historiqueActions.categories.${l.categorie}`)}</td>
      <td class="act">${echapper(l.h.action) || trh("historiqueActions.actionDefaut")}</td>
      <td>${echapper(l.h.details)}${detail ? blocDetail(detail) : ""}</td>
      <td>${echapper(l.h.auteur) || "—"}</td>
    </tr>`;
  };
  const corps = grouperParJour(lignes).map((bloc) => `<tr class="grp"><td colspan="6">${echapper(dateLongue(bloc.jour))}
      <span class="nb">${trh("historiqueActions.impression.nbActions", { n: bloc.lignes.length })}</span></td></tr>
    ${bloc.lignes.map(ligne).join("")}`).join("");
  const colonnes = ["colN", "colHeure", "colCategorie", "colAction", "colDetails", "colPar"]
    .map((c, i) => `<th${i < 2 ? ` class="c"` : ""}>${trh(`historiqueActions.impression.${c}`)}</th>`).join("");
  const tableau = `<table class="liste"><thead><tr>${colonnes}</tr></thead><tbody>${corps}</tbody></table>`;
  const pied = `<div class="pied"><span>${trh("historiqueActions.impression.imprimeLe", { date: today() })}</span>
    <span><strong>${trh("historiqueActions.impression.visa")}</strong><br/><br/><br/></span></div>`;
  return pageListe({
    schoolInfo,
    perimetre,
    couleur: "#0f4c81",
    titre: trh("historiqueActions.impression.titre"),
    titreFenetre: trh("historiqueActions.titre"),
    note: trh(selection ? "historiqueActions.impression.noteSelection" : "historiqueActions.impression.noteListe", { n: lignes.length }),
    tableau,
    pied,
    css: `table.liste td{font-size:10px}
      td.c{white-space:nowrap}
      td.act{font-weight:800;color:#0f4c81}
      tr.rouge td.act{color:#b91c1c}
      tr.grp td{background:#e2e8f0!important;font-weight:900;font-size:11px;padding:5px 6px}
      tr.grp .nb{font-weight:700;color:#475569;margin-inline-start:8px}
      tbody tr{break-inside:avoid;page-break-inside:avoid}
      .detail{margin-top:4px;padding:4px 6px;border:1px dashed #fca5a5;border-radius:4px;background:#fff7f7!important;font-size:9px}
      .dt{font-weight:800;color:#b91c1c;text-transform:uppercase;font-size:8.5px;margin-bottom:2px}
      .motif{color:#7f1d1d;margin-bottom:2px}
      .champ{display:inline-block;margin-inline-end:10px}`,
  });
}

// Ouvre la feuille dans une nouvelle fenêtre (impression automatique). Faux
// s'il n'y a rien à imprimer.
export function imprimerHistorique(lignes, options) {
  if (!lignes?.length) return false;
  ouvrir(historiqueHTML(lignes, options));
  return true;
}
