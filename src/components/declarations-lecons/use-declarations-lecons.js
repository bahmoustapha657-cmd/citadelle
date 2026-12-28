import { useCallback, useEffect, useMemo, useState } from "react";
import { deciderDeclaration, lireARattraper, lireAVerifier, lireDebuts, lireDepuis, premierJour } from "../../backend/declarations-lecons-supabase";
import { jourDecale, nonDeclarees, rangerDeclarations } from "../../declarations-lecons";
import { aujourdhuiIso } from "../../depart-utils";

const VIDE = { section: "", aVerifier: [], aRattraper: [], recentes: null, debuts: [], depuis: "", erreur: "" };
const RECUL_JOURS = 30;

// Leçons déclarées d'une section, lues à l'ouverture, à la demande, et quand
// l'écran revient au premier plan.
//  - `actif` : la section a ce suivi, et le compte la lit ;
//  - `ouvert` : l'onglet est affiché — sinon, seul le nombre « à vérifier »
//    est lu (quelques lignes, même sur un mauvais réseau).
export function useDeclarationsLecons({ section = "", actif = true, ouvert = false, enseignements = [], emplois = [] } = {}) {
  const [lu, setLu] = useState(VIDE);
  const [essai, setEssai] = useState(0);
  const [depuisChoisi, setDepuisChoisi] = useState("");
  const [chargement, setChargement] = useState(false);
  const recharger = useCallback(() => setEssai((n) => n + 1), []);

  useEffect(() => {
    if (!actif || !section) return undefined;
    let vivant = true;
    const jour = aujourdhuiIso();
    const depuis = depuisChoisi || premierJour(jour);
    const lire = async () => {
      setChargement(true);
      try {
        const [aVerifier, reste] = await Promise.all([
          lireAVerifier(section, jour),
          ouvert ? Promise.all([lireARattraper(section, jour), lireDepuis(section, depuis), lireDebuts(section)]) : null,
        ]);
        if (!vivant) return;
        setLu((p) => {
          const avant = p.section === section ? p : VIDE;
          return {
            ...avant, section, aVerifier, erreur: "",
            ...(reste && { aRattraper: reste[0], recentes: reste[1], debuts: reste[2], depuis }),
          };
        });
      } catch (e) {
        if (vivant) setLu((p) => ({ ...(p.section === section ? p : VIDE), section, erreur: e?.message || "?" }));
      } finally {
        if (vivant) setChargement(false);
      }
    };
    lire();
    return () => { vivant = false; };
  }, [section, actif, ouvert, essai, depuisChoisi]);

  useEffect(() => {
    if (!actif || typeof document === "undefined") return undefined;
    const auRetour = () => { if (document.visibilityState === "visible") recharger(); };
    document.addEventListener("visibilitychange", auRetour);
    return () => document.removeEventListener("visibilitychange", auRetour);
  }, [actif, recharger]);

  // Section changée : les lignes de l'autre ne s'affichent pas en attendant.
  const vu = actif && lu.section === section ? lu : VIDE;
  const declarations = useMemo(
    () => [...new Map([...(vu.recentes || []), ...vu.aRattraper, ...vu.aVerifier].map((d) => [d._id, d])).values()],
    [vu],
  );
  const range = useMemo(() => rangerDeclarations({ declarations, enseignements }), [declarations, enseignements]);
  const oubliees = useMemo(
    () => (vu.recentes ? nonDeclarees({ emplois, declarations, debuts: vu.debuts, enseignements, aujourdhui: aujourdhuiIso() }) : []),
    [vu, declarations, emplois, enseignements],
  );

  // Rend le message de l'échec, ou "" : la liste est relue dans les deux cas.
  const decider = useCallback(async (lecons, decision) => {
    try {
      for (const d of lecons) await deciderDeclaration(d, decision);
      return "";
    } catch (e) {
      return String(e?.message || e || "?");
    } finally {
      recharger();
    }
  }, [recharger]);

  return {
    actif, ...range, oubliees, chargement, erreur: vu.erreur, depuis: vu.depuis,
    utilise: vu.debuts.length > 0 || declarations.length > 0,
    recharger, decider,
    voirAvant: () => vu.depuis && setDepuisChoisi(jourDecale(vu.depuis, -RECUL_JOURS)),
  };
}
