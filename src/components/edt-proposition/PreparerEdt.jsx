import { useContext, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SchoolContext } from "../../contexts/SchoolContext";
import { Btn, Textarea } from "../ui";
import { envoyerProposition, notifierProposition, retirerProposition } from "../../backend/propositions-edt-supabase";
import {
  creneauxEnConflit, garderBrouillonEdt, lireBrouillonEdt, memesCreneaux, propositionCourante, repriseCreneaux,
} from "../../propositions-edt";
import { ORGANISATIONS, modelePourClasse, niveauPrimaire } from "../../programme-primaire";
import { quandLu } from "../../absences-annoncees";
import { localeCourante } from "../../i18n";
import { EditeurSemaine } from "./EditeurSemaine";
import { messageEchec } from "./use-propositions-edt";

const TONS = {
  attente: { background: "#fffbeb", border: "1px solid #fcd34d", color: "#92400e" },
  renvoi: { background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b" },
  valide: { background: "#ecfdf5", border: "1px solid #6ee7b7", color: "#065f46" },
  info: { background: "#eff6ff", border: "1px solid #bfdbfe", color: "#1e3a8a" },
};
const cadre = { borderRadius: 12, padding: "12px 15px", fontSize: 13, lineHeight: 1.55, marginBottom: 14 };

// Portail du maître (maternelle, primaire) : préparer l'emploi du temps de SA
// classe et l'envoyer au directeur. Plusieurs classes (multigrade) : une à la
// fois.
export function PreparerEdt({ classesEdt, section, jours, uid, c1, suivi, fermer, lectureSeule = false }) {
  const { t } = useTranslation();
  const [choisie, setChoisie] = useState(classesEdt[0]?.classe || "");
  const classe = classesEdt.find((c) => c.classe === choisie) || classesEdt[0];
  if (!classe) return null;
  return (
    <div style={{ textAlign: "start" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <Btn sm v="ghost" onClick={fermer}>← {t("edtProposition.retour")}</Btn>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: c1 }}>{t("edtProposition.titreClasse", { classe: classe.classe })}</h2>
      </div>
      {classesEdt.length > 1 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
          {classesEdt.map((c) => (
            <Btn key={c.classe} sm v={c.classe === classe.classe ? "primary" : "ghost"} onClick={() => setChoisie(c.classe)}>{c.classe}</Btn>
          ))}
        </div>
      )}
      <ClasseEdt key={classe.classe} classe={classe} section={section} jours={jours} uid={uid} c1={c1} suivi={suivi} lectureSeule={lectureSeule} />
    </div>
  );
}

