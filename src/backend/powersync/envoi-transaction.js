// Envoi d'une transaction de la file locale, opération par opération.
// Isolé de connector.js pour être testé sans @powersync/web.
//
// Incident passager (réseau, session) : on lève, PowerSync rejouera toute la
// transaction plus tard (les envois sont des upserts : rejouer ne double rien).
//
// Refus définitif : la saisie est gardée et signalée (`surRefus`). Avant, ce
// refus abandonnait aussi TOUT le reste de la transaction, sans trace : une
// seule note refusée emportait les autres notes saisies avec elle. Pour les
// notes et les absences, lignes indépendantes l'une de l'autre, on passe
// désormais à la suivante. Pour les autres tables, une écriture peut dépendre
// de la précédente (fiche puis encaissement) : on s'arrête comme avant.
//
// Avant de renoncer à une note ou une absence, `reparer` peut remettre à jour
// le périmètre de l'enseignant côté serveur (perimetre-supabase.js) : s'il y
// gagne des classes, l'écriture est retentée une fois.

export const TABLES_LIGNES_INDEPENDANTES = new Set(["notes", "absences"]);

// Résultat : nombre d'écritures refusées.
export async function envoyerTransaction(ops = [], { envoyer, estPassagere, surRefus, reparer = null }) {
  let refus = 0;
  for (const op of ops) {
    let erreur = await tenter(envoyer, op);
    if (!erreur) continue;
    if (estPassagere(erreur)) throw erreur;

    const independante = TABLES_LIGNES_INDEPENDANTES.has(op?.table);
    if (independante && reparer) {
      const repare = await Promise.resolve().then(() => reparer(op, erreur)).catch(() => false);
      if (repare) {
        erreur = await tenter(envoyer, op);
        if (!erreur) continue;
        if (estPassagere(erreur)) throw erreur;
      }
    }

    refus += 1;
    await surRefus(op, erreur);
    if (!independante) break;
  }
  return refus;
}

async function tenter(envoyer, op) {
  try {
    await envoyer(op);
    return null;
  } catch (err) {
    // i18n-ignore — erreur vide (jamais vue) : le motif affiché vient de refus-ecriture.js
    return err || new Error("Écriture refusée");
  }
}
