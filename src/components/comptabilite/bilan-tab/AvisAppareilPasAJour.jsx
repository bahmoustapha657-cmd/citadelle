import { useTranslation } from "react-i18next";
import { chiffresPasAJour } from "../../../etat-synchro";
import { momentTexte } from "../../app/moment-synchro";

// Avis en tête du Bilan : cet appareil ne reçoit plus les données du serveur,
// son solde peut changer à la prochaine synchro sans que rien n'ait été
// encaissé. Le bandeau du haut (BandeauSynchro) dit l'état de la synchro ;
// ici, ce que cela change pour les chiffres — y compris quand des saisies
// bloquées retiennent les données alors que tout semble en ligne.
const CAUSES = {
  saisies: "accounting.bilanC.stalePending",
  hors_ligne: "accounting.bilanC.staleOffline",
  panne: "accounting.bilanC.staleStalled",
};

export function AvisAppareilPasAJour({ etatSynchro }) {
  const { t } = useTranslation();
  const avis = chiffresPasAJour(etatSynchro);
  if (!avis) return null;
  return (
    <div role="status" data-testid="avis-bilan-pas-a-jour" style={{
      padding: "12px 14px", background: "#fffbeb", border: "1px solid #fcd34d", borderRadius: 10,
      color: "#92400e", fontSize: 13, lineHeight: 1.5,
    }}>
      <p style={{ margin: "0 0 4px", fontWeight: 800, fontSize: 14 }}>
        ⏳ {t("accounting.bilanC.staleTitle", { moment: momentTexte(avis.depuis, t) })}
      </p>
      <p style={{ margin: 0 }}>{t(CAUSES[avis.cause])} {t("accounting.bilanC.staleWhat")}</p>
    </div>
  );
}
