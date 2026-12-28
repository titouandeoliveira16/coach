import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { aujourdhui, decalerJour, depuisJour, ecartJours } from '../../../core/dates'
import { db } from '../../../core/db'
import { formatNombre } from '../../../core/format'
import { Feuille } from '../../../core/ui/Feuille'
import { plagesForme, type Plage } from '../../../metrics/plages'
import { analyserSommeil, enHeures } from '../../../metrics/signal'
import type { Analyse } from '../analyse/donnees'
import { mesureUtile, scoreRessenti } from './donnees'
import { useSansMontre } from './NoteSansMontre'
import { peseesValides } from './pesees'

/**
 * Ta forme en 4 tuiles (3/12/2026, choix de Titouan) : récupération, pouls au repos, nuit, poids, avec juste le chiffre et
 * un mot. Toucher une tuile ouvre une feuille qui monte du bas : grand chiffre, moyenne de la période, graphique 7 ou 30 jours
 * avec ta normale (les mêmes bornes que le feu, `plagesForme`) et une phrase qui dit ce que ça veut dire.
 */
type Cle = 'recuperation' | 'ressenti' | 'pouls' | 'nuit' | 'poids'
const VERT = 'var(--color-bon)', ORANGE = 'var(--color-attention)', VIOLET = 'var(--color-sommeil)', GRIS = 'var(--color-texte-2)'
const court = (h: number) => enHeures(h).replace(' h 00', ' h')
const jourCourt = (d: string) => depuisJour(d).toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')
const moyenne = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined)

export function TuilesForme({ a, onPoids }: { a: Analyse; onPoids?: () => void }) {
  const jour = aujourdhui()
  const [ouverte, setOuverte] = useState<Cle>()
  const sansMontre = useSansMontre()
  const d = useLiveQuery(async () => ({
    mesures: (await db.mesures.where('date').between(decalerJour(jour, -37), jour, true, true).toArray()).map(mesureUtile).sort((x, y) => x.date.localeCompare(y.date)),
    pesees: (await peseesValides()).filter((p) => p.date >= decalerJour(jour, -30)).reverse(),
  }), [jour])
  if (!d) return null
  const plages = plagesForme(a.vfc, analyserSommeil(a.mesures.map((m) => ({ date: m.date, h: m.sommeilH })), jour))
  const plage = (c: Plage['cle']) => plages.find((p) => p.cle === c)
  const matin = d.mesures.find((m) => m.date === jour)
  const etat = (p?: Plage, v?: number, inverse = false) => {
    if (!p || v === undefined || p.bas === undefined || p.haut === undefined) return { mot: '', couleur: GRIS }
    if (inverse ? v > p.haut : v < p.bas) return { mot: inverse ? 'haut' : 'basse', couleur: ORANGE }
    return { mot: inverse ? 'normal' : 'normale', couleur: VERT }
  }
  const dernierPoids = d.pesees.at(-1)
  const poidsAvant = d.pesees.find((p) => p.date >= decalerJour(jour, -7))
  const ecart = dernierPoids && poidsAvant && dernierPoids.date !== poidsAvant.date ? dernierPoids.poidsKg - poidsAvant.poidsKg : undefined
  // Récupération : la moyenne des 7 derniers jours, celle que juge le feu (audit du 16/12/2026 : avant, la valeur du
  // matin, qui pouvait être basse avec un mot « normale »)
  const vRecup = plage('recuperation')?.valeur, vPouls = matin?.fcRepos, vNuit = matin?.sommeilH
  const eRecup = etat(plage('recuperation'), plage('recuperation')?.valeur)
  const ePouls = etat(plage('pouls'), plage('pouls')?.valeur, true)

  const tuiles: { cle: Cle; titre: string; valeur: string; unite: string; mot: string; couleur: string }[] = [
    // Sans montre la nuit (28/12/2026) : pas de VFC, la tuile montre le ressenti du matin, ce qui fait son feu
    sansMontre ? (() => { const r = matin ? scoreRessenti(matin) : undefined; return { cle: 'ressenti' as const, titre: 'Ressenti', valeur: r !== undefined ? formatNombre(r, 1) : '–', unite: r !== undefined ? '/ 5' : '', mot: '', couleur: GRIS } })()
    : { cle: 'recuperation', titre: 'Récupération', valeur: vRecup ? `${Math.round(vRecup)}` : '–', unite: vRecup ? 'ms · 7 j' : '', ...eRecup },
    { cle: 'pouls', titre: 'Pouls au repos', valeur: vPouls ? `${Math.round(vPouls)}` : '–', unite: 'bpm', ...ePouls },
    { cle: 'nuit', titre: 'Nuit', valeur: vNuit ? court(vNuit) : '–', unite: '', mot: matin?.sommeil ? `${matin.sommeil}/5` : '',
      // Note de nuit colorée comme les autres mots (audit visuel du 22/12/2026) : vert à 4-5, orange à 1-2
      couleur: !matin?.sommeil ? GRIS : matin.sommeil >= 4 ? VERT : matin.sommeil <= 2 ? ORANGE : GRIS },
    { cle: 'poids', titre: 'Poids', valeur: dernierPoids ? formatNombre(dernierPoids.poidsKg, 1) : '–', unite: dernierPoids ? 'kg' : '', mot: ecart !== undefined ? `${ecart > 0 ? '+' : ecart < 0 ? '−' : ''}${formatNombre(Math.abs(ecart), 1)}` : dernierPoids ? '' : 'à peser', couleur: GRIS },
  ]
  return (
    <>
      <div className="grid shrink-0 grid-cols-2 gap-2" data-visite="tuiles">
        {tuiles.map((t) => (
          <button key={t.cle} type="button" onClick={() => setOuverte(t.cle)} className="presse entree rounded-[14px] border border-bordure bg-surface p-3 text-left">
            <span className="block text-[13px] font-semibold text-texte-2">{t.titre}</span>
            <span className="mt-0.5 flex items-baseline justify-between gap-1">
              <span className="chiffre text-[24px] leading-none">{t.valeur}{t.unite && <small className="ml-1 text-xs font-semibold text-texte-2">{t.unite}</small>}</span>
              <span className="text-xs font-semibold" style={{ color: t.couleur }}>{t.mot}</span>
            </span>
          </button>
        ))}
      </div>
      {ouverte && <FeuilleForme cle={ouverte} d={d} plage={ouverte === 'recuperation' ? plage('recuperation') : ouverte === 'pouls' ? plage('pouls') : ouverte === 'nuit' ? plage('sommeil') : undefined} onFermer={() => setOuverte(undefined)} onPoids={onPoids} />}
    </>
  )
}