function ClasseEdt({ classe, section, jours, uid, c1, suivi, lectureSeule }) {
  const { t } = useTranslation();
  const { toast, schoolInfo } = useContext(SchoolContext);
  const proposition = propositionCourante(suivi.propositions, classe.classe, schoolInfo?.anneeScolaire || "");
  const enAttente = proposition?.statut === "envoyee";
  // null : rien en cours de préparation. Un brouillon gardé reprend d'office.
  const [brouillon, setBrouillon] = useState(() => lireBrouillonEdt(uid, classe.classe));
  const [nonGarde, setNonGarde] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");

  const ecrire = (suite) => {
    setBrouillon(suite);
    setErreur("");
    setNonGarde(!garderBrouillonEdt(uid, classe.classe, suite));
  };
  const commencer = (creneaux) => ecrire({ creneaux, message: "" });
  // Primaire : partir du modèle officiel de son niveau. Ce qui n'a pas trouvé de
  // place (heure d'un autre enseignant, jour fermé) est dit tout de suite.
  const partirDuModele = (organisation) => {
    const { creneaux, aReplacer } = modelePourClasse({ ...classe, organisation, jours });
    commencer(creneaux);
    if (aReplacer.length) {
      toast?.(t("modeleEdt.aReplacer", { liste: aReplacer.map((c) => `${t(`weekdays.${c.jour}`, c.jour)} ${c.matiere}`).join(", ") }), "warning");
    }
  };
  const abandonner = () => { if (window.confirm(t("edtProposition.abandonnerConfirm"))) ecrire(null); };

  const conflits = useMemo(
    () => (brouillon ? creneauxEnConflit(brouillon.creneaux, classe.bloques) : []),
    [brouillon, classe.bloques],
  );

  const envoyer = async () => {
    setEnvoi(true);
    setErreur("");
    try {
      const id = await envoyerProposition({ section, classe: classe.classe, creneaux: brouillon.creneaux, message: brouillon.message });
      ecrire(null);
      toast?.(t("edtProposition.envoyeToast"), "success");
      notifierProposition(id, {
        titre: `🗓️ ${t("edtProposition.pushEnvoiTitre")}`,
        corps: t("edtProposition.pushEnvoiCorps", { classe: classe.classe, nom: classe.titulaire }),
      });
      suivi.recharger();
    } catch (e) {
      setErreur(messageEchec(e, t));
    } finally {
      setEnvoi(false);
    }
  };
  const reprendreEnvoi = async () => {
    setEnvoi(true);
    setErreur("");
    try {
      await retirerProposition(proposition._id);
      commencer(proposition.creneaux);
      suivi.recharger();
    } catch (e) {
      setErreur(messageEchec(e, t));
      suivi.recharger();
    } finally {
      setEnvoi(false);
    }
  };

  const quand = (iso) => quandLu(iso, localeCourante());
  const etat = enAttente ? (
    <div style={{ ...cadre, ...TONS.attente }}>
      ⏳ <strong>{t("edtProposition.attenteTitre")}</strong> {t("edtProposition.attenteTexte", { quand: quand(proposition.envoyeLe) })}
    </div>
  ) : proposition?.statut === "renvoyee" ? (
    <div style={{ ...cadre, ...TONS.renvoi }}>
      ↩️ <strong>{t("edtProposition.renvoyeTitre", { nom: proposition.decidePar })}</strong>
      <div style={{ marginTop: 4, whiteSpace: "pre-wrap" }}>« {proposition.motif} »</div>
    </div>
  ) : proposition?.statut === "validee" ? (
    <div style={{ ...cadre, ...TONS.valide }}>
      ✅ <strong>{t("edtProposition.valideTitre", { nom: proposition.decidePar, quand: quand(proposition.decideLe) })}</strong>{" "}
      {proposition.corrigee ? t("edtProposition.valideCorrige") : ""}
    </div>
  ) : null;

  const alerte = erreur && <div role="alert" style={{ ...cadre, ...TONS.renvoi }}>⚠️ {erreur}</div>;
  const editeur = { bloques: classe.bloques, jours, matieres: classe.matieres, debutJournee: classe.debutJournee, dureeDepart: section === "prescolaire" ? 30 : 60, c1 };

  if (lectureSeule && !enAttente) return <>{etat}<p style={{ fontSize: 13, color: "var(--lc-text-muted)" }}>{t("edtProposition.lectureSeule")}</p></>;

  if (!brouillon) {
    if (enAttente) {
      return (
        <>
          {etat}{alerte}
          <EditeurSemaine {...editeur} creneaux={proposition.creneaux} changer={() => {}} lecture />
          <div style={{ marginTop: 14 }}><Btn v="ghost" disabled={envoi || lectureSeule} onClick={reprendreEnvoi}>✏️ {t("edtProposition.reprendre")}</Btn></div>
        </>
      );
    }
    const actuels = repriseCreneaux(classe.actuels, classe.bloques);
    const renvoyee = proposition?.statut === "renvoyee";
    return (
      <>
        {etat}{alerte}
        {!proposition && <div style={{ ...cadre, ...TONS.info }}>{t("edtProposition.intro")}</div>}
        <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 520 }}>
          {renvoyee && <Choix fort c1={c1} icone="✏️" titre={t("edtProposition.corrigerEnvoi")} detail={t("edtProposition.corrigerEnvoiAide")} onClick={() => commencer(proposition.creneaux)} />}
          {actuels.length > 0 && !(renvoyee && memesCreneaux(actuels, proposition.creneaux)) && (
            <Choix fort={!renvoyee} c1={c1} icone="🗓️" titre={t("edtProposition.partirActuel")} detail={t("edtProposition.partirActuelAide")} onClick={() => commencer(actuels)} />
          )}
          {section === "primaire" && niveauPrimaire(classe.classe) && (
            <>
              <strong style={{ fontSize: 13, marginTop: 4 }}>📘 {t("modeleEdt.choixMaitre")} ({niveauPrimaire(classe.classe)})</strong>
              {ORGANISATIONS.map(({ cle, icone }) => (
                <Choix key={cle} c1={c1} icone={icone} titre={t(`modeleEdt.organisations.${cle}.titre`)} detail={t(`modeleEdt.organisations.${cle}.aide`)}
                  onClick={() => partirDuModele(cle)} />
              ))}
            </>
          )}
          {classe.modeles.slice(0, 4).map((m) => (
            <Choix key={m.classe} c1={c1} icone="📋" titre={t("edtProposition.copierClasse", { classe: m.classe })} detail={t("edtProposition.copierClasseAide")}
              onClick={() => commencer(repriseCreneaux(m.creneaux, classe.bloques))} />
          ))}
          <Choix fort={!renvoyee && actuels.length === 0} c1={c1} icone="➕" titre={t("edtProposition.vide")} detail={t("edtProposition.videAide")} onClick={() => commencer([])} />
        </div>
      </>
    );
  }

  const pret = brouillon.creneaux.some((c) => c.type !== "recreation");
  return (
    <>
      {etat}
      {classe.bloques.length > 0 && <div style={{ ...cadre, ...TONS.info }}>🔒 {t("edtProposition.bloquesAide")}</div>}
      <EditeurSemaine {...editeur} creneaux={brouillon.creneaux} changer={(creneaux) => ecrire({ ...brouillon, creneaux })} />
      <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        <Textarea label={t("edtProposition.message")} value={brouillon.message} maxLength={500} style={{ width: "100%", minHeight: 54, boxSizing: "border-box", border: "1.5px solid var(--lc-border)", borderRadius: 8, padding: "8px 11px", fontSize: 13, background: "var(--lc-input-bg)", color: "var(--lc-text)" }}
          onChange={(e) => ecrire({ ...brouillon, message: e.target.value })} />
        {conflits.length > 0 && (
          <div role="alert" style={{ ...cadre, ...TONS.renvoi, marginBottom: 0 }}>
            ⚠️ {t("edtProposition.conflits", { liste: conflits.map((c) => `${t(`weekdays.${c.jour}`, c.jour)} ${c.heureDebut} ${c.matiere}`).join(", ") })}
          </div>
        )}
        {alerte}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <Btn disabled={envoi || !pret || conflits.length > 0} onClick={envoyer}>
            {envoi ? t("edtProposition.envoiEnCours") : `📨 ${t(enAttente ? "edtProposition.renvoyerNouvelle" : "edtProposition.envoyer")}`}
          </Btn>
          <Btn v="ghost" disabled={envoi} onClick={abandonner}>{t("edtProposition.abandonner")}</Btn>
        </div>
        <p style={{ margin: 0, fontSize: 12, color: nonGarde ? "#b91c1c" : "var(--lc-text-muted)" }}>
          {nonGarde ? t("edtProposition.brouillonNonGarde") : t("edtProposition.brouillonGarde")}
        </p>
      </div>
    </>
  );
}

