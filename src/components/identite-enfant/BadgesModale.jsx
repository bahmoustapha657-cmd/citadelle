import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { grouperParClasse, nbBadgesEleve, nomOfficiel } from "../../identite-enfant";
import { imprimerBadges } from "../../reports";
import { FORMATS_BADGE, TAILLES_BADGE, grilleBadges, remplissageFeuilles } from "../../reports/trombinoscope";
import { Btn, Modale } from "../ui";
import { CompteurBadges, SelecteurBadges } from "./SelecteurBadges";

const CLE_FORMAT = "edugest_badges_format";
const CLE_MIROIR = "edugest_badges_miroir";
const CLE_TAILLE = "edugest_badges_taille";
// « 6,8 » pour 68 mm.
const cm = (mm) => (Math.round(mm) / 10).toLocaleString("fr-FR");
const lire = (cle, parDefaut) => {
  try { return localStorage.getItem(cle) ?? parDefaut; } catch { return parDefaut; }
};
const ecrire = (cle, valeur) => {
  try { localStorage.setItem(cle, valeur); } catch { /* stockage indisponible : vaut pour cette fois */ }
};

// Dessin du format, à l'échelle, dans la carte de choix.
const Silhouette = ({ largeur, hauteur }) => (
  <span aria-hidden="true" style={{ display: "inline-block", width: largeur * 0.5, height: hauteur * 0.5, border: "2px solid currentColor", borderRadius: 4, flexShrink: 0 }}/>
);

const styleCase = { display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13, color: "var(--lc-text)", cursor: "pointer", marginTop: 10 };