type Donnees = { mesures: ReturnType<typeof mesureUtile>[]; pesees: { date: string; poidsKg: number }[] }

function FeuilleForme({ cle, d, plage, onFermer, onPoids }: { cle: Cle; d: Donnees; plage?: Plage; onFermer: () => void; onPoids?: () => void }) {
  const [jours, setJours] = useState<7 | 30>(cle === 'poids' ? 30 : 7)
  const jour = aujourdhui()
  const depuis = decalerJour(jour, -(jours - 1))
  // Récupération : chaque point est la moyenne des 7 jours qui finissent ce jour-là (au moins 3 mesures), comme le feu
  const moyenne7 = (date: string) => {
    const v = d.mesures.filter((m) => m.vfcMs && m.date <= date && m.date > decalerJour(date, -7)).map((m) => Math.log(m.vfcMs!))
    return v.length >= 3 ? Math.exp(moyenne(v)!) : undefined
  }
  const points: { date: string; v: number; note?: number }[] = cle === 'poids'
    ? d.pesees.filter((p) => p.date >= depuis).map((p) => ({ date: p.date, v: p.poidsKg }))
    : cle === 'recuperation'
      ? Array.from({ length: jours }, (_, i) => decalerJour(depuis, i)).flatMap((j) => { const v = moyenne7(j); return v ? [{ date: j, v }] : [] })
    : d.mesures.filter((m) => m.date >= depuis).flatMap((m) => {
      const v = cle === 'pouls' ? m.fcRepos : cle === 'ressenti' ? scoreRessenti(m) : m.sommeilH
      return v ? [{ date: m.date, v, note: cle === 'nuit' ? m.sommeil : undefined }] : []
    })
  const sept = (cle === 'poids' ? d.pesees.map((p) => ({ date: p.date, v: p.poidsKg })) : points).filter((p) => p.date >= decalerJour(jour, -6)).map((p) => p.v)
  const m7 = moyenne(sept)
  const mPeriode = points.length ? moyenne(points.map((p) => p.v)) : m7
  const dernier = points.at(-1)
  const TITRES: Record<Cle, string> = { recuperation: 'Récupération (VFC)', ressenti: 'Ressenti du matin', pouls: 'Pouls au repos', nuit: 'Nuit', poids: 'Poids' }
  const unite = cle === 'recuperation' ? 'ms' : cle === 'pouls' ? 'bpm' : cle === 'poids' ? 'kg' : cle === 'ressenti' ? '/ 5' : ''
  const fmt = (v: number) => (cle === 'nuit' ? court(v) : cle === 'poids' || cle === 'ressenti' ? formatNombre(v, 1) : `${Math.round(v)}`)
  const couleur = cle === 'recuperation' ? VERT : cle === 'pouls' ? 'var(--color-mauvais)' : cle === 'nuit' ? VIOLET : GRIS
  const bande = plage?.bas !== undefined && plage.haut !== undefined ? [plage.bas, plage.haut] as [number, number] : undefined
  const phrase = cle === 'recuperation'
    ? (plage?.valeur !== undefined && bande ? (plage.valeur < bande[0] ? 'Ta récupération des 7 derniers jours passe sous ta normale : ton corps encaisse moins bien, le feu en tient compte.' : 'Ta récupération des 7 derniers jours reste dans ta normale (bande grise) : ton corps encaisse bien. Le feu passe à l’orange si elle descend sous la bande.') : 'Il faut 14 matins de mesures pour connaître ta normale.')
    : cle === 'ressenti'
      ? 'La moyenne de tes 5 notes du matin (sommeil, énergie, jambes, motivation, stress). Sans montre la nuit, c’est elle qui donne ton feu, avec la durée de ta nuit.'
    : cle === 'pouls'
      ? 'Ton pouls au repos monte quand tu es fatigué ou que tu couves quelque chose : 2 matins de suite au-dessus de ta normale (bande grise) allument une alerte.'
      : cle === 'nuit'
        ? (points.filter((p) => p.date >= decalerJour(jour, -6)).some((p) => p.v <= 6) ? 'Au moins une nuit de 6 h ou moins cette semaine : elle pèse sur la séance du lendemain (le feu en tient compte).' : '6 h ou moins pèse sur la séance du lendemain (le feu en tient compte). Cette semaine, aucune nuit trop courte.')
        : 'Ton poids du matin, pesée après pesée. Une tendance sur plusieurs semaines compte plus qu’un chiffre.'
  return (
    <Feuille titre={TITRES[cle]} onFermer={onFermer}>
      <div className="flex items-end justify-between gap-2">
        <p className="chiffre text-[34px] leading-none">{dernier ? fmt(dernier.v) : '–'}{unite && <small className="ml-1.5 text-sm font-semibold text-texte-2">{unite}{cle === 'recuperation' ? ' · moyenne 7 j' : dernier?.date === jour ? ' ce matin' : ''}</small>}</p>
        {/* Moyenne de la période choisie (7 ou 30 jours, 3/12/2026) */}
        {mPeriode !== undefined && cle !== 'recuperation' && <p className="text-right text-xs text-texte-2">moyenne {jours} j<br /><b className="text-sm text-texte">{fmt(mPeriode)}</b></p>}
      </div>
      <div className="mt-3 flex gap-2">
        {([7, 30] as const).map((n) => (
          <button key={n} type="button" onClick={() => setJours(n)} className={`min-h-9 rounded-full px-3.5 text-[13px] font-semibold ${jours === n ? 'bg-accent text-encre' : 'bg-surface-2 text-texte-2'}`}>{n} jours</button>
        ))}
      </div>
      <div className="mt-3 rounded-2xl bg-surface-2 p-3">
        {points.length < 2 ? <p className="py-6 text-center text-sm text-texte-3">Pas encore assez de mesures.</p>
          : cle === 'nuit' ? <BarresNuit points={points} couleur={couleur} /> : <Courbe points={points} couleur={couleur} bande={bande} fmt={fmt} debut={depuis} jours={jours} />}
      </div>
      <p className="mt-3 text-sm text-texte-2">{phrase}</p>
      {cle === 'poids' && onPoids && <button type="button" onClick={() => { onFermer(); onPoids() }} className="mt-3 min-h-11 w-full rounded-xl border border-bordure bg-surface-2 text-sm font-semibold">Nouvelle pesée</button>}
    </Feuille>
  )
}

