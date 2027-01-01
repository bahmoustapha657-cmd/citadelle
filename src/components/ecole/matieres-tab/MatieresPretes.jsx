import { useContext, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SchoolContext } from "../../../contexts/SchoolContext";
import { champsNature, estEvaluee } from "../../../matiere-nature";
import { completerMatieres } from "../../../programme-primaire";
import { Btn } from "../../ui";
import { Puce } from "./Choix";
import { grandBouton, rangee } from "./styles";

const cadre = { background: "#f0fdf4", border: "2px solid #86efac", borderRadius: 16, padding: "18px 20px", marginBottom: 16, color: "#14532d", textAlign: "start", fontSize: 14.5, lineHeight: 1.5 };
const titreStyle = { margin: "0 0 4px", fontSize: 19, fontWeight: 900 };
const lien = { background: "none", border: "none", padding: "8px 0", font: "inherit", fontWeight: 700, color: "#15803d", textDecoration: "underline", cursor: "pointer" };

// Matières prêtes à créer. Une école neuve touche UN bouton et les a toutes,
// chacune dans ses classes (au primaire : le programme officiel, CP1 à CM2).
// Une école qui a déjà les siennes voit ce que le programme ajoute : d'un côté
// les matières sans note (les bulletins n'en savent rien), de l'autre celles
// qui se notent. Rien n'est supprimé ni renommé : les notes sont rangées sous
// le nom de la matière.
export function MatieresPretes({ section, matieres, classes, predefinies = [], ajMat, modMat, canEdit, allerAuxClasses }) {
  const { t } = useTranslation();
  const { toast } = useContext(SchoolContext);
  const [ouvert, setOuvert] = useState(false);
  const [enlevees, setEnlevees] = useState([]); // noms que l'école ne veut pas
  const [avancement, setAvancement] = useState(null); // { faites, total } pendant l'enregistrement
  const neuve = matieres.length === 0;
  const primaire = section === "primaire";
  const { ajouts, etendre, gardees, sansNiveau } = useMemo(() => (primaire
    ? completerMatieres(matieres, classes)
    : { ajouts: matieres.length ? [] : predefinies, etendre: [], gardees: [], sansNiveau: [] }), [primaire, matieres, classes, predefinies]);
  const aEtendre = canEdit ? etendre : [];

  // Une à la fois : si le réseau coupe, ce qui est créé reste créé et l'écran
  // ne propose plus que le reste.
  const enregistrer = async (liste, ecrire) => {
    const total = liste.length;
    let faites = 0;
    setAvancement({ faites, total });
    try {
      for (const m of liste) {
        await ecrire(m);
        faites += 1;
        setAvancement({ faites, total });
      }
      toast(t("matieresEcole.pretes.fini", { count: faites }), "success");
      setOuvert(false);
    } catch (e) {
      toast(t("matieresEcole.pretes.echec", { faites, total, erreur: e?.message || "" }), "error");
    } finally {
      setAvancement(null);
    }
  };
  const creer = (liste) => enregistrer(liste, (m) => ajMat({ ...m, ...champsNature(m) }));

  if (avancement) return <div style={{ ...cadre, fontSize: 17, fontWeight: 700 }} role="status">⏳ {t("matieresEcole.pretes.enCours", avancement)}</div>;

  if (primaire && neuve && !ajouts.length) {
    return (
      <div style={cadre} data-testid="matieres-pretes">
        <h3 style={titreStyle}>🏫 {t("matieresEcole.pretes.sansClasseTitre")}</h3>
        <p style={{ margin: "0 0 12px" }}>{t("matieresEcole.pretes.sansClasseTexte")}</p>
        {allerAuxClasses && <button type="button" style={grandBouton} onClick={allerAuxClasses}>{t("matieresEcole.pretes.allerClasses")} →</button>}
      </div>
    );
  }
  if (!ajouts.length && !aEtendre.length) return null;

  const gardee = (nom) => !enlevees.includes(nom);
  const basculer = (nom) => setEnlevees((liste) => (liste.includes(nom) ? liste.filter((n) => n !== nom) : [...liste, nom]));
  const puces = (liste) => liste.map((m) => <Puce key={m.nom} actif={gardee(m.nom)} barre={!gardee(m.nom)} onClick={() => basculer(m.nom)}>{m.nom}{m.detail}</Puce>);
  const avecNotes = ajouts.filter(estEvaluee);
  const sansNote = ajouts.filter((m) => !estEvaluee(m));
  const bloc = (cle, icone, liste, bouton = null) => liste.length > 0 && (
    <div style={{ marginTop: 16 }}>
      <strong style={{ fontSize: 15.5 }}>{icone} {t(`matieresEcole.pretes.${cle}`)}</strong>
      <div style={{ fontSize: 13 }}>{t(`matieresEcole.pretes.${cle}Aide`)}</div>
      <div style={{ ...rangee, margin: "8px 0" }}>{puces(liste)}</div>
      {bouton}
    </div>
  );
  const boutonAjouter = (liste) => {
    const choisies = liste.filter((m) => gardee(m.nom));
    return <Btn v="success" disabled={!choisies.length} onClick={() => creer(choisies)}>➕ {t("matieresEcole.pretes.ajouter", { count: choisies.length })}</Btn>;
  };
  const remarques = (
    <>
      {gardees.length > 0 && <p style={{ margin: "14px 0 0", fontSize: 13 }}>ℹ️ {t("matieresEcole.pretes.gardees", { liste: gardees.map((g) => `${g.ancien} (${g.nouveaux.join(", ")})`).join(" · ") })}</p>}
      {sansNiveau.length > 0 && <p style={{ margin: "10px 0 0", fontSize: 13 }}>⚠️ {t("matieresEcole.pretes.sansNiveau", { classes: sansNiveau.join(", ") })}</p>}
    </>
  );

  if (neuve) {
    const aCreer = ajouts.filter((m) => gardee(m.nom));
    return (
      <div style={cadre} data-testid="matieres-pretes">
        <h3 style={titreStyle}>🎁 {t("matieresEcole.pretes.titre")}</h3>
        <p style={{ margin: "0 0 14px" }}>{t("matieresEcole.pretes.texte")}</p>
        <button type="button" disabled={!aCreer.length} style={{ ...grandBouton, opacity: aCreer.length ? 1 : 0.5 }} onClick={() => creer(aCreer)}>✅ {t("matieresEcole.pretes.creer", { count: aCreer.length })}</button>
        <div><button type="button" style={lien} aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>{t(ouvert ? "matieresEcole.pretes.cacher" : "matieresEcole.pretes.liste")}</button></div>
        {ouvert && (
          <>
            <div>👆 {t("matieresEcole.pretes.toucher")}</div>
            {bloc("avecNotes", "📝", avecNotes)}
            {bloc("sansNote", "📖", sansNote)}
          </>
        )}
        {remarques}
      </div>
    );
  }

  const aOuvrir = aEtendre.map((e) => ({ ...e, nom: e.matiere.nom, detail: ` : ${e.ajoutees.join(", ")}` }));
  const ouvrables = aOuvrir.filter((e) => gardee(e.nom));
  return (
    <div style={{ ...cadre, padding: "13px 17px" }} data-testid="matieres-pretes">
      <div style={{ ...rangee, alignItems: "center" }}>
        <span style={{ flex: "1 1 260px" }}>
          <strong style={{ display: "block", fontSize: 15.5 }}>🎁 {t("matieresEcole.pretes.nouvellesTitre", { count: ajouts.length + aEtendre.length })}</strong>
          {t("matieresEcole.pretes.nouvellesTexte")}
        </span>
        <Btn v="success" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>{t(ouvert ? "common.close" : "matieresEcole.pretes.voir")}</Btn>
      </div>
      {ouvert && (
        <>
          <div style={{ marginTop: 10 }}>👆 {t("matieresEcole.pretes.toucher")}</div>
          {bloc("sansNote", "📖", sansNote, boutonAjouter(sansNote))}
          {bloc("avecNotes", "📝", avecNotes, boutonAjouter(avecNotes))}
          {bloc("etendre", "🏫", aOuvrir, (
            <Btn v="success" disabled={!ouvrables.length} onClick={() => enregistrer(ouvrables, (e) => modMat({ ...e.matiere, classes: e.classes }))}>➕ {t("matieresEcole.pretes.etendreBouton", { count: ouvrables.length })}</Btn>
          ))}
          {remarques}
        </>
      )}
    </div>
  );
}
