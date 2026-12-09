// ══════════════════════════════════════════════════════════════
//  Tableau des absences — AFFICHE pour le mât et la salle de classe
// ══════════════════════════════════════════════════════════════
// Lue au lever des couleurs, puis punaisée au mur de chaque classe : A4
// PAYSAGE, des noms en grands caractères lisibles à deux mètres, et rien de
// technique (ni matricule ni contact des parents). Le ton est sobre, celui
// d'un avis de la Direction : ni médaille ni podium — l'affiche avertit, elle
// ne célèbre pas.
//
// Une affiche PAR CLASSE (une page chacune, imprimées d'un seul coup pour les
// remettre aux titulaires), ou une seule pour toute la section, avec la
// classe sous chaque nom.
//
// Les chiffres viennent de l'écran (classement-absences.js : comptes du
// registre d'appel) ; ce module ne fait que mettre en page. Au secondaire,
// des heures de cours manquées (« 12,5 h ») et, dessous, les journées
// touchées (« 3 j ») ; au primaire, des journées. Sous le nom, la discipline
// de la période : renvois, sanctions, avertissements, autres faits.
// L'affiche rappelle qu'une absence justifiée n'y figure jamais : un parent
// d'enfant malade ne doit pas croire son enfant montré du doigt.
//
// Les PHOTOS : dès qu'un élève de l'affiche a la sienne, chaque ligne (et
// chaque élève de l'encadré Discipline) montre sa photo d'identité, à côté du
// rang ; un enfant sans photo, ou dont la photo ne se charge pas, y garde ses
// initiales. Avec les photos, la liste passe plus tôt sur deux colonnes et se
// resserre plus tôt : une photo est plus haute qu'une ligne de texte.
import { PRINT_TRIGGER, printDir, printLang, printResetFor, tr } from "./print-helpers.js";
import { dateDuJour, echapper, identiteEcole } from "./bulletins/bulletin-pro-commun.js";
import { SERIF, ajusterPagesScript, monogramme, photosEnEchecScript } from "./ornements.js";
import { disciplineDe, mesureAbsence } from "../components/ecole/absences-tab/classement-absences.js";
import { aUnePhoto } from "../identite-enfant.js";

const ROUGE = "#b91c1c";

