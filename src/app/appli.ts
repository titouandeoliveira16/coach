/**
 * Deux applis installables depuis le même code (3/12/2026) : Cycle (/coach/) et Budget (/coach/budget/).
 * L'appli Budget ouvre directement le Budget, avec son nom, son logo jaune et ses propres réglages ;
 * le compte et les données sont les mêmes (synchronisés avec le serveur).
 */
export const APPLI_BUDGET = typeof location !== 'undefined' && /\/budget(\/|\/index\.html)?$/.test(location.pathname)
export const NOM_APPLI = APPLI_BUDGET ? 'Budget' : 'Cycle'
// Repère pour les styles propres au Budget (jaune foncé en texte sur fond clair, src/index.css)
if (APPLI_BUDGET) document.documentElement.classList.add('appli-budget')
