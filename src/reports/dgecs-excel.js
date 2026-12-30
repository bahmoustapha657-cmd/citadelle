// ══════════════════════════════════════════════════════════════
//  Fiche de notes DGECS en fichier Excel
// ══════════════════════════════════════════════════════════════
// Le format proposé à la DGECS (fiche technique du 2026-12-30) : un fichier
// par classe, une ligne par élève, reconnu par son matricule. Trois feuilles :
//  - « Notes » : le tableau seul, titres en première ligne, pour qu'une
//    machine puisse le lire (Matricule | Prénom et nom | matières | Moyenne) ;
//  - « Informations » : école, année, classe, période, barème, coefficients ;
//  - « À vérifier » : ce qui manque, seulement s'il manque quelque chose.
//
// Aucun chiffre faux dans « Notes » : une note manquante reste VIDE, jamais 0.
// Une moyenne annuelle à laquelle il manque une période (comptée 0 au
// bulletin, marquée « * » à l'écran et à l'impression) reste vide aussi : un
// tableur n'a pas d'astérisque. La moyenne générale est celle du bulletin ;
// elle reste vide tant qu'il manque une note à l'élève.
//
// Titres toujours en français, quelle que soit la langue de l'écran : le
// fichier est lu par la plateforme guinéenne, pas par l'utilisateur.
import { PERIODE_ANNEE } from "../dgecs.js";
import { getGeneralAverage } from "../note-utils.js";
import { indexerNotesParEleve, notesDeLEleve } from "../note-index.js";
import { today } from "../constants.js";
import { buildBulletinNotesAnnuelles } from "./bulletins/annual-notes.js";
import { matieresCompteesClasse } from "./bulletins/bulletin-helpers.js";
import { loadXLSX } from "./print-helpers.js";
import { telechargerExcel } from "./excel.js";

const ANNEE_ENTIERE = "Année entière"; // i18n-ignore
const TOUTE_LA_CLASSE = "Toute la classe"; // i18n-ignore

// Moyenne générale de chaque élève de la fiche, comme au bulletin : les
// matières que personne n'a notées dans la classe ne comptent pas. Absente
// (jamais 0) pour un élève à qui il manque une note ou une période.
function moyennesGenerales({ fiche, eleves, notes, matieres, periodes }) {
  // La règle se juge sur toute la classe, élèves partis compris.
  const classe = eleves.filter((e) => e.classe === fiche.classe);
  const source = fiche.periode === PERIODE_ANNEE
    ? buildBulletinNotesAnnuelles({ eleves: classe, notes, matsFor: () => matieres, periodes })
    : notes;
  const comptees = matieresCompteesClasse(matieres, source, classe, fiche.periode);
  const noms = new Set(comptees.map((m) => m.nom));
  const parEleve = indexerNotesParEleve(source, fiche.periode);
  const moyennes = new Map();
  for (const l of fiche.lignes) {
    const complete = noms.size > 0 && l.cellules.every((c, i) =>
      !noms.has(fiche.matieres[i].nom) || (c.valeur !== null && !c.incomplete));
    if (!complete) continue;
    const moyenne = getGeneralAverage(notesDeLEleve(parEleve, l.eleve._id), comptees, fiche.classe);
    // Deux décimales arrondies comme à l'écran des bulletins.
    if (moyenne !== null && moyenne !== undefined) moyennes.set(l.eleve._id, Number(moyenne.toFixed(2)));
  }
  return moyennes;
}

// Ce qui reste à corriger, une ligne par problème. Une matière que personne
// n'a notée, ou une période encore vide, se dit une fois pour toute la classe.
function lignesAVerifier(fiche) {
  const lignes = [];
  const ajouter = (l, matiere, probleme) => lignes.push([l ? l.matricule : "", l ? l.nom : TOUTE_LA_CLASSE, matiere, probleme]);
  if (fiche.periodesVides.length) ajouter(null, "", `Aucune note en ${fiche.periodesVides.join(", ")} : l'année n'est pas complète`); // i18n-ignore
  const sansNote = new Set(fiche.matieres.filter((_, i) => fiche.lignes.every((l) => l.cellules[i].valeur === null)).map((m) => m.nom));
  for (const m of fiche.matieres) if (sansNote.has(m.nom)) ajouter(null, m.titre, "Aucune note dans la classe"); // i18n-ignore
  for (const l of fiche.lignes) {
    if (!l.matricule) ajouter(l, "", "Matricule manquant"); // i18n-ignore
    else if (fiche.doublons.includes(l.matricule)) ajouter(l, "", "Matricule en double"); // i18n-ignore
    l.cellules.forEach((c, i) => {
      const m = fiche.matieres[i];
      if (c.valeur === null) {
        if (!sansNote.has(m.nom)) ajouter(l, m.titre, "Note manquante"); // i18n-ignore
      } else if (c.incomplete && !fiche.periodesVides.length) {
        ajouter(l, m.titre, "Moyenne annuelle incomplète : il manque une période"); // i18n-ignore
      }
    });
  }
  return lignes;
}

