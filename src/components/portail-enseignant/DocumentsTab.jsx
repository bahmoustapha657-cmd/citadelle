import { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { SchoolContext } from "../../contexts/SchoolContext";
import { compterSexes, tableauAges } from "../../documents-classe";
import { nomAffiche } from "../../ordre-eleves";
import { imprimerDocumentClasse, listeNominativeHTML, tableauAgesHTML } from "../../reports/documents-classe";
import { Btn, Card, Vide } from "../ui";
import { ServiceBalayage } from "./ServiceBalayage";

// Documents administratifs d'une classe : liste nominative, tableau des âges,
// service de balayage. Imprimés par le bureau du chef de section depuis le module
// École (ecole/DocumentsClasseTab) et, au primaire et à la maternelle, par le
// maître depuis son portail.
// Tout se calcule sur l'appareil avec les fiches déjà lues : ils s'impriment
// aussi sans réseau.
// `enseignantDe(classe)` : qui signe, { nomEns, titulaire, civilite }.
// `avecBalayage` : faux sur une année close, dont les équipes ne changent plus.
export function DocumentsTab({
  c1, mesClasses, eleves, joursOuvrables, schoolInfo = {}, annee = "", section = "", enseignantDe, ownerId = "", avecBalayage = true,
}) {
  const { t, i18n } = useTranslation();
  const { toast } = useContext(SchoolContext);
  const [classeChoisie, setClasse] = useState("");
  const [avecParents, setAvecParents] = useState(false);
  const classe = mesClasses.includes(classeChoisie) ? classeChoisie : (mesClasses[0] || "");
  const elevesClasse = eleves.filter((e) => e.classe === classe);
  const bilan = compterSexes(elevesClasse);
  const ages = tableauAges(elevesClasse, annee);
  const contexte = { classe, annee, schoolInfo, section, ...enseignantDe(classe) };

  const imprimer = (html) => {
    if (!imprimerDocumentClasse(html)) toast?.(t("teacher.register.popupBlocked"), "warning");
  };

  const cellule = { padding: "6px 8px", textAlign: "center" };
  const ligneAges = (cle, tete, l, gras = false) => (
    <tr key={cle} style={{ borderTop: "1px solid #e2e8f0", fontWeight: gras ? 900 : 400 }}>
      {tete}<td style={cellule}>{l.garcons}</td><td style={cellule}>{l.filles}</td><td style={{ ...cellule, fontWeight: 800 }}>{l.total}</td>
    </tr>
  );

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: c1, flex: 1 }}>{t("teacher.classDocs.title")}</h2>
        {mesClasses.length > 1 && (
          <select aria-label={t("teacher.classDocs.class")} value={classe} onChange={(e) => setClasse(e.target.value)}
            style={{ minHeight: 38, border: "1.5px solid #cbd5e1", borderRadius: 8, padding: "0 10px", fontSize: 14, fontWeight: 700, fontFamily: "inherit", background: "#fff" }}>
            {mesClasses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
      </div>
      {elevesClasse.length === 0 ? <Vide icone="🗂️" msg={t("teacher.students.noClass")} /> : (
        <>
          <p style={{ margin: "0 0 4px", fontSize: 13, color: "var(--lc-text-muted)" }}>{t("teacher.classDocs.intro")}</p>
          <p style={{ margin: "0 0 16px", fontSize: 13, fontWeight: 800 }}>
            {classe} · {t("teacher.classDocs.printCount", { count: bilan.total, garcons: bilan.garcons, filles: bilan.filles })}
          </p>

          <Document c1={c1} icone="📋" titre={t("teacher.classDocs.listTitle")} aide={t("teacher.classDocs.listHint")}
            action={<Btn sm v="blue" onClick={() => imprimer(listeNominativeHTML({ eleves: elevesClasse, avecParents, ...contexte }))}>🖨️ {t("teacher.classDocs.print")}</Btn>}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 32, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              <input type="checkbox" checked={avecParents} onChange={(e) => setAvecParents(e.target.checked)} style={{ width: 18, height: 18 }} />
              {t("teacher.classDocs.withParents")}
            </label>
            {avecParents && <div style={{ marginTop: 4, fontSize: 12, color: "#92400e", background: "#fef3c7", borderRadius: 8, padding: "6px 10px" }}>{t("teacher.classDocs.withParentsHint")}</div>}
          </Document>

          <Document c1={c1} icone="🎂" titre={t("teacher.classDocs.agesTitle")} aide={t("teacher.classDocs.agesHint")}
            action={<Btn sm v="blue" onClick={() => imprimer(tableauAgesHTML({ eleves: elevesClasse, ages, ...contexte }))}>🖨️ {t("teacher.classDocs.print")}</Btn>}>
            <table style={{ width: "100%", maxWidth: 480, borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ color: "#64748b", fontSize: 11.5 }}>
                  {["colAge", "colBirthYear", "colBoys", "colGirls", "colTotal"].map((c) => <th key={c} style={cellule}>{t(`teacher.classDocs.${c}`)}</th>)}
                </tr>
              </thead>
              <tbody>
                {ages.lignes.map((l) => ligneAges(l.age, <><td style={{ ...cellule, fontWeight: 800 }}>{t("teacher.classDocs.ageYears", { count: l.age })}</td><td style={cellule}>{l.naissance}</td></>, l))}
                {ages.aVerifier.length > 0 && ligneAges("inconnu", <td colSpan={2} style={cellule}>{t("teacher.classDocs.ageUnknown")}</td>, ages.sansAge)}
                {ligneAges("total", <td colSpan={2} style={cellule}>{t("teacher.classDocs.colTotal")}</td>, ages.totaux, true)}
              </tbody>
            </table>
            <div style={{ marginTop: 8, fontSize: 12, color: "#64748b" }}>
              {t("teacher.classDocs.ageRule", { year: ages.rentree })}
              {ages.moyenne !== null && ` ${t("teacher.classDocs.ageAverage", { age: ages.moyenne.toLocaleString(i18n.resolvedLanguage || i18n.language) })}`}
            </div>
            {ages.aVerifier.length > 0 && (
              <div style={{ marginTop: 8, fontSize: 12.5, color: "#92400e", background: "#fef3c7", borderRadius: 8, padding: "8px 10px" }}>
                ⚠️ {t("teacher.classDocs.agesCheck", {
                  count: ages.aVerifier.length, names: ages.aVerifier.map((e) => nomAffiche(e, schoolInfo.triEleves)).join(", "),
                })}
              </div>
            )}
          </Document>

          {avecBalayage && (
            <Document c1={c1} icone="🧹" titre={t("teacher.classDocs.sweepTitle")} aide={t("teacher.classDocs.sweepHint")}>
              <ServiceBalayage key={`${annee}|${classe}|${joursOuvrables.join()}`} eleves={elevesClasse} joursOuvrables={joursOuvrables} ownerId={ownerId}
                contexte={contexte} imprimer={imprimer} />
            </Document>
          )}
        </>
      )}
    </>
  );
}

function Document({ c1, icone, titre, aide, action = null, children }) {
  return (
    <Card style={{ marginBottom: 16 }}>
      <div style={{ padding: "12px 18px", borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 200px" }}>
          <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 900, color: c1 }}>{icone} {titre}</h3>
          <div style={{ marginTop: 2, fontSize: 12, color: "#64748b" }}>{aide}</div>
        </div>
        {action}
      </div>
      <div style={{ padding: "12px 18px 16px" }}>{children}</div>
    </Card>
  );
}
