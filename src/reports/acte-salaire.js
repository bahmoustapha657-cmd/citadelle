// ══════════════════════════════════════════════════════════════
//  Acte de paiement de salaire
// ══════════════════════════════════════════════════════════════
// La pièce que signe l'agent qui reçoit son salaire, sur le modèle de la fiche
// de bon : deux exemplaires sur une feuille A4 — l'un reste à l'école, l'autre
// part avec l'agent —, avec le détail du calcul (heures ou forfait, bons un par
// un, absences retenues, révision), le net en chiffres et en lettres, et les
// signatures de la matrice « Qui signe quoi ».
//
// Le document reprend la fiche de paie telle quelle (preparerPaiement) : il se
// lit avant de compter l'argent, et se réimprime à l'identique une fois payé.

import { fmtN, getMonnaie } from "../constants.js";
import { complementsDe, numeroActeSalaire, premierVersement } from "../salary-utils.js";
import { PRINT_TRIGGER, edugestBrandHTML, printResetFor } from "./print-helpers.js";
import { blocsSignatures, cachetOuEspace } from "./signatures.js";
import { montantEnLettres } from "./montant-lettres.js";
import { RECU_AJUSTEMENT } from "./recus/recus-styles.js";
import { dateFr, echapper, imprimerHTML } from "./pieces-depenses.js";

const heures = (n) => `${String(Math.round(n * 10) / 10).replace(".", ",")} h`;

const fonctionDe = ({ fiche }) => {
  if (fiche.section === "Personnel") return [fiche.poste || "Personnel", fiche.categorie].filter(Boolean).join(" — ");
  if (fiche.section === "Primaire") return ["Enseignant(e)", fiche.niveau || "Primaire"].join(" — ");
  return ["Enseignant(e)", fiche.matiere, fiche.niveau, "Secondaire"].filter(Boolean).join(" — ");
};

// Une ligne du calcul. `montant` signé : « − » pour une retenue, « + » pour un ajout.
const ligne = (libelle, detail, montant = "", classe = "") =>
  `<tr${classe ? ` class="${classe}"` : ""}><td>${libelle}</td><td>${detail || ""}</td><td class="m">${montant}</td></tr>`;
const signe = (n) => `${n < 0 ? "−" : "+"} ${fmtN(Math.abs(n))}`;

// D'où vient le brut : heures × prime au secondaire, forfait ailleurs.
const lignesBrut = ({ fiche, forfait, heures: h, brut }) => {
  if (forfait) return ligne("Salaire de base", "Forfait du mois", fmtN(brut));
  const prime = Number(fiche.primeHoraire) || 0;
  // Le produit ne tombe juste que si toutes les heures ont la même prime :
  // sinon on n'imprime pas une multiplication fausse.
  const calcul = !fiche.primesVariables && Math.round(h.faites * prime) === Math.round(brut)
    ? `${heures(h.faites)} × ${fmtN(prime)}`
    : `${heures(h.faites)}, prime différente selon la classe`;
  const detailHeures = [
    `Prévues : ${heures(h.prevues)}`,
    h.cinquieme ? `5<sup>e</sup> semaine : + ${heures(h.cinquieme)}` : "",
    `Non faites : ${h.nonFaites ? `− ${heures(h.nonFaites)}` : heures(0)}`,
    `<strong>Faites : ${heures(h.faites)}</strong>`,
  ].filter(Boolean).join(" · ");
  return ligne("Heures du mois", detailHeures) + ligne("Salaire brut", calcul, fmtN(brut));
};

