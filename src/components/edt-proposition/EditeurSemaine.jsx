import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Btn, Input } from "../ui";
import { EdtSemaine } from "../edt-portail/EdtSemaine";
import { COULEUR_RECREATION, palettePour } from "../../edt-portail";
import { affNom, enHeure, enMinutes } from "../ecole/edt/edt-utils";
import { useEstMobile } from "../../hooks/use-est-mobile";
import {
  bilanSemaine, copierJour, dureeLisible, erreurCreneau, modifierCreneau, prochainCreneau, trierCreneaux,
} from "../../propositions-edt";

const DUREES = [15, 30, 45, 60, 90, 120];
const DUREE_RECREATION = 15;

// Semaine d'une classe, un jour à la fois : on touche les matières dans
// l'ordre de la journée, chacune se place à la première heure libre. Les
// heures des intervenants sont montrées 🔒 et ne bougent pas. Le même écran
// sert au maître qui prépare et au directeur qui corrige.
export function EditeurSemaine({
  creneaux, changer, bloques = [], jours, matieres = [], debutJournee = "08:00", dureeDepart = 60,
  c1 = "#0A1628", lecture = false,
}) {
  const { t } = useTranslation();
  const estMobile = useEstMobile();
  const [jourChoisi, setJour] = useState(jours[0]);
  const jour = jours.includes(jourChoisi) ? jourChoisi : jours[0];
  const [duree, setDuree] = useState(dureeDepart);
  const [ouvert, setOuvert] = useState(-1); // indice du créneau en cours de modification
  const [copie, setCopie] = useState(false);
  const [semaine, setSemaine] = useState(lecture);
  const [message, setMessage] = useState("");
  const [avant, setAvant] = useState([]); // états précédents, pour « Annuler »

  const nomJour = (j) => t(`weekdays.${j}`, j);
  const ecrire = (suite) => {
    setAvant((pile) => [...pile.slice(-29), creneaux]);
    setMessage("");
    changer(suite);
  };
  const annuler = () => {
    if (!avant.length) return;
    changer(avant[avant.length - 1]);
    setAvant((pile) => pile.slice(0, -1));
    setOuvert(-1);
    setMessage("");
  };
  const direErreur = (e) => setMessage(t(`edtProposition.erreurs.${e.cle}`, {
    matiere: e.avec?.matiere || "", debut: String(e.avec?.heureDebut || "").slice(0, 5), fin: String(e.avec?.heureFin || "").slice(0, 5),
  }));

  const ajouter = (matiere, type = "cours") => {
    const heures = prochainCreneau(creneaux, bloques, jour, {
      debutJournee, duree: type === "recreation" ? DUREE_RECREATION : duree,
    });
    const nouveau = { jour, ...heures, type, matiere, salle: "" };
    const erreur = erreurCreneau(nouveau, { creneaux, bloques });
    if (erreur) { direErreur(erreur); return; }
    setOuvert(-1);
    ecrire(trierCreneaux([...creneaux, nouveau]));
  };
  const retirer = (indice) => { setOuvert(-1); ecrire(creneaux.filter((_, i) => i !== indice)); };
  const modifier = (indice, nouveau) => {
    const { creneaux: suite, erreur } = modifierCreneau(creneaux, bloques, indice, nouveau);
    if (erreur) { direErreur(erreur); return; }
    setOuvert(-1);
    ecrire(suite);
  };
  const copierVers = (cibles) => { ecrire(copierJour(creneaux, bloques, jour, cibles)); setCopie(false); };

  // Une matière confiée à un intervenant dans cette classe n'est pas à placer.
  const confiees = new Set(bloques.map((c) => c.matiere));
  const aPlacer = matieres.filter((m) => !confiees.has(m) || creneaux.some((c) => c.matiere === m));
  const couleur = palettePour([...creneaux, ...bloques, ...matieres.map((matiere) => ({ matiere }))], "matiere");
  const duJour = trierCreneaux([
    ...creneaux.map((c, indice) => ({ ...c, indice })), ...bloques.map((c) => ({ ...c, indice: -1, bloque: true })),
  ].filter((c) => c.jour === jour));
  const minutesDu = (j) => [...creneaux, ...bloques].filter((c) => c.jour === j && c.type !== "recreation")
    .reduce((s, c) => s + Math.max(0, (enMinutes(c.heureFin) ?? 0) - (enMinutes(c.heureDebut) ?? 0)), 0);

  return (
    <div style={{ textAlign: "start" }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        <Btn sm v={semaine ? "ghost" : "primary"} onClick={() => setSemaine(false)}>{t("edtView.byDay")}</Btn>
        <Btn sm v={semaine ? "primary" : "ghost"} onClick={() => setSemaine(true)}>{t("edtView.week")}</Btn>
        {!lecture && avant.length > 0 && <Btn sm v="ghost" onClick={annuler}>↩️ {t("edtProposition.annuler")}</Btn>}
      </div>

      {semaine ? (
        creneaux.length + bloques.length > 0
          ? <EdtSemaine emplois={[...creneaux, ...bloques]} joursOuvrables={jours} mode="parent" c1={c1} vueDepart="semaine" sansChoixVue />
          : <p style={aide}>{t("edtProposition.semaineVide")}</p>
      ) : (
        <>
          <div role="tablist" style={{ display: "flex", gap: estMobile ? 4 : 6, marginBottom: 12 }}>
            {jours.map((j) => {
              const actif = j === jour;
              return (
                <button key={j} type="button" role="tab" aria-selected={actif} aria-label={nomJour(j)}
                  onClick={() => { setJour(j); setOuvert(-1); setCopie(false); setMessage(""); }}
                  style={{
                    flex: "1 1 0", minWidth: 0, minHeight: 48, borderRadius: 12, cursor: "pointer", padding: "5px 2px",
                    border: `2px solid ${actif ? c1 : "var(--lc-border)"}`, background: actif ? c1 : "var(--lc-surface)", color: actif ? "#fff" : "var(--lc-text)",
                  }}>
                  <div style={{ fontSize: 13, fontWeight: 900 }}>{estMobile ? t(`weekdaysShort.${j}`, j.slice(0, 3)) : nomJour(j)}</div>
                  <div dir="ltr" style={{ fontSize: 11, fontWeight: 700, opacity: 0.8 }}>{minutesDu(j) ? dureeLisible(minutesDu(j)) : "—"}</div>
                </button>
              );
            })}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }} data-testid="edt-jour">
            {duJour.length === 0 && (
              <p style={aide}>{lecture ? t("edtView.noLesson") : t("edtProposition.jourVide")}</p>
            )}
            {duJour.map((c) => (
              <LigneCreneau key={`${c.heureDebut}-${c.matiere}-${c.bloque ? "b" : c.indice}`} c={c} lecture={lecture} matieres={matieres}
                teinte={c.type === "recreation" ? COULEUR_RECREATION : couleur(c)}
                ouvert={!c.bloque && ouvert === c.indice} ouvrir={() => { setMessage(""); setOuvert(ouvert === c.indice ? -1 : c.indice); }}
                retirer={() => retirer(c.indice)} modifier={(n) => modifier(c.indice, n)} />
            ))}
          </div>

          {message && <div role="alert" style={{ ...boite, background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>⚠️ {message}</div>}

          {!lecture && (
            <div style={{ ...boite, background: "var(--lc-surface)" }}>
              <strong style={{ fontSize: 13 }}>{t("edtProposition.ajouterA", { jour: nomJour(jour) })}</strong>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", margin: "8px 0 10px" }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--lc-text-muted)" }}>{t("edtProposition.duree")}</span>
                {DUREES.map((d) => (
                  <button key={d} type="button" aria-pressed={duree === d} onClick={() => setDuree(d)} style={puce(duree === d, c1)}>{dureeLisible(d)}</button>
                ))}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }} data-testid="edt-matieres">
                {aPlacer.map((m) => {
                  const teinte = couleur({ matiere: m });
                  return (
                    <button key={m} type="button" onClick={() => ajouter(m)}
                      style={{ ...grosBouton, background: teinte.fond, color: teinte.texte, borderColor: teinte.trait }}>+ {m}</button>
                  );
                })}
                <button type="button" onClick={() => ajouter(t("edtView.break"), "recreation")}
                  style={{ ...grosBouton, background: COULEUR_RECREATION.fond, color: COULEUR_RECREATION.texte, borderColor: COULEUR_RECREATION.trait }}>
                  🍎 {t("edtView.break")}
                </button>
              </div>
              {aPlacer.length === 0 && <p style={{ ...aide, padding: "8px 0 0" }}>{t("edtProposition.sansMatieres")}</p>}
              {creneaux.some((c) => c.jour === jour) && (
                <div style={{ marginTop: 12, borderTop: "1px solid var(--lc-border)", paddingTop: 10 }}>
                  {!copie
                    ? <Btn sm v="ghost" onClick={() => setCopie(true)}>📋 {t("edtProposition.copierJour", { jour: nomJour(jour) })}</Btn>
                    : (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                        <span style={{ fontSize: 12, fontWeight: 700 }}>{t("edtProposition.copierSur")}</span>
                        <button type="button" style={puce(true, c1)} onClick={() => copierVers(jours)}>{t("edtProposition.touteLaSemaine")}</button>
                        {jours.filter((j) => j !== jour).map((j) => (
                          <button key={j} type="button" style={puce(false, c1)} onClick={() => copierVers([j])}>{nomJour(j)}</button>
                        ))}
                        <span style={{ ...aide, padding: 0, flexBasis: "100%", textAlign: "start" }}>{t("edtProposition.copierAide")}</span>
                      </div>
                    )}
                </div>
              )}
            </div>
          )}
        </>
      )}
      <Bilan creneaux={creneaux} bloques={bloques} matieres={matieres} />
    </div>
  );
}

