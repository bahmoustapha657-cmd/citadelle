import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { C, estSorti } from "../../../constants";
import { nomAffiche, trierElevesAlpha } from "../../../ordre-eleves";
import { Btn, Input, Modale, Selec } from "../../ui";
import { nomEnseignant } from "../edt/edt-titulaire";
import { creneauxDeLAutre, nomSuggere, planPartage, titulaireActuel } from "./partage-classe";

const NOUVELLE = "__nouvelle__";

// « 👥 Partager les élèves » d'une classe sans maître entre deux enseignants :
// les élèves cochés passent dans une autre classe (créée au besoin), chaque
// classe tenue par UNE maîtresse, qui ne voit que ses élèves. Cf.
// partage-classe.js.
export function PartageModale({ source, classes = [], eleves = [], ens = [], emplois = [], matieres = [], triEleves, partager, toast, fermer }) {
  const { t } = useTranslation();
  const autres = classes.filter((c) => c._id !== source._id);
  const [choixCible, setChoixCible] = useState(NOUVELLE);
  const [nomNouvelle, setNomNouvelle] = useState(() => nomSuggere(source.nom, classes));
  const [ficheSourceId, setFicheSourceId] = useState(() => titulaireActuel(source.nom, ens, classes)?._id || "");
  const [ficheCibleId, setFicheCibleId] = useState("");
  const [coches, setCoches] = useState(() => new Set());
  const [enCours, setEnCours] = useState(false);

  const elevesSource = useMemo(
    () => trierElevesAlpha(eleves.filter((e) => e.classe === source.nom && !estSorti(e)), triEleves),
    [eleves, source.nom, triEleves],
  );
  const cibleNom = choixCible === NOUVELLE ? nomNouvelle : choixCible;
  const fiches = [...ens].sort((a, b) => nomEnseignant(a).localeCompare(nomEnseignant(b), "fr"));
  const plan = planPartage({
    source, cibleNom, eleveIds: [...coches], ficheSourceId, ficheCibleId,
    ens, classes, eleves: elevesSource, matieres,
  });
  const fiche = (id) => ens.find((e) => e._id === id) || null;
  const fSource = fiche(ficheSourceId);
  const fCible = fiche(ficheCibleId);
  const nomCible = plan.cible || String(cibleNom).trim();

  // Une maîtresse qui a cours dans l'autre classe en verrait encore les
  // élèves : on le dit, avec le moyen d'y remédier (bandeau de l'EDT).
  const restes = [
    fCible && { classe: source.nom, de: fCible, a: fSource, n: creneauxDeLAutre(emplois, source.nom, nomEnseignant(fCible)).length },
    fSource && nomCible && { classe: nomCible, de: fSource, a: fCible, n: creneauxDeLAutre(emplois, nomCible, nomEnseignant(fSource)).length },
  ].filter((r) => r && r.n > 0);

  const choisirCible = (valeur) => {
    setChoixCible(valeur);
    const existante = classes.find((c) => c.nom === valeur);
    setFicheCibleId(existante ? titulaireActuel(existante.nom, ens, classes)?._id || "" : "");
  };
  const basculer = (id) => setCoches((avant) => {
    const apres = new Set(avant);
    if (apres.has(id)) apres.delete(id); else apres.add(id);
    return apres;
  });
  const cocher = (liste) => setCoches(new Set(liste.map((e) => e._id)));

  const valider = async () => {
    if (plan.erreur || enCours) return;
    setEnCours(true);
    try {
      // i18n-ignore — ligne du journal (texte rangé par categorieDe)
      const resume = `${plan.eleves.length} élève(s) de ${source.nom} → ${plan.cible}${fCible ? ` (${nomEnseignant(fCible)})` : ""}`;
      await partager(plan, resume);
      toast(t("school.classes.shareDone", { count: plan.eleves.length, class: plan.cible }), "success");
      fermer();
    } catch (e) {
      toast(t("school.classes.shareFailed", { error: e?.message || String(e) }), "error");
    } finally {
      setEnCours(false);
    }
  };

  const optionsFiches = (exclureId) => fiches.filter((e) => e._id !== exclureId)
    .map((e) => <option key={e._id} value={e._id}>{nomEnseignant(e)}</option>);
  const note = (couleur, texte, cle) => (
    <div key={cle} style={{ fontSize: 11.5, color: couleur, marginTop: 6, lineHeight: 1.45 }}>{texte}</div>
  );

  return (
    <Modale titre={t("school.classes.shareTitle", { class: source.nom })} fermer={fermer} large>
      <p style={{ fontSize: 12.5, color: C.blueDark, margin: "0 0 12px", lineHeight: 1.5 }}>{t("school.classes.shareIntro")}</p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Selec label={t("school.classes.shareTeacherOf", { class: source.nom })} value={ficheSourceId} onChange={(e) => setFicheSourceId(e.target.value)}>
          <option value="">{t("school.classes.unchanged")}</option>
          {optionsFiches(ficheCibleId)}
        </Selec>
        <div />
        <Selec label={t("school.classes.shareTarget")} value={choixCible} onChange={(e) => choisirCible(e.target.value)}>
          <option value={NOUVELLE}>{t("school.classes.shareNewClass")}</option>
          {autres.map((c) => <option key={c._id} value={c.nom}>{c.nom}</option>)}
        </Selec>
        {choixCible === NOUVELLE
          ? <Input label={t("school.classes.shareNewName")} value={nomNouvelle} onChange={(e) => setNomNouvelle(e.target.value)} />
          : <div />}
        <Selec label={t("school.classes.shareTeacherOf", { class: nomCible || "…" })} value={ficheCibleId} onChange={(e) => setFicheCibleId(e.target.value)}>
          <option value="">{choixCible === NOUVELLE ? t("school.classes.noTeacher") : t("school.classes.unchanged")}</option>
          {optionsFiches(ficheSourceId)}
        </Selec>
      </div>

      <div style={{ marginTop: 14, border: "1px solid #dbe4ee", borderRadius: 10, overflow: "hidden" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 12px", background: "#f0f7ff" }}>
          <strong style={{ fontSize: 12.5, color: C.blueDark }}>
            {t("school.classes.shareChecked", { count: coches.size, total: elevesSource.length, class: nomCible || "…" })}
          </strong>
          <span style={{ display: "flex", gap: 6 }}>
            <Btn sm v="ghost" onClick={() => cocher(elevesSource)}>{t("school.classes.checkAll")}</Btn>
            <Btn sm v="ghost" onClick={() => cocher(elevesSource.slice(Math.ceil(elevesSource.length / 2)))}>{t("school.classes.checkHalf")}</Btn>
            <Btn sm v="ghost" onClick={() => cocher([])}>{t("school.classes.checkNone")}</Btn>
          </span>
        </div>
        <div style={{ maxHeight: 260, overflowY: "auto", padding: "4px 12px", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "0 12px" }}>
          {elevesSource.length === 0 && <span style={{ fontSize: 12, color: "#6b7280", padding: 8 }}>{t("school.classes.shareNoStudent")}</span>}
          {elevesSource.map((e) => (
            <label key={e._id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, padding: "4px 0", cursor: "pointer" }}>
              <input type="checkbox" checked={coches.has(e._id)} onChange={() => basculer(e._id)} />
              {nomAffiche(e, triEleves)}
            </label>
          ))}
        </div>
      </div>

      {!plan.erreur && plan.fichesALiberer.map((f) => note("#b91c1c",
        t("school.classes.shareFrees", { name: nomEnseignant(f), class: [f.classeTitle, f.classeTitre].find((c) => c && (c === source.nom || c === plan.cible)) || source.nom }), `lib-${f._id}`))}
      {restes.map((r) => note("#b45309", t("school.classes.shareStillTeaches", {
        class: r.classe, name: nomEnseignant(r.de), count: r.n, other: r.a ? nomEnseignant(r.a) : t("school.classes.itsTitular"),
      }), `edt-${r.classe}`))}
      {!plan.erreur && plan.matieresAModifier.length > 0 && note("#1d4ed8",
        t("school.classes.shareSubjects", { count: plan.matieresAModifier.length, from: source.nom, class: plan.cible }), "mat")}
      {!plan.erreur && plan.classeACreer && note("#b45309", t("school.classes.shareFees", { class: plan.cible, from: source.nom }), "tarif")}
      {plan.erreur && plan.erreur !== "aucunEleve" && note("#b91c1c", t(`school.classes.shareError.${plan.erreur}`), "err")}

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <Btn v="ghost" onClick={fermer}>{t("common.cancel")}</Btn>
        <Btn onClick={valider} disabled={!!plan.erreur || enCours}>
          {enCours ? "…" : t("school.classes.shareConfirm", { count: plan.eleves?.length || 0, class: nomCible || "…" })}
        </Btn>
      </div>
    </Modale>
  );
}