// Une affiche = une feuille A4 paysage (297 × 210 mm). La hauteur est un
// minimum : une longue liste est d'abord réduite (ajusterPagesScript). Sur
// deux colonnes, elles s'alignent en haut, l'ensemble centré dans la place
// restante (.scene > .liste). Les photos (.ph) sont au format d'identité
// (4:5), les initiales dessous ; leur taille suit la densité.
const css = () => `${printResetFor("size:A4 landscape;margin:0")}
body { margin: 0; padding: 0; color: #1d1d1f; font-family: ${SERIF}; font-variant-numeric: lining-nums; background: #fff; }
@media screen { body { background: #e5e7eb; } .affiche { margin: 0 auto 10px; box-shadow: 0 1px 4px rgba(0,0,0,.15); } }
.affiche { position: relative; width: 297mm; min-height: 209mm; box-sizing: border-box; padding: 7mm; background: #fff; break-after: page; page-break-after: always; }
.affiche:last-of-type { break-after: auto; page-break-after: auto; }
.cadre { min-height: 195mm; box-sizing: border-box; border: 1.1mm solid var(--c1); outline: .3mm solid var(--c1); outline-offset: -2.4mm; display: flex; flex-direction: column; }
.ajustable { flex: 1; display: flex; flex-direction: column; padding: 7mm 11mm 6mm; }

.tete { display: grid; grid-template-columns: 1fr 24mm 1fr; align-items: center; gap: 6mm; }
.etat { font-size: 7.6px; line-height: 1.45; color: #3d3d3d; text-align: center; }
.etat .rep { font-size: 9px; font-weight: 700; letter-spacing: .2em; text-transform: uppercase; color: #1d1d1f; }
.etat .dev { font-size: 8.6px; margin: .4mm 0 .8mm; }
.logo { display: flex; align-items: center; justify-content: center; }
.logo img { width: 20mm; height: 20mm; object-fit: contain; }
.mono { width: 17mm; height: 17mm; border-radius: 50%; border: .5mm double var(--c1); display: flex; align-items: center; justify-content: center; font-size: 16px; font-weight: 700; color: var(--c1); }
.ecole { text-align: center; }
.ecole .nom { font-size: 16px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--c1); line-height: 1.2; }
.ecole .coord { font-size: 7.6px; color: #5d5d5d; margin-top: .8mm; }

.titre { margin-top: 3mm; text-align: center; }
.titre h1 { margin: 0; font-size: 34px; font-weight: 700; letter-spacing: .16em; text-transform: uppercase; color: var(--c1); line-height: 1.1; }
.titre .barre { width: 70mm; height: 1.2mm; margin: 1.6mm auto 0; background: ${ROUGE}; }
.titre .sous { margin-top: 1.4mm; font-size: 13px; font-style: italic; color: #444; }
.portee { margin-top: 2mm; text-align: center; }
.portee span { display: inline-block; padding: 1mm 9mm 1.2mm; background: var(--c1); color: #fff; font-size: 21px; font-weight: 700; letter-spacing: .06em; }
.portee .per { display: block; margin-top: 1.4mm; font-size: 13px; color: #333; letter-spacing: .02em; }

.scene { flex: 1; display: flex; align-items: center; padding: 4mm 0 3mm; }
.liste { flex: 1; display: flex; justify-content: center; align-items: flex-start; gap: 9mm; }
.colonne { flex: 0 1 132mm; }
.ligne { display: grid; grid-template-columns: 13mm 1fr 30mm 18mm; align-items: center; gap: 2mm; padding: 1.6mm 2mm; border-bottom: .25mm solid #e5e7eb; }
.ligne:nth-child(odd) { background: #f8fafc; }
.ligne.entete { background: none; border-bottom: .5mm solid var(--c1); padding-top: 0; font-size: 8.6px; letter-spacing: .12em; text-transform: uppercase; color: #555; }
.ligne .r { justify-self: center; width: 8.5mm; height: 8.5mm; border-radius: 50%; background: ${ROUGE}; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 700; }
.ligne .n { font-size: 20px; font-weight: 700; line-height: 1.15; overflow-wrap: anywhere; }
.ligne .n .cl { display: block; font-size: 11px; font-weight: 400; color: #555; }
.ligne .v { font-size: 21px; font-weight: 700; color: ${ROUGE}; text-align: center; font-variant-numeric: lining-nums tabular-nums; }
.ligne .t { font-size: 15px; color: #555; text-align: center; }
.ligne .v small { display: block; font-size: 11.5px; font-weight: 400; color: #555; line-height: 1.1; }
.ligne .n .disc { display: block; margin-top: .4mm; font-size: 11px; font-weight: 700; font-style: italic; color: #9a3412; }
.liste .ligne.entete .r, .liste .ligne.entete .n, .liste .ligne.entete .v, .liste .ligne.entete .t { width: auto; height: auto; background: none; color: inherit; font-size: inherit; font-weight: 400; border-radius: 0; }

.ample .colonne { flex-basis: 170mm; }
.ample .ligne { grid-template-columns: 15mm 1fr 38mm 22mm; padding: 2.6mm 3mm; }
.ample .ligne .n { font-size: 27px; }
.ample .ligne .v { font-size: 28px; }
.ample .ligne .t { font-size: 18px; }
.ample .ligne .r { width: 10.5mm; height: 10.5mm; font-size: 18px; }
.ample .ligne .v small { font-size: 14px; }
.ample .ligne .n .disc { font-size: 14px; }
.serre .ligne { padding: 1mm 2mm; }
.serre .ligne .n { font-size: 17px; }
.serre .ligne .v { font-size: 18px; }
.serre .ligne .r { width: 7.5mm; height: 7.5mm; font-size: 13px; }
.tres-serre .titre h1 { font-size: 28px; }
.tres-serre .portee span { font-size: 17px; }
.tres-serre .ligne { padding: .55mm 2mm; }
.tres-serre .ligne .n { font-size: 14.5px; }
.tres-serre .ligne .v { font-size: 15px; }
.tres-serre .ligne .t { font-size: 12.5px; }
.tres-serre .ligne .r { width: 6.2mm; height: 6.2mm; font-size: 11px; }
.tres-serre .ligne .v small, .tres-serre .ligne .n .disc { font-size: 9.5px; }

.vide-abs { text-align: center; font-size: 15px; font-style: italic; color: #15803d; }
.encadre { margin: 1mm auto 0; width: 84%; box-sizing: border-box; border: .4mm solid var(--c1); border-radius: 1.5mm; padding: 1.6mm 4mm 2mm; }
.encadre .titre-d { font-size: 10px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: var(--c1); margin-bottom: .8mm; }
.encadre .faits { columns: 2; column-gap: 8mm; }
.encadre .faits.simple { columns: 1; }
.encadre .fait { break-inside: avoid; font-size: 13px; line-height: 1.35; padding: .3mm 0; }
.encadre .fait .cl { font-size: 11px; color: #555; }
.encadre .fait i { font-weight: 700; color: #9a3412; }
.encadre .reste { margin-top: .6mm; font-size: 10px; font-style: italic; color: #555; }
.serre .encadre .fait { font-size: 11.5px; }
.tres-serre .encadre { padding: 1mm 4mm 1.2mm; }
.tres-serre .encadre .fait { font-size: 10px; line-height: 1.25; }
.ph { position: relative; width: 10mm; height: 12.5mm; border-radius: 1mm; overflow: hidden; display: flex; align-items: center; justify-content: center; border: .3mm solid #94a3b8; box-sizing: border-box; background: #f1f5f9; }
.ph span { font-size: 11px; font-weight: 700; color: var(--c1); }
.ph img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center 30%; display: block; }
.portraits .ligne { grid-template-columns: 13mm 10mm 1fr 30mm 18mm; }
.ample.portraits .ligne { grid-template-columns: 15mm 13mm 1fr 38mm 22mm; }
.ample .ph { width: 13mm; height: 16.25mm; }
.ample .ph span { font-size: 14px; }
.portraits .liste > .colonne:only-child { flex-basis: 170mm; }
.serre.portraits .ligne { grid-template-columns: 10mm 8.5mm 1fr 27mm 15mm; }
.serre .ph { width: 8.5mm; height: 10.6mm; }
.tres-serre.portraits .ligne { grid-template-columns: 9mm 6.6mm 1fr 26mm 14mm; }
.tres-serre.portraits .ligne .n { line-height: 1.08; }
.tres-serre.portraits .ligne .n .cl { font-size: 9.5px; }
.tres-serre .ph { width: 6.6mm; height: 8.25mm; }
.tres-serre .ph span { font-size: 8px; }
.encadre .fait { display: flex; align-items: center; gap: 2mm; }
.encadre .ph { flex: none; width: 6.4mm; height: 8mm; }
.encadre .ph span { font-size: 8px; }
.tres-serre .encadre .ph { width: 5.2mm; height: 6.5mm; }
.regle { margin-top: 1mm; text-align: center; font-size: 9.5px; color: #555; font-style: italic; }
.pied { display: grid; grid-template-columns: 1fr auto 1fr; align-items: end; gap: 6mm; margin-top: 2mm; padding-top: 2mm; border-top: .25mm solid #d1d5db; font-size: 10px; color: #555; }
.pied .devise { font-size: 13px; font-style: italic; font-weight: 700; color: var(--c1); text-align: center; }
.pied .d { text-align: end; }
.pied .d b { display: block; margin-top: .6mm; letter-spacing: .14em; text-transform: uppercase; color: var(--c1); }
`;

