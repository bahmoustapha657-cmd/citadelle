// ══════════════════════════════════════════════════════════════
//  Bulletin de la maternelle notée par appréciations
// ══════════════════════════════════════════════════════════════
// Une page par enfant : chaque domaine d'apprentissage est Acquis, En cours
// d'acquisition ou À renforcer (notation-prescolaire.js). Ni note, ni
// moyenne, ni coefficient, ni rang : l'enfant n'est comparé à personne.
// Même habillage que le modèle Classique (ses styles, ses couleurs), quel
// que soit le modèle choisi pour les bulletins chiffrés.
import { getAnnee } from "../../constants.js";
import { libelleNiveau, libelleNiveauCourt } from "../../i18n/libelles.js";
import { getOfficialLegalFooterHTML, legalProfileVide, mapNiveauToCycle } from "../../legal-utils.js";
import { NIVEAUX_ACQUISITION, bilanEleve, niveauMatiere } from "../../notation-prescolaire.js";
import { edugestBrandHTML, enteteDoc, tr } from "../print-helpers.js";
import { mentionNonSigne } from "../qr.js";
import { blocsSignatures, imagesHTML, imagesSignataire } from "../signatures.js";
import { PERIODE_ANNEE } from "./annual-notes.js";
import { getInitiales, getNumeroBulletin } from "./bulletin-format.js";
import { echapper } from "./bulletin-pro-commun.js";

const pastille = (niveau, texte) =>
  `<span style="display:inline-block;min-width:22px;text-align:center;padding:2px 7px;border-radius:99px;background:${niveau.fond};color:${niveau.couleur};border:1px solid ${niveau.bordure};font-weight:800">${echapper(texte)}</span>`;

// Bulletin d'une période : une colonne par niveau, cochée.
function tableauPeriode({ c1, lignes }) {
  const corps = lignes.map(({ nom, niveau }) => `<tr>
      <td style="font-weight:700">${echapper(nom)}</td>
      ${niveau
        ? NIVEAUX_ACQUISITION.map((n) => (n.id === niveau.id
          ? `<td style="text-align:center;background:${n.fond};color:${n.couleur};font-size:15px;font-weight:900">✓</td>`
          : "<td></td>")).join("")
        : `<td colspan="${NIVEAUX_ACQUISITION.length}" style="text-align:center;color:#6b7280;font-style:italic">${tr("preschoolGrading.notEvaluated")}</td>`}
    </tr>`).join("");
  return `<table>
    <thead><tr>
      <th style="background:${c1}">${tr("preschoolGrading.bulletin.subject")}</th>
      ${NIVEAUX_ACQUISITION.map((n) => `<th style="background:${c1};text-align:center;width:19%">${echapper(libelleNiveau(n))}</th>`).join("")}
    </tr></thead>
    <tbody>${corps}</tbody>
  </table>`;
}

// Bilan de l'année : le niveau de chaque période, puis celui de l'année.
function tableauAnnee({ c1, lignes, periodes }) {
  const corps = lignes.map(({ nom, niveau, parPeriode }) => `<tr>
      <td style="font-weight:700">${echapper(nom)}</td>
      ${parPeriode.map((n) => `<td style="text-align:center">${n ? pastille(n, libelleNiveauCourt(n)) : "—"}</td>`).join("")}
      <td style="text-align:center">${niveau ? pastille(niveau, libelleNiveau(niveau)) : tr("preschoolGrading.notEvaluated")}</td>
    </tr>`).join("");
  return `<table>
    <thead><tr>
      <th style="background:${c1}">${tr("preschoolGrading.bulletin.subject")}</th>
      ${periodes.map((p) => `<th style="background:${c1};text-align:center;padding:7px 4px">${echapper(p)}</th>`).join("")}
      <th style="background:${c1};text-align:center;width:26%">${tr("reports.annual")}</th>
    </tr></thead>
    <tbody>${corps}</tbody>
  </table>`;
}

