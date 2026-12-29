// ══════════════════════════════════════════════════════════════
//  Documents administratifs de la classe — impression A4
// ══════════════════════════════════════════════════════════════
// Onglet « Documents de classe » du bureau du chef de section (module École) et,
// au primaire et à la maternelle, du portail enseignant : liste nominative des
// élèves, tableau des âges, service de balayage. Calculs : src/documents-classe.js. Même en-tête officiel et mêmes
// titres de signataires que le registre d'appel.
//
// Ces feuilles s'affichent dans la classe : les coordonnées des parents n'y
// figurent que si l'enseignant le demande (liste à garder dans son dossier),
// et un élève dispensé de balayage n'y est jamais signalé.

import { compterSexes } from "../documents-classe.js";
import { libelleJour } from "../i18n/libelles.js";
import { nomAffiche } from "../ordre-eleves.js";
import {
  PRINT_TRIGGER, WATERMARK_CSS, edugestBrandHTML, enteteDoc, printDir, printLang, printResetFor, tr, watermarkHtml,
} from "./print-helpers.js";
import { chefDeSection, titreChefSection, titreTitulaire } from "./registre-appel.js";
import { cachetOuEspace } from "./signatures.js";

// Noms saisis à la main : ni balise injectée ni tableau cassé.
const echapper = (valeur) => String(valeur ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const texte = (cle, options) => echapper(tr(`teacher.classDocs.${cle}`, options));

const effectif = ({ total, garcons, filles }) => texte("printCount", { count: total, garcons, filles });

// Gabarit commun : en-tête de l'école, titre, classe, corps, signatures.
// `titulaire` : l'enseignant tient la classe, son titre s'accorde à sa
// `civilite` ; sinon il signe simplement « L'enseignant(e) ».
function feuille({ titre, corps, eleves = [], paysage = false, styles = "" }, {
  classe = "", annee = "", schoolInfo = {}, section = "", nomEns = "", titulaire = false, civilite = "",
}) {
  const c1 = schoolInfo.couleur1 || "#0A1628";
  const chef = chefDeSection(schoolInfo, section);
  const sous = [
    texte("printClass", { classe }),
    annee && texte("printYear", { year: annee }),
    effectif(compterSexes(eleves)),
  ].filter(Boolean).join(" · ");
  return `<!DOCTYPE html><html lang="${printLang()}" dir="${printDir()}"><head><meta charset="utf-8"/>
  <title>${titre} — ${echapper(classe)}</title>
  <style>${printResetFor(`size:A4 ${paysage ? "landscape" : "portrait"};margin:9mm 0`)}
  body{font-family:Arial,sans-serif;margin:0;padding:0 12mm;color:#111;font-size:12px}
  h2{color:${c1};text-align:center;margin:4px 0;font-size:20px;letter-spacing:.04em;text-transform:uppercase}
  .sous{text-align:center;font-size:13px;color:#334155;font-weight:700;margin-bottom:10px}
  table{width:100%;border-collapse:collapse}
  thead{display:table-header-group}
  th{background:${c1};color:#fff;font-size:11px;padding:6px 5px;text-align:start;border:1px solid ${c1}}
  td{border:1px solid #cbd5e1;padding:4px 5px;overflow-wrap:anywhere}
  tr{break-inside:avoid;page-break-inside:avoid}
  tbody tr:nth-child(even) td{background:#f8fafc}
  .c{text-align:center}
  .fin{break-inside:avoid;page-break-inside:avoid}
  .arrete{margin-top:10px;font-size:12.5px;font-weight:700}
  .note{margin-top:8px;font-size:10.5px;color:#475569;line-height:1.5}
  .pied{margin:16px 8mm 0;display:flex;justify-content:space-between;font-size:12px}
  .pied > span{text-align:center;min-width:55mm}
  .imprime{font-size:9px;color:#94a3b8;text-align:end;margin-top:4px}
  ${styles}
  ${WATERMARK_CSS}</style></head><body>
  ${watermarkHtml(schoolInfo)}
  ${enteteDoc(schoolInfo, schoolInfo.logo)}
  <h2>${titre}</h2>
  <div class="sous">${sous}</div>
  ${corps}
  <div class="fin">
  <div class="pied">
    <span><strong>${echapper(titulaire ? titreTitulaire(section, civilite) : tr("teacher.classDocs.signTeacher"))}</strong><br/>${echapper(nomEns)}</span>
    <span><strong>${echapper(titreChefSection(schoolInfo, section))}</strong>${chef.nom ? `<br/>${echapper(chef.nom)}` : ""}${cachetOuEspace(chef)}</span>
  </div>
  <div class="imprime">${texte("printedOn", { date: new Date().toLocaleDateString(printLang()) })}</div>
  ${edugestBrandHTML()}
  </div>
  <script>${PRINT_TRIGGER}</script>
  </body></html>`;
}

// ── Liste nominative ──────────────────────────────────────────
// Le matricule officiel (DGECS, champ `ien`) dès qu'un élève de la classe en a
// un — une case vide montre alors qui ne l'a pas encore —, sinon le code élève
// d'EduGest. `avecParents` : filiation, tuteur et contact, en paysage.
export function listeNominativeHTML({ eleves = [], avecParents = false, ...contexte }) {
  const officiel = eleves.some((e) => String(e.ien || "").trim());
  const colonnes = [
    { titre: "colNo", classe: "c", valeur: (e, i) => i + 1 },
    { titre: officiel ? "colMatricule" : "colCode", valeur: (e) => (officiel ? e.ien : e.matricule) },
    { titre: "colName", nom: true, valeur: (e) => nomAffiche(e, contexte.schoolInfo?.triEleves) },
    { titre: "colSex", classe: "c", valeur: (e) => e.sexe },
    { titre: "colBirthDate", valeur: (e) => e.dateNaissance },
    { titre: "colBirthPlace", valeur: (e) => e.lieuNaissance },
    ...(avecParents ? [
      { titre: "colParents", valeur: (e) => e.filiation },
      { titre: "colGuardian", valeur: (e) => e.tuteur },
      { titre: "colContact", valeur: (e) => e.contactTuteur },
    ] : [{ titre: "colRemarks", classe: "obs", valeur: () => "" }]),
  ];
  const lignes = eleves.map((e, i) => `<tr>${colonnes.map((c) => {
    const valeur = echapper(c.valeur(e, i));
    return `<td class="${c.classe || ""}">${c.nom ? `<strong>${valeur}</strong>` : valeur}</td>`;
  }).join("")}</tr>`).join("");
  const { total, garcons, filles } = compterSexes(eleves);
  return feuille({
    titre: texte("listTitle"), eleves, paysage: avecParents, styles: ".obs{width:26mm}",
    corps: `<table><thead><tr>${colonnes.map((c) => `<th class="${c.classe || ""}">${texte(c.titre)}</th>`).join("")}</tr></thead>
  <tbody>${lignes}</tbody></table>
  <div class="arrete">${texte("listStopped", { count: total, garcons, filles })}</div>`,
  }, contexte);
}

// ── Tableau des âges ──────────────────────────────────────────
// `ages` : résultat de tableauAges(). L'année de naissance accompagne l'âge :
// le tableau se relit même si une administration compte l'âge autrement.
export function tableauAgesHTML({ eleves = [], ages, ...contexte }) {
  const ligne = (tete, l, classe = "") => `<tr class="${classe}">${tete}<td>${l.garcons}</td><td>${l.filles}</td><td class="tot">${l.total}</td></tr>`;
  const corps = ages.lignes
    .map((l) => ligne(`<td class="age">${texte("ageYears", { count: l.age })}</td><td>${l.naissance}</td>`, l)).join("")
    + (ages.aVerifier.length ? ligne(`<td colspan="2">${texte("ageUnknown")}</td>`, ages.sansAge) : "")
    + ligne(`<td colspan="2">${texte("colTotal")}</td>`, ages.totaux, "total");
  const notes = [
    texte("ageRule", { year: ages.rentree }),
    ages.moyenne !== null && texte("ageAverage", { age: ages.moyenne.toLocaleString(printLang()) }),
    ages.totaux.sansSexe > 0 && texte("noSex", { count: ages.totaux.sansSexe }),
  ].filter(Boolean).join("<br/>");
  return feuille({
    titre: texte("agesTitle"), eleves,
    styles: `.ages{max-width:160mm;margin:0 auto;font-size:14px}.ages th,.ages td{text-align:center;padding:7px 6px}
  .ages .age,.ages .tot{font-weight:800}.ages .total td{font-weight:900;background:#e2e8f0!important}.note{text-align:center}`,
    corps: `<table class="ages"><thead><tr><th>${texte("colAge")}</th><th>${texte("colBirthYear")}</th><th>${texte("colBoys")}</th><th>${texte("colGirls")}</th><th>${texte("colTotal")}</th></tr></thead>
  <tbody>${corps}</tbody></table><div class="note">${notes}</div>`,
  }, contexte);
}

// ── Service de balayage ───────────────────────────────────────
// `service` : résultat de serviceBalayage(). Une colonne par jour de classe,
// un tableau par semaine quand la classe tourne sur plusieurs semaines.
export function serviceBalayageHTML({ eleves = [], service, ...contexte }) {
  const tri = contexte.schoolInfo?.triEleves;
  const plusieurs = service.semaines.length > 1;
  const rangsDe = (jours) => Math.max(0, ...jours.map((j) => j.eleves.length));
  // Classe nombreuse : lignes resserrées pour tenir sur une page. Une semaine
  // ne reste d'un bloc que si elle est courte : plus longue que la place
  // restante, elle laissait la première page vide.
  const serre = Math.max(0, ...service.semaines.map(({ jours }) => rangsDe(jours))) > 10;
  const corps = service.semaines.map(({ semaine, jours }) => {
    const rangs = rangsDe(jours);
    const lignes = Array.from({ length: rangs }, (_, i) => `<tr>${jours
      .map((j) => `<td>${j.eleves[i] ? `<small>${i + 1}.</small> ${echapper(nomAffiche(j.eleves[i], tri))}` : ""}</td>`).join("")}</tr>`).join("");
    return `<section class="semaine">${plusieurs ? `<h3>${texte("sweepWeek", { n: semaine })}</h3>` : ""}
  <table class="service"><thead><tr>${jours.map((j) => `<th>${echapper(libelleJour(j.jour))}</th>`).join("")}</tr></thead><tbody>${lignes}</tbody></table></section>`;
  }).join("");
  return feuille({
    titre: texte("sweepTitle"), eleves, paysage: true,
    styles: `.service{table-layout:fixed;font-size:13px}.service th{text-align:center;font-size:14px;text-transform:uppercase}
  .service td{height:18px;font-weight:700}${serre ? ".service{font-size:11px}.service td{height:14px;padding:2px 5px}" : ""}
  .service small{color:#64748b;font-weight:400}
  .semaine{margin-bottom:10px}${plusieurs && !serre ? ".semaine{break-inside:avoid;page-break-inside:avoid}" : ""}.semaine h3{margin:0 0 4px;font-size:14px}`,
    corps,
  }, contexte);
}

// Ouvre le document dans une nouvelle fenêtre ; false si le navigateur l'a bloquée.
export function imprimerDocumentClasse(html) {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(html);
  w.document.close();
  return true;
}
