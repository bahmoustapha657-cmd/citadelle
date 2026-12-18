// ── État de synchro des appareils via Supabase ──────────────────────────────
// Appareil : signal par la fonction synchro_signaler (compte et école pris en
// base). Direction : lecture des appareils de l'école (RLS : module
// Comptes & Postes, ou ses propres appareils). Chef de section : les
// enseignants de SA section, par synchro_appareils_enseignants. Passe par l'API, jamais par
// PowerSync : rien sur le forfait de synchronisation. Logique pure :
// src/synchro-appareils.js. Table : supabase/migrations/20261218181622_synchro_appareils.sql.
import { getSupabase } from "../supabaseClient";
import { versAppareil } from "../synchro-appareils";

const PAGE = 1000;

// Abandonné au bout de `delaiMs` : sur un réseau qui peine, une requête
// pendue bloquerait tous les signaux suivants. (Pas d'AbortSignal.timeout :
// absent des vieux Chrome que ce module doit justement signaler.)
export async function signalerSynchro(parametres, delaiMs = 30_000) {
  const controle = new AbortController();
  const minuterie = setTimeout(() => controle.abort(), delaiMs);
  try {
    const { error } = await getSupabase().rpc("synchro_signaler", parametres).abortSignal(controle.signal);
    if (error) throw error;
  } finally {
    clearTimeout(minuterie);
  }
}

// Appareils visibles par le compte connecté, du plus récemment vu au plus
// ancien. PostgREST plafonne une lecture à 1000 lignes : on pagine.
export async function lireAppareils() {
  const lignes = [];
  for (let de = 0; ; de += PAGE) {
    const { data, error } = await getSupabase().from("synchro_appareils").select("*")
      .order("vu_le", { ascending: false }).order("id").range(de, de + PAGE - 1);
    if (error) throw error;
    lignes.push(...(data || []));
    if (!data || data.length < PAGE) return lignes.map(versAppareil);
  }
}

// Appareils des enseignants de la section `section` (classes attribuées), pour
// qui écrit cette section : chef de section, Direction. Nom et libellé du
// compte compris. Le plafond de 1000 lignes vaut aussi pour une fonction : on
// pagine (ordre stable côté base : vu_le, puis id).
export async function lireAppareilsEnseignants(section) {
  const lignes = [];
  for (let de = 0; ; de += PAGE) {
    const { data, error } = await getSupabase().rpc("synchro_appareils_enseignants", { p_section: section })
      .range(de, de + PAGE - 1);
    if (error) throw error;
    lignes.push(...(data || []));
    if (!data || data.length < PAGE) return lignes.map(versAppareil);
  }
}