// `notes` : notes réelles (jamais les notes annuelles synthétiques) ;
// `matieres` : celles évaluées dans la classe sur la période ou l'année.
export function buildBulletinAppreciationsHTML({
  eleve, notes, matieres, periode, periodes = [], niveau = "prescolaire", maxNote = 10,
  schoolInfo = {}, appreciation = "", qr = "",
}) {
  const c1 = schoolInfo.couleur1 || "#0A1628";
  const c2 = schoolInfo.couleur2 || "#00C48C";
  const annee = getAnnee();
  const estAnnuel = periode === PERIODE_ANNEE;
  const options = { periode: estAnnuel ? null : periode, maxNote, section: niveau };
  const lignes = matieres.map(({ nom }) => ({
    nom,
    niveau: niveauMatiere(notes, eleve, nom, options),
    parPeriode: estAnnuel ? periodes.map((p) => niveauMatiere(notes, eleve, nom, { ...options, periode: p })) : [],
  }));
  const bilan = bilanEleve(notes, eleve, matieres, options);
  const titre = tr(estAnnuel ? "preschoolGrading.bulletin.annualTitle" : "preschoolGrading.bulletin.title");
  const sousTitre = `${estAnnuel ? tr("reports.annual") : echapper(periode)} — ${tr("reports.schoolYear")} ${annee}`;
  const legende = NIVEAUX_ACQUISITION.map((n) =>
    `<span style="white-space:nowrap">${pastille(n, estAnnuel ? `${libelleNiveauCourt(n)} · ${libelleNiveau(n)}` : libelleNiveau(n))} ${tr(`preschoolGrading.legend.${n.id}`)}</span>`).join("");

  return `
  <div class="page">
    ${enteteDoc(schoolInfo, schoolInfo.logo)}

    <div style="background:${c1};color:#fff;padding:9px 16px;border-radius:8px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center">
      <div>
        <div style="font-size:14px;font-weight:800">${titre}</div>
        <div style="font-size:11px;opacity:0.9">${sousTitre}</div>
      </div>
      <div style="display:flex;align-items:center;gap:10px;flex-shrink:0">
        <div style="font-size:9.5px;opacity:0.85;font-family:monospace;text-align:end">${tr("reports.bulletinNumber")} ${echapper(getNumeroBulletin(eleve, periode, schoolInfo, annee))}${mentionNonSigne(qr)}</div>
        ${qr ? `<div style="background:#fff;padding:3px;border-radius:5px;line-height:0;flex-shrink:0">${qr}</div>` : ""}
      </div>
    </div>

    <div style="display:grid;grid-template-columns:1.55fr 1fr;gap:12px;margin-bottom:12px">
      <div style="border:1px solid #e5e7eb;border-radius:8px;padding:10px 12px;display:flex;gap:12px;align-items:center">
        ${eleve.photo
          ? `<img crossOrigin="anonymous" src="${echapper(eleve.photo)}" alt="" style="width:64px;height:64px;border-radius:8px;object-fit:cover;border:2px solid ${c1};flex-shrink:0"/>`
          : `<div style="width:64px;height:64px;border-radius:8px;background:${c1};color:#fff;font-weight:900;font-size:22px;display:flex;align-items:center;justify-content:center;flex-shrink:0">${echapper(getInitiales(eleve))}</div>`}
        <div style="flex:1;font-size:11px;line-height:1.6;min-width:0">
          <div style="font-size:15px;font-weight:800;color:${c1};margin-bottom:2px">${echapper(`${eleve.nom || ""} ${eleve.prenom || ""}`.trim())}</div>
          <div><strong>${tr("reports.class")} :</strong> ${echapper(eleve.classe) || "—"} &nbsp;·&nbsp; <strong>${tr("school.bulletins.matricule")} :</strong> ${echapper(eleve.matricule || eleve.ien) || "—"}</div>
          <div><strong>${tr("reports.dateOfBirth")} :</strong> ${echapper(eleve.dateNaissance) || "—"}${eleve.lieuNaissance ? ` — ${echapper(eleve.lieuNaissance)}` : ""}</div>
          ${eleve.filiation ? `<div><strong>${tr("reports.filiation")} :</strong> ${echapper(eleve.filiation)}</div>` : ""}
        </div>
      </div>

      <div style="border:1px solid #e5e7eb;border-radius:8px;padding:10px 12px">
        <div style="font-size:11px;font-weight:800;color:${c1};margin-bottom:6px">${tr("preschoolGrading.bulletin.summaryTitle")}</div>
        ${NIVEAUX_ACQUISITION.map((n) => `<div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;padding:2px 0"><span>${echapper(libelleNiveau(n))}</span>${pastille(n, bilan[n.id])}</div>`).join("")}
      </div>
    </div>

    ${estAnnuel ? tableauAnnee({ c1, lignes, periodes }) : tableauPeriode({ c1, lignes })}

    <div style="margin-top:10px;font-size:9.5px;color:#374151">
      <strong style="color:${c1}">${tr("preschoolGrading.bulletin.legendTitle")}</strong>
      <div style="display:flex;flex-wrap:wrap;gap:5px 16px;margin-top:4px">${legende}</div>
    </div>

    <div style="margin-top:12px;border:1px dashed #94a3b8;border-radius:6px;padding:9px 12px;min-height:62px">
      <div style="font-size:11px;font-weight:800;color:${c1};margin-bottom:3px">${tr("preschoolGrading.bulletin.teacherComment")}</div>
      <div style="font-size:12px;color:#374151;line-height:1.5">${echapper(appreciation)}</div>
    </div>

    <div class="sigs">
      <div class="sig">${tr("reports.classTeacher")}<br/><br/><br/>${tr("reports.signature")}</div>
      ${blocsSignatures(schoolInfo, "bulletin", (identite, s) => `<div class="sig">${identite}${
        imagesSignataire(s).length ? imagesHTML(imagesSignataire(s), { hauteur: "16mm", lignes: 2 })
        : s.role === "principal" && schoolInfo.signatureUrl ? `<img crossOrigin="anonymous" src="${schoolInfo.signatureUrl}" alt="" style="display:block;height:34px;object-fit:contain;margin:4px auto 2px"/>` : "<br/><br/><br/>"}${tr("reports.signature")}</div>`,
        { section: niveau })}
    </div>

    ${schoolInfo.devise ? `<div class="devise" style="color:${c2}">${echapper(schoolInfo.devise)}</div>` : ""}

    ${getOfficialLegalFooterHTML(schoolInfo.legal || legalProfileVide, mapNiveauToCycle(niveau))}
    ${edugestBrandHTML(schoolInfo)}
  </div>`;
}
