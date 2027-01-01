import { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { SchoolContext } from "../../../contexts/SchoolContext";
import { estEvaluee, matieresEnseignees } from "../../../matiere-nature";
import { Btn, Modale } from "../../ui";
import { Puce, Question, Reponses } from "./Choix";
import { erreurMatiere, matiereDe, reponsesDe, suggestions } from "./matiere-form";
import { grandBouton, rangee } from "./styles";

const grandChamp = {
  width: "100%", boxSizing: "border-box", border: "2px solid var(--lc-border)", borderRadius: 12, padding: "13px 15px", fontSize: 17,
  background: "var(--lc-input-bg)", color: "var(--lc-text)",
};
const alerte = { margin: "9px 0 0", padding: "9px 13px", borderRadius: 10, fontSize: 14, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b" };

// Ajouter ou changer une matière : trois questions, des réponses à toucher, et
// une phrase qui redit ce qui va être enregistré. `matiere` : celle qu'on
// change, null pour un ajout. Le coefficient n'est demandé d'emblée qu'au
// secondaire ; le reste est rangé dans « Autres choix ».
export function MatiereFormulaire({ matiere = null, section, matieres, classes, predefinies, nbNotes = 0, enregistrer, fermer }) {
  const { t } = useTranslation();
  const { toast } = useContext(SchoolContext);
  const [r, setR] = useState(() => reponsesDe(matiere || {}));
  const [erreur, setErreur] = useState(""); // clé de erreurMatiere
  const [echec, setEchec] = useState("");
  const [enCours, setEnCours] = useState(false);
  const secondaire = section === "college" || section === "lycee";
  const repondre = (champs) => { setR((x) => ({ ...x, ...champs })); setErreur(""); setEchec(""); };

  const proposees = matiere ? [] : suggestions({ section, matieres, classes, predefinies });
  const disciplines = matieresEnseignees(matieres).filter((m) => m._id !== matiere?._id).map((m) => m.nom);
  if (r.rattachement && !disciplines.includes(r.rattachement)) disciplines.push(r.rattachement);

  const valider = async () => {
    const manque = erreurMatiere(r, matieres, matiere?._id);
    if (manque) { setErreur(manque); return; }
    const champs = matiereDe(r);
    if (matiere && nbNotes > 0 && champs.nom !== matiere.nom
      && !window.confirm(t("matieresEcole.form.renommer", { ancien: matiere.nom, count: nbNotes }))) return;
    setEnCours(true);
    try {
      await enregistrer(matiere ? { ...matiere, ...champs } : champs);
      toast(t(matiere ? "matieresEcole.form.changee" : "matieresEcole.form.ajoutee", { nom: champs.nom }), "success");
      fermer();
    } catch (e) {
      setEchec(e?.message || "?");
      setEnCours(false);
    }
  };

  const ouEst = r.partout ? t("matieresEcole.form.resumeToutes") : t("matieresEcole.form.resumeClasses", { liste: r.classes.join(", ") || "…" });
  const message = (cle) => erreur === cle && <p role="alert" style={alerte}>👉 {t(`matieresEcole.form.erreurs.${cle}`, { nom: r.nom.trim() })}</p>;
  const questionCompte = r.notes && (
    <Question numero={secondaire ? 4 : null} titre={t("matieresEcole.form.qCompte")}>
      <Reponses valeur={r.compte > 1} choisir={(plus) => repondre({ compte: plus ? Math.max(2, r.compte) : 1 })} options={[
        { v: false, icone: "🟰", titre: t("matieresEcole.form.compteNon") },
        { v: true, icone: "⬆️", titre: t("matieresEcole.form.compteOui") },
      ]} />
      {r.compte > 1 && (
        <div style={{ ...rangee, alignItems: "center", marginTop: 10, fontSize: 15 }}>
          <Btn v="ghost" aria-label={t("matieresEcole.form.moins")} onClick={() => repondre({ compte: Math.max(2, r.compte - 1) })}>➖</Btn>
          <strong>{t("matieresEcole.form.compteFois", { count: r.compte })}</strong>
          <Btn v="ghost" aria-label={t("matieresEcole.form.plus")} onClick={() => repondre({ compte: r.compte + 1 })}>➕</Btn>
        </div>
      )}
    </Question>
  );

  return (
    <Modale large titre={matiere ? t("matieresEcole.form.titreChange", { nom: matiere.nom }) : t("matieresEcole.ajouter")} fermer={enCours ? () => {} : fermer}>
      <div style={{ textAlign: "start" }} data-testid="matiere-formulaire">
        <Question numero={1} titre={t("matieresEcole.form.qNom")}>
          <input style={grandChamp} value={r.nom} maxLength={80} autoFocus={!matiere} aria-label={t("matieresEcole.form.qNom")}
            placeholder={t("matieresEcole.form.exemple")} onChange={(e) => repondre({ nom: e.target.value })} />
          {message("nom")}{message("existe")}
          {proposees.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 13.5, marginBottom: 7, color: "var(--lc-text-muted)" }}>{t("matieresEcole.form.suggestions")}</div>
              <div style={{ ...rangee, maxHeight: 142, overflowY: "auto" }}>
                {proposees.map((m) => <Puce key={m.nom} actif={r.nom === m.nom} onClick={() => repondre(reponsesDe(m))}>{m.nom}</Puce>)}
              </div>
            </div>
          )}
        </Question>

        <Question numero={2} titre={t("matieresEcole.form.qNotes")}>
          <Reponses valeur={r.notes} choisir={(notes) => repondre({ notes })} options={[
            { v: true, icone: "📝", titre: t("matieresEcole.form.notesOui"), aide: t("matieresEcole.form.notesOuiAide") },
            { v: false, icone: "📖", titre: t("matieresEcole.form.notesNon"), aide: t("matieresEcole.form.notesNonAide") },
          ]} />
          {matiere && estEvaluee(matiere) && !r.notes && <p role="alert" style={alerte}>⚠️ {t("matieresEcole.form.plusDeNotes")}</p>}
        </Question>

        <Question numero={3} titre={t("matieresEcole.form.qClasses")}>
          {classes.length === 0 ? <p style={{ margin: 0, fontSize: 14 }}>{t("matieresEcole.form.sansClasse")}</p> : (
            <>
              <Reponses valeur={r.partout} choisir={(partout) => repondre({ partout })} options={[
                { v: true, icone: "🏫", titre: t("matieresEcole.form.toutes"), aide: t("matieresEcole.form.toutesAide") },
                { v: false, icone: "👆", titre: t("matieresEcole.form.certaines"), aide: t("matieresEcole.form.certainesAide") },
              ]} />
              {!r.partout && (
                <div style={{ ...rangee, marginTop: 10 }}>
                  {classes.map(({ nom }) => {
                    const prise = r.classes.includes(nom);
                    return <Puce key={nom} actif={prise} onClick={() => repondre({ classes: prise ? r.classes.filter((c) => c !== nom) : [...r.classes, nom] })}>{nom}</Puce>;
                  })}
                </div>
              )}
              {message("classes")}
            </>
          )}
        </Question>

        {secondaire && questionCompte}
        {r.notes && (
          <details style={{ marginBottom: 18 }} open={!!matiere && (!r.heure || !!r.rattachement || (!secondaire && r.compte > 1))}>
            <summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 700, marginBottom: 14, color: "var(--lc-text-muted)" }}>{t("matieresEcole.form.autresChoix")}</summary>
            {!secondaire && questionCompte}
            <Question titre={t("matieresEcole.form.qHeure")}>
              <Reponses valeur={r.heure} choisir={(heure) => repondre({ heure })} options={[
                { v: true, icone: "🗓️", titre: t("matieresEcole.form.heureOui") },
                { v: false, icone: "✍️", titre: t("matieresEcole.form.heureNon"), aide: t("matieresEcole.form.heureNonAide") },
              ]} />
            </Question>
            {(secondaire || r.rattachement) && (
              <Question titre={t("matieresEcole.form.qProf")}>
                <select style={{ ...grandChamp, fontSize: 15 }} aria-label={t("matieresEcole.form.qProf")} value={r.rattachement} onChange={(e) => repondre({ rattachement: e.target.value })}>
                  <option value="">{t("matieresEcole.form.profAucun")}</option>
                  {disciplines.map((nom) => <option key={nom} value={nom}>{t("matieresEcole.form.profDe", { nom })}</option>)}
                </select>
                <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "var(--lc-text-muted)" }}>{t("matieresEcole.form.profAide")}</p>
              </Question>
            )}
          </details>
        )}

        {r.nom.trim() && (
          <p style={{ margin: "0 0 14px", padding: "11px 15px", borderRadius: 12, background: "#eff6ff", border: "1px solid #bfdbfe", color: "#1e3a8a", fontSize: 15 }}>
            ➡️ <strong>{r.nom.trim()}</strong> : {t(r.notes ? "matieresEcole.form.resumeNotes" : "matieresEcole.form.resumeSans")}, {ouEst}.
          </p>
        )}
        {echec && <p role="alert" style={{ ...alerte, margin: "0 0 14px" }}>⚠️ {t("matieresEcole.form.echec", { erreur: echec })}</p>}
        <div style={{ ...rangee, justifyContent: "flex-end", alignItems: "center" }}>
          <Btn v="ghost" disabled={enCours} onClick={fermer}>{t("common.cancel")}</Btn>
          <button type="button" disabled={enCours} onClick={valider} style={{ ...grandBouton, opacity: enCours ? 0.6 : 1 }}>
            {enCours ? t("matieresEcole.form.enCours") : `✅ ${t("common.save")}`}
          </button>
        </div>
      </div>
    </Modale>
  );
}