const lignesPart = (part, plusieurs) => {
  const { fiche, bons, retenue, revision, revisionEdt, revisionManuelle, net } = part;
  const detailRevision = revisionEdt
    ? [`Créneaux de révision : ${fmtN(revisionEdt)}`, revisionManuelle ? `ajustement : ${signe(revisionManuelle)}` : ""].filter(Boolean).join(" · ")
    : "";
  return [
    plusieurs ? `<tr class="fonction"><td colspan="3">${echapper(fonctionDe(part))}</td></tr>` : "",
    lignesBrut(part),
    ...bons.map((b) => ligne(
      b.date ? `Bon du ${dateFr(b.date)}` : "Bon",
      echapper(b.motif), signe(-b.montant), "moins",
    )),
    retenue ? ligne("Absences retenues", echapper(fiche.detailAbsences), signe(-retenue), "moins") : "",
    revision ? ligne("Révision", detailRevision, signe(revision), revision < 0 ? "moins" : "plus") : "",
    plusieurs ? ligne("Net de cette fonction", "", fmtN(net), "sous-total") : "",
  ].join("");
};

// Gabarit commun à l'acte et au complément : en-tête, bénéficiaire, tableau du
// calcul (`lignes`), reçu signé (`objet` : à quel titre) et signatures.
const exemplaire = ({ salaire, titre, fonction, lignes, observation = "", objet, montantRemis, date, schoolInfo, annee, monnaie, mention }) => {
  const nom = echapper(salaire.nom) || "………………………………";
  const mois = echapper(salaire.mois) || "………………";
  const somme = `${fmtN(montantRemis)} ${echapper(monnaie)}`;
  const filigrane = schoolInfo.logo
    ? `<div class="filigrane" aria-hidden="true"><img crossOrigin="anonymous" src="${schoolInfo.logo}" alt=""/></div>`
    : "";
  return `<section class="recu acte">
    ${filigrane}
    <div class="recu-corps">
      <div class="tete">
        ${schoolInfo.logo ? `<img crossOrigin="anonymous" src="${schoolInfo.logo}" alt=""/>` : ""}
        <div class="ecole">
          <strong>${echapper(schoolInfo.nom || "")}</strong>
          <span>${[schoolInfo.ville, annee ? `Année scolaire ${annee}` : ""].filter(Boolean).map(echapper).join(" · ")}</span>
        </div>
        <div class="mention">${mention}</div>
      </div>
      <div class="titre">${titre}</div>
      <table class="infos">
        <tr><th>Bénéficiaire</th><td><strong>${nom}</strong></td><th>Salaire du mois</th><td><strong>${mois}</strong></td></tr>
        <tr><th>Fonction</th><td>${echapper(fonction)}</td><th>Payé le</th><td>${dateFr(date)}</td></tr>
      </table>
      <table class="calcul">
        <thead><tr><th>Désignation</th><th>Détail</th><th class="m">Montant (${echapper(monnaie)})</th></tr></thead>
        <tbody>
          ${lignes}
        </tbody>
      </table>
      ${observation ? `<p class="motif"><strong>Observation :</strong> ${echapper(observation)}</p>` : ""}
      <p class="texte">Je soussigné(e) <strong>${nom}</strong> reconnais avoir vérifié le détail ci-dessus et reçu la somme de
        <strong>${montantEnLettres(montantRemis, monnaie)}</strong> (<span class="somme">${somme}</span>) ${objet} du mois de <strong>${mois}</strong>.</p>
      <p class="lieu">Fait à ${echapper(schoolInfo.ville || "……………………")}, le ${dateFr(date)}</p>
      <div class="signatures">
        <div class="sig">Le Bénéficiaire<br/><span style="font-weight:400">« Lu et approuvé »</span><br/><br/><br/></div>
        ${blocsSignatures(schoolInfo, "acteSalaire", (identite, s) => `<div class="sig">${identite}${cachetOuEspace(s)}</div>`)}
      </div>
    </div>
  </section>`;
};

const net = (libelle, montant) => `<tr class="net"><td colspan="2">${libelle}</td><td class="m">${fmtN(montant)}</td></tr>`;
const ecartLigne = (ecart) => ligne(ecart < 0 ? "Reste dû à l'agent" : "Remis en plus du net", "", fmtN(Math.abs(ecart)), "ecart");

const lignesActe = ({ salaire, montantRemis, motif }) => {
  const ecart = montantRemis - salaire.attendu;
  return [
    ...salaire.parts.map((p) => lignesPart(p, salaire.parts.length > 1)),
    net("NET À PAYER", salaire.net),
    ecart ? ligne("Montant remis", echapper(motif), fmtN(montantRemis), "remis") + ecartLigne(ecart) : "",
  ].join("");
};

