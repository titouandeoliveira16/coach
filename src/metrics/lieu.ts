import type { Etape } from './programme'

/**
 * CP de dedans et CP de dehors (24/12/2026, demande de Titouan, relue par le relecteur scientifique).
 * Chez un habitué du home trainer, l'écart moyen dedans / dehors est faible (0 à 3 %, Smith 2001, Jeffries 2019), mais
 * il varie beaucoup d'une personne à l'autre et entre capteurs (jusqu'à −20 % dedans chez des cyclistes peu habitués,
 * Mieras 2014). La CP de l'appli (`cpW`) est celle de dedans ; une CP testée dehors (`cpDehorsW`) ne sert qu'aux sorties
 * dehors, et seulement si l'écart dépasse 3 % (choix d'entraîneur). Une CP de dehors appliquée dedans peut faire
 * échouer les séances : sans test dedans, la CP de dedans vaut 96 % de celle de dehors (repère d'entraîneur, non prouvé).
 */
export const ECART_LIEU = 0.03
export const DEDANS_SUR_DEHORS = 0.96

/** Facteur à appliquer aux watts d'une sortie dehors (1 : rien à changer). */
export function facteurDehors(cpW?: number, cpDehorsW?: number) {
  if (!cpW || !cpDehorsW) return 1
  const k = cpDehorsW / cpW
  return Math.abs(k - 1) > ECART_LIEU ? k : 1
}

const fois = (w: number | undefined, k: number, pas: number) => (w === undefined ? undefined : Math.round((w * k) / pas) * pas)

/** Watts d'une séance recalés pour dehors (cibles arrondies à 5 W, plages au watt). */
export function recalerEtapes(etapes: Etape[], k: number): Etape[] {
  if (k === 1) return etapes
  const un = <T extends { w?: number; wMin?: number; wMax?: number }>(e: T): T => ({
    ...e,
    ...(e.w !== undefined ? { w: fois(e.w, k, 5) } : {}),
    ...(e.wMin !== undefined ? { wMin: fois(e.wMin, k, 1) } : {}),
    ...(e.wMax !== undefined ? { wMax: fois(e.wMax, k, 1) } : {}),
  })
  return etapes.map((e) => ({ ...un(e), ...(e.repetition ? { repetition: { ...e.repetition, etapes: e.repetition.etapes.map(un) } } : {}) }))
}
