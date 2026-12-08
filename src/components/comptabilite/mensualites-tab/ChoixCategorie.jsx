import { useTranslation } from "react-i18next";
import { libelleMotifAffiche, libellePoste } from "../exoneration-affichage";
import { Choix } from "./ListePayesModale";
import { CRITERES_CATEGORIE, CRITERE_MOTIF, comparerCategories } from "./situation-dispenses";

// Libellé d'un critère dans le menu : « Taux : Mensualités », « Motif ».
const libelleCritere = (critere, t) => (critere === CRITERE_MOTIF
  ? t("accounting.exempt.category.byReason")
  : t("accounting.exempt.category.byRate", { label: libellePoste(critere) }));

// Libellé court d'une catégorie : « 100 % (12) », « Autres postes seulement
// (2) », « Orphelin (3) ».
const libelleChoix = (critere, valeur, n, t) => {
  if (critere === CRITERE_MOTIF) return t("accounting.exempt.category.reason", { label: libelleMotifAffiche(valeur), n });
  return valeur > 0
    ? t("accounting.exempt.category.rate", { rate: valeur, n })
    : t("accounting.exempt.category.others", { n });
};

// Catégorie de dispensés, dans la fenêtre « 🎓 Dispenses » (liste affichée)
// et son impression : le critère (taux d'un poste — les mensualités
// d'abord — ou motif), puis « Toutes » ou une catégorie, chacune avec son
// nombre d'élèves. `categories` : [{ valeur, n }] ; `categorie` :
// { critere, valeur } — valeur null : toutes. Changer de critère revient à
// « Toutes » : les catégories d'un critère ne sont pas celles d'un autre.
export function ChoixCategorie({ nom, categories = [], total = 0, categorie, onChange }) {
  const { t } = useTranslation();
  const { critere, valeur } = categorie;
  // La catégorie choisie reste visible (à 0) là où personne n'y est, par
  // exemple après un changement de section.
  const comparer = comparerCategories(critere);
  const liste = valeur === null || categories.some((c) => c.valeur === valeur)
    ? categories
    : [...categories, { valeur, n: 0 }].sort((a, b) => comparer(a.valeur, b.valeur));
  return (
    <div>
      <label style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 12.5, color: "#334155" }}>
        {t("accounting.exempt.category.label")}
        <select value={critere} onChange={(e) => onChange({ critere: e.target.value, valeur: null })}
          style={{ border: "1px solid #cbd5e1", borderRadius: 8, padding: "4px 8px", fontSize: 12.5, cursor: "pointer" }}>
          {CRITERES_CATEGORIE.map((c) => <option key={c} value={c}>{libelleCritere(c, t)}</option>)}
        </select>
      </label>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
        <Choix nom={nom} actif={valeur === null} onChange={() => onChange({ critere, valeur: null })}>
          {t("accounting.exempt.category.all", { n: total })}
        </Choix>
        {liste.map((c) => (
          <Choix key={c.valeur} nom={nom} actif={valeur === c.valeur} onChange={() => onChange({ critere, valeur: c.valeur })}>
            {libelleChoix(critere, c.valeur, c.n, t)}
          </Choix>
        ))}
      </div>
    </div>
  );
}

// Titre d'une catégorie au-dessus de ses élèves, dans la liste de la
// fenêtre : « Dispensés à 100 % — Mensualités · 12 élève(s) »,
// « Motif : Orphelin · 3 élève(s) ».
export function TitreCategorie({ critere, valeur, n }) {
  const { t } = useTranslation();
  if (critere === CRITERE_MOTIF) return t("accounting.exempt.category.headingReason", { label: libelleMotifAffiche(valeur), n });
  return valeur > 0
    ? t("accounting.exempt.category.heading", { rate: valeur, label: libellePoste(critere), n })
    : t("accounting.exempt.category.headingOthers", { label: libellePoste(critere), n });
}
