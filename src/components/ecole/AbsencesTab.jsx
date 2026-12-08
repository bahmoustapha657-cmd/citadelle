import { useContext, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { C, getSectionLabel } from "../../constants";
import { SchoolContext } from "../../contexts/SchoolContext";
import { useFirestore } from "../../hooks/useFirestore";
import { Btn, Card, Chargement, Vide } from "../ui";
import { nomAffiche } from "../../ordre-eleves";
import { aUnePhoto, initiales } from "../../identite-enfant";
import { PhotoEleve } from "../identite-enfant/PhotoEleve";
import { getJoursOuvrables } from "./edt/edt-utils";
import { sectionParCours } from "../portail-enseignant/seances";
import { joursDeConge, libelleDate, libelleMois } from "../portail-enseignant/registre-mensuel";
import { imprimerTableauxAbsences } from "../../reports/tableau-absences";
import {
  NOMBRES_ABSENTS, NOMBRE_ABSENTS_DEFAUT, disciplineDe, mesureAbsence, periodeAbsencesParDefaut, periodesAbsences,
  tableauAbsencesSection, tableauxAbsencesParClasse,
} from "./absences-tab/classement-absences";

// Valeur du sélecteur de classe pour le tableau de toute la section.
const SECTION = "__section__";
const ROUGE = "#b91c1c";
const selectStyle = { border: "1px solid #b0c4d8", borderRadius: 7, padding: "6px 10px", fontSize: 12, background: "#fff" };

// Tableau des absences : les élèves les plus absents SANS JUSTIFICATION, de
// chaque classe et de toute la section, sur une semaine, un mois ou depuis la
// rentrée. Lu au lever des couleurs, puis une affiche par classe remise aux
// titulaires. Mêmes comptes que le registre d'appel (classement-absences.js).
export function AbsencesTab({
  eleves = [], absences = [], emplois = [], classes = [], section = "", anneeConsultee = "",
  chargement = false, peutImprimer = false,
}) {
  const { t, i18n } = useTranslation();
  const langue = i18n.resolvedLanguage || i18n.language || "fr";
  const { schoolInfo = {}, toast } = useContext(SchoolContext);
  // Congés du calendrier scolaire : jours sans classe, qui ne comptent pas.
  const { items: evenements } = useFirestore("evenements");
  const tri = schoolInfo?.triEleves;
  const annee = anneeConsultee || schoolInfo.anneeScolaire || "";

  const periodes = useMemo(() => periodesAbsences(annee), [annee]);
  const [periodeChoisie, setPeriode] = useState("");
  const periode = periodes.find((p) => p.id === periodeChoisie)
    || periodes.find((p) => p.id === periodeAbsencesParDefaut(periodes)) || periodes[0];
  const [filtre, setFiltre] = useState("all");
  const [nombre, setNombre] = useState(NOMBRE_ABSENTS_DEFAUT);

  const libelleSection = getSectionLabel(section);
  const conges = useMemo(() => joursDeConge(evenements, libelleSection), [evenements, libelleSection]);
  const joursOuvrables = useMemo(() => getJoursOuvrables(schoolInfo, section), [schoolInfo, section]);
  const nomsClasses = useMemo(() => classes.map((c) => c.nom).filter(Boolean), [classes]);

  const parClasse = useMemo(() => (periode ? tableauxAbsencesParClasse({
    eleves, incidents: absences, debut: periode.debut, fin: periode.fin, joursOuvrables, conges,
    emplois, parCours: sectionParCours(section), nombre, classes: nomsClasses, tri,
  }) : []), [eleves, absences, periode, joursOuvrables, conges, emplois, section, nombre, nomsClasses, tri]);
  const tableauSection = useMemo(
    () => (filtre === SECTION ? tableauAbsencesSection(parClasse, { nombre, tri }) : null),
    [filtre, parClasse, nombre, tri],
  );

  const libellePeriode = (p) => {
    if (!p) return "";
    if (p.id === "semaine") return t("school.absenceBoard.periods.thisWeek");
    if (p.id === "semaine-precedente") return t("school.absenceBoard.periods.lastWeek");
    if (p.type === "annee") return t("school.absenceBoard.periods.sinceStart");
    // « décembre 2026 » → « Décembre 2026 » (en tête de liste seulement).
    const mois = libelleMois(p.mois, langue);
    return mois.charAt(0).toLocaleUpperCase(langue) + mois.slice(1);
  };
  // Ce que l'affiche écrit sous le titre : des dates, pas « cette semaine ».
  const periodeImprimee = (p) => {
    if (!p) return "";
    if (p.type === "semaine") return t("school.absenceBoard.periods.weekRange", { from: libelleDate(p.debut, langue), to: libelleDate(p.fin, langue) });
    if (p.type === "annee") return t("school.absenceBoard.periods.sinceStartUntil", { date: libelleDate(p.fin, langue) });
    return t("school.absenceBoard.periods.monthOf", { month: libelleMois(p.mois, langue) });
  };
  const mesure = (l, unite) => mesureAbsence(l, unite, t, langue);

  const affichees = filtre === "all" || filtre === SECTION ? parClasse : parClasse.filter((tb) => tb.classe === filtre);
  // Une affiche dès qu'il y a un absent ou un élève signalé (encadré Discipline).
  const aAfficher = (tb) => Boolean(tb?.classement.length || tb?.discipline.length);
  const aImprimer = affichees.filter(aAfficher);
  // La photo voyage avec la ligne (initiales si l'élève n'en a pas).
  const versAffiche = (classement) => classement.map((l) => ({
    nom: nomAffiche(l.eleve, tri), classe: l.eleve.classe, photo: l.eleve.photo || "", initiales: initiales(l.eleve), rang: l.rang, valeur: l.valeur, joursNJ: l.joursNJ, heures: l.heures,
    retards: l.retards, renvois: l.renvois, sanctions: l.sanctions, avertissements: l.avertissements, autres: l.autres,
  }));
  const options = { periodeLabel: periodeImprimee(periode), portee: libelleSection, annee };
  const imprimer = (affiches) => {
    if (!imprimerTableauxAbsences(affiches, schoolInfo, options) && toast) toast(t("school.absenceBoard.printBlocked"), "warning");
  };
  const imprimerClasses = (tableaux) => imprimer(tableaux.map((tb) => ({
    classe: tb.classe, unite: tb.unite, classement: versAffiche(tb.classement), concernes: tb.concernes, effectif: tb.effectif,
    discipline: versAffiche(tb.discipline), disciplineTotal: tb.disciplineTotal,
  })));
  const imprimerSection = () => tableauSection && imprimer([{
    unite: tableauSection.unite, classement: versAffiche(tableauSection.classement),
    concernes: tableauSection.concernes, effectif: tableauSection.effectif,
    discipline: versAffiche(tableauSection.discipline), disciplineTotal: tableauSection.disciplineTotal,
  }]);

  // Alignement explicite : #root centre le texte par défaut (index.css).
  return (
    <div style={{ textAlign: "start" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
        <strong style={{ fontSize: 14, color: C.blueDark, flex: 1, minWidth: 180 }}>📢 {t("school.absenceBoard.title")}</strong>
        <select value={periode?.id || ""} onChange={(ev) => setPeriode(ev.target.value)} style={selectStyle}
          aria-label={t("school.absenceBoard.period")}>
          {periodes.map((p) => <option key={p.id} value={p.id}>{libellePeriode(p)}</option>)}
        </select>
        <select value={filtre} onChange={(ev) => setFiltre(ev.target.value)} style={selectStyle} aria-label={t("school.absenceBoard.class")}>
          <option value="all">{t("school.absenceBoard.allClasses")}</option>
          {parClasse.map((tb) => <option key={tb.classe} value={tb.classe}>{tb.classe}</option>)}
          <option value={SECTION}>🏫 {t("school.absenceBoard.wholeSection")}</option>
        </select>
        <select value={nombre} onChange={(ev) => setNombre(Number(ev.target.value))} style={selectStyle} aria-label={t("school.absenceBoard.count")}>
          {NOMBRES_ABSENTS.map((n) => (
            <option key={n} value={n}>{t(filtre === SECTION ? "school.absenceBoard.firstSection" : "school.absenceBoard.firstPerClass", { count: n })}</option>
          ))}
        </select>
        {peutImprimer && (filtre === SECTION
          ? <Btn v="danger" disabled={!aAfficher(tableauSection)} onClick={imprimerSection}>
              🖨️ {t("school.absenceBoard.printOne")}
            </Btn>
          : <Btn v="danger" disabled={!aImprimer.length} title={t("school.absenceBoard.printHint")} onClick={() => imprimerClasses(aImprimer)}>
              🖨️ {aImprimer.length <= 1 ? t("school.absenceBoard.printOne") : t("school.absenceBoard.printAll", { count: aImprimer.length })}
            </Btn>)}
      </div>
      <p style={{ margin: "0 0 14px", fontSize: 12, color: "#6b7280" }}>
        {t(filtre === SECTION ? "school.absenceBoard.introSection" : "school.absenceBoard.intro", { count: nombre, period: periodeImprimee(periode) })}
        {" "}{t("school.absenceBoard.rule")}
      </p>

      {chargement ? <Chargement />
        : filtre === SECTION
          ? <Card>
              <EnTete titre={libelleSection} concernes={tableauSection?.concernes || 0} effectif={tableauSection?.effectif || 0} t={t} />
              <ListeAbsents classement={tableauSection?.classement || []} unite={tableauSection?.unite} mesure={mesure} tri={tri} avecClasse
                vide={t("school.absenceBoard.noneSection")} t={t} />
              <EncadreDiscipline lignes={tableauSection?.discipline || []} total={tableauSection?.disciplineTotal || 0} tri={tri} avecClasse t={t} />
            </Card>
          : affichees.length === 0
            ? <Vide icone="📢" msg={t("school.absenceBoard.noClasses")} />
            : <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))", gap: 14 }}>
                {affichees.map((tb) => (
                  <Card key={tb.classe}>
                    <EnTete titre={tb.classe} concernes={tb.concernes} effectif={tb.effectif} t={t}
                      action={peutImprimer && (
                        <Btn sm v="ghost" disabled={!aAfficher(tb)} title={t("school.absenceBoard.printClass", { classe: tb.classe })}
                          onClick={() => imprimerClasses([tb])}>🖨️</Btn>
                      )} />
                    <ListeAbsents classement={tb.classement} unite={tb.unite} mesure={mesure} tri={tri}
                      vide={t("school.absenceBoard.noneClass")} t={t} />
                    <EncadreDiscipline lignes={tb.discipline} total={tb.disciplineTotal} tri={tri} t={t} />
                  </Card>
                ))}
              </div>}
    </div>
  );
}

function EnTete({ titre, concernes, effectif, action, t }) {
  return (
    <div style={{ background: `linear-gradient(90deg,${C.blueDark},#334155)`, color: "#fff", padding: "9px 14px", display: "flex", alignItems: "center", gap: 8 }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ fontWeight: 800, fontSize: 14 }}>{titre}</span>
        <span style={{ fontSize: 11, opacity: 0.9, marginInlineStart: 8 }}>
          {t("school.absenceBoard.concerned", { count: concernes, total: effectif })}
        </span>
      </span>
      {action}
    </div>
  );
}

