import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { C, comparerClassesParNiveau, estSorti } from "../../../../constants";
import { Btn, Chargement, Modale, Selec } from "../../../ui";
import { plafondAjustement, preparerClasse, resumeAjustement } from "../../../../ajustement-notes";
import { ajusterNotes } from "../../../../backend/ajustement-notes-supabase";
import { nomAffiche, trierElevesAlpha } from "../../../../ordre-eleves";
import { Avis } from "./elements";
import { OngletClasse } from "./OngletClasse";
import { OngletHistorique } from "./OngletHistorique";
import { OngletRepechage } from "./OngletRepechage";
import { useNotesClasse } from "./use-notes-classe";

// Revoir les notes d'une classe d'un seul coup (chef de section, Direction) :
// ajuster toute la classe, repêcher quelques élèves, et l'historique.
// `modifiable` faux (consultation, année close) : l'historique seulement.
export function AjustementNotesModale({
  fermer, eleves, matieresForClasse, periodes, periodeInitiale = "", classeInitiale = "",
  section, annee, schoolInfo, modifiable, toast,
}) {
  const { t } = useTranslation();
  const classes = useMemo(
    () => [...new Set(eleves.filter((e) => !estSorti(e)).map((e) => e.classe))].filter(Boolean).sort(comparerClassesParNiveau),
    [eleves],
  );
  const plafond = plafondAjustement(schoolInfo, section);
  const ouvert = modifiable && plafond > 0;
  const [onglet, setOnglet] = useState(ouvert ? "classe" : "historique");
  const [classe, setClasse] = useState(classes.includes(classeInitiale) ? classeInitiale : "");
  const [periode, setPeriode] = useState(periodes.includes(periodeInitiale) ? periodeInitiale : periodes[0] || "");
  const [envoi, setEnvoi] = useState(false);
  // Gardé ici : une relecture des notes (refus du serveur) ne l'efface pas.
  const [motif, setMotif] = useState("");

  const elevesClasse = useMemo(
    () => trierElevesAlpha(eleves.filter((e) => e.classe === classe), schoolInfo?.triEleves),
    [eleves, classe, schoolInfo?.triEleves],
  );
  const eleveIds = useMemo(() => elevesClasse.map((e) => e._id), [elevesClasse]);
  const { etat, notes, relire } = useNotesClasse({ section, annee, periode, classe: ouvert ? classe : "", eleveIds });
  // matieresForClasse change d'identité à chaque rendu du module École : on
  // recalcule quand les matières elles-mêmes changent.
  const cleMatieres = JSON.stringify(matieresForClasse(classe).map((m) => [m.nom, m.coefficient, m.nature]));
  const contexte = useMemo(
    () => (etat === "pret" ? preparerClasse({ eleves: elevesClasse, notes, matieresForClasse, classe, section }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [etat, notes, elevesClasse, classe, section, cleMatieres],
  );
  const nom = (e) => nomAffiche(e, schoolInfo?.triEleves);

  const enregistrer = async ({ bilan, ...ajustement }) => {
    setEnvoi(true);
    try {
      await ajusterNotes({
        ...ajustement, section, classe, annee, periode, motif: motif.trim(), resume: resumeAjustement(bilan, ajustement.lignes),
      });
      toast(t("gradeAdjust.done", { nb: ajustement.lignes.length }), "success");
      setMotif("");
      setOnglet("historique");
    } catch (e) {
      // Sans réponse, l'ajustement est peut-être passé : l'historique le dit.
      toast(e.sansReponse ? t("gradeAdjust.noAnswer") : e.message, "error");
      if (e.sansReponse) setOnglet("historique");
    } finally {
      setEnvoi(false);
      relire();
    }
  };

  const onglets = [...(ouvert ? ["classe", "repechage"] : []), "historique"];
  return (
    <Modale large titre={`⚖️ ${t("gradeAdjust.title")}`} fermer={fermer}><div style={{ textAlign: "start" }}>
      <div role="tablist" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 16 }}>
        {onglets.map((id) => (
          <button key={id} type="button" role="tab" aria-selected={onglet === id} onClick={() => setOnglet(id)} style={{
            border: `1.5px solid ${onglet === id ? C.blue : "var(--lc-border)"}`, background: onglet === id ? C.blue : "transparent",
            color: onglet === id ? "#fff" : "var(--lc-text)", borderRadius: 999, padding: "7px 16px", fontSize: 13, fontWeight: 700, cursor: "pointer",
          }}>{t(`gradeAdjust.tabs.${id}`)}</button>
        ))}
      </div>

      {modifiable && !ouvert && <div style={{ marginBottom: 12 }}><Avis>{t("gradeAdjust.closed")}</Avis></div>}

      {onglet === "historique" ? (
        <OngletHistorique section={section} annee={annee} eleves={eleves} nom={nom} schoolInfo={schoolInfo}
          peutAnnuler={modifiable} surAnnulation={relire} toast={toast} />
      ) : (
        <div style={{ display: "grid", gap: 14 }}>
          <div style={{ fontSize: 13, color: "var(--lc-text-muted)", lineHeight: 1.5 }}>{t(`gradeAdjust.intro.${onglet}`)}</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12 }}>
            <Selec label={t("gradeAdjust.class")} value={classe} onChange={(e) => setClasse(e.target.value)}>
              <option value="">{t("gradeAdjust.choose")}</option>
              {classes.map((c) => <option key={c} value={c}>{c}</option>)}
            </Selec>
            <Selec label={t("gradeAdjust.period")} value={periode} onChange={(e) => setPeriode(e.target.value)}>
              {periodes.map((p) => <option key={p} value={p}>{p}</option>)}
            </Selec>
          </div>
          {etat === "lecture" && <Chargement />}
          {etat === "erreur" && (
            <Avis ton="danger">{t("gradeAdjust.loadFailed")} <Btn sm v="ghost" onClick={relire}>{t("gradeAdjust.retry")}</Btn></Avis>
          )}
          {contexte && contexte.notes.length === 0 && <Avis>{t("gradeAdjust.noGrades")}</Avis>}
          {/* `key` : changer de classe ou de période repart d'un choix vide. */}
          {contexte && contexte.notes.length > 0 && (onglet === "classe"
            ? <OngletClasse key={`${classe}|${periode}`} contexte={contexte} plafond={plafond} schoolInfo={schoolInfo} section={section} nom={nom} motif={motif} setMotif={setMotif} envoi={envoi} enregistrer={enregistrer} />
            : <OngletRepechage key={`${classe}|${periode}`} contexte={contexte} plafond={plafond} section={section} nom={nom} motif={motif} setMotif={setMotif} envoi={envoi} enregistrer={enregistrer} />)}
        </div>
      )}
    </div></Modale>
  );
}
