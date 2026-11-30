/**
 * §507 — quale tema vale in una pagina. Il gestionale ha la sua preferenza e
 * parte scuro; **Vendite parte chiaro** e ricorda la propria, così scegliere lo
 * scuro di là non spegne la sezione di qua, e viceversa.
 */
export type Tema = 'dark' | 'light'

export function temaDi(percorso: string): { chiave: string; base: Tema | null } {
  const vendite = percorso === '/vendite' || percorso.startsWith('/vendite/')
  return vendite ? { chiave: 'twobee-theme-vendite', base: 'light' } : { chiave: 'twobee-theme', base: null }
}

/** lo stesso, prima che React parta: senza, la pagina lampeggia nel tema sbagliato */
export const SCRIPT_TEMA = `(function(){try{var p=location.pathname,v=p==='/vendite'||p.indexOf('/vendite/')===0;var t=localStorage.getItem(v?'twobee-theme-vendite':'twobee-theme');if(t!=='light'&&t!=='dark')t=v?'light':null;if(t)document.documentElement.setAttribute('data-theme',t)}catch(e){}})();`