// Couleur de chaque fait de discipline signalé sous le nom.
const COULEURS_DISCIPLINE = {
  renvois: ["#f5f3ff", "#6d28d9"], sanctions: ["#fef2f2", ROUGE], avertissements: ["#fffbeb", "#b45309"], autres: ["#f1f5f9", "#475569"],
};

// Les plus absents d'une classe (ou de la section, avec la classe sous le
// nom). La photo de chacun, comme sur l'affiche, dès qu'un élève de la liste
// en a une (les autres gardent leurs initiales). Sous le nom, la discipline
// de la période (renvois, sanctions…) ; à droite, en grand ce qui classe, en
// petit l'autre mesure (les jours sous les heures au secondaire).
function ListeAbsents({ classement, unite, mesure, tri, avecClasse = false, vide, t }) {
  if (!classement.length) return <p style={{ margin: 0, padding: "18px 14px", fontSize: 12, color: "#15803d", textAlign: "center" }}>{vide}</p>;
  const avecPhotos = classement.some((l) => aUnePhoto(l.eleve));
  return (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <tbody>{classement.map((l) => (
        <tr key={l.eleve._id} style={{ borderBottom: "1px solid #f1f5f9", verticalAlign: "top" }}>
          <td style={{ padding: "8px 10px", width: 34 }}>
            <span style={{ display: "inline-flex", width: 24, height: 24, borderRadius: "50%", background: ROUGE, color: "#fff", fontSize: 12, fontWeight: 800, alignItems: "center", justifyContent: "center" }}>{l.rang}</span>
          </td>
          {avecPhotos && <td style={{ padding: "6px 0", width: 36 }}><PhotoEleve eleve={l.eleve} largeur={34}/></td>}
          <td style={{ padding: "8px 6px", fontWeight: 800, color: C.blueDark, fontSize: 13 }}>
            {nomAffiche(l.eleve, tri)}
            {avecClasse && <div style={{ fontSize: 11, fontWeight: 600, color: "#64748b" }}>{l.eleve.classe}</div>}
            <PucesDiscipline ligne={l} t={t} style={{ display: "flex", marginTop: 4 }} />
          </td>
          <td style={{ padding: "8px 6px", textAlign: "end", whiteSpace: "nowrap", verticalAlign: "top" }}>
            <div style={{ fontWeight: 900, fontSize: 14, color: ROUGE }}>{mesure(l, unite).grand}</div>
            {mesure(l, unite).petit && <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b" }}>{mesure(l, unite).petit}</div>}
          </td>
          <td style={{ padding: "8px 10px", textAlign: "end", whiteSpace: "nowrap", fontSize: 11, color: "#64748b" }}>
            {l.retards ? t("school.absenceBoard.lates", { count: l.retards }) : ""}
          </td>
        </tr>
      ))}</tbody>
    </table>
  );
}

// Faits de discipline d'un élève, une pastille colorée chacun.
function PucesDiscipline({ ligne, t, style }) {
  const faits = disciplineDe(ligne, t);
  if (!faits.length) return null;
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 4, ...style }}>
      {faits.map(({ cle, texte }) => (
        <span key={cle} style={{ fontSize: 10.5, fontWeight: 700, borderRadius: 5, padding: "1px 6px",
          background: COULEURS_DISCIPLINE[cle][0], color: COULEURS_DISCIPLINE[cle][1] }}>{texte}</span>
      ))}
    </span>
  );
}