// Réglages avant d'imprimer des badges, pour toutes les classes : format
// (écusson de poche pour la tenue, ou badge portrait à plastifier), taille
// (normale, réduite, petite), photo, impression en miroir pour le papier
// transfert textile. Format, taille et miroir sont gardés sur l'appareil
// d'une impression à l'autre (taille réduite par défaut) ; la photo est
// cochée d'office en maternelle seulement. Un élève sans photo a le logo de
// l'école à sa place.
// Sélecteur (lot de plus d'un élève) : on coche les élèves à imprimer — tous
// d'office — et on règle le nombre de badges de chacun, un par tenue. Tous
// les badges s'enchaînent sur les feuilles ; la fenêtre dit combien de
// feuilles et combien de cases restent libres sur la dernière, pour y mettre
// des badges de réserve plutôt que de perdre du papier transfert.
// `enregistrer(id, champs)` (modifierChamp des élèves, pour qui modifie les
// fiches) : le nombre de badges changé est gardé sur la fiche (`nbTenues`)
// après l'impression ; sans lui, il ne vaut que pour cette impression.
export function BadgesModale({ eleves = [], schoolInfo = {}, annee = "", section = "", fermer, enregistrer = null, toast = null }) {
  const { t } = useTranslation();
  const groupes = useMemo(() => grouperParClasse(eleves), [eleves]);
  const [coches, setCoches] = useState(() => new Set(eleves.map((e) => e._id)));
  const [nombres, setNombres] = useState(() => Object.fromEntries(eleves.map((e) => [e._id, nbBadgesEleve(e)])));
  const changerNombre = (id, n) => setNombres((avant) => ({ ...avant, [id]: n }));
  // Dans l'ordre d'impression : les feuilles annoncées sont celles qui sortent.
  const choisis = groupes.flatMap(([, enfants]) => enfants).filter((e) => coches.has(e._id));
  const [format, setFormat] = useState(() => {
    const memorise = lire(CLE_FORMAT, "");
    return FORMATS_BADGE[memorise] ? memorise : section === "prescolaire" ? "portrait" : "poche";
  });
  const [photo, setPhoto] = useState(section === "prescolaire");
  const [miroir, setMiroir] = useState(() => lire(CLE_MIROIR, "0") === "1");
  const [taille, setTaille] = useState(() => {
    const memorisee = lire(CLE_TAILLE, "");
    return TAILLES_BADGE[memorisee] ? memorisee : "reduite";
  });
  const g = grilleBadges(format, taille);
  const remplissage = remplissageFeuilles(choisis.map((e) => nombres[e._id]), g.parPage);
  const feuilleDe = Object.fromEntries(choisis.map((e, i) => [e._id, remplissage.feuilles[i]]));

  const choisirFormat = (valeur) => { setFormat(valeur); ecrire(CLE_FORMAT, valeur); };
  const choisirTaille = (valeur) => { setTaille(valeur); ecrire(CLE_TAILLE, valeur); };
  const changerMiroir = (valeur) => { setMiroir(valeur); ecrire(CLE_MIROIR, valeur ? "1" : "0"); };
  // Nombres changés, gardés sur les fiches l'une après l'autre (cochées ou
  // non : c'est le nombre de tenues de l'élève). La fenêtre est déjà fermée.
  const garderNombres = async () => {
    const changes = eleves.filter((e) => nombres[e._id] !== nbBadgesEleve(e));
    if (!enregistrer || !changes.length) return;
    let echecs = 0;
    for (const eleve of changes) {
      try { await enregistrer(eleve._id, { nbTenues: nombres[eleve._id] }); } catch { echecs++; }
    }
    if (echecs) toast?.(t("trombinoscope.badgeSaveError", { n: echecs }), "error");
    else toast?.(t("trombinoscope.badgeSaved", { n: changes.length }), "success");
  };
  const imprimer = () => {
    // Fenêtre d'impression ouverte d'abord, au clic : sinon le navigateur la bloque.
    imprimerBadges(choisis, { schoolInfo, annee, format, taille, photo, miroir, exemplaires: nombres });
    fermer();
    garderNombres();
  };
  const seul = eleves.length === 1 ? eleves[0] : null;

  return (
    <Modale titre="🏷️ Badges des élèves" fermer={fermer} large={!seul}>
      {/* #root centre le texte de l'app : ici, des explications à lire. */}
      <div style={{ textAlign: "start" }}>
      <div role="radiogroup" aria-label="Format du badge" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
        {Object.entries(FORMATS_BADGE).map(([cle, valeur]) => {
          const actif = cle === format;
          const grille = grilleBadges(cle, taille);
          return (
            <button key={cle} type="button" role="radio" aria-checked={actif} onClick={() => choisirFormat(cle)}
              style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "start", padding: "12px 14px", borderRadius: 12, cursor: "pointer",
                border: `2px solid ${actif ? "var(--sc1)" : "var(--lc-border)"}`, background: actif ? "var(--lc-surface-alt, #eff6ff)" : "var(--lc-surface)", color: actif ? "var(--sc1)" : "var(--lc-text-muted)" }}>
              <Silhouette largeur={valeur.largeur} hauteur={valeur.hauteur}/>
              <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <strong style={{ fontSize: 13, color: "var(--lc-text)" }}>{valeur.nom} {cm(grille.largeur)} × {cm(grille.hauteur)} cm</strong>
                <span style={{ fontSize: 11 }}>
                  {cle === "poche" ? "Pour la tenue : poche ou poitrine" : "À plastifier, en collier ou sur le sac"} · {grille.parPage} par page A4
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div style={{ marginTop: 12, fontSize: 13, color: "var(--lc-text)" }}>
        <strong>Taille</strong>
        <div role="radiogroup" aria-label="Taille du badge" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
          {Object.entries(TAILLES_BADGE).map(([cle, valeur]) => {
            const actif = cle === taille;
            const grille = grilleBadges(format, cle);
            return (
              <button key={cle} type="button" role="radio" aria-checked={actif} onClick={() => choisirTaille(cle)}
                style={{ padding: "6px 10px", borderRadius: 8, cursor: "pointer", fontSize: 12, textAlign: "start",
                  border: `2px solid ${actif ? "var(--sc1)" : "var(--lc-border)"}`, background: actif ? "var(--lc-surface-alt, #eff6ff)" : "var(--lc-surface)", color: "var(--lc-text)" }}>
                <strong>{valeur.nom}</strong>
                <span style={{ display: "block", fontSize: 11, color: "var(--lc-text-muted)" }}>{cm(grille.largeur)} × {cm(grille.hauteur)} cm · {grille.parPage} par page</span>
              </button>
            );
          })}
        </div>
        {(taille === "petite" || taille === "mini") && (
          <span style={{ display: "block", fontSize: 11, color: "#92400e", marginTop: 4 }}>
            Les petits textes (matricule, ligne du bas) deviennent très fins : faites d'abord un essai.
          </span>
        )}
      </div>

      <label style={styleCase}>
        <input type="checkbox" checked={photo} onChange={(e) => setPhoto(e.target.checked)} style={{ marginTop: 2 }}/>
        <span><strong>Avec la photo de l'élève</strong><br/>
          <span style={{ fontSize: 11, color: "var(--lc-text-muted)" }}>{t("trombinoscope.badgeLogoHint")}</span>
        </span>
      </label>

      <label style={styleCase}>
        <input type="checkbox" checked={miroir} onChange={(e) => changerMiroir(e.target.checked)} style={{ marginTop: 2 }}/>
        <span><strong>Papier transfert pour tissu clair (impression en miroir)</strong><br/>
          <span style={{ fontSize: 11, color: "var(--lc-text-muted)" }}>
            Le badge sort inversé et se retrouve à l'endroit une fois repassé sur la tenue. Pour un tissu foncé, ou une
            étiquette plastifiée ou cousue : laissez décoché. Suivez la notice du papier et faites un essai sur une feuille ordinaire.
          </span>
        </span>
      </label>

      <div style={{ marginTop: 16, fontSize: 13, color: "var(--lc-text)" }}>
        {seul ? (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <strong style={{ flex: 1 }}>{t("trombinoscope.badgeSelOne")}</strong>
            <CompteurBadges valeur={nombres[seul._id] || 1} changer={(n) => changerNombre(seul._id, n)}
              libelle={t("trombinoscope.badgeSelCount", { nom: nomOfficiel(seul) })}/>
          </div>
        ) : <>
          <strong>{t("trombinoscope.badgeSelTitle")}</strong>
          <span style={{ display: "block", fontSize: 11, color: "var(--lc-text-muted)", marginTop: 2 }}>{t("trombinoscope.badgeSelHint")}</span>
          <SelecteurBadges groupes={groupes} coches={coches} setCoches={setCoches} nombres={nombres} changerNombre={changerNombre}
            feuilleDe={feuilleDe} plusieursFeuilles={remplissage.nbFeuilles > 1}/>
        </>}
        <span style={{ display: "block", fontSize: 11, color: "var(--lc-text-muted)", marginTop: 6 }}>
          {t(enregistrer ? "trombinoscope.badgeSelSaved" : "trombinoscope.badgeSelNotSaved")}
        </span>
      </div>

      <div style={{ background: "#f8fafc", border: "1px solid var(--lc-border)", borderRadius: 8, padding: "8px 12px", fontSize: 12, color: "var(--lc-text)", marginTop: 14 }}>
        Logo et nom de l'école, nom de l'élève, son matricule (ou, à défaut, son code élève), classe et année. Aucun numéro de téléphone : un badge porté se lit dans la rue.
        {!schoolInfo.logo && <span style={{ color: "#92400e" }}> L'école n'a pas encore de logo (Paramètres → Identité) : seul son nom apparaîtra.</span>}
      </div>

      {remplissage.total > 0 && (
        <div role="status" style={{ marginTop: 14, borderRadius: 8, padding: "8px 12px", fontSize: 12,
          ...(remplissage.casesLibres
            ? { background: "#fffbeb", border: "1px solid #fcd34d", color: "#92400e" }
            : { background: "#ecfdf5", border: "1px solid #6ee7b7", color: "#065f46" }) }}>
          {remplissage.casesLibres
            ? t("trombinoscope.badgeLastSheet", { sur: remplissage.surDerniere, cases: g.parPage, libres: remplissage.casesLibres })
            : t("trombinoscope.badgeSheetsFull")}
        </div>
      )}

      <div style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "center", marginTop: 16, flexWrap: "wrap" }}>
        <span style={{ fontSize: 12, color: remplissage.total ? "var(--lc-text-muted)" : "#92400e", fontWeight: remplissage.total ? 400 : 700 }}>
          {remplissage.total
            ? t("trombinoscope.badgeSummary", { eleves: choisis.length, badges: remplissage.total, feuilles: remplissage.nbFeuilles })
            : t("trombinoscope.badgeNothing")}
        </span>
        <div style={{ display: "flex", gap: 8 }}>
          <Btn v="ghost" onClick={fermer}>Annuler</Btn>
          <Btn onClick={imprimer} disabled={!remplissage.total}>🖨️ Imprimer</Btn>
        </div>
      </div>
      </div>
    </Modale>
  );
}
