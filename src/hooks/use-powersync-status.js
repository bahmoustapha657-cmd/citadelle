import { useEffect, useState } from "react";
import { powerSyncConfigured } from "../backend/powersync/tables";
import { compterPhotosEnAttente } from "../photos-hors-ligne";
import { lireProprietaire } from "../backend/powersync/proprietaire";
import { compterSaisiesDeCote } from "../backend/powersync/saisies-de-cote";
import { suivreSaisiesEnAttente } from "../rappel-saisies";
import {
  avancerSuivi, estAJour, etatSynchro as calculerEtat, lireFraicheur, memesEtats, memoriserFraicheur,
  navigateurTropAncien,
} from "../etat-synchro";
import {
  DELAI_PREMIER_SIGNAL_MS, doitSignaler, idAppareil, libelleAppareil, parametresSignal,
} from "../synchro-appareils";
import {
  avancerPremiere, changerSecours, doitSecourir, lirePanneRecente, lireSecours, memoriserPanne, oublierPanne,
} from "../mode-secours";
import { VERSION_APP } from "../version-app";
import { sonderAppareil } from "../controles-appareil";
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
//   • etatSynchro : null, ou { type, fraiche, coupeDepuis, retenueDepuis }
//     (etat-synchro.js) — jusqu'à quand les données de l'appareil sont sûres,
//     synchro coupée alors que le réseau est là (« panne », ou « secours »
//     quand les données arrivent quand même du serveur), et saisies en attente
//     d'envoi, qui empêchent de recevoir la suite.
// C'est aussi ici que le mode secours démarre et s'arrête (mode-secours.js).
// L'appareil signale aussi son état à la Direction (synchro-appareils.js),
// par l'API et sans PowerSync : au plus toutes les 15 minutes quand il a du
// réseau, et à chaque changement (panne, saisies en attente, rien à envoyer).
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
      // Saisies de sa file d'envoi à la dernière lecture (null : pas encore
      // lue). Les photos et les saisies de côté n'y sont pas : elles
      // n'empêchent pas de recevoir les données du serveur.
      let fileEnvoi = null;
      // Fraîcheur des données et coupure en cours (etat-synchro.js), propres
      // au compte dont la base est ouverte.
      let suivi = { uid: null, fraiche: null, coupeDepuis: null, memorisee: null };
      // Mode secours : progression de la première synchro, panne déjà
      // constatée sur cet appareil dans les dernières 24 h, quand elle y a été
      // notée (memoA), et si elle en a été effacée depuis (oubliee).
      const SECOURS_NEUF = { premiere: null, panneRecente: false, memoA: 0, oubliee: false };
      let secours = SECOURS_NEUF;

      const basculerSecours = (actif) => {
        if (!changerSecours(actif)) return;
        import("../backend/powersync/secours")
          // État relu à l'arrivée du module : il a pu changer entre-temps.
          .then((m) => (lireSecours().actif ? m.demarrerSecours() : m.arreterSecours()))
          .catch(() => {});
      };

      const suivreSecours = (uid, { statut, enLigne, ouverte, maintenant }) => {
        const premiere = avancerPremiere(secours.premiere, { statut, enLigne, ouverte, maintenant });
        secours = { ...secours, premiere };
        const etaitActif = lireSecours().actif;
        const actif = doitSecourir({
          actif: etaitActif, statut, enLigne, ouverte, coupeDepuis: suivi.coupeDepuis, premiere,
          panneRecente: secours.panneRecente, maintenant,
        });
        if (actif && maintenant - secours.memoA >= 60_000) {
          memoriserPanne(uid, maintenant);
          secours = { ...secours, panneRecente: true, memoA: maintenant, oubliee: false };
        }
        basculerSecours(actif);
        if (ouverte && !actif && estAJour(statut) && !secours.oubliee) {
          oublierPanne(uid);
          secours = { ...SECOURS_NEUF, oubliee: true };
        }
      };

      const suivreFraicheur = (statut) => {
        const uid = lireProprietaire();
        if (suivi.uid !== uid) {
          const memorisee = lireFraicheur(uid);
          suivi = { uid, fraiche: memorisee, coupeDepuis: null, memorisee };
          secours = { ...SECOURS_NEUF, panneRecente: lirePanneRecente(uid) };
          basculerSecours(false);
        }
        const maintenant = Date.now();
        const enLigne = navigator.onLine !== false;
        const ouverte = synchroOuverte();
        const suite = avancerSuivi(suivi, { statut, enLigne, ouverte, tourA: lireSecours().tourA, enAttente: fileEnvoi, maintenant });
        const memorisee = memoriserFraicheur(uid, suite.fraiche, suivi.memorisee);
        suivi = { ...suite, uid, memorisee };
        suivreSecours(uid, { statut, enLigne, ouverte, maintenant });
        const etat = calculerEtat({ suivi, enLigne, ouverte, maintenant, secours: lireSecours() });
        setEtatSynchro((prec) => (memesEtats(prec, etat) ? prec : etat));
        return etat;
      };

      // Signal à la Direction : { uid, a (dernier réussi), signal, echecA, enCours }.
      const ouvertA = Date.now();
      const navigateur = libelleAppareil(navigator.userAgent);
      const { ancien } = navigateurTropAncien();
      let dernierSignal = { uid: null };
      // Des saisies attendent leur envoi depuis (appli ouverte) : un envoi
      // bloqué se voit même quand l'appareil est en ligne.
      let attenteDepuis = null;

      const signalerAppareil = (statut, etat, total) => {
        const uid = lireProprietaire();
        if (!uid || !etat) return;
        const maintenant = Date.now();
        if (dernierSignal.uid !== uid) { dernierSignal = { uid }; attenteDepuis = null; }
        attenteDepuis = total > 0 ? (attenteDepuis ?? maintenant) : null;
        if (dernierSignal.enCours) return;
        const signal = {
          etat: etat.type, enAttente: total, ancien, enLigne: navigator.onLine !== false,
          pret: estAJour(statut) || etat.type === "panne" || etat.type === "secours" || maintenant - ouvertA >= DELAI_PREMIER_SIGNAL_MS,
        };
        if (!doitSignaler(dernierSignal, signal, maintenant)) return;
        const champs = {
          appareil: idAppareil(), navigateur, ancien, version: VERSION_APP.court, etat: etat.type,
          fraiche: suivi.fraiche, coupeDepuis: suivi.coupeDepuis, attenteDepuis, enAttente: total, maintenant,
        };
        dernierSignal = { ...dernierSignal, enCours: true };
        const fin = (reussi) => {
          if (dernierSignal.uid !== uid) return;
          dernierSignal = reussi
            ? { uid, a: Date.now(), signal }
            : { uid, a: dernierSignal.a, signal: dernierSignal.signal, echecA: Date.now() };
        };
        // Le test de l'appareil (controles-appareil.js) part avec le signal :
        // la Direction voit les téléphones à risque. Test impossible : le
        // signal part sans, la base garde le dernier.
        sonderAppareil().catch(() => null)
          .then((controles) => import("../backend/synchro-appareils-supabase")
            .then(({ signalerSynchro }) => signalerSynchro(parametresSignal({ ...champs, controles }))))
          .then(() => fin(true), () => fin(false));
      };

      const rafraichir = async () => {
        if (!actif || !ps) return;
        const base = ps;
        const statut = base.currentStatus;
        let etat = suivreFraicheur(statut);
        // hasSynced vaut undefined tant que la base locale s'ouvre : on
        // n'affiche rien plutôt qu'une fausse alerte. En secours, les listes se
        // remplissent autrement : le pourcentage ne bougerait plus.
        if (statut?.hasSynced === false && etat.type !== "secours") {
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
          const stats = await base.getUploadQueueStats();
          // Autre compte ouvert entre-temps : ce compte-ci n'est plus le sien.
          if (!actif || ps !== base) return;
          // La fraîcheur dépend de la file d'envoi : recalculée quand elle change.
          if (fileEnvoi !== (stats?.count || 0)) {
            fileEnvoi = stats?.count || 0;
            etat = suivreFraicheur(base.currentStatus);
          }
          // + photos d'élèves prises hors ligne, pas encore envoyées.
          const photos = await compterPhotosEnAttente();
          // + saisies que ce compte avait laissées avant qu'un autre ne se
          // connecte sur l'appareil (propriétaire du miroir = compte connecté).
          const deCote = compterSaisiesDeCote(lireProprietaire());
          const total = (stats?.count || 0) + photos + deCote;
          if (!actif) return;
          setSyncPendantes(total);
          signalerAppareil(statut, etat, total);
          suivreSaisiesEnAttente(total, {
            titre: i18n.t("auth.rappelSaisiesTitre", { count: total }),
            corps: i18n.t("auth.rappelSaisiesCorps"),
          }).catch(() => {});
        } catch { /* base locale pas encore prête */ }
      };

      arreterBase = surBaseLocale((base) => {
        ps = base;
        fileEnvoi = null;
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
      if (changerSecours(false)) import("../backend/powersync/secours").then((m) => m.arreterSecours()).catch(() => {});
      if (timer) window.clearInterval(timer);
    };
  }, []);

  return { syncPendantes, premiereSynchro, etatSynchro };
}
