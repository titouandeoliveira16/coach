import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { db } from '../../../core/db'
import { aujourdhui, decalerJour } from '../../../core/dates'
import { duree, formatNombre } from '../../../core/format'
import { Aide } from '../../../core/ui/Aide'
import { Carte } from '../../../core/ui/Carte'
import { AIDES } from '../aides'
import { Profil } from '../plan/Deroule'
import { useReglagesEntrainement } from '../reglagesEntrainement'
import { CLE_SAISON_FIXE, etapesDe, type JourFixe, type SaisonFixe, type SemaineFixe } from './saisonFixe'
import { DetailSeance } from '../ecrans/Semaine'
import type { SeancePrevue } from '../types'

export const BLOCS_FIXES: Record<string, string> = {
  base: '1er seuil', tire: '2e seuil tiré', pousse: '2e seuil poussé', vo2: 'VO2max', spe: 'Spécifique course', spe2: 'Spécifique course',
  aff: 'Affûtage', recup: 'Récupération',
}
const TYPES: Record<string, string> = { allegee: 'Allégée', affutage: 'Affûtage', course: 'Course', recuperation: 'Récup' }
const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
const lundiDe = (d: string) => decalerJour(d, -((new Date(`${d}T12:00:00`).getDay() + 6) % 7))
const court = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

/** Saison fixe du compte (undefined : lecture en cours ; null : pas de saison fixe). */
export function useSaisonFixe() {
  return useLiveQuery(async () => {
    const v = (await db.reglages.get(CLE_SAISON_FIXE))?.valeur as SaisonFixe | undefined
    return v?.semaines?.length ? v : null
  })
}

/** Échelle commune des profils (4 h = toute la largeur) : une séance plus longue a une barre plus longue. */
const ECHELLE_MIN = 240
const minutesDe = (j: JourFixe) => Math.round(j.min ?? j.seg.reduce((a, x) => a + x[0], 0))

