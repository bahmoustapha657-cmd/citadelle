// Met un emploi du temps modèle en place dans une classe, au nom du titulaire.
// Les nouveaux créneaux d'abord, les anciens ensuite : une coupure de réseau
// ne laisse jamais la classe sans emploi du temps. Si un seul ajout échoue,
// ceux qui ont réussi sont retirés et l'erreur remonte : rien n'a changé.
// Rend le nombre d'anciens créneaux qui n'ont pas pu être supprimés.
export async function poserModele({ creneaux = [], classe = "", titulaire = "", anciens = [], ajEmp, supEmp }) {
  const supprimer = (liste) => Promise.allSettled(liste.map((c) => supEmp(c._id)));
  const ajouts = await Promise.allSettled(creneaux.map((c) => ajEmp({
    ...c, classe, enseignant: c.type === "recreation" ? "" : titulaire, primeRevision: null,
  })));
  const echec = ajouts.find((r) => r.status === "rejected");
  if (echec) {
    await supprimer(ajouts.filter((r) => r.status === "fulfilled").map((r) => r.value));
    throw echec.reason;
  }
  const retraits = await supprimer(anciens);
  return retraits.filter((r) => r.status === "rejected").length;
}