// Densité selon la longueur de la liste (et la classe sous chaque nom au
// tableau de la section, qui compte plus haut) : une liste courte s'écrit en
// plus grand (.ample) ; au-delà de dix lignes, deux colonnes, puis tout se
// resserre (.serre, .tres-serre).
// Une ligne de discipline sous le nom compte aussi, comme l'encadré
// Discipline (son titre, puis ses élèves sur deux colonnes), et les photos,
// plus hautes qu'une ligne de texte.
const densite = (n, avecClasse, avecDiscipline = 0, encadre = 0, avecPhotos = false) => {
  const poids = n + (avecClasse ? Math.ceil(n / 3) : 0) + Math.ceil(avecDiscipline / 2)
    + (encadre ? 1 + Math.ceil(encadre / 2) : 0)
    + (avecPhotos ? Math.ceil(n / 2) + Math.ceil(encadre / 4) : 0);
  if (poids > 20) return " serre tres-serre";
  if (poids > 9) return " serre";
  return poids <= 6 ? " ample" : "";
};

// Discipline écrite sous le nom : « Renvois : 1 · Sanctions : 2 ».
const discipline = (l) => disciplineDe(l, tr).map(({ texte }) => echapper(texte)).join(" · ");

// En grand ce qui classe, en petit l'autre mesure (« 13,5 h » / « 3 j »).
const valeurHTML = (l, unite, langue) => {
  const { grand, petit } = mesureAbsence(l, unite, tr, langue);
  return `${echapper(grand)}${petit ? `<small>${echapper(petit)}</small>` : ""}`;
};

