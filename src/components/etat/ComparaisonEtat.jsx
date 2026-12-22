import { useState } from "react";
import { useTranslation } from "react-i18next";
import { decimale, nombre, pourcent } from "./format-etat";

const COLONNES = [
  { id: "ecoles", valeur: (l) => l.total.ecoles, texte: nombre, territoires: true },
  { id: "eleves", valeur: (l) => l.total.eleves.total, texte: nombre },
  { id: "partFilles", valeur: (l) => l.partFilles, texte: pourcent },
  { id: "reussite", valeur: (l) => l.reussite, texte: pourcent },
  { id: "enseignants", valeur: (l) => l.total.enseignants.total, texte: nombre },
  { id: "elevesParEnseignant", valeur: (l) => l.elevesParEnseignant, texte: decimale },
  { id: "joursParEleve", valeur: (l) => l.joursParEleve, texte: decimale },
  { id: "abandon", valeur: (l) => l.abandon, texte: pourcent },
];

// École (ou territoire entier) dont les chiffres de cette année n'existent
// pas : « — », jamais des zéros. Le nombre d'écoles, lui, reste connu.
const sansChiffres = (l) => l.total.sansChiffres === l.total.ecoles;
const valeurDe = (colonne, l) => (sansChiffres(l) && !colonne.territoires ? null : colonne.valeur(l));

// Les territoires (ou les écoles) du territoire ouvert, côte à côte. Un clic
// sur un nom l'ouvre ; un clic sur un titre de colonne trie.
export function ComparaisonEtat({ lignes, onTerritoire, onEcole }) {
  const { t } = useTranslation();
  const [tri, setTri] = useState({ id: "", sens: -1 });
  if (!lignes.length) return null;
  const aTerritoires = lignes.some((l) => l.type === "territoire");
  const colonnes = COLONNES.filter((c) => !c.territoires || aTerritoires);
  const triee = COLONNES.find((c) => c.id === tri.id);
  // Sans base de calcul (« — ») : en bas, quel que soit le sens.
  const ordonnees = triee ? [...lignes].sort((a, b) => {
    const [x, y] = [valeurDe(triee, a), valeurDe(triee, b)];
    if (x == null || y == null) return (x == null) - (y == null);
    return (x - y) * tri.sens;
  }) : lignes;
  // Premier clic : du plus grand au plus petit.
  const trier = (id) => setTri((p) => ({ id, sens: p.id === id ? -p.sens : -1 }));

  return (
    <section className="etat-carte">
      <h2>{t(aTerritoires ? "etat.comparaison.titreTerritoires" : "etat.comparaison.titreEcoles")}</h2>
      <p>{t("etat.comparaison.aide")}</p>
      <div className="etat-defile">
        <table>
          <thead><tr>
            <th>{t("etat.comparaison.nom")}</th>
            {colonnes.map((c) => (
              <th key={c.id} aria-sort={tri.id !== c.id ? "none" : tri.sens > 0 ? "ascending" : "descending"}>
                <button type="button" className="etat-lien" onClick={() => trier(c.id)}>
                  {t(`etat.comparaison.colonnes.${c.id}`)}{tri.id !== c.id ? "" : tri.sens > 0 ? " ▲" : " ▼"}
                </button>
              </th>
            ))}
          </tr></thead>
          <tbody>{ordonnees.map((l) => (
            <tr key={`${l.type}|${l.id}`}>
              <td>
                <button type="button" className="etat-lien" onClick={() => (l.type === "territoire" ? onTerritoire(l.id) : onEcole(l.id))}>{l.nom}</button>
                <div style={{ fontSize: 11, color: "var(--encre2)" }}>
                  {l.type === "territoire" ? t(`etat.types.${l.genre}`) : t(`etat.statuts.${l.statut}`)}
                  {sansChiffres(l) ? ` · ${t("etat.sansChiffres")}` : ""}
                </div>
              </td>
              {colonnes.map((c) => {
                const v = valeurDe(c, l);
                return <td key={c.id}>{v == null ? "—" : c.texte(v)}</td>;
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}