function Choix({ icone, titre, detail, onClick, fort = false, c1 }) {
  return (
    <button type="button" onClick={onClick} style={{
      display: "flex", gap: 12, alignItems: "center", textAlign: "start", width: "100%", minHeight: 60, padding: "11px 15px", cursor: "pointer",
      borderRadius: 13, border: `2px solid ${fort ? c1 : "var(--lc-border)"}`, background: "var(--lc-surface)", color: "var(--lc-text)", font: "inherit",
    }}>
      <span aria-hidden="true" style={{ fontSize: 22 }}>{icone}</span>
      <span>
        <strong style={{ display: "block", fontSize: 14 }}>{titre}</strong>
        <span style={{ fontSize: 12, color: "var(--lc-text-muted)" }}>{detail}</span>
      </span>
    </button>
  );
}

// Rappel sur l'accueil et l'onglet du portail : où en est l'emploi du temps
// de sa classe, et le bouton pour s'y mettre.
export function InviteEdt({ classesEdt, suivi, annee, uid, ouvrir, discret = false }) {
  const { t } = useTranslation();
  if (!classesEdt.length) return null;
  const etats = classesEdt.map((c) => {
    const p = propositionCourante(suivi.propositions, c.classe, annee);
    if (lireBrouillonEdt(uid, c.classe)) return "brouillon";
    if (p?.statut === "renvoyee") return "renvoye";
    if (p?.statut === "envoyee") return "attente";
    return c.actuels.some((x) => x.type !== "recreation") ? "en_place" : "vide";
  });
  const etat = ["renvoye", "brouillon", "vide", "attente", "en_place"].find((e) => etats.includes(e));
  // Sur l'accueil, on ne dérange le maître que s'il a quelque chose à faire.
  if (discret && (etat === "en_place" || etat === "attente" || (etat === "vide" && (suivi.chargement || suivi.erreur)))) return null;
  const ton = etat === "renvoye" ? TONS.renvoi : etat === "attente" ? TONS.attente : TONS.info;
  return (
    <div style={{ ...cadre, ...ton, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", textAlign: "start" }} data-testid="edt-invite">
      <span style={{ flex: "1 1 240px" }}>{t(`edtProposition.invite.${etat}`, { classe: classesEdt.map((c) => c.classe).join(", ") })}</span>
      <Btn sm v={etat === "attente" || etat === "en_place" ? "ghost" : "primary"} onClick={ouvrir}>{t(`edtProposition.inviteBouton.${etat}`)}</Btn>
    </div>
  );
}
