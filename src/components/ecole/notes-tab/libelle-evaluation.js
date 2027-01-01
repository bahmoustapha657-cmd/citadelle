import { libelleMoisCode } from "../../../i18n/libelles";

// « Devoir · Octobre », « Composition ».
export const libelleEvaluation = ({ libelle, mois }) => (mois ? `${libelle} · ${libelleMoisCode(mois)}` : libelle);
