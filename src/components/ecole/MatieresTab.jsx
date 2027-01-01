import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Btn, Chargement } from "../ui";
import { MatiereFormulaire } from "./matieres-tab/MatiereFormulaire";
import { MatieresListe } from "./matieres-tab/MatieresListe";
import { MatieresPretes } from "./matieres-tab/MatieresPretes";

// Onglet Matières. Il doit se passer d'explication : les matières prêtes se
// créent d'un bouton, les autres en répondant à trois questions, et aucun mot
// de métier (nature, rubrique, rattachement…) ne s'affiche.
export function MatieresTab({
  section, matieres, notes = [], cMat, ajMat, modMat, supMat, classes, matieresPredefinies = [], canCreate, canEdit, allerAuxClasses,
}) {
  const { t } = useTranslation();
  const [formulaire, setFormulaire] = useState(null); // null, {} (ajout) ou { matiere }
  const notesDe = (nom) => notes.filter((n) => n.matiere === nom).length;
  if (cMat) return <Chargement />;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <strong style={{ fontSize: 17, color: "var(--lc-text)" }}>{t("school.subjects.title")} ({matieres.length})</strong>
        {canCreate && <Btn v={matieres.length ? "primary" : "ghost"} onClick={() => setFormulaire({})}>➕ {t("matieresEcole.ajouter")}</Btn>}
      </div>

      {canCreate && (
        <MatieresPretes section={section} matieres={matieres} classes={classes} predefinies={matieresPredefinies}
          ajMat={ajMat} modMat={modMat} canEdit={canEdit} allerAuxClasses={allerAuxClasses} />
      )}
      {matieres.length === 0
        ? <p style={{ textAlign: "center", padding: "26px 12px", fontSize: 15, color: "var(--lc-text-muted)" }}>📚 {t("matieresEcole.vide")}</p>
        : <MatieresListe matieres={matieres} notesDe={notesDe} canEdit={canEdit} changer={(matiere) => setFormulaire({ matiere })} supMat={supMat} />}

      {formulaire && (formulaire.matiere ? canEdit : canCreate) && (
        <MatiereFormulaire key={formulaire.matiere?._id || "ajout"} matiere={formulaire.matiere} section={section} matieres={matieres} classes={classes}
          predefinies={matieresPredefinies} nbNotes={formulaire.matiere ? notesDe(formulaire.matiere.nom) : 0}
          enregistrer={formulaire.matiere ? modMat : ajMat} fermer={() => setFormulaire(null)} />
      )}
    </div>
  );
}
