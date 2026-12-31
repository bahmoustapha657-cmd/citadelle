import { useState } from "react";
import { useTranslation } from "react-i18next";
import Logo from "../../Logo";
import { LanguageSwitcher } from "../LanguageSwitcher";
import { SECTIONS_ECOLE } from "../../constants";
import { dernierCalcul } from "../../etat-tableau";
import { GERE_SES_SECTEURS, INSCRIT_ECOLES, NIVEAUX_GERES } from "../../session-etat";
import { BlocAbsences, BlocEffectifs, BlocEnseignants, BlocResultats } from "./BlocsEtat";
import { ComparaisonEtat } from "./ComparaisonEtat";
import { GestionEtat } from "./GestionEtat";
import { STYLES_ETAT } from "./etat-styles";
import { dateHeure, decimale, nombre, pourcent } from "./format-etat";
import { useTableauEtat } from "./use-tableau-etat";

const Tuile = ({ nom, valeur, detail }) => (
  <div className="etat-tuile"><dl style={{ margin: 0 }}><dt>{nom}</dt><dd>{valeur}</dd></dl>{detail && <p>{detail}</p>}</div>
);

function Filtre({ nom, valeur, onChange, options }) {
  return (
    <label>{nom}
      <select value={valeur} onChange={(ev) => onChange(ev.target.value)}>
        {options.map(([cle, texte]) => <option key={cle} value={cle}>{texte}</option>)}
      </select>
    </label>
  );
}

function Tuiles({ vue }) {
  const { t } = useTranslation();
  const { total } = vue;
  return (
    <div className="etat-tuiles" style={{ "--tuiles": vue.ecole ? 5 : 6 }}>
      {!vue.ecole && <Tuile nom={t("etat.tuiles.ecoles")} valeur={nombre(total.ecoles)}
        detail={total.sansChiffres > 0 ? t("etat.tuiles.sansChiffres", { n: nombre(total.sansChiffres) }) : ""} />}
      <Tuile nom={t("etat.tuiles.eleves")} valeur={nombre(total.eleves.total)}
        detail={t("etat.tuiles.partFilles", { part: pourcent(vue.partFilles) })} />
      <Tuile nom={t("etat.tuiles.reussite")} valeur={pourcent(vue.reussite)}
        detail={t("etat.tuiles.reussiteSexes", { filles: pourcent(vue.reussiteFilles), garcons: pourcent(vue.reussiteGarcons) })} />
      <Tuile nom={t("etat.tuiles.enseignants")} valeur={nombre(total.enseignants.total)}
        detail={t("etat.tuiles.elevesPar", { n: decimale(vue.elevesParEnseignant) })} />
      <Tuile nom={t("etat.tuiles.absences")} valeur={decimale(vue.joursParEleve)} detail={t("etat.tuiles.absencesDetail")} />
      <Tuile nom={t("etat.tuiles.abandons")} valeur={nombre(total.departs.abandons.total)}
        detail={t("etat.tuiles.abandonsPart", { part: pourcent(vue.abandon) })} />
    </div>
  );
}