// Photo d'identité d'un élève ; ses initiales dessous, qui réapparaissent si
// la photo manque ou ne se charge pas (photosEnEchecScript).
const photoHTML = (l) => `<span class="ph"><span>${echapper(l.initiales || "")}</span>${l.photo
  ? `<img crossOrigin="anonymous" src="${echapper(l.photo)}" alt=""/>` : ""}</span>`;

const colonne = (lignes, unite, avecClasse, langue, avecPhotos) => `<div class="colonne">
  <div class="ligne entete"><span class="r">${tr("school.absenceBoard.print.rank")}</span>${avecPhotos ? "<span></span>" : ""}<span class="n">${tr(avecClasse ? "school.absenceBoard.print.studentClass" : "school.absenceBoard.print.student")}</span><span class="v">${tr(unite === "heures" ? "school.absenceBoard.print.hours" : "school.absenceBoard.print.days")}</span><span class="t">${tr("school.absenceBoard.print.lates")}</span></div>
  ${lignes.map((l) => `<div class="ligne">
    <span class="r">${l.rang}</span>${avecPhotos ? photoHTML(l) : ""}
    <span class="n">${echapper(l.nom)}${avecClasse ? `<span class="cl">${echapper(l.classe)}</span>` : ""}${discipline(l) ? `<span class="disc">${discipline(l)}</span>` : ""}</span>
    <span class="v">${valeurHTML(l, unite, langue)}</span>
    <span class="t">${l.retards || "–"}</span>
  </div>`).join("")}
</div>`;

// Une affiche. `classe` présente = affiche de cette classe ; absente =
// tableau de toute la section (`portee` = nom de la section).
// Encadré « Discipline » : élèves signalés (renvoi, sanction, avertissement…)
// qui ne sont pas au tableau des absents ; « + 3 autres » s'il en reste.
const encadreDiscipline = (lignes, total, avecClasse, avecPhotos) => (lignes.length ? `
      <div class="encadre">
        <div class="titre-d">${tr("school.absenceBoard.print.disciplineTitle")}</div>
        <div class="faits${lignes.length <= 3 ? " simple" : ""}">${lignes.map((l) => `<div class="fait">${avecPhotos ? photoHTML(l) : ""}<span><b>${echapper(l.nom)}</b>${avecClasse ? ` <span class="cl">(${echapper(l.classe)})</span>` : ""} — <i>${discipline(l)}</i></span></div>`).join("")}</div>
        ${total > lignes.length ? `<div class="reste">${tr("school.absenceBoard.disciplineBox.more", { count: total - lignes.length })}</div>` : ""}
      </div>` : "");