/** Semaine : les 7 jours de la saison fixe avec le profil de chaque séance, ses temps et ses kJ, et ce qui est fait. */
export function SemaineFixe({ saison }: { saison: SaisonFixe }) {
  const [r] = useReglagesEntrainement()
  const cpW = r.cpW && r.cpW >= 50 ? r.cpW : saison.cpRef
  const k = cpW / saison.cpRef
  const [lundi, setLundi] = useState(() => lundiDe(aujourdhui()))
  const i = saison.semaines.findIndex((s) => s.lundi === lundi)
  const s: SemaineFixe | undefined = saison.semaines[i]
  const prevues = useLiveQuery(() => db.prevues.where('date').between(lundi, decalerJour(lundi, 6), true, true).toArray(), [lundi])
  // Touche une séance : son détail, l'envoi à Intervals / Zwift / ton compteur, changer de jour (comme avant)
  const [choisie, setChoisie] = useState<SeancePrevue | null>(null)
  const [message, setMessage] = useState<string[]>()
  const premier = saison.semaines[0].lundi
  const dernier = saison.semaines[saison.semaines.length - 1].lundi
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <button type="button" aria-label="Semaine précédente" disabled={lundi <= premier} onClick={() => setLundi(decalerJour(lundi, -7))} className="p-2 text-texte-2 disabled:opacity-30"><ChevronLeft size={20} /></button>
        <div className="text-center">
          <p className="font-semibold">{s ? `S${i + 1} · ${BLOCS_FIXES[s.bloc] ?? s.bloc}` : 'Hors saison'}{s && TYPES[s.type] && <span className="ml-1.5 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-texte-2">{TYPES[s.type]}</span>}</p>
          <p className="text-xs text-texte-3">{court(lundi)} – {court(decalerJour(lundi, 6))}{s?.min ? ` · ${duree(s.min)} · ${formatNombre(Math.round((s.kj ?? 0) * k))} kJ` : ''}</p>
        </div>
        <button type="button" aria-label="Semaine suivante" disabled={lundi >= dernier} onClick={() => setLundi(decalerJour(lundi, 7))} className="p-2 text-texte-2 disabled:opacity-30"><ChevronRight size={20} /></button>
      </div>
      {message && <Carte><p className="text-sm">{message.join(' ')}</p><button type="button" onClick={() => setMessage(undefined)} className="mt-1 text-xs text-texte-3">OK</button></Carte>}
      {s?.note && <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-texte-2">{s.note}</p>}
      {s ? s.jours.map((j, n) => {
        const date = decalerJour(lundi, n)
        const duJour = prevues?.find((p) => p.date === date && (j.t === 'muscu' ? p.sport === 'renfo' : p.sport === 'velo') && p.statut !== 'abandonnee')
        const faite = duJour?.statut === 'faite' ? duJour : undefined
        const min = minutesDe(j)
        return (
          <Carte key={date} className={`${date === aujourdhui() ? 'ring-1 ring-accent' : ''} ${duJour ? 'cursor-pointer' : ''}`}>
            <div role={duJour ? 'button' : undefined} tabIndex={duJour ? 0 : undefined} onClick={() => duJour && setChoisie(duJour)} onKeyDown={(e) => { if (duJour && (e.key === 'Enter' || e.key === ' ')) setChoisie(duJour) }}>
            <div className="flex items-baseline justify-between gap-2">
              <p className="min-w-0"><span className="mr-2 text-xs text-texte-3">{JOURS[n]} {Number(date.slice(8))}</span><span className={j.t === 'repos' ? 'text-texte-3' : 'font-semibold'}>{j.titre.replace(/ \(fait\)$/, '')}</span></p>
              <p className="shrink-0 text-xs text-texte-2">{faite || j.t === 'fait' ? <span className="font-semibold text-bon">Faite ✓</span> : j.t === 'repos' ? '' : j.t === 'muscu' ? `${min} min` : `${duree(min)} · ${formatNombre(Math.round((j.kj ?? 0) * k))} kJ`}</p>
            </div>
            {j.seg.length > 0 && j.t !== 'fait' && j.t !== 'muscu' && (
              <div style={{ width: `${Math.min(100, (min / ECHELLE_MIN) * 100)}%`, minWidth: '22%' }}><Profil etapes={etapesDe(j, saison.cpRef, cpW)} cpW={cpW} /></div>
            )}
            {j.det.length > 0 && j.t !== 'fait' && (
              <p className="mt-1 text-xs text-accent">{duJour ? (duJour.statut === 'prevue' && date >= aujourdhui() ? 'Détail et envoi ›' : 'Détail ›') : ''}</p>
            )}
            </div>
          </Carte>
        )
      }) : <Carte><p className="text-sm text-texte-2">Pas de semaine écrite ici : la suite de ta saison sera ajoutée plus tard.</p></Carte>}
      {choisie && prevues && (
        <DetailSeance p={choisie} jours={Array.from({ length: 7 }, (_, n) => decalerJour(lundi, n))} prevues={prevues} onFermer={() => setChoisie(null)} onMessage={setMessage} />
      )}
    </div>
  )
}

const CATS = [['int', 'Intensité', '#3b9eff'], ['z2', 'Endurance Z2', '#46a758'], ['long', 'Sortie longue', '#ffc53d'], ['course', 'Course', '#9b87f5']] as const

