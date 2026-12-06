import { useCallback, useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../constants";
import { SchoolContext } from "../../contexts/SchoolContext";
import { localeCourante } from "../../i18n";
import { aujourdhuiIso } from "../../depart-utils";
import {
  TYPES_SIGNALABLES, enseignantsProposes, estRetirable, sectionPaieDe,
} from "../../signalement-personnel";
import { Badge, Btn, Card, Input, Selec } from "../ui";
import {
  chargerSignalements, dateLisible, libelleType, messageEchec, retirerSignalement, signalerEnseignant,
} from "./signalement-actions";

const VIDE = { enseignantId: "", type: "absence", duree: "journee", motif: "" };
const ICONES = { absence: "🚫", retard: "⏰", cours_non_assure: "📕", autre: "📌" };
const ETATS = {
  en_attente: { couleur: "amber", cle: "accounting.att.status.en_attente" },
  justifiee: { couleur: "vert", cle: "accounting.att.status.justifiee" },
  injustifiee: { couleur: "red", cle: "accounting.att.status.injustifiee" },
  information: { couleur: "gray", cle: "accounting.att.forInformation" },
};

// Onglet « 🙋 Signaler un prof » du module École : le chef de section (ou la
// Direction) signale l'absence, le retard, le cours non assuré d'un
// enseignant de la section, ou autre chose à faire remonter. La ligne entre
// au registre des présences du personnel, où la Direction ou la comptabilité
// décide (src/signalement-personnel.js). En dessous, les signalements de la
// section et la décision prise.
// `ens` : les enseignants de la section ; `section` : section scolaire.
export function SignalerEnseignantTab({ ens = [], section = "", annee = "", userRole = "" }) {
  const { t } = useTranslation();
  const { schoolId, toast, logAction, envoyerPush, auteur, compteId } = useContext(SchoolContext);
  const sectionPaie = sectionPaieDe(section);
  const [saisie, setSaisie] = useState(() => ({ ...VIDE, date: aujourdhuiIso() }));
  const [envoi, setEnvoi] = useState(false);
  const [liste, setListe] = useState([]);
  const [etatListe, setEtatListe] = useState({ chargement: true, erreur: "" });
  const chg = (k) => (ev) => setSaisie((p) => ({ ...p, [k]: ev.target.value }));
  const enseignants = enseignantsProposes(ens);
  const deps = { schoolId, toast, logAction, envoyerPush };

  const charger = useCallback(async () => {
    setEtatListe((e) => ({ ...e, chargement: true }));
    try {
      setListe(await chargerSignalements(schoolId, { annee, sectionPaie }));
      setEtatListe({ chargement: false, erreur: "" });
    } catch (err) {
      setEtatListe({ chargement: false, erreur: messageEchec(err) });
    }
  }, [schoolId, annee, sectionPaie]);
  useEffect(() => { charger(); }, [charger]);

  const envoyer = async () => {
    setEnvoi(true);
    try {
      const cree = await signalerEnseignant(saisie, {
        enseignants: ens, section, annee, auteur, role: userRole, compteId,
        aujourdhui: aujourdhuiIso(), maintenant: new Date().toISOString(), existants: liste,
      }, deps);
      if (cree) {
        setSaisie((p) => ({ ...VIDE, date: p.date }));
        await charger();
      }
    } catch (err) {
      toast?.(messageEchec(err), "error");
    } finally {
      setEnvoi(false);
    }
  };
  const retirer = async (s) => {
    try {
      if (await retirerSignalement(s, deps)) await charger();
    } catch (err) {
      toast?.(messageEchec(err), "error");
    }
  };

  const signaleLe = (iso) => {
    const d = iso ? new Date(iso) : null;
    return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(localeCourante()) : "—";
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Card style={{ padding: "16px 18px", overflow: "visible" }}>
        <h3 style={{ margin: "0 0 4px", fontSize: 15, fontWeight: 800, color: C.blueDark }}>🙋 {t("staffReport.formTitle")}</h3>
        <p style={{ margin: "0 0 14px", fontSize: 12.5, color: "#475569" }}>{t("staffReport.intro")}</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
          <Selec label={t("staffReport.teacher")} aria-label={t("staffReport.teacher")} value={saisie.enseignantId} onChange={chg("enseignantId")}>
            <option value="">{t("staffReport.pickTeacher")}</option>
            {enseignants.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}
          </Selec>
          <Input label={t("common.date")} aria-label={t("common.date")} type="date" max={aujourdhuiIso()}
            value={saisie.date} onChange={chg("date")} />
          <Selec label={t("staffReport.type")} aria-label={t("staffReport.type")} value={saisie.type} onChange={chg("type")}>
            {TYPES_SIGNALABLES.map((ty) => <option key={ty} value={ty}>{ICONES[ty]} {t(`accounting.att.type.${ty}`)}</option>)}
          </Selec>
          {saisie.type === "absence" && (
            <Selec label={t("accounting.att.modal.duration")} aria-label={t("accounting.att.modal.duration")} value={saisie.duree} onChange={chg("duree")}>
              <option value="journee">{t("accounting.att.modal.fullDay")}</option>
              <option value="demi">{t("accounting.att.modal.halfDay")}</option>
            </Selec>
          )}
          <div style={{ gridColumn: "1/-1" }}>
            <Input label={t(saisie.type === "autre" ? "staffReport.detailsRequired" : "staffReport.details")}
              aria-label={t(saisie.type === "autre" ? "staffReport.detailsRequired" : "staffReport.details")}
              value={saisie.motif} onChange={chg("motif")} placeholder={t(`staffReport.placeholder.${saisie.type}`)} />
          </div>
        </div>
        <p style={{ margin: "10px 0 0", fontSize: 12, color: "#92400e", background: "#fef3c7", borderRadius: 8, padding: "8px 12px" }}>
          {t(saisie.type === "autre" ? "staffReport.ruleInfo" : "staffReport.rule")}
        </p>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
          <Btn onClick={envoyer} disabled={envoi || !saisie.enseignantId}>{envoi ? "⏳" : "📨"} {t("staffReport.send")}</Btn>
        </div>
      </Card>

      <Card style={{ overflow: "visible" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "12px 14px" }}>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 800, color: C.blueDark }}>
            {t("staffReport.listTitle", { count: liste.length })}
          </p>
          <Btn sm v="ghost" onClick={charger} disabled={etatListe.chargement} title={t("staffReport.refresh")}>🔄</Btn>
        </div>
        {etatListe.erreur && <p style={{ margin: 0, padding: "0 14px 14px", fontSize: 12.5, color: "#b91c1c" }}>{etatListe.erreur}</p>}
        {!etatListe.erreur && !etatListe.chargement && liste.length === 0 && (
          <p style={{ margin: 0, padding: "0 14px 14px", fontSize: 12.5, color: "#64748b" }}>{t("staffReport.none")}</p>
        )}
        {liste.map((s) => {
          const etat = ETATS[s.statut] || ETATS.en_attente;
          return (
            <div key={s._id} data-testid="signalement-enseignant"
              style={{ display: "flex", gap: 10, alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", padding: "10px 12px", borderTop: "1px solid var(--lc-border-soft, #f1f5f9)" }}>
              <div style={{ flex: 1, minWidth: 220, fontSize: 13 }}>
                <strong>{s.agentNom}</strong> <Badge color={etat.couleur}>{t(etat.cle)}</Badge>
                <div style={{ color: "#334155", marginTop: 2 }}>
                  {ICONES[s.type] || ""} {libelleType(s)} · {dateLisible(s.date)}{s.motif ? ` · ${s.motif}` : ""}
                </div>
                <div style={{ color: "#64748b", fontSize: 11.5, marginTop: 2 }}>
                  {t("staffReport.sentBy", { author: s.signalePar || "—", date: signaleLe(s.signaleLe) })}
                  {s.decidePar ? ` · ${t("accounting.att.decidedBy", { name: s.decidePar })}` : ""}
                </div>
              </div>
              {estRetirable(s, compteId) && <Btn sm v="ghost" onClick={() => retirer(s)}>{t("staffReport.withdraw")}</Btn>}
            </div>
          );
        })}
      </Card>
    </div>
  );
}