/**
 * Courbe sur un vrai axe des jours (audit du 16/12/2026 : un jour sans mesure laisse sa place), avec un écart minimal
 * de 6 % de la valeur entre le bas et le haut (2 bpm ne remplissent plus toute la hauteur).
 */
function Courbe({ points, couleur, bande, fmt, debut, jours }: { points: { date: string; v: number }[]; couleur: string; bande?: [number, number]; fmt: (v: number) => string; debut: string; jours: number }) {
  const W = 320, H = 140, n = points.length
  const vs = points.map((p) => p.v)
  let min = Math.min(...vs, bande?.[0] ?? Infinity), max = Math.max(...vs, bande?.[1] ?? -Infinity)
  const ecartMin = Math.abs(max) * 0.06
  if (max - min < ecartMin) { const c = (max + min) / 2; min = c - ecartMin / 2; max = c + ecartMin / 2 }
  const marge = (max - min) * 0.12 || 1
  const y = (v: number) => H - 22 - ((v - (min - marge)) / (max - min + 2 * marge)) * (H - 34)
  const xs = points.map((p) => 14 + (ecartJours(debut, p.date) * (W - 28)) / Math.max(1, jours - 1))
  const x = (i: number) => xs[i]
  const etiquette = (i: number) => n <= 7 || i === 0 || i === n - 1 || i % 7 === 0
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="Courbe">
      {bande && <><rect x="0" y={y(bande[1])} width={W} height={Math.max(0, y(bande[0]) - y(bande[1]))} fill="var(--color-texte)" fillOpacity={0.08} /><text x={4} y={y(bande[1]) - 4} fontSize="10" fill="var(--color-texte-3)">ta normale</text></>}
      <polyline points={points.map((p, i) => `${x(i)},${y(p.v)}`).join(' ')} fill="none" stroke={couleur} strokeWidth="2.5" strokeLinejoin="round" />
      {points.map((p, i) => (
        <g key={p.date}>
          <circle cx={x(i)} cy={y(p.v)} r={i === n - 1 ? 4.5 : n > 14 ? 1.8 : 3} fill={couleur} />
          {etiquette(i) && <text x={x(i)} y={H - 5} textAnchor="middle" fontSize="10" fill="var(--color-texte-3)">{n <= 7 ? jourCourt(p.date) : Number(p.date.slice(8))}</text>}
        </g>
      ))}
      <text x={x(n - 1)} y={y(points[n - 1].v) - 9} textAnchor="middle" fontSize="11" fontWeight="800" fill="var(--color-texte)">{fmt(points[n - 1].v)}</text>
    </svg>
  )
}

