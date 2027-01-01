import { useContext, useState } from "react";
import { SchoolContext } from "../../../contexts/SchoolContext";
import { COULEURS, niveauRank, tranchesEdt, makeFindEns, getJoursOuvrablesPourClasse, getJoursOuvrablesUnion } from "./edt-utils";
import { creneauxCopies, memeTitulaireDesDeux, sectionATitulaire, titulaireDeClasse } from "./edt-titulaire";
import { niveauPrimaire } from "../../../programme-primaire";

// État et dérivations de l'onglet emploi du temps : vue grille/liste, plage
// horaire et durée des tranches, classe active, couleurs matières, et la copie
// de l'EDT d'une classe vers une autre.
export function useEdtTab({ maxNote, section, classes, matieres, ens, emplois, filtreClasse, ajEmp, supEmp }) {
  const { schoolInfo, toast } = useContext(SchoolContext);

  const [edtVueGrille, setEdtVueGrille] = useState(true);
  const [edtCellule, setEdtCellule] = useState(null);
  const [edtDuree, setEdtDuree] = useState(maxNote === 10 ? 60 : 120);
  const [edtGeneralOuvert, setEdtGeneralOuvert] = useState(false);
  const [modeleOuvert, setModeleOuvert] = useState(false);
  const [edtHeureDebut, setEdtHeureDebut] = useState("08:00");
  const [edtHeureFin, setEdtHeureFin] = useState("14:00");

  const duree = maxNote === 10 ? edtDuree : 120;
  const classesTriees = [...classes].sort((a, b) => niveauRank(a.nom) - niveauRank(b.nom));
  const classeEdtActuelle = filtreClasse === "all" && classesTriees.length > 0 ? classesTriees[0].nom : filtreClasse;
  const matCouleur = {};
  matieres.forEach((m, i) => { matCouleur[m.nom] = COULEURS[i % COULEURS.length]; });
  const findEns = makeFindEns(ens);
  const emploisClasse = emplois.filter((e) => e.classe === classeEdtActuelle);
  // Les lignes de la grille suivent les horaires RÉELLEMENT saisis pour cette
  // classe (en plus du pas régulier) : une rubrique de 15 min ou un créneau
  // qui ne tombe pas pile sur une tranche reste visible. `duree` ne sert plus
  // qu'à proposer un pas de départ et la durée par défaut d'un nouveau créneau.
  // Trois cadrages (saisie, impression, EDT général) : cf. tranchesEdt.
  const { ecran: TRANCHES, impression: TRANCHES_IMPRESSION, general: TRANCHES_GENERAL } = tranchesEdt({
    pas: duree, heureDebut: edtHeureDebut, heureFin: edtHeureFin, emploisClasse, emplois,
  });
  const nbTranchesGeneral = TRANCHES_GENERAL.length - 1;
  // Jours ouvrés (Paramètres → Identité), réglés PAR SECTION : la grille et
  // l'impression d'une classe suivent sa section, l'EDT général — qui mélange
  // toutes les classes — prend l'union des deux.
  const jours = getJoursOuvrablesPourClasse(schoolInfo, classeEdtActuelle);
  const joursGeneral = getJoursOuvrablesUnion(schoolInfo);
  const getCreneau = (jour, hd) => emploisClasse.find((e) => e.jour === jour && e.heureDebut === hd);
  // Primaire et maternelle : le titulaire tient la classe (cf. edt-titulaire).
  const parTitulaire = sectionATitulaire(section);
  const titulaire = parTitulaire ? titulaireDeClasse(classeEdtActuelle, ens, classes) : "";
  // Primaire : un emploi du temps modèle existe pour chaque niveau du programme.
  const avecModele = section === "primaire" && !!niveauPrimaire(classeEdtActuelle);
  // Même titulaire, même heure, deux de ses classes : classe multigrade, pas
  // un conflit (cf. memeTitulaireDesDeux).
  const multigrade = (a, b) => parTitulaire && memeTitulaireDesDeux(a, b, ens, classes);

  const copierEDT = () => {
    const cibles = classes.filter((c) => c.nom !== classeEdtActuelle);
    if (!cibles.length) { toast("Aucune autre classe.", "warning"); return; }
    const dest = window.prompt("Copier l'EDT de \"" + classeEdtActuelle + "\" vers quelle classe ?\n" + cibles.map((c) => c.nom).join(", "));
    if (!dest || !classes.find((c) => c.nom === dest)) { toast("Classe introuvable.", "error"); return; }
    const aSupp = emplois.filter((e) => e.classe === dest);
    // Primaire : le titulaire de la classe source cède ses créneaux à celui
    // de la classe cible.
    const copies = parTitulaire
      ? creneauxCopies(emploisClasse, { dest, titulaireSource: titulaire, titulaireDest: titulaireDeClasse(dest, ens, classes) })
      : emploisClasse.map((e) => ({ ...e, classe: dest, _id: undefined }));
    Promise.all(aSupp.map((e) => supEmp(e._id))).then(() => {
      copies.forEach((e) => ajEmp(e));
      toast("EDT copié vers " + dest, "success");
    });
  };

  return {
    schoolInfo, toast,
    edtVueGrille, setEdtVueGrille,
    edtCellule, setEdtCellule,
    edtDuree, setEdtDuree,
    edtGeneralOuvert, setEdtGeneralOuvert,
    avecModele, modeleOuvert, setModeleOuvert,
    edtHeureDebut, setEdtHeureDebut,
    edtHeureFin, setEdtHeureFin,
    TRANCHES, TRANCHES_IMPRESSION, TRANCHES_GENERAL, nbTranchesGeneral, jours, joursGeneral,
    classesTriees, classeEdtActuelle,
    matCouleur, findEns,
    emploisClasse, getCreneau,
    parTitulaire, titulaire, multigrade,
    copierEDT,
  };
}
