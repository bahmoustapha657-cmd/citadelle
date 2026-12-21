import { useState } from "react";
import { genererAppreciation } from "../../../backend/ia";
import { getGeneralAverage, getSubjectAverage } from "../../../note-utils";
import { notesDeLEleve } from "../../../note-index";
import { getMention } from "../../../reports/bulletins/bulletin-format";
import { creerMatieresComptees } from "../../../reports/bulletins/bulletin-helpers";
import { PERIODE_ANNEE } from "../../../reports/bulletins/annual-notes";
import { consigneNiveaux } from "./consigne-niveaux";

// Mention à partir de la moyenne générale, EN POURCENTAGE du barème : le
// primaire et le préscolaire sont notés sur 10. Avec des seuils figés sur 20,
// l'IA recevait « Insuffisant » pour un élève de primaire à 8,5/10 et rédigeait
// une appréciation sévère à contresens.
const mentionFor = (moy, maxNote = 20) => (moy === "—" ? "—" : getMention(moy, maxNote));

// Génération d'appréciations IA EN LOT pour les élèves affichés (sélecteur de
// classe + recherche). Ne modifie jamais une appréciation déjà saisie. Appels
// séquentiels pour ménager l'API. Marche sur Firebase ET Supabase, car
// genererAppreciation aiguille tout seul (voir src/backend/ia.js).
export function useBatchAppreciation({
  elevesB, eleves = elevesB, notes, matieresForClasse, periodeB, maxNote = 20,
  getAppreciation, saveAppreciation, toast,
  // Maternelle par appréciations : niveaux tirés des notes réelles.
  parAppreciations = false, notesReelles = notes,
}) {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  const lancer = async () => {
    if (running) return;
    // Cibles = élèves affichés sans appréciation pour la période courante.
    const cibles = elevesB.filter((e) => !getAppreciation(e._id, periodeB)?.texte);
    if (cibles.length === 0) {
      toast?.("Tous les élèves affichés ont déjà une appréciation pour cette période.", "info");
      return;
    }
    if (!window.confirm(
      `Générer une appréciation par IA pour ${cibles.length} élève(s) sans appréciation (${periodeB}) ?\n`
      + "Les appréciations déjà saisies ne seront pas modifiées. L'opération peut prendre un moment.",
    )) return;

    setRunning(true);
    setProgress({ done: 0, total: cibles.length });
    let ok = 0, echecs = 0, vides = 0;
    // Moyenne transmise = moyenne du bulletin (matières notées dans la classe).
    const matieresComptees = creerMatieresComptees({ eleves, notes, periode: periodeB, matieresForClasse });

    for (let i = 0; i < cibles.length; i++) {
      const e = cibles[i];
      const mats = matieresForClasse(e.classe);
      const notesE = notesDeLEleve(notes, e._id, periodeB);
      const notesMatieres = mats
        .map((m) => ({ matiere: m.nom, moyenne: getSubjectAverage(notesE.filter((n) => n.matiere === m.nom), e.classe) }))
        .filter((x) => x.moyenne != null);

      // Pas de note = rien à apprécier : on ignore (évite un appel API inutile).
      if (notesMatieres.length === 0) {
        vides++;
        setProgress({ done: i + 1, total: cibles.length });
        continue;
      }

      const moyG = getGeneralAverage(notesE, matieresComptees(e.classe), e.classe);
      const moyGene = moyG != null ? moyG.toFixed(2) : "—";
      const resultats = parAppreciations
        ? {
            moyenne: "—", mention: "", notesMatieres: [],
            consigne: consigneNiveaux(notesReelles, e, mats, { periode: periodeB === PERIODE_ANNEE ? null : periodeB, maxNote }),
          }
        : { moyenne: moyGene, mention: mentionFor(moyGene, maxNote), notesMatieres, consigne: "" };
      try {
        const { ok: r, result } = await genererAppreciation({
          nom: `${e.nom} ${e.prenom}`, classe: e.classe, periode: periodeB, ...resultats,
        });
        if (r && result) { await saveAppreciation(e._id, periodeB, result); ok++; }
        else echecs++;
      } catch {
        echecs++;
      }
      setProgress({ done: i + 1, total: cibles.length });
    }

    setRunning(false);
    const parts = [`${ok} générée(s)`];
    if (echecs) parts.push(`${echecs} échec(s)`);
    if (vides) parts.push(`${vides} sans notes ignoré(s)`);
    toast?.(`Appréciations IA : ${parts.join(", ")}.`, echecs ? "warning" : "success");
  };

  return { running, progress, lancer };
}
