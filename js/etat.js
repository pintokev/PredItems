// État partagé de l'app et rangement sur l'appareil.
export const app = { D: null, motif: null, formes: new Map(), cle: null, relancer: null };

const CLE = 'preditems.v1';
export const rangement = {
  lire(nom, defaut) { try { const v = JSON.parse(localStorage.getItem(`${CLE}.${nom}`)); return v ?? defaut; } catch { return defaut; } },
  ecrire(nom, v) { try { if (v === null) localStorage.removeItem(`${CLE}.${nom}`); else localStorage.setItem(`${CLE}.${nom}`, JSON.stringify(v)); return true; } catch { return false; } },
};
