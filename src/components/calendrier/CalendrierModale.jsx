import { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { SchoolContext } from "../../contexts/SchoolContext";
import { getSectionLabel, getSectionsActives } from "../../constants";
import { estEspaceEnseignant } from "../../espace-enseignant";
import { libelleSection } from "../../i18n/libelles";
import {
  CHOIX_JOURS_AVANT, DESTINATAIRES, DES_MAINTENANT, champsEvenement, erreurEvenement,
} from "../../evenements-calendrier";
import { Btn, Champ, Input, Modale, Selec, Textarea } from "../ui";
import { typesPour } from "./calendrier-data";
import { texteBandeau, texteType } from "./textes-evenement";

// Modale d'ajout ou de modification d'un événement : quoi, quand, pour qui,
// et à partir de quand le bandeau défile chez eux.
export function CalendrierModale({ evenement, enregistrer, fermer, toast }) {
  const { t } = useTranslation();
  const { schoolInfo } = useContext(SchoolContext);
  const [form, setForm] = useState(() => champsEvenement(evenement));
  const [enCours, setEnCours] = useState(false);
  const chg = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));
  const basculer = (d) => (e) => setForm((p) => ({
    ...p, destinataires: DESTINATAIRES.filter((x) => (x === d ? e.target.checked : p.destinataires.includes(x))),
  }));
  // Niveaux proposés : les sections ouvertes dans l'école (Paramètres →
  // Identité) — pas de « Collège » dans une école primaire.
  const sections = getSectionsActives(schoolInfo);
  // Espace d'un enseignant indépendant : il en est le seul compte.
  const seul = estEspaceEnseignant(schoolInfo);

  const valider = async () => {
    const erreur = erreurEvenement(form);
    if (erreur) { toast(t(`calendar.errors.${erreur}`), "warning"); return; }
    setEnCours(true);
    const ok = await enregistrer(champsEvenement(form));
    if (ok) fermer();
    else setEnCours(false);
  };

  return (
    <Modale titre={t(evenement._id ? "calendar.editEvent" : "calendar.newEvent")} fermer={fermer}>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
        <div style={{gridColumn:"1/-1"}}><Input label={t("calendar.title")} placeholder={t("calendar.titlePlaceholder")} value={form.titre} onChange={chg("titre")}/></div>
        <Selec label={t("calendar.type")} value={form.type} onChange={chg("type")}>
          {typesPour(evenement.type).map((type)=><option key={type.id} value={type.id}>{texteType(t,type.id)}</option>)}
        </Selec>
        <Selec label={t("calendar.level")} value={form.niveau} onChange={chg("niveau")}>
          {/* i18n-ignore (valeur enregistrée) */}
          <option value="Tous">{t("calendar.allLevels")}</option>
          {sections.map((s) => <option key={s} value={getSectionLabel(s)}>{libelleSection(s)}</option>)}
        </Selec>
        <Input label={t("calendar.startDate")} type="date" value={form.date} onChange={chg("date")}/>
        <Input label={t("calendar.endDate")} type="date" min={form.date || undefined} value={form.dateFin} onChange={chg("dateFin")}/>
        <div style={{gridColumn:"1/-1"}}><Textarea label={t("calendar.description")} placeholder={t("calendar.descriptionPlaceholder")} value={form.description} onChange={chg("description")}/></div>

        {!seul&&<div style={{gridColumn:"1/-1"}}><Champ label={`📢 ${t("calendar.audience")}`}>
          <div role="group" aria-label={t("calendar.audience")} style={{display:"flex",flexDirection:"column",gap:8,border:"1.5px solid var(--lc-border)",borderRadius:8,padding:"10px 12px"}}>
            {DESTINATAIRES.map((d)=>(
              <label key={d} style={{display:"flex",alignItems:"center",gap:8,fontSize:13,cursor:"pointer"}}>
                <input type="checkbox" checked={form.destinataires.includes(d)} onChange={basculer(d)}/>
                {t(`calendar.audienceLong.${d}`)}
              </label>
            ))}
          </div>
        </Champ></div>}
        <div style={{gridColumn:"1/-1"}}>
          <Selec label={t("calendar.showFrom")} value={form.joursAvant} disabled={!form.destinataires.length}
            onChange={(e)=>setForm((p)=>({...p,joursAvant:Number(e.target.value)}))}>
            {CHOIX_JOURS_AVANT.map((n)=><option key={n} value={n}>{n===DES_MAINTENANT?t("calendar.rightAway"):t("calendar.daysBefore",{count:n})}</option>)}
          </Selec>
          <p aria-live="polite" style={{margin:"6px 0 0",fontSize:12,color:"var(--lc-text-muted)"}}>
            {form.destinataires.length ? texteBandeau(t,form) : t("calendar.noBanner")}
          </p>
        </div>
      </div>
      <div style={{display:"flex",justifyContent:"flex-end",gap:8,marginTop:16}}>
        <Btn v="ghost" onClick={fermer}>{t("common.cancel")}</Btn>
        <Btn onClick={valider} disabled={enCours}>{t("common.save")}</Btn>
      </div>
    </Modale>
  );
}