// Encadré « Discipline » : les élèves signalés (renvoi, sanction,
// avertissement…) qui ne sont pas au tableau des absents ci-dessus.
function EncadreDiscipline({ lignes, total, tri, avecClasse = false, t }) {
  if (!lignes.length) return null;
  const avecPhotos = lignes.some((l) => aUnePhoto(l.eleve));
  return (
    <div style={{ margin: "4px 10px 12px", border: "1.5px solid #cbd5e1", borderRadius: 8, background: "#f8fafc", padding: "8px 10px" }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: C.blueDark }}>⚖️ {t("school.absenceBoard.disciplineBox.title")}</div>
      <div style={{ fontSize: 10.5, color: "#64748b", margin: "2px 0 4px" }}>{t("school.absenceBoard.disciplineBox.hint")}</div>
      {lignes.map((l) => (
        <div key={l.eleve._id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, padding: "5px 0", borderTop: "1px solid #e2e8f0" }}>
          {avecPhotos && <PhotoEleve eleve={l.eleve} largeur={24}/>}
          <span style={{ fontWeight: 800, fontSize: 12.5, color: C.blueDark }}>{nomAffiche(l.eleve, tri)}</span>
          {avecClasse && <span style={{ fontSize: 11, fontWeight: 600, color: "#64748b" }}>{l.eleve.classe}</span>}
          <PucesDiscipline ligne={l} t={t} style={{ marginInlineStart: "auto" }} />
        </div>
      ))}
      {total > lignes.length && (
        <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>{t("school.absenceBoard.disciplineBox.more", { count: total - lignes.length })}</div>
      )}
    </div>
  );
}
