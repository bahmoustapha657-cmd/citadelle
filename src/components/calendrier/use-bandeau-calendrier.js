import { useEffect, useState } from "react";
import { ecouterCalendrier, lireEvenementsGardes, lireEvenementsMeConcernant } from "../../backend/calendrier-supabase";
import { evenementsDuBandeau, jourIso } from "../../evenements-calendrier";

// Relecture régulière, au retour sur l'application et au retour du réseau :
// un événement programmé par la Direction arrive sans recharger la page.
const RELECTURE_MS = 5 * 60 * 1000;
const RETOUR_MIN_MS = 30 * 1000;
// Après un changement fait sur cet appareil : avec le miroir hors ligne,
// l'écriture met quelques secondes à atteindre la base.
const APRES_CHANGEMENT_MS = [1500, 5000, 15000];

export function useBandeauCalendrier() {
  const [evenements, setEvenements] = useState(lireEvenementsGardes);
  const [jour, setJour] = useState(() => jourIso());

  useEffect(() => {
    let annule = false;
    let derniere = 0;
    let minuteries = [];
    const lire = async () => {
      derniere = Date.now();
      const liste = await lireEvenementsMeConcernant();
      if (annule) return;
      setJour(jourIso());
      if (liste) setEvenements(liste);
    };
    const auRetour = () => {
      if (document.visibilityState !== "hidden" && Date.now() - derniere > RETOUR_MIN_MS) lire();
    };
    const apresChangement = () => {
      minuteries.forEach(clearTimeout);
      minuteries = APRES_CHANGEMENT_MS.map((ms) => setTimeout(lire, ms));
    };

    lire();
    const reguliere = setInterval(auRetour, RELECTURE_MS);
    const arreterEcoute = ecouterCalendrier(apresChangement);
    document.addEventListener("visibilitychange", auRetour);
    window.addEventListener("online", lire);
    return () => {
      annule = true;
      clearInterval(reguliere);
      minuteries.forEach(clearTimeout);
      arreterEcoute();
      document.removeEventListener("visibilitychange", auRetour);
      window.removeEventListener("online", lire);
    };
  }, []);

  return { evenements: evenementsDuBandeau(evenements, jour), jour };
}
