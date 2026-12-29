import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { enregistrerServicePartage, lireServicePartage } from "../../backend/service-balayage-supabase";
import { DISPENSE, SEMAINES_MAX, changerSemaines, melangerBalayage, memeService, serviceBalayage } from "../../documents-classe";
import { libelleJour } from "../../i18n/libelles";
import { nomAffiche } from "../../ordre-eleves";
import { creerPartageBalayage } from "../../partage-balayage";
import { serviceBalayageHTML } from "../../reports/documents-classe";
import { Btn } from "../ui";

const selectStyle = {
  minHeight: 34, border: "1.5px solid #cbd5e1", borderRadius: 8, padding: "0 6px",
  fontSize: 12.5, fontFamily: "inherit", background: "#fff", color: "#0f172a",
};

// Équipes de la classe, les mêmes sur le téléphone de l'enseignant et au bureau
// du chef de section (partage-balayage.js). Relues quand l'écran revient au
// premier plan ou que le réseau revient : l'autre a pu les changer.
function usePartage({ ownerId, section, annee, classe, jours }) {
  const [partage] = useState(() => {
    const cle = { section, classe, annee };
    return creerPartageBalayage({
      contexte: { ownerId, annee, classe }, jours,
      lire: () => lireServicePartage(cle), enregistrer: (service) => enregistrerServicePartage(cle, service),
    });
  });
  const etat = useSyncExternalStore(partage.abonner, partage.etat);
  useEffect(() => {
    const relire = () => { if (document.visibilityState === "visible") partage.synchroniser(); };
    partage.synchroniser();
    document.addEventListener("visibilitychange", relire);
    window.addEventListener("online", relire);
    return () => {
      document.removeEventListener("visibilitychange", relire);
      window.removeEventListener("online", relire);
    };
  }, [partage]);
  return { ...etat, changer: partage.changer };
}

const CLE_STATUT = {
  lecture: "sweepLoading", aucun: "sweepNone", partage: "sweepShared", remplace: "sweepReplaced", horsLigne: "sweepOffline", refus: "sweepRefused",
};

