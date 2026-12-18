import { useEffect, useState } from "react";
import { powerSyncConfigured } from "../backend/powersync/tables";
import { compterPhotosEnAttente } from "../photos-hors-ligne";
import { lireProprietaire } from "../backend/powersync/proprietaire";
import { compterSaisiesDeCote } from "../backend/powersync/saisies-de-cote";
import { suivreSaisiesEnAttente } from "../rappel-saisies";
import {
  avancerSuivi, etatSynchro as calculerEtat, lireFraicheur, memesEtats, memoriserFraicheur,
} from "../etat-synchro";
import i18n from "../i18n";

// État du mode hors ligne (PowerSync). No-op si PowerSync n'est pas configuré
// (VITE_POWERSYNC_URL vide) : rien en attente, pas de synchro en cours, sans
// coût — le module lourd (@powersync/web/wa-sqlite) n'est chargé en
// `import()` que s'il l'est.
//   • syncPendantes : changements locaux pas encore remontés à Supabase,
//     photos d'élèves en attente d'envoi et saisies de ce compte mises de
//     côté (saisies-de-cote.js) comprises.
//   • premiereSynchro : null, ou { fraction (0 → 1), essentielPret } tant que
//     le miroir de cet appareil n'a jamais été complet — première connexion
//     d'un compte sur l'appareil. L'écran dit ce qui manque encore.
//   • etatSynchro : null, ou { type, fraiche, coupeDepuis } (etat-synchro.js) —
//     jusqu'à quand les données de l'appareil sont sûres, et synchro coupée
//     alors que le réseau est là (« panne »).
// Le compte est aussi laissé au service worker, qui rappelle par une
// notification, au retour du réseau, les saisies restées sur l'appareil
// EduGest fermé (rappel-saisies.js) : d'où le recompte à la coupure du
// réseau et au passage en arrière-plan.
export function usePowerSyncStatus() {
  const [syncPendantes, setSyncPendantes] = useState(0);
  const [premiereSynchro, setPremiereSynchro] = useState(null);
  const [etatSynchro, setEtatSynchro] = useState(null);

  useEffect(() => {
    if (!powerSyncConfigured) return;
    let actif = true;
    let arreterBase = null;
    let timer = null;
    let retirerEcoutes = null;

    import("../backend/powersync/client").then(({ surBaseLocale, synchroOuverte }) => {
      if (!actif) return;
      // Base du compte connecté : une par compte, rebranchée au changement.
      let ps = null;
      // Fraîcheur des données et coupure en cours (etat-synchro.js), propres
      // au compte dont la base est ouverte.
      let suivi = { uid: null, fraiche: null, coupeDepuis: null, memorisee: null };

      const suivreFraicheur = (statut) => {
        const uid = lireProprietaire();
        if (suivi.uid !== uid) {
          const memorisee = lireFraicheur(uid);
          suivi = { uid, fraiche: memorisee, coupeDepuis: null, memorisee };
        }
        const maintenant = Date.now();
        const enLigne = navigator.onLine !== false;
        const ouverte = synchroOuverte();
        const suite = avancerSuivi(suivi, { statut, enLigne, ouverte, maintenant });
        const memorisee = memoriserFraicheur(uid, suite.fraiche, suivi.memorisee);
        suivi = { ...suite, uid, memorisee };
        const etat = calculerEtat({ suivi, enLigne, ouverte, maintenant });
        setEtatSynchro((prec) => (memesEtats(prec, etat) ? prec : etat));
      };

      const rafraichir = async () => {
        if (!actif || !ps) return;
        const statut = ps.currentStatus;
        suivreFraicheur(statut);
        // hasSynced vaut undefined tant que la base locale s'ouvre : on
        // n'affiche rien plutôt qu'une fausse alerte.
        if (statut?.hasSynced === false) {
          const fraction = statut.downloadProgress?.downloadedFraction || 0;
          // Priorité 1 des règles de synchro (élèves, classes, école,
          // comptabilité) déjà livrée : les écrans sont utilisables, seuls
          // les notes et les modules secondaires arrivent encore.
          const essentielPret = !!statut.statusForPriority?.(1)?.hasSynced;
          setPremiereSynchro((prec) => (prec?.fraction === fraction && prec?.essentielPret === essentielPret
            ? prec : { fraction, essentielPret }));
        } else {
          setPremiereSynchro(null);
        }
        try {
          const stats = await ps.getUploadQueueStats();
          // + photos d'élèves prises hors ligne, pas encore envoyées.
          const photos = await compterPhotosEnAttente();
          // + saisies que ce compte avait laissées avant qu'un autre ne se
          // connecte sur l'appareil (propriétaire du miroir = compte connecté).
          const deCote = compterSaisiesDeCote(lireProprietaire());
          const total = (stats?.count || 0) + photos + deCote;
          if (!actif) return;
          setSyncPendantes(total);
          suivreSaisiesEnAttente(total, {
            titre: i18n.t("auth.rappelSaisiesTitre", { count: total }),
            corps: i18n.t("auth.rappelSaisiesCorps"),
          }).catch(() => {});
        } catch { /* base locale pas encore prête */ }
      };

      arreterBase = surBaseLocale((base) => {
        ps = base;
        const unsub = base.registerListener?.({ statusChanged: rafraichir });
        rafraichir();
        return unsub;
      });
      timer = window.setInterval(rafraichir, 5000);
      window.addEventListener("offline", rafraichir);
      window.addEventListener("online", rafraichir);
      document.addEventListener("visibilitychange", rafraichir);
      retirerEcoutes = () => {
        window.removeEventListener("offline", rafraichir);
        window.removeEventListener("online", rafraichir);
        document.removeEventListener("visibilitychange", rafraichir);
      };
    });

    return () => {
      actif = false; arreterBase?.(); retirerEcoutes?.();
      if (timer) window.clearInterval(timer);
    };
  }, []);

  return { syncPendantes, premiereSynchro, etatSynchro };
}
