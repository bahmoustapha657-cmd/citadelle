import { useState } from "react";
import { useTranslation } from "react-i18next";
import { estSorti } from "../../constants";
import { useElevesTab } from "./eleves-tab/use-eleves-tab";
import { ElevesToolbar } from "./eleves-tab/ElevesToolbar";
import { ElevesTable } from "./eleves-tab/ElevesTable";
import { ParentCompteModale } from "./eleves-tab/ParentCompteModale";
import { TriElevesSelect } from "../TriElevesSelect";
import { RechercheEleves } from "../RechercheEleves";
import { useRechercheEleves } from "../use-recherche-eleves";
import { useTriEleves } from "../use-tri-eleves";
import { trierEleves } from "../../tri-eleves";
import { Btn, Chargement } from "../ui";
import { Trombinoscope } from "../identite-enfant/Trombinoscope";
import { SeancePhotoModale } from "../identite-enfant/SeancePhotoModale";
import { BadgesModale } from "../identite-enfant/BadgesModale";
import { AjoutElevesModale } from "./eleves-tab/AjoutElevesModale";
import { EleveEnseignantModale } from "./eleves-tab/EleveEnseignantModale";
import { sansComptabilite } from "../../ecole-publique";

export function ElevesTab({
  eleves, elevesFiltres, cE, filtreClasse, setFiltreClasse, classesUniq,
  section = "college", annee, schoolInfo, schoolId, toast, logAction, canEdit, canCreateParent,
  parentEleve, setParentEleve, userRole = "", modChampE = null, canPhoto = false,
  ajE = null, supE = null, classes = [],
}) {
  const { t } = useTranslation();
  // Espace d'un enseignant indépendant ou école publique : pas de
  // Comptabilité, les élèves s'inscrivent ici (ailleurs, l'inscription passe
  // par la Comptabilité, qui ouvre la scolarité de l'élève).
  const peutInscrire = sansComptabilite(schoolInfo) && canEdit && !!ajE;
  const peutCorriger = sansComptabilite(schoolInfo) && canEdit && !!modChampE && !!supE;
  const [ajout, setAjout] = useState(false);
  const [aCorriger, setACorriger] = useState(null);
  // Élèves partis : hors de la liste, des cartes et de l'export par défaut —
  // ils n'ont plus de place en classe. Affichables pour retrouver une fiche.
  const [avecPartis, setAvecPartis] = useState(false);
  const nbPartis = eleves.filter(estSorti).length;
  const visibles = (liste) => (avecPartis ? liste : liste.filter((e) => !estSorti(e)));
  const [tri, setTri] = useTriEleves("eleves");
  const { peutCreerParent, ouvrirCompte } = useElevesTab({ canEdit, canCreateParent, setParentEleve });
  // En maternelle, les enfants se reconnaissent à leur visage avant leur
  // nom : le trombinoscope s'ouvre d'office. Ailleurs, la liste.
  const [vue, setVue] = useState(section === "prescolaire" ? "trombi" : "liste");
  // Recherche du comptable (Comptabilité → Élèves), ici pour le chef de
  // section : élève, matricule, filiation, nom ou numéro du tuteur, plusieurs
  // à la fois. Vue Liste seulement : le trombinoscope a sa propre recherche,
  // et ses impressions portent sur toute la classe. Cartes, badges et export
  // de la barre d'outils suivent ce qui est affiché.
  const recherche = useRechercheEleves("ecole");
  const elevesDeLaClasse = visibles(elevesFiltres);
  const listeClasse = trierEleves(elevesDeLaClasse, tri);
  const listeAffichee = vue === "liste" ? recherche.filtrer(listeClasse) : listeClasse;
  // Séance photo : { classe, eleveId } ouverte, null fermée. Photos et
  // surnoms : direction et chef de section, qui écrit la section (canPhoto,
  // RLS eleves_write) ; le reste de la fiche reste à la Comptabilité.
  const [seance, setSeance] = useState(null);
  // Badges de la liste affichée (vue Liste ; le trombinoscope a son bouton).
  const [badges, setBadges] = useState(null);
  const peutPhotographier = (canEdit || canPhoto) && !!modChampE;

  return (
    <div>
      <ElevesToolbar
        eleves={visibles(eleves)} elevesFiltres={listeAffichee} filtreClasse={filtreClasse}
        setFiltreClasse={setFiltreClasse} classesUniq={classesUniq} section={section}
        annee={annee} schoolInfo={schoolInfo} userRole={userRole}
        nbPartis={nbPartis} avecPartis={avecPartis} setAvecPartis={setAvecPartis}
        tri={<TriElevesSelect liste="eleves" value={tri} onChange={setTri} />}
        onBadges={vue === "liste" ? () => setBadges(listeAffichee) : null}
        onAjouter={peutInscrire ? () => setAjout(true) : null}
        vue={<span style={{ display: "inline-flex", gap: 4 }}>
          <Btn sm v={vue === "liste" ? "blue" : "ghost"} onClick={() => setVue("liste")}>📋 Liste</Btn>
          <Btn sm v={vue === "trombi" ? "blue" : "ghost"} onClick={() => setVue("trombi")}>🖼️ Trombinoscope</Btn>
        </span>}
      />
      {vue === "liste" && !cE && <RechercheEleves
        recherche={recherche} nbTrouves={listeAffichee.length}
        sansResultat={recherche.sansResultat(elevesDeLaClasse)}
        pistes={recherche.pistes({
          nbDansClasse: listeAffichee.length, classe: filtreClasse, elevesSection: visibles(eleves),
          section, schoolInfo, toutesClasses: () => setFiltreClasse("all"),
        })}
      />}
      {vue === "liste" ? (
        <ElevesTable
          cE={cE} elevesFiltres={listeAffichee} peutCreerParent={peutCreerParent}
          ouvrirCompte={ouvrirCompte} t={t}
          schoolInfo={schoolInfo} annee={annee} userRole={userRole}
          onModifier={peutCorriger ? setACorriger : null}
        />
      ) : cE ? <Chargement/> : (
        <Trombinoscope
          eleves={listeAffichee} schoolInfo={schoolInfo} annee={annee} section={section} avecBadges
          onSeancePhoto={peutPhotographier ? (classe, eleveId = null) => setSeance({ classe, eleveId }) : null}
          enregistrer={peutPhotographier ? modChampE : null} schoolId={schoolId} toast={toast} logAction={logAction}
        />
      )}
      {ajout && <AjoutElevesModale
        classes={classes} eleves={eleves} section={section} schoolInfo={schoolInfo}
        ajouter={ajE} toast={toast} logAction={logAction} fermer={() => setAjout(false)}
        classeInitiale={filtreClasse !== "all" ? filtreClasse : ""}
      />}
      {aCorriger && <EleveEnseignantModale
        eleve={aCorriger} classes={classes} modifierChamp={modChampE} supprimer={supE}
        toast={toast} logAction={logAction} fermer={() => setACorriger(null)}
      />}
      {badges && <BadgesModale eleves={badges} schoolInfo={schoolInfo} annee={annee} section={section}
        enregistrer={peutPhotographier ? modChampE : null} toast={toast}
        fermer={() => setBadges(null)}/>}
      {seance && <SeancePhotoModale
        eleves={visibles(eleves)} classeInitiale={seance.classe} eleveInitial={seance.eleveId}
        schoolId={schoolId} enregistrer={modChampE} toast={toast} logAction={logAction}
        fermer={() => setSeance(null)}
      />}
      <ParentCompteModale
        parentEleve={parentEleve} fermer={()=>setParentEleve(null)}
        section={section} schoolId={schoolId} toast={toast} logAction={logAction}
      />
    </div>
  );
}
