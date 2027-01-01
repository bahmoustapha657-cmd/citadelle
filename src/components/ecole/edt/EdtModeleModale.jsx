import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../../constants";
import { Btn, Modale } from "../../ui";
import { EdtSemaine } from "../../edt-portail/EdtSemaine";
import { debutDeJournee, dureeLisible, matieresDeLaClasse, separerCreneaux } from "../../../propositions-edt";
import { ORGANISATIONS, comparerAuPlan, modelePourClasse } from "../../../programme-primaire";
import { poserModele } from "./edt-modele";

const encadre = { borderRadius: 10, padding: "9px 13px", fontSize: 13, lineHeight: 1.5, margin: "0 0 10px" };
const info = { ...encadre, background: "#eff6ff", border: "1px solid #bfdbfe", color: "#1e3a8a" };
const attention = { ...encadre, background: "#fffbeb", border: "1px solid #fcd34d", color: "#92400e" };

// Un cours sans place : « Lundi 10:15 Calcul ».
const coursEnClair = (liste, t) => liste.map((c) => `${t(`weekdays.${c.jour}`, c.jour)} ${c.heureDebut} ${c.matiere}`).join(", ");

// Primaire, direction : l'emploi du temps modèle du niveau de la classe, dans
// l'organisation de l'école (matin, matin et soir, groupe du soir). On le voit
// avant de le mettre en place ; les heures des intervenants ne bougent pas.
export function EdtModeleModale({ h, classes, ens, emplois, matieres, ajEmp, supEmp, canEdit, fermer }) {
  const { t } = useTranslation();
  const { classeEdtActuelle: classe, emploisClasse, titulaire, jours, toast } = h;
  const [organisation, setOrganisation] = useState("matin");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");

  const { bloques, remplacables } = useMemo(() => separerCreneaux(emploisClasse, titulaire, ens), [emploisClasse, titulaire, ens]);
  const siennes = useMemo(() => matieresDeLaClasse(matieres, classe), [matieres, classe]);
  const modele = useMemo(() => modelePourClasse({
    classe, organisation, matieres: siennes, bloques, jours, debutJournee: debutDeJournee(emplois, ens, classes),
  }), [classe, organisation, siennes, bloques, jours, emplois, ens, classes]);
  if (!modele) return null;

  const { niveau, creneaux, aReplacer, joursFermes } = modele;
  const inconnues = [...new Set(creneaux.filter((c) => c.type !== "recreation" && !siennes.includes(c.matiere)).map((c) => c.matiere))];
  const ecarts = comparerAuPlan(niveau, organisation);
  // Remplacer supprime des créneaux : même droit que le bouton « Supprimer ».
  const interdit = remplacables.length > 0 && !canEdit;

  const poser = async () => {
    if (remplacables.length && !window.confirm(t("modeleEdt.remplacerConfirm", { classe, count: remplacables.length }))) return;
    setEnCours(true);
    setErreur("");
    try {
      const restes = await poserModele({ creneaux, classe, titulaire, anciens: remplacables, ajEmp, supEmp });
      if (restes) toast(t("modeleEdt.restes", { count: restes }), "warning");
      else toast(t("modeleEdt.pose", { classe }), "success");
      fermer();
    } catch (e) {
      setErreur(t("modeleEdt.echec", { erreur: e?.message || "" }));
      setEnCours(false);
    }
  };

  return (
    <Modale xlarge titre={t("modeleEdt.titre", { classe })} fermer={enCours ? () => {} : fermer}>
      <div style={{ textAlign: "start" }}>
        <p style={{ margin: "0 0 10px", fontSize: 13 }}>{t("modeleEdt.intro", { niveau })}</p>
        <div role="radiogroup" aria-label={t("modeleEdt.choix")} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 8, marginBottom: 12 }}>
          {ORGANISATIONS.map(({ cle, icone }) => (
            <button key={cle} type="button" role="radio" aria-checked={organisation === cle} disabled={enCours} onClick={() => setOrganisation(cle)} style={{
              textAlign: "start", padding: "10px 13px", borderRadius: 12, cursor: "pointer", font: "inherit", color: "var(--lc-text)", background: "var(--lc-surface)",
              border: `2px solid ${organisation === cle ? C.blue : "var(--lc-border)"}`,
            }}>
              <strong style={{ display: "block", fontSize: 13.5 }}>{icone} {t(`modeleEdt.organisations.${cle}.titre`)}</strong>
              <span style={{ fontSize: 12, color: "var(--lc-text-muted)" }}>{t(`modeleEdt.organisations.${cle}.aide`)}</span>
            </button>
          ))}
        </div>

        {bloques.length > 0 && <p style={info}>🔒 {t("modeleEdt.intervenants", { count: bloques.length })}</p>}
        {!titulaire && <p style={attention}>⚠️ {t("modeleEdt.sansTitulaire")}</p>}
        {joursFermes.length > 0 && <p style={attention}>⚠️ {t("modeleEdt.joursFermes", { jours: joursFermes.map((j) => t(`weekdays.${j}`, j)).join(", ") })}</p>}
        {aReplacer.length > 0 && <p style={attention}>⚠️ {t("modeleEdt.aReplacer", { liste: coursEnClair(aReplacer, t) })}</p>}
        {inconnues.length > 0 && <p style={info}>📚 {t("modeleEdt.inconnues", { liste: inconnues.join(", ") })}</p>}

        <EdtSemaine key={organisation} emplois={[...creneaux, ...bloques]} joursOuvrables={jours} mode="parent" c1={C.blue} />

        <details style={{ margin: "12px 0", fontSize: 13 }}>
          <summary style={{ cursor: "pointer", fontWeight: 700 }}>{t("modeleEdt.comparer")}</summary>
          <p style={{ margin: "6px 0", fontSize: 12, color: "var(--lc-text-muted)" }}>{t("modeleEdt.comparerAide")}</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: "4px 18px" }}>
            {ecarts.map((e) => (
              <div key={e.matiere} style={{ display: "flex", justifyContent: "space-between", gap: 8, borderBottom: "1px solid var(--lc-border-soft)", padding: "3px 0", fontWeight: e.modele === e.officiel ? 400 : 700 }}>
                <span>{e.matiere}</span>
                <span style={{ whiteSpace: "nowrap" }}>{dureeLisible(e.modele)}{e.modele !== e.officiel && ` / ${dureeLisible(e.officiel)}`}</span>
              </div>
            ))}
          </div>
        </details>

        {interdit && <p style={attention}>🔒 {t("modeleEdt.interdit")}</p>}
        {erreur && <p role="alert" style={{ ...encadre, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b" }}>⚠️ {erreur}</p>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
          <Btn v="ghost" disabled={enCours} onClick={fermer}>{t("common.cancel")}</Btn>
          <Btn v="success" disabled={enCours || interdit} onClick={poser}>{enCours ? t("modeleEdt.enCours") : `✅ ${t("modeleEdt.poser", { classe })}`}</Btn>
        </div>
      </div>
    </Modale>
  );
}
