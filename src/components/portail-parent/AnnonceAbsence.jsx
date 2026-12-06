import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Btn, Card, Champ, Input, Selec } from "../ui";
import { MOTIFS_ANNONCE, periodeAnnonce } from "../../absences-annoncees";
import { dateAbsence } from "../../absences-eleves";

const COULEUR_STATUT = { en_attente: "amber", acceptee: "green", refusee: "red", annulee: "gray" };

// Le parent prévient l'école que son enfant est malade ou sera absent :
// du … au …, motif, précision. La Direction, le chef de section et les
// professeurs de la classe sont prévenus ; l'absence reste non justifiée
// tant que la Direction n'a pas accepté le motif.
// `ouvert` / `setOuvert` (facultatifs) : formulaire ouvert, tenu par le
// parent du composant (le raccourci du tableau de bord l'ouvre).
export function AnnonceAbsence({ c1, eleveNom = "", mesAnnonces = [], envoi = false, annoncer, annuler, ouvert: ouvertTenu, setOuvert: setOuvertTenu }) {
  const { t } = useTranslation();
  const aujourdhui = dateAbsence();
  const vide = { du: aujourdhui, au: aujourdhui, motif: "maladie", precision: "" };
  const [ouvertLocal, setOuvertLocal] = useState(false);
  const ouvert = setOuvertTenu ? Boolean(ouvertTenu) : ouvertLocal;
  const setOuvert = setOuvertTenu || setOuvertLocal;
  const [form, setForm] = useState(vide);
  const maj = (champ) => (e) => setForm((f) => {
    const suite = { ...f, [champ]: e.target.value };
    // Une fin avant le début suit le début.
    if (champ === "du" && suite.au < suite.du) suite.au = suite.du;
    return suite;
  });

  const envoyer = async () => {
    if (await annoncer(form)) {
      setForm(vide);
      setOuvert(false);
    }
  };

  return (
    <div style={{ marginBottom: 18 }}>
      {!ouvert ? (
        <Btn onClick={() => setOuvert(true)}>📩 {t("vieScolaire.signalerAbsence")}</Btn>
      ) : (
        <Card>
          <div style={{ padding: "14px 18px", borderBottom: "1px solid #f1f5f9" }}>
            <strong style={{ fontSize: 13, color: c1 }}>📩 {t("vieScolaire.signalerAbsencePour", { name: eleveNom })}</strong>
            <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>{t("vieScolaire.signalerAide")}</div>
          </div>
          <div style={{ padding: "14px 18px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
            <Input label={t("vieScolaire.du")} type="date" value={form.du} onChange={maj("du")} />
            <Input label={t("vieScolaire.auInclus")} type="date" value={form.au} min={form.du} onChange={maj("au")} />
            <Selec label={t("vieScolaire.motif")} value={form.motif} onChange={maj("motif")}>
              {MOTIFS_ANNONCE.map((m) => <option key={m} value={m}>{t(`vieScolaire.motifs.${m}`)}</option>)}
            </Selec>
            <div style={{ gridColumn: "1 / -1" }}>
              <Champ label={t("vieScolaire.precision")}>
                <textarea value={form.precision} onChange={maj("precision")} rows={2} maxLength={500}
                  placeholder={t("vieScolaire.precisionPlaceholder")}
                  style={{ width: "100%", border: "1.5px solid #e2e8f0", borderRadius: 8, padding: "8px 11px", fontSize: 13, fontFamily: "inherit", resize: "vertical", outline: "none", boxSizing: "border-box" }} />
              </Champ>
            </div>
          </div>
          <div style={{ padding: "0 18px 14px", display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <Btn v="ghost" onClick={() => { setForm(vide); setOuvert(false); }}>{t("common.cancel")}</Btn>
            <Btn onClick={envoyer} disabled={envoi}>{envoi ? t("parent.oldMsg.sending") : `📩 ${t("vieScolaire.envoyer")}`}</Btn>
          </div>
        </Card>
      )}

      {mesAnnonces.length > 0 && (
        <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
          <strong style={{ fontSize: 12.5, color: c1 }}>{t("vieScolaire.mesAnnonces")}</strong>
          {mesAnnonces.map((a) => (
            <div key={a._id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: "8px 12px", fontSize: 12.5 }}>
              <span style={{ flex: "1 1 200px" }}>
                <strong>{t(`vieScolaire.motifs.${a.motif}`)}</strong> · {periodeAnnonce(t, a)}
                {a.precision ? <span style={{ color: "#64748b" }}> — {a.precision}</span> : null}
                {a.reponse ? <div style={{ fontSize: 11.5, color: "#475569" }}>💬 {a.reponse}</div> : null}
              </span>
              <Badge color={COULEUR_STATUT[a.statut] || "gray"}>{t(`vieScolaire.statuts.${a.statut}`)}</Badge>
              {a.statut === "en_attente" && (
                <Btn sm v="ghost" onClick={() => annuler(a._id)}>{t("vieScolaire.annuler")}</Btn>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