// Service de balayage d'UNE classe (monté avec `key={classe}` : changer de
// classe relit les équipes de l'autre). Les équipes proposées d'office ne sont
// enregistrées qu'à partir d'un changement ou d'une impression : la feuille
// affichée et les écrans restent alors d'accord.
export function ServiceBalayage({ eleves, joursOuvrables, ownerId, contexte, imprimer }) {
  const { t, i18n } = useTranslation();
  const { classe, annee, section, schoolInfo } = contexte;
  const { service, statut, garde, par, le, changer: garder } = usePartage({ ownerId, section, annee, classe, jours: joursOuvrables });

  const calcul = serviceBalayage({ eleves, jours: joursOuvrables, semaines: service.semaines, affectations: service.affectations });
  const nbEquipes = joursOuvrables.length * service.semaines;
  const nom = (eleve) => nomAffiche(eleve, schoolInfo.triEleves);

  // Les élèves absents de la liste du moment (synchro en cours) gardent leur
  // équipe enregistrée.
  const placement = { ...service.affectations, ...calcul.placement };
  const dejaChoisi = Object.values(service.affectations).some((v) => v !== DISPENSE);
  const confirmer = () => !dejaChoisi || window.confirm(t("teacher.classDocs.sweepReplace", { classe }));

  const deplacer = (eleve, valeur) => garder({
    ...service, affectations: { ...placement, [eleve._id]: valeur === DISPENSE ? DISPENSE : Number(valeur) },
  });
  const choisirSemaines = (semaines) => { if (confirmer()) garder(changerSemaines(service, semaines, eleves, joursOuvrables)); };
  const refaire = () => {
    if (confirmer()) garder({ ...service, affectations: melangerBalayage(eleves, nbEquipes, service.affectations) });
  };
  const imprimerService = () => {
    // Réimprimer sans rien changer n'est pas un changement.
    const imprime = { ...service, affectations: placement };
    if (!memeService(service, imprime)) garder(imprime);
    imprimer(serviceBalayageHTML({ eleves, service: calcul, ...contexte }));
  };

  if (joursOuvrables.length === 0) return <p style={{ margin: 0, fontSize: 13 }}>{t("teacher.classDocs.noDays")}</p>;

  const libelleEquipe = (semaine, jour) => (service.semaines > 1
    ? `${t("teacher.classDocs.sweepWeekShort", { n: semaine })} · ${libelleJour(jour)}` : libelleJour(jour));
  const choixDuJour = (eleve, valeur) => (
    <select aria-label={t("teacher.classDocs.sweepMove", { name: nom(eleve) })} value={valeur}
      onChange={(e) => deplacer(eleve, e.target.value)} style={{ ...selectStyle, maxWidth: 150 }}>
      {calcul.semaines.flatMap(({ semaine, jours }) => jours.map(({ jour, equipe }) => (
        <option key={equipe} value={equipe}>{libelleEquipe(semaine, jour)}</option>
      )))}
      <option value={DISPENSE}>{t("teacher.classDocs.sweepExempt")}</option>
    </select>
  );
  const ligne = (eleve, valeur) => (
    <li key={eleve._id} style={{ display: "flex", alignItems: "center", gap: 6, padding: "3px 0", borderTop: "1px solid #f1f5f9" }}>
      <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: 700, overflowWrap: "anywhere" }}>{nom(eleve)}</span>
      {choixDuJour(eleve, valeur)}
    </li>
  );
  const listeStyle = { listStyle: "none", margin: 0, padding: 0 };
  // Ni sur l'appareil, ni partagées : les équipes seraient perdues en quittant.
  const nonGarde = !garde && !["partage", "remplace"].includes(statut);
  const alerte = nonGarde || ["remplace", "horsLigne", "refus"].includes(statut);
  const date = le ? new Date(le).toLocaleString(i18n.resolvedLanguage || i18n.language, { dateStyle: "short", timeStyle: "short" }) : "";

  return (
    // Tant que les équipes de la classe ne sont pas lues, rien ne se change ni
    // ne s'imprime : la feuille porterait peut-être d'autres équipes.
    <fieldset disabled={statut === "lecture"} style={{ border: "none", margin: 0, padding: 0, minWidth: 0 }}>
      <div role={alerte ? "alert" : "status"} data-testid="balayage-statut" data-statut={statut}
        style={{ marginBottom: 10, fontSize: 12, borderRadius: 8, padding: "6px 10px", ...(alerte ? { color: "#92400e", background: "#fef3c7" } : { color: "#475569", background: "#f1f5f9" }) }}>
        {t(`teacher.classDocs.${nonGarde ? "sweepNotKept" : CLE_STATUT[statut]}`, { name: par, date })}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 12.5, fontWeight: 700 }}>
          {t("teacher.classDocs.sweepRotation")}
          <select value={service.semaines} onChange={(e) => choisirSemaines(Number(e.target.value))} style={selectStyle}>
            {Array.from({ length: SEMAINES_MAX }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>{t("teacher.classDocs.sweepWeeks", { count: n })}</option>
            ))}
          </select>
        </label>
        <span style={{ flex: 1, fontSize: 12, color: "#64748b" }}>
          {t("teacher.classDocs.sweepPerDay", { count: Math.ceil((eleves.length - calcul.dispenses.length) / nbEquipes) })}
        </span>
        <Btn sm v="ghost" onClick={refaire}>🔀 {t("teacher.classDocs.sweepShuffle")}</Btn>
        <Btn sm v="blue" onClick={imprimerService}>🖨️ {t("teacher.classDocs.print")}</Btn>
      </div>

      {calcul.semaines.map(({ semaine, jours }) => (
        <div key={semaine} style={{ marginBottom: 12 }}>
          {service.semaines > 1 && <strong style={{ display: "block", fontSize: 13, marginBottom: 6 }}>{t("teacher.classDocs.sweepWeek", { n: semaine })}</strong>}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: 10 }}>
            {jours.map(({ jour, equipe, eleves: equipiers }) => (
              <div key={equipe} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: "8px 10px", background: "#fff" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 900, marginBottom: 4 }}>
                  <span>{libelleJour(jour)}</span><span style={{ color: "#64748b" }}>{equipiers.length}</span>
                </div>
                <ul style={listeStyle}>{equipiers.map((e) => ligne(e, equipe))}</ul>
              </div>
            ))}
          </div>
        </div>
      ))}

      {calcul.dispenses.length > 0 && (
        <div style={{ border: "1px dashed #cbd5e1", borderRadius: 10, padding: "8px 10px", marginBottom: 10, maxWidth: 420 }}>
          <strong style={{ fontSize: 12.5 }}>{t("teacher.classDocs.sweepExemptList")}</strong>
          <ul style={listeStyle}>{calcul.dispenses.map((e) => ligne(e, DISPENSE))}</ul>
        </div>
      )}
    </fieldset>
  );
}
