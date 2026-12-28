// Enregistrement des corrections dans le dépôt GitHub. C'est GitHub qui vérifie la clé : sans clé valable, il refuse l'écriture.
export const DEPOT = 'pintokev/PredItems';
const API = `https://api.github.com/repos/${DEPOT}`;
const FICHIER = 'data/corrections.json';

const messages = {
  401: 'GitHub refuse cette clé : elle est fausse, expirée ou supprimée.',
  403: "Cette clé n'a pas le droit de modifier PredItems. Il lui faut la permission « Contents : Read and write ».",
  404: "Cette clé n'a pas accès au projet PredItems.",
};
async function appel(cle, chemin, options = {}) {
  let r;
  try { r = await fetch(API + chemin, { ...options, cache: 'no-store', headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${cle}`, 'x-github-api-version': '2022-11-28', ...(options.body ? { 'content-type': 'application/json' } : {}) } }); }
  catch { throw new Error('GitHub est injoignable. Vérifie ta connexion.'); }
  if (!r.ok) { const e = new Error(messages[r.status] || `GitHub a répondu une erreur ${r.status}.`); e.code = r.status; throw e; }
  return r.json();
}
const lireB64 = (t) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s/g, '')), (c) => c.charCodeAt(0))));
const ecrireB64 = (o) => { let s = ''; for (const b of new TextEncoder().encode(JSON.stringify(o, null, 1) + '\n')) s += String.fromCharCode(b); return btoa(s); };

export async function verifierCle(cle) {
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(cle)) throw new Error("Ceci ne ressemble pas à une clé GitHub : elle commence par « github_pat_ ».");
  const d = await appel(cle, '');
  if (!d.permissions?.push) throw new Error(messages[403]);
  return true;
}

// Relit la dernière version, applique le changement, puis enregistre. Recommence si quelqu'un a écrit entre-temps.
export async function corriger(cle, changer, message) {
  if (!cle) throw new Error("Ajoute d'abord ta clé dans la partie admin.");
  for (let essai = 0; ; essai++) {
    const f = await appel(cle, `/contents/${FICHIER}?ref=main`), c = lireB64(f.content);
    c.noms ??= {}; c.synergies ??= {};
    changer(c);
    c.maj = new Date().toISOString();
    try { await appel(cle, `/contents/${FICHIER}`, { method: 'PUT', body: JSON.stringify({ message, content: ecrireB64(c), sha: f.sha, branch: 'main' }) }); return c; }
    catch (e) { if (essai < 2 && (e.code === 409 || e.code === 422)) continue; throw e; }
  }
}