/** Saison : histogramme des kJ par semaine (empilés par type de séance), blocs au-dessus, puis la liste des blocs. */
export function SaisonFixeEcran({ saison }: { saison: SaisonFixe }) {
  const [r] = useReglagesEntrainement()
  const k = (r.cpW && r.cpW >= 50 ? r.cpW : saison.cpRef) / saison.cpRef
  const S = saison.semaines
  const [choisie, setChoisie] = useState(() => Math.max(0, S.findIndex((s) => s.lundi === lundiDe(aujourdhui()))))
  const W = 360, H = 190, g = 26, b = 16, h = 18, larg = (W - g) / S.length
  const max = Math.ceil(Math.max(...S.map((s) => s.kj ?? 0)) * k / 1000) * 1000 || 1000
  const y = (v: number) => H - b - (v / max) * (H - b - h)
  const blocs: { bloc: string; de: number; a: number }[] = []
  S.forEach((s, i) => { const d = blocs[blocs.length - 1]; if (d && d.bloc === s.bloc) d.a = i; else blocs.push({ bloc: s.bloc, de: i, a: i }) })
  const sel = S[choisie]
  const actuelle = S.findIndex((s) => s.lundi === lundiDe(aujourdhui()))
  return (
    <div className="space-y-2.5">
      <Carte>
        <div className="flex items-center justify-between">
          <p className="font-semibold">Ta saison en kJ</p>
          <Aide titre="Saison fixe" texte={AIDES.saisonFixe} />
        </div>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-texte-2">
          {CATS.map(([, l, c]) => <span key={l} className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm" style={{ background: c }} />{l}</span>)}
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 block h-auto w-full" role="img" aria-label="kJ par semaine">
          {Array.from({ length: max / 1000 + 1 }, (_, n) => n * 1000).map((v) => (
            <g key={v}><line x1={g} x2={W} y1={y(v)} y2={y(v)} stroke="var(--color-bordure)" /><text x={g - 4} y={y(v) + 3} textAnchor="end" fontSize="9" fill="var(--color-texte-3)">{v ? `${v / 1000}k` : '0'}</text></g>
          ))}
          {blocs.map((x, n) => (
            <g key={n}>
              {n > 0 && <line x1={g + x.de * larg} x2={g + x.de * larg} y1={6} y2={H - b} stroke="var(--color-bordure)" strokeDasharray="2 3" />}
              {x.a - x.de >= 1 && <text x={g + ((x.de + x.a + 1) / 2) * larg} y={12} textAnchor="middle" fontSize="8" fontWeight="600" fill="var(--color-texte-2)">{(BLOCS_FIXES[x.bloc] ?? x.bloc).replace('Spécifique course', 'Spé.').replace('2e seuil ', '').replace('Récupération', 'Récup').replace('Affûtage', 'Aff.')}</text>}
            </g>
          ))}
          {S.map((s, i) => {
            let base = 0
            const x = g + i * larg + 1, w = larg - 2
            return (
              <g key={s.lundi} onClick={() => setChoisie(i)} style={{ cursor: 'pointer' }}>
                <rect x={g + i * larg} y={h} width={larg} height={H - b - h} fill={i === choisie ? 'var(--color-surface-2)' : 'transparent'} />
                {CATS.map(([c, , couleur]) => {
                  const v = (s.cat?.[c] ?? 0) * k
                  if (!v) return null
                  const y0 = y(base), y1 = y(base + v)
                  base += v
                  return <rect key={c} x={x} y={y1} width={w} height={Math.max(0, y0 - y1 - 1)} rx="1.5" fill={couleur} opacity={actuelle >= 0 && i < actuelle ? 0.55 : 1} />
                })}
                {i % 4 === 0 && <text x={x + w / 2} y={H - 4} textAnchor="middle" fontSize="8.5" fill="var(--color-texte-3)">{court(s.lundi)}</text>}
              </g>
            )
          })}
        </svg>
        {sel && (
          <p className="mt-1 text-sm">
            <b>S{choisie + 1} · {BLOCS_FIXES[sel.bloc] ?? sel.bloc}{TYPES[sel.type] ? ` · ${TYPES[sel.type]}` : ''}</b>
            <span className="text-texte-2"> · {court(sel.lundi)} · {duree(sel.min ?? 0)} · {formatNombre(Math.round((sel.kj ?? 0) * k))} kJ · {sel.facile} % facile</span>
          </p>
        )}
      </Carte>
      <Carte>
        <p className="mb-1 font-semibold">Les blocs</p>
        {blocs.map((x, n) => (
          <div key={n} className="flex items-baseline justify-between border-t border-bordure py-1.5 text-sm first:border-0">
            <span>{BLOCS_FIXES[x.bloc] ?? x.bloc}</span>
            <span className="text-xs text-texte-3">{court(S[x.de].lundi)} – {court(decalerJour(S[x.a].lundi, 6))} · {x.a - x.de + 1} sem.</span>
          </div>
        ))}
      </Carte>
    </div>
  )
}
