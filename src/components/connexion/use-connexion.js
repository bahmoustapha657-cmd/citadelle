import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ecoleLogin, etatLogin, fetchEtatEcole, superadminLogin } from "./connexion-api";
import { demanderChoixEspace } from "../app/espaces-choix";
import { codeEcoleSaisi } from "./code-ecole";
import { CODE_ETAT, estCodeHorsEcole } from "../../session-etat";

// Logique de connexion : état du formulaire, résolution de l'école saisie
// (lookup débounce) et appel d'authentification.
export function useConnexion({ onLogin }) {
  const { t } = useTranslation();
  const [codeEcole, setCodeEcole] = useState(() => localStorage.getItem("LC_schoolId") || "");
  const [login, setLogin] = useState("");
  const [mdp, setMdp] = useState("");
  const [erreur, setErreur] = useState("");
  const [voir, setVoir] = useState(false);
  const [chargement, setChargement] = useState(false);
  const [infoEcole, setInfoEcole] = useState(null);
  const [statutEcole, setStatutEcole] = useState("");

  useEffect(() => {
    const sid = codeEcoleSaisi(codeEcole);
    if (!sid || estCodeHorsEcole(sid)) {
      setInfoEcole(null);
      setStatutEcole("");
      return undefined;
    }

    setInfoEcole(null);
    setStatutEcole("");

    const timer = setTimeout(async () => {
      try {
        const { info, statut } = await fetchEtatEcole(sid);
        setInfoEcole(info);
        setStatutEcole(statut);
      } catch {
        setInfoEcole(null);
        setStatutEcole("");
      }
    }, 600);

    return () => clearTimeout(timer);
  }, [codeEcole]);

  const connecter = async () => {
    const sid = codeEcoleSaisi(codeEcole);
    if (!sid) {
      setErreur(t("auth.errEnterSchoolCode"));
      return;
    }
    if (!login.trim()) {
      setErreur(t("auth.errEnterUsername"));
      return;
    }

    setChargement(true);
    setErreur("");

    try {
      if (sid === "superadmin") {
        const { ok, data } = await superadminLogin({ login, mdp });
        if (!ok) {
          setErreur(data.error || t("auth.errSuperadminWrong"));
          return;
        }

        // Session déjà établie par signInWithPassword.
        onLogin(data.compte, "superadmin");
        return;
      }

      if (sid === CODE_ETAT) {
        const { ok, data } = await etatLogin({ login, mdp });
        if (!ok) {
          setErreur(data.error || t("auth.wrongCredentials"));
          return;
        }
        onLogin(data.compte, CODE_ETAT);
        return;
      }

      const { ok, data } = await ecoleLogin({ login, mdp, schoolId: sid });
      if (!ok) {
        setErreur(data.error || t("auth.wrongCredentials"));
        return;
      }

      // Compte relié à d'autres (enseignant + parent…) : choix de l'espace
      // proposé une fois, juste après cette connexion.
      demanderChoixEspace();
      // Session Supabase déjà ouverte → useAuthSession prend le relais.
      // Espace personnel d'un enseignant rattaché : la session s'ouvre sur
      // le code de l'école où il arrive, pas sur celui qu'il a tapé.
      onLogin(data.compte, data.compte?.schoolId || sid);
    } catch {
      setErreur(t("auth.errServerUnreachable"));
    } finally {
      setChargement(false);
    }
  };

  return {
    codeEcole, setCodeEcole,
    login, setLogin,
    mdp, setMdp,
    erreur,
    voir, setVoir,
    chargement,
    infoEcole,
    statutEcole,
    connecter,
  };
}