const affiche = ({ classe = "", unite = "jours", classement = [], concernes, effectif, discipline: signales = [], disciplineTotal }, schoolInfo, { periodeLabel, portee, annee }) => {
  const langue = printLang();
  const avecClasse = !classe;
  const avecPhotos = [...classement, ...signales].some(aUnePhoto);
  const ecole = identiteEcole(schoolInfo);
  // Deux colonnes équilibrées au-delà de dix lignes, de sept avec les photos
  // (la gauche prend l'impair).
  const moitie = classement.length > (avecPhotos ? 7 : 10) ? Math.ceil(classement.length / 2) : classement.length;
  const colonnes = [classement.slice(0, moitie), classement.slice(moitie)].filter((c) => c.length);
  const periode = [periodeLabel, annee && tr("school.absenceBoard.print.schoolYear", { year: annee })].filter(Boolean).map(echapper).join(" · ");
  const date = dateDuJour();
  const lieu = ecole.ville ? tr("school.absenceBoard.print.madeAt", { city: ecole.ville, date }) : tr("school.absenceBoard.print.postedOn", { date });
  return `
  <section class="affiche${densite(classement.length, avecClasse, classement.filter((l) => discipline(l)).length, signales.length, avecPhotos)}${avecPhotos ? " portraits" : ""}" style="--c1:${echapper(schoolInfo.couleur1 || "#0A1628")}">
    <div class="cadre"><div class="ajustable">
      <div class="tete">
        <div class="etat">
          <div class="rep">${ecole.pays}</div>
          <div class="dev">${ecole.devise}</div>
          <div>${ecole.ministere}</div>
          ${ecole.tutelle ? `<div>${ecole.tutelle}</div>` : ""}
        </div>
        <div class="logo">${ecole.logo ? `<img crossOrigin="anonymous" src="${echapper(ecole.logo)}" alt=""/>` : monogramme(schoolInfo.nom)}</div>
        <div class="ecole">
          <div class="nom">${ecole.nom}</div>
          <div class="coord">${[ecole.adresse, ecole.contact].filter(Boolean).join(" · ")}</div>
        </div>
      </div>
      <div class="titre">
        <h1>${tr("school.absenceBoard.print.title")}</h1>
        <div class="barre"></div>
        <div class="sous">${tr("school.absenceBoard.print.subtitle")}</div>
      </div>
      <div class="portee">
        ${classe || portee ? `<span>${echapper(classe || portee)}</span>` : ""}
        ${periode ? `<div class="per">${periode}</div>` : ""}
      </div>
      <div class="scene">${colonnes.length
    ? `<div class="liste">${colonnes.map((c) => colonne(c, unite, avecClasse, langue, avecPhotos)).join("")}</div>`
    : `<div class="liste"><div class="vide-abs">${tr("school.absenceBoard.print.noAbsence")}</div></div>`}</div>
      ${encadreDiscipline(signales, Number.isFinite(disciplineTotal) ? disciplineTotal : signales.length, avecClasse, avecPhotos)}
      <div class="regle">${tr("school.absenceBoard.print.rule")}</div>
      <div class="pied">
        <div>${Number.isFinite(effectif) ? tr("school.absenceBoard.print.count", { count: concernes ?? classement.length, total: effectif }) : ""}</div>
        <div class="devise">${tr("school.absenceBoard.print.motto")}</div>
        <div class="d">${lieu}<b>${tr("school.absenceBoard.print.direction")}</b></div>
      </div>
    </div></div>
  </section>`;
};

/**
 * Document complet, sans l'ouvrir (séparé pour être testé).
 * @param {Array<{ classe?: string, unite: "heures"|"jours", classement: Array<object>, concernes?: number, effectif?: number }>} affiches
 *   lignes du classement : { nom, classe, photo, initiales, rang, valeur,
 *   joursNJ, heures, retards, renvois, sanctions, avertissements, autres } —
 *   `nom` déjà écrit dans l'ordre de l'école ; `valeur` en minutes (heures)
 *   ou en journées ; `photo` = adresse de la photo d'identité (facultative).
 */
export function htmlTableauxAbsences(affiches = [], schoolInfo = {}, options = {}) {
  const { periodeLabel = "", portee = "", annee = "" } = options;
  const titre = affiches.length === 1 && affiches[0].classe
    ? `${tr("school.absenceBoard.print.title")} — ${affiches[0].classe}`
    : tr("school.absenceBoard.print.title");
  return `<!DOCTYPE html><html lang="${printLang()}" dir="${printDir()}"><head>
  <meta charset="utf-8"/>
  <title>${echapper(titre)} — ${echapper(schoolInfo.nom || "")}</title>
  <style>${css()}</style></head><body>
  ${affiches.map((a) => affiche(a, schoolInfo, { periodeLabel, portee, annee })).join("")}
  <script>${ajusterPagesScript(".affiche", 210)}</script>
  <script>${photosEnEchecScript(".ph img")}</script>
  <script>${PRINT_TRIGGER}</script>
  </body></html>`;
}

// Imprime les affiches d'un coup (une par page) ; une classe sans absent ni
// élève signalé n'a pas d'affiche. Renvoie false si rien n'est à imprimer ou si la fenêtre
// d'impression a été bloquée.
export function imprimerTableauxAbsences(affiches = [], schoolInfo = {}, options = {}) {
  const pleines = affiches.filter((a) => a.classement?.length || a.discipline?.length);
  if (!pleines.length) return false;
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(htmlTableauxAbsences(pleines, schoolInfo, options));
  w.document.close();
  return true;
}