// Le corps garde la largeur de l'A4 à l'écran aussi : RECU_AJUSTEMENT mesure
// dans la fenêtre, avant la mise en page (cf. recus-styles). Un acte très chargé
// (deux fonctions, beaucoup de bons) est réduit au lieu d'être coupé.
const styles = (c1) => `
  ${printResetFor("size:A4 portrait;margin:0")}
  *{box-sizing:border-box}
  body{font-family:Inter,Arial,sans-serif;margin:0;padding:6mm 10mm 4mm;background:#fff;color:#1f2937;
       width:210mm;height:296mm;display:flex;flex-direction:column}
  @media print{body{height:296mm}}
  .recu{flex:1 1 0;min-height:0;overflow:hidden;position:relative;padding:1mm 0 2mm}
  .recu-corps{position:relative;z-index:1;display:flex;flex-direction:column;height:100%}
  .filigrane{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:2}
  .filigrane img{height:70%;max-width:60%;object-fit:contain;opacity:.06;transform:rotate(-20deg)}
  .tete{display:flex;align-items:center;gap:10px;border-bottom:2px solid ${c1};padding-bottom:5px}
  .tete img{width:42px;height:42px;object-fit:contain}
  .ecole{flex:1;display:flex;flex-direction:column;line-height:1.4}
  .ecole strong{font-size:13px;color:${c1}}
  .ecole span{font-size:9.5px;color:#64748b}
  .mention{font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:${c1};border:1px solid ${c1};border-radius:4px;padding:3px 7px}
  .titre{text-align:center;font-size:14.5px;font-weight:900;letter-spacing:.06em;color:${c1};margin:7px 0 6px}
  table{width:100%;border-collapse:collapse}
  .infos{margin-bottom:6px}
  .infos th{width:15%;background:${c1}10;color:${c1};text-align:start;font-size:9.5px;padding:4px 7px;border:1px solid #d7dde5}
  .infos td{font-size:10.5px;padding:4px 7px;border:1px solid #d7dde5}
  .calcul th{background:${c1};color:#fff;font-size:9px;padding:4px 7px;text-align:start;letter-spacing:.03em}
  .calcul td{font-size:10px;padding:3.5px 7px;border:1px solid #e2e8f0;vertical-align:top}
  .calcul td:first-child{width:27%;font-weight:700}
  .calcul sup{font-size:70%;line-height:0}
  .calcul .m{width:21%;text-align:end;white-space:nowrap;font-variant-numeric:tabular-nums}
  .calcul td.m{font-weight:700}
  .calcul .moins td.m{color:#b91c1c}
  .calcul .plus td.m{color:#b45309}
  .calcul .fonction td{background:${c1}12;color:${c1};font-weight:800}
  .calcul .sous-total td{background:#f8fafc;font-weight:800}
  .calcul .net td{background:#dcfce7;color:#14532d;font-weight:900;font-size:13px;padding:6px 7px;border-color:#86efac}
  .calcul .ecart td{background:#fef3c7;color:#92400e;font-weight:800}
  .motif{font-size:10px;margin:5px 0 0}
  .texte{font-family:Georgia,"Times New Roman",serif;font-size:11px;line-height:1.5;margin:7px 0 0}
  .somme{font-family:Inter,Arial,sans-serif;font-size:95%;font-weight:700;white-space:nowrap}
  .lieu{text-align:end;font-size:10.5px;margin:4px 0 0}
  .signatures{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:18px;margin-top:auto;padding-top:8px}
  /* Place pour signer, gardée même quand l'acte est réduit. */
  .sig{min-height:23mm;border-top:1.5px solid #1f2937;padding-top:5px;text-align:center;font-size:10px;color:#475569;font-weight:600}
  .coupe{border:0;border-top:1.5px dashed #94a3b8;margin:3mm 0;position:relative;width:100%}
  .coupe::after{content:"✂";position:absolute;left:-2px;top:-10px;font-size:13px;color:#94a3b8;background:#fff}
  .marque{flex:none}`;

