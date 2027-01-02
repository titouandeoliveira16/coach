import { useLiveQuery } from 'dexie-react-hooks'
import { palierApres, PALIER_DEPART, type PriseEffort } from '../../../metrics/nutritionSeance'
import { Aide } from '../../../core/ui/Aide'
import { Carte } from '../../../core/ui/Carte'
import { AIDES } from '../aides'
import { seancesNotees } from '../plan/NutritionSeance'
import { useNutritionEffort } from '../reglages/ProfilSportif'

const COULEURS = { ok: 'var(--color-bon)', moy: 'var(--color-attention)', mal: 'var(--color-mauvais)' }
const NOMS = { ok: 'aucun souci', moy: 'un peu gêné', mal: 'mal au ventre' }
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const moisDe = (d: string) => MOIS[Number(d.slice(5, 7)) - 1]

/** Progrès (6/12/2026) : g/h pris sur les sorties à cible horaire, couleur = ventre, marches = palier. */
export function CarteVentre() {
  const nutrition = useNutritionEffort()
  const points = useLiveQuery(async () => {
    let palier = PALIER_DEPART
    const res: { date: string; gph: number; ventre?: PriseEffort['ventre']; palier: number }[] = []
    for (const s of await seancesNotees()) {
      const p = s.glucidesEffort!
      palier = palierApres(palier, p).palier
      if (p.gph === undefined) continue
      res.push({ date: s.date, gph: Math.round(p.pris / Math.max(s.dureeSec / 3600 - 1 / 3, 0.5)), ventre: p.ventre, palier })
    }
    return { res: res.slice(-12), palier }
  }, [])
  if (!nutrition || !points?.res.length) return null
  const { res, palier } = points
  const W = 320, H = 150, g = 28, b = 18, h = 6
  const x = (i: number) => g + ((i + 0.5) * (W - g)) / res.length
  // Axe de 0 à 100 g/h (audit du 16/12/2026 : avant, tout ce qui était sous 30 était posé sur 30)
  const y = (v: number) => h + ((100 - Math.max(0, Math.min(100, v))) / 100) * (H - h - b)
  const pas = (W - g) / res.length
  const marche = res.map((p, i) => `${i ? 'L' : 'M'}${g + i * pas},${y(p.palier)} L${g + (i + 1) * pas},${y(p.palier)}`).join(' ')
  return (
    <Carte titre="Ton ventre">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm text-texte-2">Palier pour tes sorties longues<Aide titre="Ton ventre" texte={AIDES.ventre} /></p>
        <p className="whitespace-nowrap text-lg font-bold" style={{ color: 'var(--color-z4)' }}>{palier} g/h</p>
      </div>
      {/* Audit visuel du 22/12/2026 : le graphique seulement à partir de 3 sorties (avant : un point seul dans un grand cadre) */}
      {res.length < 3 ? (
        <p className="mt-1 text-sm text-texte-2">
          Dernière sortie : <b className="text-texte">{res[res.length - 1].gph} g/h</b>
          {res[res.length - 1].ventre && <> · <span style={{ color: COULEURS[res[res.length - 1].ventre!] }}>{NOMS[res[res.length - 1].ventre!]}</span></>}
        </p>
      ) : (<>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label="Glucides par heure pris à chaque sortie">
        {[0, 30, 60, 90].map((v) => (
          <g key={v}>
            <line x1={g} x2={W} y1={y(v)} y2={y(v)} stroke="var(--color-bordure)" />
            <text x={g - 5} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-texte-3)">{v}</text>
          </g>
        ))}
        <path d={marche} fill="none" stroke="var(--color-z4)" strokeWidth="2" strokeDasharray="4 3" />
        {res.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.gph)} r="5" fill={p.ventre ? COULEURS[p.ventre] : 'var(--color-texte-3)'} />)}
        <text x={g} y={H - 2} fontSize="11" fill="var(--color-texte-3)">{moisDe(res[0].date)}</text>
        {moisDe(res[res.length - 1].date) !== moisDe(res[0].date) && <text x={W} y={H - 2} textAnchor="end" fontSize="11" fill="var(--color-texte-3)">{moisDe(res[res.length - 1].date)}</text>}
      </svg>
      <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-texte-3">
        {([['ok', 'Aucun souci'], ['moy', 'Un peu gêné'], ['mal', 'Mal']] as const).map(([k, n]) => (
          <span key={k} className="whitespace-nowrap"><span className="mr-1 inline-block h-2 w-2 rounded-full align-middle" style={{ background: COULEURS[k] }} />{n}</span>
        ))}
        <span className="whitespace-nowrap">- - palier</span>
      </p>
      </>)}
    </Carte>
  )
}
