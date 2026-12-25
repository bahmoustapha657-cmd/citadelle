import { useTranslation } from "react-i18next";
import { C, fmt } from "../../../constants";
import { ecartPaiement, estPayee, suiviPaiements } from "../../../salary-utils";
import { Badge, Btn } from "../../ui";

const jourMois = (iso = "") => iso.split("-").reverse().slice(0, 2).join("/");

// Colonne « Paiement » d'une ligne : bouton « Payer », ou marque « Payé le… »
// (cliquable : détail, réimpression, annulation). Un paiement qui ne suit pas
// le net reste en orange.
export function EtatPaiement({ fiche, canCreate, ouvrir }) {
  const { t } = useTranslation();
  if (!estPayee(fiche)) {
    return canCreate
      ? <Btn sm v="success" onClick={() => ouvrir(fiche._id)}>💵 {t("accounting.sal.payment.pay")}</Btn>
      : <Badge color="gray">{t("accounting.sal.payment.toPay")}</Badge>;
  }
  const { date, montantRemis, netTotal } = fiche.paiement;
  const ecart = ecartPaiement(Math.max(0, netTotal), montantRemis);
  return (
    <button type="button" onClick={() => ouvrir(fiche._id)} title={t("accounting.sal.payment.see")}
      style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit" }}>
      <Badge color={ecart ? "amber" : "green"}>✓ {t("accounting.sal.payment.paidOn", { date: jourMois(date) })}</Badge>
      {ecart !== 0 && <span style={{ display: "block", fontSize: 10, color: "#92400e", marginTop: 3, whiteSpace: "nowrap" }}>
        {t(ecart < 0 ? "accounting.sal.payment.short" : "accounting.sal.payment.over", { amount: fmt(Math.abs(ecart)) })}
      </span>}
    </button>
  );
}

// Bandeau du mois : combien de personnes sont payées, combien il en reste.
export function SuiviPaie({ salairesMois }) {
  const { t } = useTranslation();
  const { personnes, payees, aPayer, resteNet } = suiviPaiements(salairesMois);
  if (!personnes) return null;
  const fini = aPayer === 0;
  return (
    <div style={{ marginBottom: 16, padding: "12px 16px", borderRadius: 10, border: `1px solid ${fini ? "#86efac" : "#b0c4d8"}`, background: fini ? "#ecfdf5" : "#f0f7ff" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", fontSize: 13, color: C.blueDark, marginBottom: 8 }}>
        <strong>{t("accounting.sal.payment.progress", { paid: payees, total: personnes })}</strong>
        <span style={{ fontWeight: 700, color: fini ? "#166534" : "#92400e" }}>
          {fini ? t("accounting.sal.payment.allPaid") : t("accounting.sal.payment.remaining", { count: aPayer, amount: fmt(resteNet) })}
        </span>
      </div>
      <div style={{ height: 8, borderRadius: 4, background: "#dbe5ef", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${(payees / personnes) * 100}%`, background: C.green, transition: "width .3s" }} />
      </div>
    </div>
  );
}