// Feuille A4 : les deux exemplaires, la ligne de coupe et la marque.
const feuilleA4 = ({ titre, entete, schoolInfo, ...commun }) => `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"/>
  <title>${echapper(titre)}</title>
  <style>${styles(schoolInfo.couleur1 || "#0A1628")}</style></head><body>
    ${exemplaire({ ...commun, schoolInfo, titre: entete, mention: "Exemplaire de l'école" })}
    <hr class="coupe"/>
    ${exemplaire({ ...commun, schoolInfo, titre: entete, mention: "Exemplaire du bénéficiaire" })}
    <div class="marque">${edugestBrandHTML(schoolInfo)}</div>
    <script>${RECU_AJUSTEMENT}${PRINT_TRIGGER}</script>
  </body></html>`;

// `salaire` : preparerPaiement(fiches, bons). Avant l'enregistrement, le montant,
// la date et le motif viennent de la fenêtre « Payer » ; une fois payé, du
// paiement figé sur la fiche.
export function acteSalaireHTML({ salaire, montantRemis, date, motif = "", schoolInfo = {}, annee = "" }) {
  const p = salaire.paiement;
  // Payé en plusieurs fois : cet acte-ci reste celui du premier versement.
  const remis = Number(p ? premierVersement(p) : montantRemis ?? salaire.attendu) || 0;
  const raison = (p ? p.motif : motif) || "";
  return feuilleA4({
    titre: `Salaire ${salaire.mois} — ${salaire.nom}`,
    entete: `ACTE DE PAIEMENT DE SALAIRE N° ${numeroActeSalaire(salaire)}`,
    salaire, schoolInfo, annee, monnaie: schoolInfo.monnaie || getMonnaie(),
    montantRemis: remis,
    date: p ? p.date : date,
    lignes: lignesActe({ salaire, montantRemis: remis, motif: raison }),
    fonction: salaire.parts.length > 1 ? `${salaire.parts.length} fonctions (détail ci-dessous)` : fonctionDe(salaire.parts[0]),
    observation: remis === salaire.attendu ? raison : "",
    objet: "au titre de mon salaire",
  });
}

// Acte du complément d'un salaire payé en partie. `complement` : { montant,
// date }, déjà enregistré (`rang` 1, 2…) ou en cours de saisie (rang suivant).
export function acteComplementHTML({ salaire, complement, rang, schoolInfo = {}, annee = "" }) {
  const numero = numeroActeSalaire(salaire);
  const p = salaire.paiement;
  const avant = [{ date: p.date, montant: premierVersement(p) }, ...complementsDe(p).slice(0, rang - 1)];
  const montant = Number(complement.montant) || 0;
  const reste = salaire.attendu - avant.reduce((s, v) => s + Number(v.montant), 0) - montant;
  return feuilleA4({
    titre: `Complément de salaire ${salaire.mois} — ${salaire.nom}`,
    entete: `COMPLÉMENT DE SALAIRE N° ${numero} / C${rang}`,
    salaire, schoolInfo, annee, monnaie: schoolInfo.monnaie || getMonnaie(),
    montantRemis: montant,
    date: complement.date,
    lignes: [
      ligne("Net à payer du mois", `Acte de paiement N° ${numero}`, fmtN(salaire.attendu)),
      ...avant.map((v) => ligne("Déjà remis", `Le ${dateFr(v.date)}`, signe(-Number(v.montant)), "moins")),
      net("COMPLÉMENT REMIS", montant),
      reste > 0 ? ecartLigne(-reste) : ligne("Situation", "Salaire du mois soldé", "", "sous-total"),
    ].join(""),
    fonction: salaire.parts.map(fonctionDe).join(" · "),
    objet: "en complément de mon salaire",
  });
}

// À appeler dans le geste de l'utilisateur. Rendent false si la fenêtre est bloquée.
export const imprimerActeSalaire = (options) => imprimerHTML(acteSalaireHTML(options));
export const imprimerActeComplement = (options) => imprimerHTML(acteComplementHTML(options));
