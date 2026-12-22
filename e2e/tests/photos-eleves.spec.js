// Espace « photos » : les images s'affichent par leur adresse, et le personnel
// gère celles de son école, de son école seulement (migration photos_liste_fermee).
import { test, expect } from "@playwright/test";
import {
  DIRECTION, ECOLE, PARENT, clientAdmin, clientConnecte, clientVisiteur, preparerPaiementEnLigne,
} from "../donnees.js";

test.describe.configure({ mode: "serial" });

const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const PHOTO = { contentType: "image/png", upsert: true };
const DOSSIER = `${ECOLE.code}/photos-e2e`;
const CHEMIN = `${DOSSIER}/7d0c6f0e-essai.png`;
const AUTRE = "autre-ecole-e2e/photos-e2e";

const photos = (client) => client.storage.from("photos");
const noms = async (client, dossier) => ((await photos(client).list(dossier)).data || []).map((f) => f.name);

test.beforeAll(async () => {
  await preparerPaiementEnLigne(); // crée le compte parent
  const { error } = await photos(clientAdmin()).upload(`${AUTRE}/photo.png`, PIXEL, PHOTO);
  expect(error).toBeNull();
});

test.afterAll(async () => {
  await photos(clientAdmin()).remove([CHEMIN, `${AUTRE}/photo.png`]);
});

test("le personnel envoie, remplace et retrouve les photos de son école", async () => {
  const direction = await clientConnecte(DIRECTION);
  expect((await photos(direction).upload(CHEMIN, PIXEL, PHOTO)).error).toBeNull();
  expect((await photos(direction).upload(CHEMIN, PIXEL, PHOTO)).error).toBeNull();
  expect(await noms(direction, DOSSIER)).toEqual(["7d0c6f0e-essai.png"]);
});

test("la photo s'affiche toujours par son adresse", async () => {
  const { data } = photos(clientVisiteur()).getPublicUrl(CHEMIN);
  const r = await fetch(data.publicUrl);
  expect(r.status).toBe(200);
  expect(r.headers.get("content-type")).toContain("image/png");
});

test("sans compte, avec un compte parent ou depuis une autre école, la liste est vide", async () => {
  const visiteur = clientVisiteur();
  expect(await noms(visiteur, "")).toEqual([]);
  expect(await noms(visiteur, ECOLE.code)).toEqual([]);
  expect(await noms(visiteur, DOSSIER)).toEqual([]);
  const parent = await clientConnecte(PARENT);
  expect(await noms(parent, DOSSIER)).toEqual([]);
  const direction = await clientConnecte(DIRECTION);
  expect(await noms(direction, AUTRE)).toEqual([]);
  // Le contrôle voit bien quelque chose quand il y a quelque chose à voir.
  expect(await noms(clientAdmin(), AUTRE)).toEqual(["photo.png"]);
});

test("le personnel supprime une photo de son école, pas celle d'une autre", async () => {
  const direction = await clientConnecte(DIRECTION);
  await photos(direction).remove([CHEMIN, `${AUTRE}/photo.png`]);
  expect(await noms(clientAdmin(), DOSSIER)).toEqual([]);
  expect(await noms(clientAdmin(), AUTRE)).toEqual(["photo.png"]);
});