// Tableau de bord d'un agent de l'État : les totaux des écoles de son
// territoire (effectifs, résultats, enseignants, absences et abandons).
// Aucun nom d'élève, aucun montant : le serveur ne les envoie pas.
// Le ministère, une IRE, une DPE ou une DCE y gère aussi les agents du
// niveau juste en dessous, et une DSEE y inscrit des écoles (GestionEtat).
export function TableauBordEtat({ utilisateur, deconnecter }) {
  const { t } = useTranslation();
  const [page, setPage] = useState("tableau");
  const pages = [
    "tableau",
    ...(NIVEAUX_GERES[utilisateur.niveauEtat]?.length ? ["agents"] : []),
    ...(GERE_SES_SECTEURS.has(utilisateur.niveauEtat) ? ["secteurs"] : []),
    ...(INSCRIT_ECOLES.has(utilisateur.niveauEtat) ? ["ecoles"] : []),
  ];
  const e = useTableauEtat({ utilisateur });
  const { vue, donnees, chemin } = e;
  const enCours = e.etat === "chargement";

  const pays = { id: null, nom: t("etat.pays") };
  const etapes = e.racine ? chemin : [pays, ...chemin];
  const courant = chemin[chemin.length - 1];
  const titre = vue?.ecole?.nom || (courant ? `${t(`etat.types.${courant.type}`)} · ${courant.nom}` : pays.nom);
  // La dernière étape est le titre lui-même, sauf quand une école est ouverte.
  const fil = vue?.ecole ? etapes : etapes.slice(0, -1);

  return (
    <div className="etat" data-testid="tableau-bord-etat">
      <style>{STYLES_ETAT}</style>
      <header className="etat-tete">
        <span dir="ltr"><Logo width={110} height={36} /></span>
        <div style={{ flex: 1, minWidth: 180 }}>
          <h1>{t("etat.titre")}</h1>
          <p>{[t(`etat.niveaux.${utilisateur.niveauEtat}`), utilisateur.territoire].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="etat-agent" style={{ textAlign: "end" }}>
          <strong style={{ fontSize: 13 }}>{utilisateur.nom}</strong>
          {utilisateur.label && <p>{utilisateur.label}</p>}
        </div>
        <LanguageSwitcher compact />
        <button type="button" onClick={deconnecter}>{t("etat.deconnexion")}</button>
      </header>

      <main className="etat-corps">
        {pages.length > 1 && (
          <nav className="etat-pages" aria-label={t("etat.gestion.pages.titre")}>
            {pages.map((p) => (
              <button key={p} type="button" aria-pressed={page === p} onClick={() => setPage(p)}>{t(`etat.gestion.pages.${p}`)}</button>
            ))}
          </nav>
        )}
        {page !== "tableau" ? <GestionEtat key={page} utilisateur={utilisateur} vue={page} /> : (<>
        {e.etat === "erreur" && (
          <div className="etat-vide" role="alert">
            {t("etat.erreur")}<br />
            <button type="button" onClick={() => e.charger(donnees?.annee || null)}>{t("etat.reessayer")}</button>
          </div>
        )}
        {enCours && !donnees && <div className="etat-vide">{t("etat.chargement")}</div>}
        {e.etat !== "erreur" && donnees?.ecoles.length === 0 && <div className="etat-vide">{t("etat.aucuneEcole")}</div>}

        {e.etat !== "erreur" && donnees?.ecoles.length > 0 && (
          <div aria-busy={enCours} style={{ opacity: enCours ? 0.5 : 1 }}>
            {fil.length > 0 && (
              <nav className="etat-fil" aria-label={t("etat.filAriane")}>
                {fil.map((x) => (
                  <span key={x.id || "pays"} style={{ display: "inline-flex", gap: 8 }}>
                    <button type="button" onClick={() => e.ouvrirTerritoire(x.id)}>{x.nom}</button><span aria-hidden>›</span>
                  </span>
                ))}
              </nav>
            )}
            <h2 className="etat-titre">{titre}</h2>

            <div className="etat-filtres">
              {donnees.annees.length > 0 && (
                <Filtre nom={t("etat.filtres.annee")} valeur={donnees.annee || ""} onChange={e.charger} options={donnees.annees.map((a) => [a, a])} />
              )}
              <Filtre nom={t("etat.filtres.cycle")} valeur={e.section} onChange={e.setSection}
                options={[["", t("etat.filtres.tousCycles")], ...SECTIONS_ECOLE.map((s) => [s, t(`etat.cycles.${s}`)])]} />
              <Filtre nom={t("etat.filtres.statut")} valeur={e.statut} onChange={e.setStatut}
                options={[["", t("etat.filtres.tousStatuts")], ...["public", "prive"].map((s) => [s, t(`etat.statuts.${s}`)])]} />
            </div>

            {vue.total.ecoles === 0 ? <div className="etat-vide">{t("etat.aucunResultat")}</div> : (<>
              <Tuiles vue={vue} />
              <p className="etat-note">{t("etat.calcul", { date: dateHeure(dernierCalcul(vue.ecole ? [vue.ecole] : donnees.ecoles)) })}</p>
              <ComparaisonEtat key={e.territoireId || "pays"} lignes={vue.lignes} onTerritoire={e.ouvrirTerritoire} onEcole={e.ouvrirEcole} />
              {vue.total.sections.length > 0 && (<>
                <BlocEffectifs total={vue.total} />
                <BlocResultats total={vue.total} ecole={vue.ecole} section={e.section} />
                <BlocEnseignants total={vue.total} section={e.section} />
                <BlocAbsences total={vue.total} />
              </>)}
            </>)}
          </div>
        )}
        </>)}
      </main>
    </div>
  );
}
