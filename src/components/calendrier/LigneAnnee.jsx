import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { TITRES_BORNES } from "../../calendrier-annee";
import { SECTIONS_ECOLE } from "../../constants";
import { libelleSection } from "../../i18n/libelles";
import { texteType } from "./textes-evenement";

// Une date du calendrier de l'année : son nom, ses jours, et pour qui.
// La rentrée et la fin des cours n'ont ni nom à écrire ni dernier jour.
export function LigneAnnee({ ligne, types, sections, changer, retirer }) {
  const { t } = useTranslation();
  const id = useId();
  const [ouverte, setOuverte] = useState(false);
  const borne = ligne.type in TITRES_BORNES;
  const pour = sections.every((s) => ligne.sections.includes(s))
    ? t("calendar.year.wholeSchool")
    : ligne.sections.map(libelleSection).join(", ") || t("calendar.year.nobody");
  const basculer = (section) => (e) =>
    changer({ sections: SECTIONS_ECOLE.filter((s) => (s === section ? e.target.checked : ligne.sections.includes(s))) });
  const texte = (cle) => t(`calendar.year.${cle}`);

  return (
    <div className="lc-annee-ligne" role="group" aria-label={ligne.titre || texte("namePlaceholder")}>
      <label className="lc-annee-nom">
        <span>{texte("name")}</span>
        {borne ? (
          <select value={ligne.type} onChange={(e) => changer({ type: e.target.value, titre: TITRES_BORNES[e.target.value] })}>
            {types.map((type) => <option key={type} value={type}>{texteType(t, type)}</option>)}
          </select>
        ) : (
          <input type="text" value={ligne.titre} maxLength={150} placeholder={texte("namePlaceholder")} onChange={(e) => changer({ titre: e.target.value })} />
        )}
      </label>
      <label>
        <span>{texte(borne ? "on" : "from")}</span>
        <input type="date" value={ligne.date} onChange={(e) => changer({ date: e.target.value })} />
      </label>
      {borne ? <span className="lc-annee-vide" /> : (
        <label>
          <span>{texte("to")}</span>
          <input type="date" min={ligne.date || undefined} value={ligne.dateFin} onChange={(e) => changer({ dateFin: e.target.value })} />
        </label>
      )}
      {sections.length > 1 && (
        <div className="lc-annee-pour">
          <span id={`${id}-pour`}>{texte("for")}</span>
          <button type="button" aria-expanded={ouverte} aria-labelledby={`${id}-pour ${id}-choix`} onClick={() => setOuverte((o) => !o)}>
            <span id={`${id}-choix`}>{pour}</span> <span aria-hidden="true">▾</span>
          </button>
        </div>
      )}
      <button type="button" className="lc-annee-oter" onClick={retirer} title={texte("removeLine")} aria-label={`${texte("removeLine")} : ${ligne.titre}`}>✕</button>
      {ouverte && (
        <div className="lc-annee-niveaux" role="group" aria-labelledby={`${id}-pour`}>
          {sections.map((s) => (
            <label key={s}>
              <input type="checkbox" checked={ligne.sections.includes(s)} onChange={basculer(s)} /> {libelleSection(s)}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