function BarresNuit({ points, couleur }: { points: { date: string; v: number; note?: number }[]; couleur: string }) {
  const W = 320, H = 150, n = points.length, max = Math.max(9, ...points.map((p) => p.v))
  const bw = (W - 12) / n
  const y = (h: number) => H - 22 - (h / max) * (H - 40)
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="Durée des nuits et ressenti">
        {points.map((p, i) => {
          const xx = 6 + i * bw + bw * 0.15, w = bw * 0.7
          return (
            <g key={p.date}>
              <rect x={xx} y={y(p.v)} width={w} height={H - 22 - y(p.v)} rx={Math.min(4, w / 2)} fill={couleur} opacity={i === n - 1 ? 1 : 0.6} />
              {/* Ressenti du sommeil (note du matin sur 5), écrit dans le haut de la barre */}
              {n <= 7 && p.note !== undefined && <text x={xx + w / 2} y={y(p.v) + 14} textAnchor="middle" fontSize="11" fontWeight="800" fill="var(--color-fond)">{p.note}</text>}
              {(n <= 7 || i % 7 === 0 || i === n - 1) && <text x={xx + w / 2} y={H - 5} textAnchor="middle" fontSize="10" fill="var(--color-texte-3)">{n <= 7 ? jourCourt(p.date) : Number(p.date.slice(8))}</text>}
            </g>
          )
        })}
      </svg>
      <p className="mt-1.5 text-xs text-texte-3">Barre : durée de la nuit{n <= 7 ? ' · chiffre : ton ressenti du sommeil sur 5' : ''}</p>
    </>
  )
}
