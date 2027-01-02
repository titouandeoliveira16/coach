import type { ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { aujourdhui, decalerJour, depuisJour } from '../../../core/dates'
import { db } from '../../../core/db'
import { formatNombre } from '../../../core/format'
import { Aide } from '../../../core/ui/Aide'
import { Carte } from '../../../core/ui/Carte'
import { GraphiqueLignes, SERIES } from '../../../core/ui/graphiques'
import { DUREES_COURBE } from '../../../metrics/puissance'

const NOMS = ['1 s', '2 s', '5 s', '10 s', '20 s', '30 s', '1 min', '2 min', '5 min', '10 min', '20 min', '30 min', '1 h', '2 h']
/** Durées clés affichées en chiffres sous la courbe (3/12/2026 : celles des tests et des efforts repères, 10″, 30″, 1′, 3′, 12′) */
// 22/12/2026 (Titouan) : les 6 durées de ses repères et de son test : 1″, 10″, 30″, 1′, 3′, 12′
const CLES = [1, 10, 30, 60, 180, 720]
const nomDuree = (d: number) => (d < 60 ? `${d} s` : d < 3600 ? `${d / 60} min` : `${d / 3600} h`)
// L'année seulement pour une date de plus de 10 mois (2/1/2027 : « 21 décembre 26 » se lisait mal)
const date = (j: string) => depuisJour(j).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...(j < decalerJour(aujourdhui(), -300) ? { year: 'numeric' } : {}) })

interface Effort {
  w: number
  date: string
}

/**
 * Courbe de puissance : meilleure moyenne tenue sur chaque durée (record, et 6 dernières semaines).
 * Les records viennent des séances de l'appli, et des records importés une fois (ex. Garmin), gardés dans tes données.
 */
/** Records importés (durée en s → watts et date), réglage synchronisé « recordsPuissance ». */
type RecordsImportes = Record<string, { w: number; date: string }>
/** `pied` : une ligne de plus sous la courbe (Progrès : l'efficacité aérobie, 18/11/2026). */
export function CourbePuissance({ pied }: { pied?: ReactNode } = {}) {
  const seances = useLiveQuery(() => db.seances.filter((s) => s.sport === 'velo' && !!s.meilleurs).toArray())
  const importes = useLiveQuery(async () => ((await db.reglages.get('recordsPuissance'))?.valeur as RecordsImportes | undefined) ?? {})
  if (!seances || !importes) return null
  const depuis = decalerJour(aujourdhui(), -42)
  const meilleurSur = (d: number, recent: boolean): Effort | undefined => {
    const efforts: Effort[] = seances
      .filter((s) => !recent || s.date > depuis)
      .flatMap((s) => (s.meilleurs?.[d] ? [{ w: s.meilleurs[d], date: s.date }] : []))
    const garmin = importes[d]
    if (garmin && (!recent || garmin.date > depuis)) efforts.push(garmin)
    return efforts.reduce<Effort | undefined>((m, e) => (!m || e.w > m.w ? e : m), undefined)
  }
  // Une puissance tenue sur une durée l'a été aussi sur toute durée plus courte (22/12/2026 : 353 W sur 5′ en août,
  // mais 323 W affichés sur 3′) : le record d'une durée est le meilleur des records de cette durée ou plus longs
  const durees = [...new Set([...seances.flatMap((s) => Object.keys(s.meilleurs ?? {})), ...Object.keys(importes)].map(Number))]
  const meilleur = (d: number, recent: boolean): Effort | undefined =>
    durees.filter((x) => x >= d).map((x) => meilleurSur(x, recent)).reduce<Effort | undefined>((m, e) => (e && (!m || e.w > m.w) ? e : m), undefined)
  const record = DUREES_COURBE.map((d) => meilleur(d, false))
  const recent = DUREES_COURBE.map((d) => meilleur(d, true))
  if (!record.some(Boolean)) return null

  return (
    <Carte titre="Mes records">
      <div className="grid grid-cols-3 gap-2 text-center">
        {CLES.map((d) => {
          // Toute durée gardée dans les meilleurs efforts (3′ et 12′ servent aussi à estimer la CP)
          const rec = meilleur(d, false)
          const rec6 = meilleur(d, true)
          return (
            <div key={d} className="rounded-xl bg-surface-2 py-2">
              <p className="text-xs text-texte-2">{nomDuree(d)}</p>
              <p className="chiffre text-lg">{rec ? `${formatNombre(rec.w)} W` : '–'}</p>
              <p className="text-[11px] text-texte-3">{rec ? date(rec.date) : ' '}</p>
              {/* Record battu ces 6 dernières semaines : ▲ en vert */}
              {rec && rec6 && rec6.w >= rec.w ? <p className="text-[11px] font-semibold text-bon">▲ 6 semaines</p> : <p className="text-[11px] text-texte-3">{rec6 ? `6 semaines : ${formatNombre(rec6.w)}` : '6 semaines : –'}</p>}
            </div>
          )
        })}
      </div>
      <div className="mt-3" />
      <GraphiqueLignes etiquettes={NOMS} reperes={[0, 2, 6, 8, 10, 12]} format={(n) => `${Math.round(n)}`} series={[
        { nom: 'Record', couleur: SERIES[1], valeurs: record.map((e) => e?.w), fond: true },
        { nom: '6 dernières semaines', couleur: SERIES[0], valeurs: recent.map((e) => e?.w), pointille: true },
      ]} />
      {/* Explication rangée dans le « ? » (audit visuel du 22/12/2026) */}
      <p className="mt-2 text-xs text-texte-3">Touche la courbe pour les autres durées.<Aide titre="Mes records" texte="Record : meilleure puissance moyenne tenue sur chaque durée, mise à jour à chaque séance importée avec des watts (séances de l'appli et records importés). 1″ : ton pic ; 10″, 30″, 1′ : tes efforts repères ; 3′ et 12′ : ton test CP. Une puissance tenue longtemps l'a été aussi sur une durée plus courte : le record d'une durée tient compte des plus longues. Les watts sont lus dans le fichier de chaque sortie (Zwift dedans, le compteur dehors). « 6 sem. » : ton meilleur des 6 dernières semaines ; ▲ : record battu pendant ces 6 semaines." /></p>
      {pied}
    </Carte>
  )
}
