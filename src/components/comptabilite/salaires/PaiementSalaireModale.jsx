import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { C, fmt, fmtN } from "../../../constants";
import { complementsDe, ecartPaiement, motifObligatoire, premierVersement, resteDu } from "../../../salary-utils";
import { libelleMois, libelleSectionPaie } from "../../../i18n/libelles";
import { imprimerActeComplement, imprimerActeSalaire } from "../../../reports/acte-salaire";
import { dateDuJour } from "../paiements-journal";
import { motifSuffisant } from "../paiement-salaire";
import { Btn, Input, Modale, Textarea } from "../../ui";

const jour = (iso = "") => iso.split("-").reverse().join("/");
const signe = (n) => `${n < 0 ? "−" : "+"} ${fmtN(Math.abs(n))}`;

const Encart = ({ ton, children }) => {
  const [fond, bord, encre] = {
    rouge: ["#fef2f2", "#fca5a5", "#991b1b"], orange: ["#fffbeb", "#fcd34d", "#92400e"], vert: ["#ecfdf5", "#86efac", "#166534"],
  }[ton];
  return <div style={{ background: fond, border: `1px solid ${bord}`, color: encre, borderRadius: 10, padding: "10px 14px", fontSize: 13, lineHeight: 1.5, marginBottom: 12 }}>{children}</div>;
};

