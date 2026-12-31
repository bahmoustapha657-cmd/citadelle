import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

// Lecture d'un écran de gestion d'un agent de l'État et actions qui le
// changent. `refus` : code d'erreur → clé de la phrase à montrer. Même
// conduite que l'onglet du superadmin (EtatTab) : l'écran est relu après
// chaque action, réussie ou non, et une relecture manquée n'efface pas le
// résultat — un mot de passe ne s'affiche qu'une fois.
export function useActionsEtat(lire, refus) {
  const { t } = useTranslation();
  const [donnees, setDonnees] = useState(null);
  const [message, setMessage] = useState(null); // { texte, erreur }

  const relire = useCallback(() => lire().then(setDonnees), [lire]);
  useEffect(() => {
    relire().catch((e) => setMessage({ texte: t("etat.admin.erreurLecture", { message: e.message }), erreur: true }));
  }, [relire, t]);

  const executer = async (action, texte) => {
    setMessage(null);
    let resultat;
    let echec = null;
    try { resultat = (await action()) ?? true; } catch (e) { echec = e; }
    try { await relire(); } catch { /* l'écran garde ce qu'il montrait */ }
    if (echec) setMessage({ texte: t("etat.admin.echec", { message: refus[echec.code] ? t(refus[echec.code]) : echec.message }), erreur: true });
    else if (texte) setMessage({ texte, erreur: false });
    return resultat;
  };
  return { donnees, message, executer };
}
