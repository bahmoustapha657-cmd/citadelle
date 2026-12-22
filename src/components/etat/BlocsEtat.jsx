import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { NIVEAU_AUTRE, TYPES_DEPART } from "../../etat-chiffres";
import { indicateurs, part } from "../../etat-tableau";
import { Barre, Legende } from "./Barre";
import { decimale, nombre, pourcent } from "./format-etat";

// Deux parts, toujours dans les mêmes couleurs (filles ou femmes, garçons ou
// hommes), puis les fiches où le sexe n'est pas rempli, s'il y en a.
function useSegments() {
  const { t } = useTranslation();
  const segments = (a, b, total) => {
    const inconnus = total - a.valeur - b.valeur;
    return [
      { ...a, couleur: "var(--filles)" }, { ...b, couleur: "var(--garcons)" },
      ...(inconnus > 0 ? [{ nom: t("etat.nonPrecise"), valeur: inconnus, couleur: "var(--neutre)" }] : []),
    ].map((s) => ({ ...s, texte: nombre(s.valeur) }));
  };
  return {
    eleves: (s) => segments({ nom: t("etat.filles"), valeur: s.filles }, { nom: t("etat.garcons"), valeur: s.garcons }, s.total),
    adultes: (s) => segments({ nom: t("etat.femmes"), valeur: s.femmes }, { nom: t("etat.hommes"), valeur: s.hommes }, s.total),
  };
}

function Carte({ titre, aide, children }) {
  return <section className="etat-carte"><h2>{titre}</h2>{aide && <p>{aide}</p>}{children}</section>;
}

// Lignes par niveau, rangées sous le nom de leur cycle.
function LignesNiveaux({ niveaux, colonnes, children }) {
  const { t } = useTranslation();
  return niveaux.map((n, i) => (
    <Fragment key={`${n.section}|${n.niveau}`}>
      {(i === 0 || niveaux[i - 1].section !== n.section) && (
        <tr className="etat-cycle"><td colSpan={colonnes}>{t(`etat.cycles.${n.section}`)}</td></tr>
      )}
      <tr>{children(n, n.niveau === NIVEAU_AUTRE ? t("etat.autresClasses") : n.niveau)}</tr>
    </Fragment>
  ));
}

// 1. Effectifs par niveau, filles et garçons.
export function BlocEffectifs({ total }) {
  const { t } = useTranslation();
  const segments = useSegments();
  const max = Math.max(0, ...total.niveaux.map((n) => n.eleves.total));
  const cellules = (l) => (<>
    <td>{nombre(l.classes)}</td><td>{nombre(l.eleves.filles)}</td><td>{nombre(l.eleves.garcons)}</td>
    <td><strong>{nombre(l.eleves.total)}</strong></td><td>{pourcent(part(l.eleves.filles, l.eleves.total))}</td><td>{nombre(l.redoublants)}</td>
  </>);
  return (
    <Carte titre={t("etat.effectifs.titre")} aide={t("etat.effectifs.aide")}>
      <Legende series={segments.eleves(total.eleves)} />
      <div className="etat-defile">
        <table>
          <thead><tr>
            <th>{t("etat.niveau")}</th><th>{t("etat.classes")}</th><th>{t("etat.filles")}</th><th>{t("etat.garcons")}</th>
            <th>{t("etat.total")}</th><th>{t("etat.partFilles")}</th><th>{t("etat.redoublants")}</th>
          </tr></thead>
          <tbody>
            <LignesNiveaux niveaux={total.niveaux} colonnes={7}>
              {(n, nom) => <><td>{nom}<Barre titre={nom} max={max} segments={segments.eleves(n.eleves)} /></td>{cellules(n)}</>}
            </LignesNiveaux>
          </tbody>
          <tfoot><tr><td>{t("etat.total")}</td>{cellules(total)}</tr></tfoot>
        </table>
      </div>
    </Carte>
  );
}

function CellulesResultats({ nom, l, barre = true }) {
  const { t } = useTranslation();
  const taux = part(l.admis.total, l.evalues.total);
  const segment = { nom: t("etat.resultats.reussite"), valeur: taux, couleur: "var(--reussite)", texte: pourcent(taux) };
  return (<>
    <td>{nom}{barre && taux != null && <Barre piste titre={nom} max={100} segments={[segment]} />}</td>
    <td>{nombre(l.evalues.total)}</td><td>{nombre(l.admis.total)}</td><td><strong>{pourcent(taux)}</strong></td>
    <td>{pourcent(part(l.admis.filles, l.evalues.filles))}</td><td>{pourcent(part(l.admis.garcons, l.evalues.garcons))}</td>
  </>);
}