// « 7ème Année A » → « 7eme_Annee_A » : aucun caractère à risque dans le nom
// du fichier (accents, « / »).
const segment = (texte) => String(texte || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^A-Za-z0-9-]+/g, "_").replace(/^_+|_+$/g, "");

// Le contenu du fichier, sans tableur (testé). `fiche` : ficheNotesDgecs avec
// les mêmes élèves, notes, matières et périodes. `vide` : aucune note à
// donner, le fichier ne servirait à rien.
export function buildFicheNotesDgecsExcel(fiche, { eleves = [], notes = [], matieres = [], periodes = [], schoolInfo = {}, annee = "", maxNote = 20 } = {}) {
  const moyennes = moyennesGenerales({ fiche, eleves, notes, matieres, periodes });
  const valeur = (c) => (c.valeur === null || c.incomplete ? "" : Number(c.texte));
  const lignes = fiche.lignes.map((l) => [l.matricule, l.nom, ...l.cellules.map(valeur), moyennes.get(l.eleve._id) ?? ""]);
  const aVerifier = lignesAVerifier(fiche);
  const periode = fiche.periode === PERIODE_ANNEE ? ANNEE_ENTIERE : fiche.periode;

  const feuilles = [
    {
      nom: "Notes",
      lignes: [["Matricule", "Prénom et nom", ...fiche.matieres.map((m) => m.titre), "Moyenne"], ...lignes], // i18n-ignore
      largeurs: [14, 32, ...fiche.matieres.map((m) => Math.max(10, Math.min(24, m.titre.length + 2))), 10],
    },
    {
      nom: "Informations",
      lignes: [
        ["École", schoolInfo.nom || ""], // i18n-ignore
        ["Année scolaire", annee], // i18n-ignore
        ["Classe", fiche.classe], // i18n-ignore
        ["Période", periode], // i18n-ignore
        ["Notes sur", maxNote], // i18n-ignore
        ["Élèves", fiche.lignes.length], // i18n-ignore
        ["Points à vérifier", aVerifier.length], // i18n-ignore
        ["Fichier préparé avec EduGest le", today()], // i18n-ignore
        [],
        ["Matière", "Coefficient"], // i18n-ignore
        ...fiche.matieres.map((m) => [m.titre, m.coefficient]),
      ],
      largeurs: [32, 32],
    },
  ];
  if (aVerifier.length) {
    feuilles.push({
      nom: "À vérifier", // i18n-ignore
      lignes: [["Matricule", "Prénom et nom", "Matière", "À vérifier"], ...aVerifier], // i18n-ignore
      largeurs: [14, 32, 24, 52],
    });
  }
  return {
    nomFichier: `${["Notes_DGECS", segment(fiche.classe), segment(periode), segment(annee)].filter(Boolean).join("_")}.xlsx`,
    vide: !fiche.lignes.some((l) => l.cellules.some((c) => valeur(c) !== "")),
    aVerifier: aVerifier.length,
    feuilles,
  };
}

// Télécharge le fichier. Renvoie son contenu ; `vide` : rien n'a été
// téléchargé, l'écran dit quoi faire.
export async function exporterFicheNotesDgecs(fiche, options) {
  const contenu = buildFicheNotesDgecsExcel(fiche, options);
  if (contenu.vide) return contenu;
  const XLSX = await loadXLSX();
  const classeur = XLSX.utils.book_new();
  for (const { nom, lignes, largeurs } of contenu.feuilles) {
    // Case sans valeur : aucune cellule écrite, plutôt qu'un texte vide.
    const feuille = XLSX.utils.aoa_to_sheet(lignes.map((l) => l.map((v) => (v === "" ? null : v))));
    feuille["!cols"] = largeurs.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(classeur, feuille, nom);
  }
  await telechargerExcel(classeur, contenu.nomFichier);
  return contenu;
}
