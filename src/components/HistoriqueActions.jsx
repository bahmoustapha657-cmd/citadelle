import { useContext, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SchoolContext } from "../contexts/SchoolContext";
import { useFirestore } from "../hooks/useFirestore";
import { localeCourante } from "../i18n";
import { C } from "../constants";
import { imprimerHistorique, perimetreHistorique } from "../reports/historique-actions";
import { Btn, Card, Chargement } from "./ui";
import { HistoriqueLigne } from "./historique/HistoriqueLigne";
import {
  CATEGORIES, auteursDe, compterParCategorie, filtrerHistorique, grouperParJour, jourLocal, lignesCochees, preparerHistorique,
} from "./historique/historique-categories";

// ══════════════════════════════════════════════════════════════
//  Journal des actions, rangé par catégories (encaissements,
//  suppressions, connexions…) avec recherche, personne et période.
//  Tout le journal est lu ; l'écran en affiche 100 à la fois, et
//  « Afficher plus » / « Tout afficher » donnent accès au reste.
//  Impression : la liste affichée (toutes ses lignes), ou les seules
//  lignes cochées (reports/historique-actions.js).
//  Logique : historique/historique-categories.js.
// ══════════════════════════════════════════════════════════════

const PAR_PAGE = 100;
// Au-delà, l'impression de toute la liste demande confirmation : des
// dizaines de pages.
const IMPRESSION_LOURDE = 1000;

const puce = (actif) => ({
  padding: "6px 12px", borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
  border: `1.5px solid ${actif ? C.blue : "var(--lc-border, #e2e8f0)"}`,
  background: actif ? C.blue : "var(--lc-surface, #fff)", color: actif ? "#fff" : "var(--lc-text, #1f2937)",
});

const champ = {
  padding: "7px 10px", borderRadius: 8, border: "1.5px solid #cbd5e1", fontSize: 12,
  background: "var(--lc-input-bg, #fff)", color: "var(--lc-text, #1f2937)",
};