// 2. Résultats : part des élèves notés qui ont la moyenne. Par période pour
// une école seule — d'une école à l'autre, trimestres, semestres et mois ne
// s'additionnent pas.
export function BlocResultats({ total, ecole, section }) {
  const { t } = useTranslation();
  const entete = (premiere) => (
    <thead><tr>
      <th>{premiere}</th><th>{t("etat.resultats.evalues")}</th><th>{t("etat.resultats.admis")}</th><th>{t("etat.resultats.reussite")}</th>
      <th>{t("etat.filles")}</th><th>{t("etat.garcons")}</th>
    </tr></thead>
  );
  const parPeriode = ecole ? Object.entries(ecole.chiffres?.sections || {})
    .filter(([cle, s]) => (!section || cle === section) && s.periodes?.length) : [];
  return (
    <Carte titre={t("etat.resultats.titre")} aide={t("etat.resultats.aide")}>
      {total.evalues.total === 0 ? <p className="etat-note">{t("etat.resultats.aucun")}</p> : (
        <div className="etat-defile">
          <table>
            {entete(t("etat.niveau"))}
            <tbody>
              <LignesNiveaux niveaux={total.niveaux.filter((n) => n.note)} colonnes={6}>
                {(n, nom) => <CellulesResultats nom={nom} l={n} />}
              </LignesNiveaux>
            </tbody>
            <tfoot><tr><CellulesResultats nom={t("etat.total")} l={total} barre={false} /></tr></tfoot>
          </table>
        </div>
      )}
      {parPeriode.map(([cle, s]) => (
        <div key={cle} className="etat-defile" style={{ marginTop: 18 }}>
          <table>
            {entete(t("etat.resultats.parPeriode", { cycle: t(`etat.cycles.${cle}`) }))}
            <tbody>{s.periodes.map((p) => <tr key={p.periode}><CellulesResultats nom={p.periode} l={p} /></tr>)}</tbody>
          </table>
        </div>
      ))}
    </Carte>
  );
}

// 3. Personnel enseignant.
export function BlocEnseignants({ total, section }) {
  const { t } = useTranslation();
  const segments = useSegments();
  const max = Math.max(0, ...total.sections.map((s) => s.enseignants.total));
  const cellules = (l) => {
    const i = indicateurs(l);
    return (<>
      <td>{nombre(l.enseignants.femmes)}</td><td>{nombre(l.enseignants.hommes)}</td><td><strong>{nombre(l.enseignants.total)}</strong></td>
      <td>{pourcent(part(l.enseignants.femmes, l.enseignants.total))}</td><td>{decimale(i.elevesParEnseignant)}</td><td>{decimale(i.elevesParClasse)}</td>
    </>);
  };
  return (
    <Carte titre={t("etat.enseignants.titre")} aide={t("etat.enseignants.aide")}>
      <Legende series={segments.adultes(total.enseignants)} />
      <div className="etat-defile">
        <table>
          <thead><tr>
            <th>{t("etat.cycle")}</th><th>{t("etat.femmes")}</th><th>{t("etat.hommes")}</th><th>{t("etat.total")}</th>
            <th>{t("etat.partFemmes")}</th><th>{t("etat.enseignants.elevesPar")}</th><th>{t("etat.enseignants.elevesParClasse")}</th>
          </tr></thead>
          <tbody>{total.sections.map((s) => {
            const nom = t(`etat.cycles.${s.section}`);
            return <tr key={s.section}><td>{nom}<Barre titre={nom} max={max} segments={segments.adultes(s.enseignants)} /></td>{cellules(s)}</tr>;
          })}</tbody>
          {!section && <tfoot><tr><td>{t("etat.total")}</td>{cellules(total)}</tr></tfoot>}
        </table>
      </div>
    </Carte>
  );
}

// 4. Absences, et élèves partis en cours d'année.
export function BlocAbsences({ total }) {
  const { t } = useTranslation();
  const segments = useSegments();
  const max = Math.max(0, ...TYPES_DEPART.map((type) => total.departs[type].total));
  const cellules = (l) => {
    const i = indicateurs(l);
    return (<>
      <td><strong>{decimale(i.joursParEleve)}</strong></td><td>{nombre(l.absences.jours)}</td><td>{pourcent(i.partJustifiees)}</td>
      <td>{nombre(l.absences.repetes)}</td><td>{nombre(l.absences.retards)}</td><td>{nombre(l.absences.renvois)}</td>
    </>);
  };
  return (
    <Carte titre={t("etat.absences.titre")} aide={t("etat.absences.aide")}>
      <h3>{t("etat.absences.sousTitre")}</h3>
      <div className="etat-defile">
        <table>
          <thead><tr>
            <th>{t("etat.cycle")}</th><th>{t("etat.absences.parEleve")}</th><th>{t("etat.absences.jours")}</th><th>{t("etat.absences.justifiees")}</th>
            <th>{t("etat.absences.repetees")}</th><th>{t("etat.absences.retards")}</th><th>{t("etat.absences.renvois")}</th>
          </tr></thead>
          <tbody>{total.sections.map((s) => <tr key={s.section}><td>{t(`etat.cycles.${s.section}`)}</td>{cellules(s)}</tr>)}</tbody>
          <tfoot><tr><td>{t("etat.total")}</td>{cellules(total)}</tr></tfoot>
        </table>
      </div>
      <h3 className="suite">{t("etat.departs.titre")}</h3>
      <Legende series={segments.eleves(total.eleves).slice(0, 2)} />
      <div className="etat-defile">
        <table>
          <thead><tr><th>{t("etat.departs.motif")}</th><th>{t("etat.filles")}</th><th>{t("etat.garcons")}</th><th>{t("etat.total")}</th></tr></thead>
          <tbody>{TYPES_DEPART.map((type) => {
            const d = total.departs[type];
            const nom = t(`etat.departs.types.${type}`);
            return (
              <tr key={type}>
                <td>{nom}{d.total > 0 && <Barre titre={nom} max={max} segments={segments.eleves(d)} />}</td>
                <td>{nombre(d.filles)}</td><td>{nombre(d.garcons)}</td><td><strong>{nombre(d.total)}</strong></td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    </Carte>
  );
}
