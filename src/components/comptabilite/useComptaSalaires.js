// Logique métier des salaires extraite de Comptabilite.jsx (découpage 2026-05-29).
// Regroupe l'état dérivé (filtrage par mois/section, totaux) et les actions
// (génération auto, application des bons, impression) du domaine paie.

import { fichesBulletinsPaie, fichesBulletinsRemplis, imprimerBulletinsPaie, imprimerEtatsSalaires } from "../../reports";
import i18n from "../../i18n";
import { libelleMois } from "../../i18n/libelles";
import { appliquerCinquiemeSemaine, autoGenererSalairesAction, genererSalairesPourMois } from "./salary-actions";
import { appliquerBons as appliquerBonsAction } from "./payment-actions";
import { appliquerAbsences as appliquerAbsencesAction } from "./presences/appliquer-absences";
import { recalculerFicheSecondaire } from "./presences/presences-secondaire";
import { reglagesPresences } from "./presences/presences-utils";
import { dateDuJour } from "./paiements-journal";
import { annulerPaiementAction, completerPaiementAction, deduireBonsAction, payerSalaireAction } from "./paiement-salaire";
import {
  estPayee,
  fichesDuPaiement,
  getForfaitNet,
  getSalaryExecutionHours,
  getSalaryMontantBrut,
  getSalaryNet,
  monthHasFifthWeek,
  preparerPaiement,
  suiviPaiements,
  summarizeSalaryTotals,
} from "../../salary-utils";

