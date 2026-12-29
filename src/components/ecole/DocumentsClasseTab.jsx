import { comparerClassesParNiveau } from "../../constants";
import { presents } from "../../depart-utils";
import { trierElevesAlpha } from "../../ordre-eleves";
import { DocumentsTab } from "../portail-enseignant/DocumentsTab";
import { Chargement } from "../ui";
import { ficheTitulaire } from "./edt/edt-titulaire";
import { getJoursOuvrables } from "./edt/edt-utils";

// Documents de classe au bureau du chef de section : ceux du portail
// enseignant, pour toutes les classes de la section, au nom du titulaire de
// chacune. Mêmes élèves que chez l'enseignant (sans les partis, dans l'ordre
// de l'école), sinon les deux feuilles ne diraient pas la même chose.
export function DocumentsClasseTab({ e, section, couleur }) {
  if (e.cE || e.cEns) return <Chargement />;
  const eleves = trierElevesAlpha(presents(e.eleves), e.schoolInfo?.triEleves);
  const classes = [...new Set(eleves.map((x) => x.classe).filter(Boolean))].sort(comparerClassesParNiveau);
  const enseignantDe = (classe) => {
    const { nom, civilite } = ficheTitulaire(classe, e.ens, e.classes);
    return { nomEns: nom, titulaire: true, civilite };
  };
  return (
    <DocumentsTab c1={couleur} mesClasses={classes} eleves={eleves} joursOuvrables={getJoursOuvrables(e.schoolInfo, section)}
      schoolInfo={e.schoolInfo} annee={e.anneeConsultee} section={section} enseignantDe={enseignantDe}
      ownerId={`bureau-${e.schoolId}-${section}`} avecBalayage={!e.enModeArchive} />
  );
}