const aide = { fontSize: 12.5, color: "var(--lc-text-muted)", margin: 0, padding: 14, textAlign: "center", lineHeight: 1.5 };
const boite = { border: "1px solid var(--lc-border)", borderRadius: 12, padding: "11px 13px", marginBottom: 12, fontSize: 13, lineHeight: 1.5 };
const grosBouton = { minHeight: 44, padding: "8px 14px", borderRadius: 11, border: "1.5px solid", fontSize: 13.5, fontWeight: 800, cursor: "pointer" };
const puce = (actif, c1) => ({
  minHeight: 34, padding: "5px 12px", borderRadius: 20, fontSize: 12.5, fontWeight: 800, cursor: "pointer",
  border: `1.5px solid ${actif ? c1 : "var(--lc-border)"}`, background: actif ? c1 : "var(--lc-surface)", color: actif ? "#fff" : "var(--lc-text)",
});

function LigneCreneau({ c, teinte, lecture, ouvert, ouvrir, retirer, modifier, matieres }) {
  const { t } = useTranslation();
  const fige = lecture || c.bloque;
  const contenu = (
    <>
      <span dir="ltr" style={{ flex: "0 0 92px", fontSize: 12.5, fontWeight: 900, color: teinte.texte, whiteSpace: "nowrap" }}>{String(c.heureDebut).slice(0, 5)} – {String(c.heureFin).slice(0, 5)}</span>
      <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 800, color: "#0f172a", overflowWrap: "anywhere" }}>
        {c.type === "recreation" ? "🍎 " : ""}{c.matiere}
        {c.type === "revision" ? ` · ${t("edtView.revision")}` : ""}
        {c.bloque && <span style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: "#475569" }}>🔒 {t("edtProposition.placeParEcole", { nom: affNom(c.enseignant) })}</span>}
        {c.salle && <span style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: "#475569" }}>📍 {c.salle}</span>}
      </span>
    </>
  );
  const cadre = {
    display: "flex", alignItems: "center", gap: 8, minHeight: 48, boxSizing: "border-box", width: "100%", padding: "6px 10px", textAlign: "start",
    background: teinte.fond, border: "none", borderInlineStart: `5px solid ${teinte.trait}`, borderRadius: 10, opacity: c.bloque ? 0.85 : 1,
  };
  if (fige) return <div style={cadre}>{contenu}</div>;
  return (
    <div>
      <div style={{ display: "flex", gap: 6 }}>
        <button type="button" onClick={ouvrir} aria-expanded={ouvert} style={{ ...cadre, cursor: "pointer", font: "inherit" }}>
          {contenu}<span aria-hidden="true" style={{ fontSize: 13 }}>✏️</span>
        </button>
        <button type="button" onClick={retirer} aria-label={t("edtProposition.retirerCours", { matiere: c.matiere, debut: c.heureDebut })}
          style={{ flex: "0 0 44px", minHeight: 48, borderRadius: 10, border: "1px solid #fecaca", background: "#fff", color: "#b91c1c", fontSize: 18, cursor: "pointer" }}>×</button>
      </div>
      {ouvert && <FormulaireCreneau c={c} matieres={matieres} valider={modifier} fermer={ouvrir} />}
    </div>
  );
}