export function useComptaSalaires({
  salaires,
  bons,
  presences = [],
  moisSel,
  moisSalaire,
  ensCollege,
  ensLycee,
  ensPrimaire,
  // Maternelle : déjà dans ensPrimaire (groupe de paie « Primaire ») ; sert
  // seulement à reconnaître ses enseignants sur les bulletins annuels.
  ensPrescolaire = [],
  personnel,
  emploisCollege,
  emploisLycee,
  engCollege,
  engLycee,
  primeDefaut,
  annee,
  anneeConsultee,
  schoolInfo,
  modS,
  ajS,
  supS,
  readOnly,
  toast,
  logAction,
  modChampS,
  canCreate,
  canEdit,
  auteur,
  lireFiche,
}) {
  // Libellé affiché seulement (en-têtes, bilan) : la donnée reste moisSel.
  const moisLabel = moisSel === "__TOUS__" ? i18n.t("accounting.sal.allMonths") : libelleMois(moisSel);
  const moisModale = moisSel === "__TOUS__" ? (moisSalaire[0] || "Octobre") : moisSel;
  const salairesMois = moisSel === "__TOUS__" ? [] : salaires.filter((s) => s.mois === moisSel);
  const salairesSec = salairesMois.filter((s) => s.section === "Secondaire");
  const salairesPrim = salairesMois.filter((s) => s.section === "Primaire");
  const salairesPers = salairesMois.filter((s) => s.section === "Personnel");
  const bonsMois = bons.filter((b) => b.mois === moisSel);

  // Salaires déjà payés : verrouillés. Les actions groupées (bons, absences,
  // 5ᵉ semaine, actualisation) ne travaillent que sur les autres, et le disent.
  const ouvertes = salairesMois.filter((s) => !estPayee(s));
  const toastVerrou = (nb) => (message, type) => toast(
    nb ? `${message} ${i18n.t("accounting.sal.payment.lockedNote", { count: nb })}` : message, type,
  );
  const toastMois = toastVerrou(salairesMois.length - ouvertes.length);

  const appliquerBons = () => appliquerBonsAction({
    moisSel, bonsMois, salairesMois: ouvertes, readOnly, toast: toastMois, modS,
  });

  // Retenues pour absences/retards injustifiés (registre des présences).
  // Le secondaire a besoin de l'emploi du temps pour chiffrer ses heures.
  const anneeScolaire = anneeConsultee || annee;
  const secondaire = { ensCollege, ensLycee, emploisCollege, emploisLycee, engCollege, engLycee, primeDefaut };
  const appliquerAbsences = () => appliquerAbsencesAction({
    moisSel, salairesMois: ouvertes, presences, anneeScolaire, schoolInfo, secondaire, readOnly, toast: toastMois, modS,
  });
  // 5ème semaine : choix du comptable, mois par mois (bouton du bandeau 📅).
  const avec5eme = monthHasFifthWeek(salairesMois, moisSel);
  const basculerCinquiemeSemaine = () => appliquerCinquiemeSemaine({
    appliquer: !avec5eme, moisSel, salairesSec: salairesSec.filter((s) => !estPayee(s)), secondaire, presences, anneeScolaire,
    readOnly, toast: toastMois, modS, logAction,
  });
  // Retenue « Abs. » qu'aurait une fiche du secondaire (onglet Présences).
  const retenueSecondaire = (fiche) => recalculerFicheSecondaire(fiche, {
    ...secondaire, presences, anneeScolaire, reglages: reglagesPresences(schoolInfo),
  })?.retenue || null;

  const calcExecute = (salary) => getSalaryExecutionHours(salary);
  const calcMontant = (salary) => getSalaryMontantBrut(salary);
  const calcNet = (salary) => getSalaryNet(salary);
  const calcNetF = (salary) => getForfaitNet(salary);
  const totalsSec = summarizeSalaryTotals(salairesSec);
  const totalsPrim = summarizeSalaryTotals(salairesPrim);
  const totalsPers = summarizeSalaryTotals(salairesPers);
  const totNetSec = totalsSec.net;
  const totMontantSec = totalsSec.montant;
  const totBonSec = totalsSec.bon;
  const totNetPrim = totalsPrim.net;
  const totMontantPrim = totalsPrim.montant;
  const totBonPrim = totalsPrim.bon;
  const totNetPers = totalsPers.net;
  const totMontantPers = totalsPers.montant;
  const totBonPers = totalsPers.bon;
  const totMontantGlobal = totalsSec.montant + totalsPrim.montant + totalsPers.montant;
  const totBonGlobal = totalsSec.bon + totalsPrim.bon + totalsPers.bon;
  const totNetGlobal = totalsSec.net + totalsPrim.net + totalsPers.net;

  // Wrapper qui passe l'état React à la fonction pure salary-actions.
  // La logique métier (dédup, génération, resync) vit dans le helper ;
  // ici on injecte juste les datasets + mutators Firestore.
  const genererPourMois = (mois, { resync = false } = {}) => genererSalairesPourMois(mois, {
    salaires,
    ensCollege, ensLycee, ensPrimaire, personnel,
    emploisCollege, emploisLycee, engCollege, engLycee,
    primeDefaut,
    annee: annee || anneeConsultee,
    // Heures « Absent » : du mois seulement, hors jours d'absence justifiée.
    presences,
    modS, ajS, supS,
    resync,
  });

  // Délègue à autoGenererSalairesAction (UI-coupled mais découplé du
  // parent : il reçoit toast/confirm/logAction par injection).
  const autoGenererSalaires = (opts = {}) => {
    if (readOnly) return;
    const verrouillees = opts.resync
      ? salaires.filter((s) => estPayee(s) && (moisSel === "__TOUS__" || s.mois === moisSel)).length
      : 0;
    return autoGenererSalairesAction({
      ...opts,
      moisSel, moisSalaire, salaires, genererPourMois,
      ensCollege, ensLycee, ensPrimaire, personnel, primeDefaut,
      toast: toastVerrou(verrouillees), confirm, logAction,
    });
  };

  // Wrapper qui rassemble l'état React et délègue le rendu HTML au helper
  // src/reports/etats-salaires.js. La fonction d'impression elle-même
  // (~170 LOC de template) vit avec les autres documents imprimables.
  const imprimerSalaires = () => {
    if (moisSel === "__TOUS__") { toast(i18n.t("accounting.sal.pickMonthToPrint"), "warning"); return; }
    imprimerEtatsSalaires({
      moisSel, anneeConsultee, schoolInfo,
      salairesSec, salairesPrim, salairesPers,
      totals: {
        totMontantGlobal, totBonGlobal, totNetGlobal,
        totMontantSec, totBonSec, totNetSec,
        totMontantPrim, totBonPrim, totNetPrim,
        totMontantPers, totBonPers, totNetPers,
      },
      calcExecute, calcMontant, calcNet,
    });
  };

  // Bulletins de paie annuels : un feuillet pour l'année par personne de l'état de salaire
  // (src/reports/bulletins-paie-annuels.js). À la main : seuls les éléments fixes viennent d'ici,
  // fiches du personnel et emplois du temps. `rempli` : les mois payés s'y ajoutent, et seuls
  // ceux qui en ont un ont un feuillet, partis compris.
  const fichesBulletinsAnnuels = ({ rempli = false } = {}) => {
    const feuillets = fichesBulletinsPaie({
      ensCollege, ensLycee, ensPrimaire, ensPrescolaire, personnel, emploisCollege, emploisLycee, primeDefaut,
      ordreNoms: schoolInfo?.triEleves, avecPartis: rempli,
    });
    return rempli ? fichesBulletinsRemplis(feuillets, salaires) : feuillets;
  };
  // Mois dont l'état de salaire existe mais où il reste des gens à marquer « Payé ».
  const moisAPayer = () => moisSalaire
    .map((mois) => ({ mois, nb: suiviPaiements(salaires.filter((s) => s.mois === mois)).aPayer }))
    .filter((m) => m.nb > 0);
  const imprimerBulletinsAnnuels = (fiches, { couverture = true, totalFeuillets = 0, rempli = false } = {}) => {
    const ok = imprimerBulletinsPaie({
      fiches, schoolInfo, annee: anneeConsultee || annee, mois: moisSalaire, couverture, totalFeuillets, rempli, date: dateDuJour(),
    });
    if (!ok) toast(i18n.t("accounting.payBook.popupBlocked"), "error");
    return ok;
  };

  // Paiement d'un salaire : tout ce que la personne touche ce mois-là, ses deux
  // fonctions comprises. null si la fiche n'existe plus.
  const salaireAPayer = (id) => {
    const fiche = salairesMois.find((s) => s._id === id);
    return fiche ? preparerPaiement(fichesDuPaiement(fiche, salairesMois), bonsMois) : null;
  };
  const payerSalaire = (opts) => payerSalaireAction(opts, { canCreate, lireFiche, modChampS, toast, logAction, auteur });
  const annulerPaiement = (opts) => annulerPaiementAction(opts, { canEdit, modChampS, toast, logAction, auteur });
  const completerPaiement = (opts) => completerPaiementAction(opts, { canCreate, lireFiche, modChampS, toast, logAction, auteur });
  const deduireBons = (opts) => deduireBonsAction(opts, { canCreate, modChampS, toast });

  return {
    moisLabel,
    moisModale,
    salairesMois,
    salairesSec,
    salairesPrim,
    salairesPers,
    bonsMois,
    appliquerBons,
    appliquerAbsences,
    avec5eme,
    basculerCinquiemeSemaine,
    retenueSecondaire,
    calcExecute,
    calcMontant,
    calcNet,
    calcNetF,
    totNetSec,
    totNetPrim,
    totNetPers,
    autoGenererSalaires,
    imprimerSalaires,
    fichesBulletinsAnnuels,
    imprimerBulletinsAnnuels,
    moisAPayer,
    salaireAPayer,
    payerSalaire,
    annulerPaiement,
    completerPaiement,
    deduireBons,
  };
}