const Ligne = ({ libelle, detail, montant, couleur, fort }) => (
  <div style={{ display: "flex", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--lc-border-soft)", fontSize: 13, fontWeight: fort ? 800 : 400 }}>
    <span style={{ flex: 1, minWidth: 0 }}>
      {libelle}
      {detail && <span style={{ display: "block", fontSize: 11.5, color: "var(--lc-text-muted)", fontWeight: 400 }}>{detail}</span>}
    </span>
    <span style={{ whiteSpace: "nowrap", fontWeight: 700, color: couleur }}>{montant}</span>
  </div>
);

// Le calcul de la fiche, ligne à ligne : le même détail que l'acte imprimé.
function DetailPart({ part, plusieurs }) {
  const { t } = useTranslation();
  const { fiche, heures, brut, bons, retenue, revision, net } = part;
  const p = (cle, options) => t(`accounting.sal.payment.${cle}`, options);
  const detailBrut = heures
    ? [p("hoursDone", { count: heures.faites }), !fiche.primesVariables && Number(fiche.primeHoraire) ? `× ${fmtN(fiche.primeHoraire)}` : t("accounting.sal.variable")].join(" ")
    : p("flat");
  return (
    <div style={{ marginBottom: 12 }}>
      {plusieurs && <div style={{ fontSize: 11, fontWeight: 800, color: C.blue, textTransform: "uppercase", letterSpacing: ".05em", marginTop: 4 }}>
        {libelleSectionPaie(fiche.section)}{fiche.poste || fiche.matiere ? ` — ${fiche.poste || fiche.matiere}` : ""}
      </div>}
      <Ligne libelle={p("gross")} detail={detailBrut} montant={fmtN(brut)} />
      {bons.map((b, i) => <Ligne key={b.id || i} couleur="#b91c1c" montant={signe(-b.montant)}
        libelle={b.date ? p("advanceOn", { date: jour(b.date) }) : t("accounting.salaryBonus")} detail={b.motif} />)}
      {retenue !== 0 && <Ligne libelle={p("absences")} detail={fiche.detailAbsences} montant={signe(-retenue)} couleur="#b91c1c" />}
      {revision !== 0 && <Ligne libelle={t("accounting.salaryRevision")} montant={signe(revision)} couleur="#b45309" />}
      {plusieurs && <Ligne fort libelle={p("netOfRole")} montant={fmtN(net)} />}
    </div>
  );
}

const NetAPayer = ({ montant }) => {
  const { t } = useTranslation();
  return (
    <div style={{ background: "linear-gradient(135deg,#065f46,#059669)", color: "#fff", borderRadius: 12, padding: "14px 18px", margin: "4px 0 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <span style={{ fontSize: 13, fontWeight: 700 }}>{t("accounting.sal.payment.netToPay")}</span>
      <strong style={{ fontSize: 28, lineHeight: 1.1, whiteSpace: "nowrap" }}>{fmt(montant)}</strong>
    </div>
  );
};

// ── Salaire à payer ─────────────────────────────────────────────
// Le montant remis n'est PAS prérempli : le comptable tape ce qu'il a compté,
// et l'écran le compare au net. Prérempli, une erreur passerait d'un clic.
function FormulairePaiement({ salaire, bons, fermer, payer, deduireBons, imprimer }) {
  const { t } = useTranslation();
  const p = (cle, options) => t(`accounting.sal.payment.${cle}`, options);
  const [montant, setMontant] = useState("");
  const [date, setDate] = useState(dateDuJour());
  const [motif, setMotif] = useState("");
  const [imprime, setImprime] = useState(null); // ce que porte le papier déjà sorti
  const [occupe, setOccupe] = useState(false);

  const saisi = montant !== "";
  // L'acte s'imprime AVANT de compter l'argent : il porte alors le net.
  const remis = saisi ? Number(montant) : salaire.attendu;
  const ecart = ecartPaiement(salaire.attendu, remis);
  const demanderMotif = motifObligatoire(salaire, remis);
  const valide = remis >= 0 && !!date && (!demanderMotif || motifSuffisant(motif));
  const motifRetenu = demanderMotif ? motif.trim() : "";
  const contenu = JSON.stringify([salaire.net, remis, date, motifRetenu]);

  const occuper = async (action) => {
    setOccupe(true);
    try { return await action(); } finally { setOccupe(false); }
  };

  return <>
    {salaire.nonDeduits > 0 && <Encart ton="rouge">
      <Trans i18nKey="accounting.sal.payment.notDeducted" values={{ amount: fmt(salaire.nonDeduits) }} components={{ b: <strong /> }} />
      <div style={{ marginTop: 8 }}>
        <Btn sm v="danger" disabled={occupe} onClick={() => occuper(() => deduireBons({ salaire, bons }))}>{p("deductNow")}</Btn>
      </div>
    </Encart>}
    {salaire.net < 0 && <Encart ton="orange">{p("negative", { amount: fmt(-salaire.net) })}</Encart>}

    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12 }}>
      <Input label={p("handed")} type="number" min="0" inputMode="numeric" autoFocus value={montant}
        placeholder={p("handedPh")} onChange={(e) => setMontant(e.target.value)} />
      <Input label={p("date")} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
    </div>
    <div style={{ height: 12 }} />
    {saisi && (ecart === 0
      ? <Encart ton="vert">✓ {p("matches")}</Encart>
      : <Encart ton="rouge">⚠️ {p(ecart < 0 ? "tooLittle" : "tooMuch", { amount: fmt(Math.abs(ecart)) })}</Encart>)}
    {demanderMotif && <Textarea label={p("reason")} value={motif} rows={2} placeholder={p("reasonPh")} onChange={(e) => setMotif(e.target.value)} />}
    {imprime && imprime !== contenu && <><div style={{ height: 8 }} /><Encart ton="orange">🖨️ {p("reprint")}</Encart></>}

    <p style={{ fontSize: 12, color: "var(--lc-text-muted)", margin: "10px 0 0" }}>{p("steps")}</p>
    <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
      <Btn v="ghost" onClick={fermer}>{t("common.cancel")}</Btn>
      <Btn v="ghost" disabled={!valide || occupe} onClick={() => {
        if (imprimer({ montantRemis: remis, date, motif: motifRetenu })) setImprime(contenu);
      }}>🖨️ {p("print")}</Btn>
      <Btn v="success" disabled={!saisi || !valide || occupe}
        onClick={() => occuper(() => payer({ salaire, montantRemis: remis, date, motif: motifRetenu }))}>✓ {p("confirm")}</Btn>
    </div>
  </>;
}

// ── Salaire payé en partie : remettre le reste ───────────────────
// Même geste que « Payer » : l'acte d'abord, puis la somme comptée. Imprimé sans
// montant tapé, l'acte porte tout le reste dû.
function FormulaireComplement({ salaire, completer, imprimerComplement }) {
  const { t } = useTranslation();
  const p = (cle, options) => t(`accounting.sal.payment.${cle}`, options);
  const [montant, setMontant] = useState("");
  const [date, setDate] = useState(dateDuJour());
  const [imprime, setImprime] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const reste = resteDu(salaire);
  const saisi = montant !== "";
  const remis = saisi ? Number(montant) : reste;
  const valide = remis > 0 && remis <= reste && !!date;
  const contenu = JSON.stringify([remis, date]);

  return (
    <div style={{ border: "1px solid var(--lc-border)", borderRadius: 10, padding: "12px 14px", marginBottom: 12 }}>
      <strong style={{ display: "block", fontSize: 13, marginBottom: 10 }}>{p("complementTitle", { amount: fmt(reste) })}</strong>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12 }}>
        <Input label={p("complementHanded")} type="number" min="0" inputMode="numeric" value={montant}
          placeholder={p("handedPh")} onChange={(e) => setMontant(e.target.value)} />
        <Input label={p("date")} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div style={{ height: 10 }} />
      {saisi && remis > reste && <Encart ton="rouge">⚠️ {p("complementTooMuch", { amount: fmt(reste) })}</Encart>}
      {saisi && valide && <Encart ton={remis === reste ? "vert" : "orange"}>
        {remis === reste ? `✓ ${p("complementSettles")}` : p("complementLeft", { amount: fmt(reste - remis) })}
      </Encart>}
      {imprime && imprime !== contenu && <Encart ton="orange">🖨️ {p("reprint")}</Encart>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
        <Btn sm v="ghost" disabled={!valide || occupe} onClick={() => {
          if (imprimerComplement({ montant: remis, date }, complementsDe(salaire.paiement).length + 1)) setImprime(contenu);
        }}>🖨️ {p("complementPrint")}</Btn>
        <Btn sm v="success" disabled={!saisi || !valide || occupe} onClick={async () => {
          setOccupe(true);
          const ok = await completer({ salaire, montant: remis, date });
          setOccupe(false);
          if (ok) { setMontant(""); setImprime(null); }
        }}>✓ {p("complementConfirm")}</Btn>
      </div>
    </div>
  );
}