function FormulaireCreneau({ c, matieres, valider, fermer }) {
  const { t } = useTranslation();
  const [f, setF] = useState({ jour: c.jour, heureDebut: c.heureDebut, heureFin: c.heureFin, type: c.type, matiere: c.matiere, salle: c.salle || "" });
  const maj = (champ) => (e) => setF((p) => ({ ...p, [champ]: e.target.value }));
  // Changer le début garde la durée : c'est presque toujours ce qu'on veut.
  const majDebut = (e) => setF((p) => {
    const debut = enMinutes(e.target.value);
    const duree = (enMinutes(p.heureFin) ?? 0) - (enMinutes(p.heureDebut) ?? 0);
    return { ...p, heureDebut: e.target.value, ...(debut != null && duree > 0 && debut + duree < 1440 ? { heureFin: enHeure(debut + duree) } : {}) };
  });
  const choix = f.type === "recreation" || matieres.includes(f.matiere) ? matieres : [f.matiere, ...matieres];
  return (
    <div style={{ ...boite, margin: "6px 0 4px", background: "var(--lc-surface)" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: 10 }}>
        <Input label={t("edtProposition.debut")} type="time" value={f.heureDebut} onChange={majDebut} />
        <Input label={t("edtProposition.fin")} type="time" value={f.heureFin} onChange={maj("heureFin")} />
        {f.type === "recreation"
          ? <Input label={t("edtProposition.libelle")} value={f.matiere} maxLength={120} onChange={maj("matiere")} />
          : (
            <label style={{ fontSize: 10, fontWeight: 700, color: "var(--lc-text-muted)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
              {t("edtProposition.matiere")}
              <select value={f.matiere} onChange={maj("matiere")}
                style={{ display: "block", width: "100%", marginTop: 4, border: "1.5px solid var(--lc-border)", borderRadius: 8, padding: "8px 11px", fontSize: 13, background: "var(--lc-input-bg)", color: "var(--lc-text)" }}>
                {choix.map((m) => <option key={m}>{m}</option>)}
              </select>
            </label>
          )}
        {f.type !== "recreation" && <Input label={t("edtProposition.salle")} value={f.salle} maxLength={60} onChange={maj("salle")} />}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <Btn onClick={() => valider(f)}>{t("edtProposition.ok")}</Btn>
        <Btn v="ghost" onClick={fermer}>{t("common.cancel")}</Btn>
      </div>
    </div>
  );
}

// Heures par matière de la semaine, et matières oubliées.
function Bilan({ creneaux, bloques, matieres }) {
  const { t } = useTranslation();
  const { parMatiere, total, absentes } = bilanSemaine(creneaux, bloques, matieres);
  if (!total) return null;
  return (
    <div style={{ ...boite, background: "var(--lc-surface-alt)", marginBottom: 0 }} data-testid="edt-bilan">
      <strong>{t("edtProposition.bilan", { heures: dureeLisible(total) })}</strong>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", marginTop: 5, fontSize: 12.5 }}>
        {parMatiere.map((m) => <span key={m.nom}>{m.nom} <strong dir="ltr">{dureeLisible(m.minutes)}</strong></span>)}
      </div>
      {absentes.length > 0 && (
        <div style={{ marginTop: 6, fontSize: 12.5, color: "#92400e" }}>{t("edtProposition.absentes", { matieres: absentes.join(", ") })}</div>
      )}
    </div>
  );
}
