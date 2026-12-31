import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../constants";
import { signalerChangementCalendrier } from "../../backend/calendrier-supabase";
import {
  GROUPES_ANNEE, calendrierOfficielConnu, calendrierSaisi, ecrituresDeLAnnee, erreurCalendrier,
  ligneComptee, lignesApresEcriture, lignesDeLAnnee, nouvelleLigne,
} from "../../calendrier-annee";
import { libelleSection } from "../../i18n/libelles";
import { Btn, Card } from "../ui";
import { typeEv } from "./calendrier-data";
import { LigneAnnee } from "./LigneAnnee";

const listeSections = (sections) => sections.map(libelleSection).join(", ");

// Le calendrier de l'année en un seul écran : le calendrier officiel déjà
// rempli (ou celui de l'école, à corriger), et un seul bouton pour tout
// enregistrer. Règles : src/calendrier-annee.js.
export function CalendrierAnnee({ annee, evenements, sections, destinataires, ecrire, fermer, toast }) {
  const { t } = useTranslation();
  const haut = useRef(null);
  const [depart] = useState(() => ({
    intro: calendrierSaisi(evenements, annee) ? "introSaved" : calendrierOfficielConnu(annee) ? "introOfficial" : "introBlank",
    lignes: lignesDeLAnnee({ evenements, annee, sections, destinataires }),
  }));
  const [lignes, setLignes] = useState(depart.lignes);
  // Lignes ôtées de l'écran mais encore en base : supprimées à l'enregistrement.
  const [retirees, setRetirees] = useState([]);
  const [erreur, setErreur] = useState("");
  const [enCours, setEnCours] = useState(false);

  useEffect(() => { haut.current?.scrollIntoView({ block: "start" }); }, []);

  const changer = (cle, champs) => {
    setErreur("");
    setLignes((l) => l.map((x) => (x.cle === cle ? { ...x, ...champs } : x)));
  };
  const retirer = (ligne) => {
    setErreur("");
    setLignes((l) => l.filter((x) => x.cle !== ligne.cle));
    if (ligne.evs.length) setRetirees((r) => [...r, ligne]);
  };
  const ajouter = (groupe) => {
    // Bloc « début et fin » : le type qui manque encore.
    const type = groupe.types.find((x) => !lignes.some((l) => l.type === x)) || groupe.types.at(-1);
    setLignes((l) => [...l, nouvelleLigne(type, { sections, destinataires })]);
  };

  const valider = async () => {
    const faute = erreurCalendrier(lignes, annee, sections);
    if (faute) {
      setErreur(t(`calendar.year.errors.${faute.cle}`, { titre: faute.titre, annee, sections: listeSections(faute.sections || []) }));
      return;
    }
    setEnCours(true);
    const ecritures = ecrituresDeLAnnee(lignes, retirees, sections);
    const faites = new Map();
    let echec = null;
    const lancer = (liste) => Promise.all(liste.map(async (e) => {
      try { faites.set(e, await ecrire(e)); } catch (err) { echec = err; }
    }));
    await lancer(ecritures.filter((e) => !e.borne));
    if (!echec) await lancer(ecritures.filter((e) => e.borne));
    if (faites.size) signalerChangementCalendrier();
    if (!echec) {
      toast(t("calendar.year.saved"), "success");
      fermer();
      return;
    }
    const suite = lignesApresEcriture(lignes, retirees, ecritures, faites);
    setLignes(suite.lignes);
    setRetirees(suite.retirees);
    setErreur(t("calendar.errors.enregistrement", { message: echec?.message || "" }));
    setEnCours(false);
  };

  const nombre = lignes.filter(ligneComptee).length;
  return (
    <div ref={haut} style={{ padding: "22px 26px 0", scrollMarginTop: 60, textAlign: "start" }}>
      <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: C.blueDark }}>{t("calendar.year.title")}</h2>
      <p style={{ margin: "0 0 12px", fontSize: 12, color: C.greenDk, fontWeight: 700 }}>{annee}</p>
      <p style={{ margin: 0, fontSize: 14 }}>{t(`calendar.year.${depart.intro}`, { annee })}</p>

      {GROUPES_ANNEE.map((groupe) => (
        <section key={groupe.id} aria-label={t(`calendar.year.groups.${groupe.id}`)}>
          <h3 style={{ display: "flex", alignItems: "center", gap: 8, margin: "22px 0 8px", fontSize: 15, color: C.blueDark }}>
            <span aria-hidden="true" style={{ width: 11, height: 11, borderRadius: "50%", background: typeEv(groupe.types[0]).color }} />
            {t(`calendar.year.groups.${groupe.id}`)}
          </h3>
          <Card style={{ padding: "4px 16px 12px" }}>
            {lignes.filter((l) => groupe.types.includes(l.type)).map((l) => (
              <LigneAnnee key={l.cle} ligne={l} types={groupe.types} sections={sections}
                changer={(champs) => changer(l.cle, champs)} retirer={() => retirer(l)} />
            ))}
            <button type="button" onClick={() => ajouter(groupe)} className="lc-annee-ajout">+ {t("calendar.year.addLine")}</button>
          </Card>
        </section>
      ))}

      <p style={{ margin: "18px 0", fontSize: 13, color: "var(--lc-text-muted)" }}>{t("calendar.year.note")}</p>

      <div className="lc-annee-bas">
        {erreur && <p role="alert" style={{ margin: 0, flexBasis: "100%", textAlign: "center", color: "#b91c1c", fontSize: 14, fontWeight: 700 }}>{erreur}</p>}
        {nombre < lignes.length && <span style={{ fontSize: 13, color: "var(--lc-text-muted)" }}>{t("calendar.year.undated", { count: lignes.length - nombre })}</span>}
        <Btn v="ghost" onClick={fermer} disabled={enCours}>{t("common.cancel")}</Btn>
        <Btn onClick={valider} disabled={enCours}>{enCours ? t("calendar.year.saving") : nombre > 1 ? t("calendar.year.save", { count: nombre }) : t("common.save")}</Btn>
      </div>
    </div>
  );
}