function libelleJour(jour, t) {
  if (!jour) return t("historiqueActions.sansDate");
  if (jour === jourLocal(Date.now())) return t("historiqueActions.aujourdhui");
  const hier = new Date();
  hier.setDate(hier.getDate() - 1);
  if (jour === jourLocal(hier.getTime())) return t("historiqueActions.hier");
  const [a, m, j] = jour.split("-").map(Number);
  const texte = new Date(a, m - 1, j).toLocaleDateString(localeCourante(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return texte.charAt(0).toUpperCase() + texte.slice(1); // « Mercredi 25 novembre 2026 »
}

function HistoriqueActions() {
  const { t } = useTranslation();
  const { schoolInfo } = useContext(SchoolContext);
  const { items, chargement } = useFirestore("historique");
  const [categorie, setCategorie] = useState("tout");
  const [recherche, setRecherche] = useState("");
  const [auteur, setAuteur] = useState("");
  const [du, setDu] = useState("");
  const [au, setAu] = useState("");
  const [limite, setLimite] = useState(PAR_PAGE);
  const [ouvert, setOuvert] = useState(null); // _id de la ligne dépliée
  // Lignes cochées pour l'impression : gardées quand on change de catégorie
  // ou de filtre, pour composer une sélection venue de plusieurs endroits.
  const [coches, setCoches] = useState(() => new Set());
  const [avecDetails, setAvecDetails] = useState(true);

  const lignes = useMemo(() => preparerHistorique(items), [items]);
  const auteurs = useMemo(() => auteursDe(lignes), [lignes]);
  // Les compteurs des catégories suivent la recherche, la personne et la
  // période : « combien d'encaissements par cette personne ce mois-ci ».
  const filtrees = useMemo(() => filtrerHistorique(lignes, { recherche, auteur, du, au }), [lignes, recherche, auteur, du, au]);
  const nombres = useMemo(() => compterParCategorie(filtrees), [filtrees]);
  const visibles = useMemo(() => (categorie === "tout" ? filtrees : filtrees.filter((l) => l.categorie === categorie)),
    [filtrees, categorie]);
  const blocs = useMemo(() => grouperParJour(visibles.slice(0, limite)), [visibles, limite]);

  // Tout changement de filtre repart des plus récentes.
  const changer = (setter) => (valeur) => { setter(valeur); setLimite(PAR_PAGE); };
  const filtresActifs = !!(recherche || auteur || du || au);
  const effacer = () => { setRecherche(""); setAuteur(""); setDu(""); setAu(""); setLimite(PAR_PAGE); };

  const libelle = (id) => t(`historiqueActions.categories.${id}`);
  // Catégories vides masquées (sauf celle choisie) : une puce « 0 » ne sert à rien.
  const puces = CATEGORIES.filter((c) => nombres[c.id] > 0 || c.id === categorie);
  const restantes = visibles.length - Math.min(limite, visibles.length);

  // Une ligne sans _id (très ancienne) ne peut pas être cochée.
  const basculerCoche = (id) => setCoches((avant) => {
    const apres = new Set(avant);
    if (apres.has(id)) apres.delete(id); else apres.add(id);
    return apres;
  });
  const cocherListe = () => setCoches((avant) => new Set([...avant, ...visibles.map((l) => l.h._id).filter(Boolean)]));
  const imprimerListe = () => {
    if (visibles.length > IMPRESSION_LOURDE && !window.confirm(t("historiqueActions.impression.confirmerGros", { n: visibles.length }))) return;
    imprimerHistorique(visibles, {
      schoolInfo, avecDetails, perimetre: perimetreHistorique({ categorie, auteur, du, au, recherche }),
    });
  };
  // Ce que la sélection imprimera vraiment (une ligne cochée disparue du
  // journal n'y compte plus).
  const cochees = useMemo(() => lignesCochees(lignes, coches), [lignes, coches]);
  const imprimerSelection = () => imprimerHistorique(cochees, {
    schoolInfo, avecDetails, selection: true, perimetre: perimetreHistorique({ selection: true }),
  });

  return (
    <div style={{ padding: "22px 26px", maxWidth: 980, textAlign: "start" }}>
      <div style={{ marginBottom: 14 }}>
        <h1 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: C.blue }}>{t("historiqueActions.titre")}</h1>
        <p style={{ margin: "3px 0 0", fontSize: 12, color: "#6b7280" }}>{t("historiqueActions.intro")}</p>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        <input value={recherche} onChange={(e) => changer(setRecherche)(e.target.value)} type="search"
          placeholder={t("historiqueActions.recherche")} aria-label={t("historiqueActions.rechercheAria")}
          style={{ ...champ, flex: 1, minWidth: 200, maxWidth: 340, fontSize: 13 }} />
        <select value={auteur} onChange={(e) => changer(setAuteur)(e.target.value)} aria-label={t("historiqueActions.personneAria")}
          style={{ ...champ, maxWidth: 220 }}>
          <option value="">{t("historiqueActions.personneToutes")}</option>
          {auteurs.map((a) => <option key={a.nom} value={a.nom}>{a.nom} ({a.total})</option>)}
        </select>
        <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "#64748b", fontWeight: 700 }}>
          {t("historiqueActions.du")}
          <input type="date" value={du} max={au || undefined} onChange={(e) => changer(setDu)(e.target.value)} style={champ} />
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "#64748b", fontWeight: 700 }}>
          {t("historiqueActions.au")}
          <input type="date" value={au} min={du || undefined} onChange={(e) => changer(setAu)(e.target.value)} style={champ} />
        </label>
        {filtresActifs && <Btn sm v="ghost" onClick={effacer}>{t("historiqueActions.effacer")}</Btn>}
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }} role="group">
        <button type="button" style={puce(categorie === "tout")} aria-pressed={categorie === "tout"}
          onClick={() => changer(setCategorie)("tout")}>
          {libelle("tout")} ({nombres.tout})
        </button>
        {puces.map((c) => (
          <button key={c.id} type="button" style={puce(categorie === c.id)} aria-pressed={categorie === c.id}
            onClick={() => changer(setCategorie)(c.id)}>
            {c.icone} {libelle(c.id)} ({nombres[c.id]})
          </button>
        ))}
      </div>

      {!chargement && lignes.length > 0 && (
        <div style={{
          display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12, padding: "9px 12px",
          border: "1px dashed var(--lc-border, #cbd5e1)", borderRadius: 10,
        }}>
          <Btn sm onClick={imprimerListe} disabled={visibles.length === 0}>
            🖨️ {t("historiqueActions.impression.imprimerListe", { n: visibles.length })}
          </Btn>
          {cochees.length > 0 ? (
            <>
              <Btn sm v="vert" onClick={imprimerSelection}>
                🖨️ {t("historiqueActions.impression.imprimerSelection", { n: cochees.length })}
              </Btn>
              <Btn sm v="ghost" onClick={() => setCoches(new Set())}>
                {t("historiqueActions.impression.decocher", { n: cochees.length })}
              </Btn>
            </>
          ) : (
            <span style={{ fontSize: 11, color: "#64748b" }}>{t("historiqueActions.impression.astuce")}</span>
          )}
          {visibles.length > 0 && (
            <Btn sm v="ghost" onClick={cocherListe}>☑ {t("historiqueActions.impression.cocherListe", { n: visibles.length })}</Btn>
          )}
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#475569", cursor: "pointer", marginInlineStart: "auto" }}>
            <input type="checkbox" checked={avecDetails} onChange={(e) => setAvecDetails(e.target.checked)} style={{ accentColor: C.blue }} />
            {t("historiqueActions.impression.avecDetails")}
          </label>
        </div>
      )}

      {chargement ? <Chargement type="liste" rows={6} /> : visibles.length === 0 ? (
        <Card style={{ padding: "22px 20px", textAlign: "center" }}>
          <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>
            {lignes.length === 0 ? t("historiqueActions.aucune") : t("historiqueActions.aucunResultat")}
          </p>
          {categorie !== "tout" && nombres.tout > 0 && (
            <div style={{ marginTop: 10 }}>
              <Btn sm v="ghost" onClick={() => changer(setCategorie)("tout")}>
                {t("historiqueActions.chercherPartout", { n: nombres.tout })}
              </Btn>
            </div>
          )}
        </Card>
      ) : (
        <>
          <div style={{ fontSize: 11, color: "#9ca3af", marginBottom: 6 }}>
            {t("historiqueActions.affichees", { n: visibles.length - restantes, total: visibles.length })}
          </div>
          <Card>
            {blocs.map((bloc) => (
              <div key={bloc.jour || "sans-date"}>
                <div style={{
                  display: "flex", alignItems: "center", gap: 8, padding: "7px 18px",
                  background: "#f1f5f9", borderBottom: "1px solid #e2e8f0", fontSize: 11, fontWeight: 800, color: "#475569",
                }}>
                  <span>{libelleJour(bloc.jour, t)}</span>
                  <span style={{ background: "rgba(100,116,139,0.18)", borderRadius: 999, padding: "1px 8px", fontSize: 10 }}>{bloc.lignes.length}</span>
                </div>
                {bloc.lignes.map((ligne, i) => {
                  const id = ligne.h._id || `${bloc.jour}-${i}`;
                  return (
                    <HistoriqueLigne key={id} ligne={ligne} ouvert={ouvert === id}
                      basculer={() => setOuvert(ouvert === id ? null : id)}
                      coche={coches.has(ligne.h._id)} cocher={ligne.h._id ? () => basculerCoche(ligne.h._id) : undefined}
                      libelleCategorie={categorie === "tout" ? libelle(ligne.categorie) : ""} />
                  );
                })}
              </div>
            ))}
          </Card>
          {restantes > 0 && (
            <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginTop: 12 }}>
              <Btn sm v="ghost" onClick={() => setLimite((n) => n + PAR_PAGE)}>
                {t("historiqueActions.voirPlus", { n: Math.min(PAR_PAGE, restantes) })}
              </Btn>
              <Btn sm v="ghost" onClick={() => setLimite(visibles.length)}>
                {t("historiqueActions.toutAfficher", { total: visibles.length })}
              </Btn>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export { HistoriqueActions };
