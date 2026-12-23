import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ComptesTable } from "./ComptesTable";
import { PuceFiltre } from "./PuceFiltre";
import { filtrerComptes } from "./comptes-filtre";
import { compterParNiveau, grouperParNiveau, niveauCompte, niveauxProposes } from "./enseignants-niveaux";
import { useAffectationsEnseignants } from "./use-affectations-enseignants";

// Comptes des enseignants, un bloc par niveau (maternelle, primaire,
// secondaire), chacun avec sa classe. Monté seulement quand on ouvre le
// filtre « Enseignants » : les classes et l'emploi du temps ne sont pas lus
// pour qui vient changer le mot de passe du comptable.
export function ComptesEnseignants({ comptes, recherche, schoolInfo, vide, table }) {
  const { t } = useTranslation();
  const [choisi, setChoisi] = useState("tous");
  const parCompte = useAffectationsEnseignants(comptes);
  const nombres = useMemo(() => compterParNiveau(comptes), [comptes]);
  const niveaux = niveauxProposes(schoolInfo, nombres);
  const niveau = niveaux.includes(choisi) ? choisi : "tous";
  const groupes = useMemo(() => {
    // On cherche aussi par classe : « 3ème Année A » donne son enseignant.
    const trouves = filtrerComptes(comptes, { recherche, complement: (c) => parCompte.get(c._id)?.classes });
    return grouperParNiveau(niveau === "tous" ? trouves : trouves.filter((c) => niveauCompte(c) === niveau), parCompte);
  }, [comptes, recherche, parCompte, niveau]);

  return (
    <>
      <div role="group" aria-label={t("comptesPostes.enseignants.filtreAria")} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        {["tous", ...niveaux].map((id) => (
          <PuceFiltre key={id} actif={niveau === id} onClick={() => setChoisi(id)}>
            {t(`comptesPostes.enseignants.niveaux.${id}`)} ({nombres[id]})
          </PuceFiltre>
        ))}
      </div>
      {groupes.length === 0 && vide}
      {groupes.map((g) => (
        <section key={g.niveau} data-testid={`enseignants-${g.niveau}`} style={{ marginBottom: 20 }}>
          <h3 style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 800, color: "var(--lc-text, #1f2937)" }}>
            {t(`comptesPostes.enseignants.titres.${g.niveau}`)} ({g.comptes.length})
          </h3>
          {g.sansClasse > 0 && (
            <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderInlineStart: "4px solid #d97706", borderRadius: 10, padding: "9px 14px", marginBottom: 8, fontSize: 12, color: "#92400e", lineHeight: 1.5 }}>
              <strong>{t("comptesPostes.enseignants.alerte", { n: g.sansClasse })}</strong>{" "}
              {t(g.niveau === "secondaire" ? "comptesPostes.enseignants.conseilSecondaire" : "comptesPostes.enseignants.conseilTitulaire")}
            </div>
          )}
          <ComptesTable {...table} comptes={g.comptes} affectations={parCompte} />
        </section>
      ))}
    </>
  );
}
