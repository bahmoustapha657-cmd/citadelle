import { useTranslation } from "react-i18next";
import { LONGUEUR_TELEPHONE_COMPTABLE, telephoneComptableValide } from "./use-parametres/telephone-comptable";

// Numéro du comptable imprimé en tête des reçus de paiement : les parents le
// demandent pour joindre la comptabilité. Même champ dans l'écran du comptable
// et dans les Paramètres de la direction.
export function ChampTelephoneComptable({ form, chg, inp, lbl }) {
  const { t } = useTranslation();
  const valeur = form.telephoneComptable || "";
  const valide = telephoneComptableValide(valeur);
  return (
    <div style={{ marginTop: 16 }}>
      <label style={lbl} htmlFor="telephone-comptable">{t("accounting.accountantPhone.title")}</label>
      <input id="telephone-comptable" style={{ ...inp, maxWidth: 280, ...(valide ? {} : { borderColor: "#dc2626" }) }}
        value={valeur} onChange={chg("telephoneComptable")} inputMode="tel" maxLength={LONGUEUR_TELEPHONE_COMPTABLE}
        placeholder={t("accounting.accountantPhone.placeholder")} />
      <p style={{ margin: "6px 0 0", fontSize: 11, color: valide ? "#64748b" : "#b91c1c" }}>
        {t(valide ? "accounting.accountantPhone.hint" : "accounting.accountantPhone.invalid")}
      </p>
    </div>
  );
}