// ── Salaire payé : compléter, réimprimer, ou annuler avec un motif ──
function SalairePaye({ salaire, canCreate, canEdit, fermer, annuler, completer, imprimer, imprimerComplement }) {
  const { t } = useTranslation();
  const p = (cle, options) => t(`accounting.sal.payment.${cle}`, options);
  const [annulation, setAnnulation] = useState(false);
  const [motif, setMotif] = useState("");
  const [occupe, setOccupe] = useState(false);
  const { date, par, montantRemis, motif: motifPaiement } = salaire.paiement;
  const ecart = ecartPaiement(salaire.attendu, montantRemis);
  const complements = complementsDe(salaire.paiement);

  return <>
    <Encart ton={ecart ? "orange" : "vert"}>
      <strong>✓ {p("paidDetail", { date: jour(date), amount: fmt(premierVersement(salaire.paiement)) })}</strong>
      {par && <div>{p("by", { name: par })}</div>}
      {complements.map((c, i) => (
        <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <strong>+ {p("complementLine", { date: jour(c.date), amount: fmt(c.montant) })}</strong>
          <button type="button" title={p("complementPrint")} aria-label={p("complementPrint")} onClick={() => imprimerComplement(c, i + 1)}
            style={{ background: "none", border: "none", padding: 2, cursor: "pointer" }}>🖨️</button>
        </div>
      ))}
      {ecart !== 0 && <div>{p(ecart < 0 ? "short" : "over", { amount: fmt(Math.abs(ecart)) })}</div>}
      {motifPaiement && <div>{p("reason")} : {motifPaiement}</div>}
    </Encart>
    {!annulation && canCreate && ecart < 0 && <FormulaireComplement salaire={salaire} completer={completer} imprimerComplement={imprimerComplement} />}
    {annulation && <>
      <Textarea label={p("cancelReason")} value={motif} rows={2} autoFocus placeholder={p("cancelReasonPh")} onChange={(e) => setMotif(e.target.value)} />
      <p style={{ fontSize: 12, color: "var(--lc-text-muted)", margin: "8px 0 0" }}>{p("cancelHint")}</p>
    </>}
    {!annulation && !canEdit && <p style={{ fontSize: 12, color: "var(--lc-text-muted)", margin: 0 }}>🔒 {p("needsDirection")}</p>}
    <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
      {annulation ? <>
        <Btn v="ghost" onClick={() => setAnnulation(false)}>{t("common.back")}</Btn>
        <Btn v="danger" disabled={occupe || !motifSuffisant(motif)} onClick={async () => {
          setOccupe(true);
          if (!await annuler({ salaire, motif })) setOccupe(false);
        }}>{p("cancelConfirm")}</Btn>
      </> : <>
        {canEdit && <Btn v="ghost" onClick={() => setAnnulation(true)}>↩ {p("cancel")}</Btn>}
        <Btn v="ghost" onClick={fermer}>{t("common.close")}</Btn>
        <Btn onClick={() => imprimer({})}>🖨️ {p("print")}</Btn>
      </>}
    </div>
  </>;
}

// `salaire` : preparerPaiement(...) des fiches de la personne, relu à chaque
// changement des données — « Déduire maintenant » met donc le net à jour ici.
export function PaiementSalaireModale({ salaire, bons, canCreate, canEdit, schoolInfo, annee, fermer, payer, annuler, completer, deduireBons, toast }) {
  const { t } = useTranslation();
  const ouvert = (ok) => {
    if (!ok) toast(t("accounting.payBook.popupBlocked"), "error");
    return ok;
  };
  const imprimer = (saisie) => ouvert(imprimerActeSalaire({ salaire, schoolInfo, annee, ...saisie }));
  const imprimerComplement = (complement, rang) => ouvert(imprimerActeComplement({ salaire, complement, rang, schoolInfo, annee }));
  const Corps = salaire.paiement ? SalairePaye : FormulairePaiement;
  return (
    <Modale fermer={fermer} titre={t("accounting.sal.payment.title", { name: salaire.nom, month: libelleMois(salaire.mois) })}>
      {/* #root centre tout le texte : un calcul se lit aligné. */}
      <div style={{ textAlign: "start" }}>
        {salaire.parts.map((part) => <DetailPart key={part.fiche._id} part={part} plusieurs={salaire.parts.length > 1} />)}
        <NetAPayer montant={salaire.net} />
        <Corps salaire={salaire} bons={bons} canCreate={canCreate} canEdit={canEdit} fermer={fermer} payer={payer} annuler={annuler}
          completer={completer} deduireBons={deduireBons} imprimer={imprimer} imprimerComplement={imprimerComplement} />
      </div>
    </Modale>
  );
}
