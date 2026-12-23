import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Btn, Card } from "../../ui";
import { ComptesEnseignants } from "./ComptesEnseignants";
import { ComptesTable } from "./ComptesTable";
import { PuceFiltre } from "./PuceFiltre";
import { TYPES_COMPTE, compterParType, filtrerComptes } from "./comptes-filtre";

// Onglet « 👥 Comptes » : tous les comptes de l'école, qui est connecté, et
// la réinitialisation d'un mot de passe. Personnel affiché d'office : c'est
// lui qu'on cherche ici, les parents se comptent par centaines. Les
// enseignants ont leur propre affichage, par niveau et avec leur classe
// (ComptesEnseignants).
export function ComptesOnglet({ comptes, chargement, initEnCours, peutResetCompte, setForm, setModal, allerAuxPostes, schoolInfo, acces = {} }) {
  const { t } = useTranslation();
  const libelles = {
    personnel: t("comptesPostes.comptes.types.personnel"), enseignant: t("comptesPostes.comptes.types.enseignant"),
    parent: t("comptesPostes.comptes.types.parent"), tous: t("comptesPostes.comptes.types.tous"),
  };
  const [type, setType] = useState("personnel");
  const [recherche, setRecherche] = useState("");
  const nombres = useMemo(() => compterParType(comptes), [comptes]);
  const visibles = useMemo(() => filtrerComptes(comptes, { type, recherche }), [comptes, type, recherche]);
  const enseignants = useMemo(() => filtrerComptes(comptes, { type: "enseignant" }), [comptes]);
  // Rien dans ce type, mais la recherche trouve ailleurs : on le dit.
  const ailleurs = useMemo(() => (visibles.length === 0 && recherche.trim() && type !== "tous"
    ? filtrerComptes(comptes, { recherche }).length : 0), [comptes, visibles, recherche, type]);
  const pret = !chargement && !initEnCours;
  const table = { chargement, initEnCours, peutResetCompte, setForm, setModal, ...acces };
  const vide = (
    <Card style={{ padding: "18px 20px", textAlign: "center" }}>
      <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>{t("comptesPostes.comptes.aucun")}</p>
      {ailleurs > 0 && (
        <div style={{ marginTop: 10 }}>
          <Btn sm v="ghost" onClick={() => setType("tous")}>{t("comptesPostes.comptes.chercherPartout", { n: ailleurs })}</Btn>
        </div>
      )}
    </Card>
  );
  const puces = [...TYPES_COMPTE.filter((id) => nombres[id] > 0 || id === type), "tous"];

  return (
    <>
      <p style={{ margin: "0 0 12px", fontSize: 12, color: "#64748b", lineHeight: 1.5 }}>
        {t("comptesPostes.comptes.intro")} {t("comptesPostes.comptes.introPostes")}{" "}
        <Btn sm v="ghost" onClick={allerAuxPostes}>{t("comptesPostes.onglets.postes")}</Btn>
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <input value={recherche} onChange={(e) => setRecherche(e.target.value)} type="search"
          placeholder={t(type === "enseignant" ? "comptesPostes.enseignants.recherche" : "comptesPostes.comptes.recherche")} aria-label={t("comptesPostes.comptes.rechercheAria")}
          style={{ flex: 1, minWidth: 220, maxWidth: 380, padding: "8px 12px", borderRadius: 8, border: "1.5px solid #cbd5e1", fontSize: 13 }} />
        {puces.map((id) => (
          <PuceFiltre key={id} actif={type === id} onClick={() => setType(id)}>
            {libelles[id]} ({nombres[id]})
          </PuceFiltre>
        ))}
      </div>
      {type === "enseignant" && pret
        ? <ComptesEnseignants comptes={enseignants} recherche={recherche} schoolInfo={schoolInfo} vide={vide} table={table} />
        : pret && visibles.length === 0 ? vide : <ComptesTable {...table} comptes={visibles} />}
    </>
  );
}
