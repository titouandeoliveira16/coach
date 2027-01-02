import { useLiveQuery } from 'dexie-react-hooks'
import { Video } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { aujourdhui, decalerJour } from '../../../core/dates'
import { db } from '../../../core/db'
import { formatNombre } from '../../../core/format'
import { useReglage } from '../../../core/reglages'
import { Carte } from '../../../core/ui/Carte'
import { poidsAu } from '../forme/pesees'
import type { SeancePrevue } from '../types'
import { ecartExo, FORCE_DEFAUT, TOUS_EXOS, type ExoForce, type ReglagesForce } from './force'
import { bilansMuscu, meilleureSerie, recordReel, seanceAvant, tonnage, valeurFois, type BilanMuscu as Bilan, type FoisExo } from './suivi'

export type { FoisExo }

export const exoParId = (id: string): ExoForce | undefined => TOUS_EXOS.find((e) => e.id === id)
/** « 8-8-8 répétitions » ou « 40-40-40 s » (gainage) */
export const texteReps = (reps: number[], secondes?: boolean) => `${reps.join('-')}${secondes ? ' s' : reps.length === 1 && reps[0] <= 1 ? ' répétition' : ' répétitions'}`
/** « 1 répétition », « 12 répétitions » */
export const rep = (n: number | string) => `${n} répétition${Number(String(n).replace(',', '.')) >= 2 ? 's' : ''}`

/** Historique des charges par exercice (3/12/2026), du plus ancien au plus récent, à partir des séances faites. */
function historiqueMuscu(prevues: SeancePrevue[]): Map<string, FoisExo[]> {
  const res = new Map<string, FoisExo[]>()
  for (const p of [...prevues].sort((a, b) => a.date.localeCompare(b.date))) {
    if (p.statut !== 'faite' || !p.muscuFaite) continue
    for (const f of p.muscuFaite) {
      if (!f.reps.length) continue
      res.set(f.id, [...(res.get(f.id) ?? []), { date: p.date, charge: f.charge, reps: f.reps, ...(f.charges ? { charges: f.charges } : {}), ...(f.reserve ? { reserve: f.reserve } : {}), ...(f.approches ? { approches: f.approches } : {}) }])
    }
  }
  return res
}

export const useHistoriqueMuscu = () => useLiveQuery(async () => historiqueMuscu(await db.prevues.filter((p) => !!p.muscuFaite).toArray()))

export const jourCourt = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })
export const kg = (x?: number) => (x === undefined ? '–' : `${formatNombre(x, x % 1 ? 1 : 0)} kg`)

/** Petite courbe (une valeur par séance). */
function MiniCourbe({ valeurs }: { valeurs: number[] }) {
  if (valeurs.length < 2) return null
  // Écart minimal de 10 % (audit du 16/12/2026) : 1 kg de plus ne doit pas ressembler à un bond
  let min = Math.min(...valeurs)
  let max = Math.max(...valeurs)
  const ecartMin = Math.abs(max) * 0.1
  if (max - min < ecartMin) { const c = (max + min) / 2; min = c - ecartMin / 2; max = c + ecartMin / 2 }
  const L = 84
  const H = 26
  const pts = valeurs.map((v, i) => `${(i / (valeurs.length - 1)) * L},${max === min ? H / 2 : H - 3 - ((v - min) / (max - min)) * (H - 6)}`)
  return (
    <svg width={L} height={H} viewBox={`-3 0 ${L + 6} ${H}`} aria-hidden className="shrink-0">
      <polyline points={pts.join(' ')} fill="none" stroke="var(--color-muscu)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={pts.at(-1)!.split(',')[0]} cy={pts.at(-1)!.split(',')[1]} r={3} fill="var(--color-muscu)" />
    </svg>
  )
}

/** Valeur suivie affichée : « 73 kg » (force estimée) ou « 45 s » / « 12 répétitions » sans charge. */
/** Couleur de l'écart avec la fois d'avant : vert en progrès, orange en recul */
export const couleurEcart = (signe: number | undefined) => (signe === undefined ? 'var(--color-texte-3)' : signe > 0 ? 'var(--color-bon)' : signe < 0 ? 'var(--color-attention)' : 'var(--color-texte-2)')
/**
 * Tonnage de la séance et écart en % avec la séance d'avant (27/12/2026, demande de Titouan) : un repère du travail fait.
 */
export function LigneTonnage({ faite, date, historique }: { faite: { id: string; charge?: number; charges?: (number | null)[]; reps: number[]; approches?: { reps: number; kg: number }[] }[]; date: string; historique: Map<string, FoisExo[]> | undefined }) {
  const t = tonnage(faite, faite.map((f) => exoParId(f.id)))
  if (!t) return null
  const av = seanceAvant(historique, date)
  const ta = av ? tonnage(av.faite, av.faite.map((f) => exoParId(f.id))) : 0
  const pc = ta ? Math.round(((t - ta) / ta) * 100) : undefined
  return (
    <p className="flex items-baseline justify-between gap-2 text-[13px] text-texte-2">
      <span>Tonnage <b className="text-texte tabular-nums">{formatNombre(t)} kg</b></span>
      {pc !== undefined && <span className="tabular-nums">par rapport au {av && jourCourt(av.date)} <b style={{ color: couleurEcart(Math.sign(pc)) }}>{pc > 0 ? '+' : ''}{pc} %</b></span>}
    </p>
  )
}

/** Texte d'un record réel : « 75 kg × 5 » (« × 5 par jambe ») */
export const texteSerie = (x: { kg: number; reps: number }, exo: ExoForce) => (exo.sansCharge ? (exo.secondes ? `${x.reps} s` : rep(x.reps)) : `${formatNombre(x.kg, 1)} kg × ${x.reps}`)
export const texteValeur = (v: number, exo: ExoForce) => (exo.sansCharge ? (exo.secondes ? `${formatNombre(v)} s` : rep(formatNombre(v))) : kg(Math.round(v)))

/**
 * Ta force au squat par rapport à ton poids (5/12/2026) : force estimée du squat ÷ poids du jour, et la même chose il y
 * a 6 semaines (si tu avais déjà fait du squat).
 */
function useRatioSquat(h: Map<string, FoisExo[]> | undefined) {
  return useLiveQuery(async () => {
    const fois = (h?.get('squat') ?? []).filter((f) => valeurFois(f, {}) !== undefined)
    const der = fois.at(-1)
    if (!der) return null
    const ratio = async (f: FoisExo) => { const p = await poidsAu(f.date); return p ? valeurFois(f, {})! / p : undefined }
    const maintenant = await ratio(der)
    if (maintenant === undefined) return null
    const vieux = fois.filter((f) => f.date <= decalerJour(der.date, -42)).at(-1)
    return { maintenant, avant: vieux ? await ratio(vieux) : undefined }
  }, [h])
}
const ratioTexte = (x: number) => formatNombre(Math.round(x * 100) / 100, 2)

/**
 * Carte « Ma muscu » de Progrès (maquette validée le 5/12/2026) : ta force au squat par rapport à ton poids, puis par
 * exercice ta force estimée, ton record et sa courbe. Toucher « Tout voir » ouvre la page Ma muscu.
 */
export function CarteSuiviMuscu() {
  const h = useHistoriqueMuscu()
  const ratio = useRatioSquat(h)
  if (!h || !h.size) return null
  const lignes = [...h].map(([id, fois]) => ({ exo: exoParId(id)!, fois })).filter((l) => l.exo)
  return (
    <Carte>
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="etiquette">Ma muscu</h2>
        <Link to="/entrainement/ma-muscu" className="text-sm font-semibold text-accent">Tout voir ›</Link>
      </div>
      {ratio && (
        <div className="mb-2 border-b border-bordure pb-2">
          <p className="flex items-baseline justify-between gap-2">
            <span><b className="text-2xl tabular-nums">{ratioTexte(ratio.maintenant)}</b> <span className="text-sm text-texte-2">× ton poids au squat</span></span>
            {ratio.avant !== undefined && ratio.maintenant - ratio.avant >= 0.005 && <span className="text-sm font-semibold text-bon">+{ratioTexte(ratio.maintenant - ratio.avant)} en 6 sem.</span>}
          </p>
          <p className="text-xs text-texte-3">Force estimée du squat ÷ ton poids du jour</p>
        </div>
      )}
      <ul className="space-y-2">
        {lignes.map(({ exo, fois }) => {
          const valeurs = fois.map((f) => valeurFois(f, exo)).filter((v): v is number => v !== undefined)
          const derniere = fois.at(-1)!
          const der = meilleureSerie(derniere)
          const rec = recordReel(derniere, fois.slice(0, -1), exo.sansCharge)
          return (
            <li key={exo.id} className="flex items-center gap-3">
              <span className="flex min-w-0 flex-1 items-baseline gap-1 text-sm">
                <b className="min-w-0 truncate">{exo.nom}</b>
                {der && <span className="shrink-0 text-texte-2">· {texteSerie(der, exo)}{rec && ' 🏆'}</span>}
              </span>
              <MiniCourbe valeurs={valeurs.slice(-12)} />
            </li>
          )
        })}
      </ul>
      <p className="mt-2 text-xs text-texte-3">Force estimée : ce que tu soulèverais une seule fois, calculé avec ta charge et tes répétitions.</p>
    </Carte>
  )
}

/**
 * Bilan des séries de travail (5/12/2026) : par exercice, la charge et les répétitions, et l'évolution depuis la fois
 * d'avant (force estimée de la meilleure série ; répétitions au poids du corps). En fin de séance et sur Aujourd'hui.
 */
export function BilanMuscu({ faite, date, historique }: { faite: { id: string; charge?: number; reps: number[] }[]; date: string; historique: Map<string, FoisExo[]> | undefined }) {
  const lignes = faite.filter((f) => f.reps.length).map((f) => {
    const exo = exoParId(f.id)
    const avant = historique?.get(f.id)?.filter((x) => x.date < date).at(-1)
    return { f, exo, evo: exo ? ecartExo(f, avant, exo) : undefined, premiere: !avant }
  }).filter((l) => l.exo)
  if (!lignes.length) return null
  return (<>
    <ul className="mt-1.5 space-y-1 text-sm">
      {lignes.map(({ f, exo, evo, premiere }) => (
        <li key={f.id} className="flex items-baseline justify-between gap-2">
          <span className="min-w-0 truncate"><b>{exo!.nom}</b> <span className="text-texte-2">· {!exo!.sansCharge && f.charge !== undefined ? `${kg(f.charge)} · ` : ''}{f.reps.join('-')}{exo!.secondes ? ' s' : ''}</span></span>
          <span className="shrink-0 text-[13px] font-semibold tabular-nums" style={{ color: couleurEcart(evo?.signe) }}>
            {evo === undefined ? (premiere ? '1re fois' : '–') : evo.texte}
          </span>
        </li>
      ))}
    </ul>
    <div className="mt-1.5"><LigneTonnage faite={faite} date={date} historique={historique} /></div>
  </>)
}

/**
 * Fin de séance (maquette validée le 5/12/2026) : par exercice, tes séries et ta réserve, l'évolution depuis la fois
 * d'avant, un record s'il tombe, et ce que l'appli prévoit la prochaine fois (et pourquoi).
 */
export function FinMuscu({ lignes, date, historique }: { lignes: { f: { id: string; charge?: number; charges?: (number | null)[]; reps: number[]; reserve?: (number | null)[] }; exo: ExoForce; suite: string }[]; date: string; historique: Map<string, FoisExo[]> | undefined }) {
  const faites = lignes.filter((l) => l.f.reps.length)
  if (!faites.length) return <p className="mt-1 text-sm text-texte-2">Aucune série cochée.</p>
  return (<>
    <div className="mt-2"><LigneTonnage faite={faites.map((l) => l.f)} date={date} historique={historique} /></div>
    <ul className="mt-2 divide-y divide-bordure">
      {faites.map(({ f, exo, suite }) => {
        const fois = historique?.get(f.id)?.filter((x) => x.date < date) ?? []
        const evo = ecartExo(f, fois.at(-1), exo)
        const rec = recordReel(f, fois, exo.sansCharge)
        const charges = f.charges?.filter((c): c is number => c !== null)
        const ch = exo.sansCharge ? '' : charges?.length ? `${[...new Set(charges)].map((c) => formatNombre(c, 1)).join('-')} kg · ` : f.charge !== undefined ? `${kg(f.charge)} · ` : ''
        return (
          <li key={f.id} className="py-2 first:pt-0">
            <p className="flex items-baseline justify-between gap-2">
              <b className="text-[15px]">{exo.nom}</b>
              <span className="text-[13px] font-semibold tabular-nums" style={{ color: couleurEcart(evo?.signe) }}>
                {evo === undefined ? (fois.length ? '–' : '1re fois') : evo.texte}
              </span>
            </p>
            <p className="text-[13px] text-texte-2">
              {ch}{f.reps.join('-')}{exo.secondes ? ' s' : ''}{exo.unilateral && !exo.secondes ? ' par jambe' : ''}
              {f.reserve?.some((r) => r !== null) ? ` · réserve ${f.reserve.map((r) => (r === null ? '?' : r === 3 ? '3+' : r)).join('-')}` : ''}
            </p>
            {rec && <p className="text-[13px] text-texte-2">🏆 Record : <b className="text-texte">{texteSerie(rec, exo)}</b>{exo.unilateral && !exo.secondes ? ' par jambe' : ''} · {exo.sansCharge ? 'ton meilleur' : rec.type === 'poids' ? 'jamais aussi lourd' : `jamais autant de répétitions à ${formatNombre(rec.kg, 1)} kg`}</p>}
            {suite && <p className="text-[13px] text-texte-2">Prochaine fois : <b className="text-texte">{suite.replace(/ \(.*$/, '')}</b>{/\(.*\)/.test(suite) ? ` ${suite.slice(suite.indexOf('('))}` : ''}</p>}
          </li>
        )
      })}
    </ul>
  </>)
}

/**
 * Filmer une série pour revoir ta position (5/12/2026) : la vidéo reste sur ton téléphone. Rien n'est envoyé : tu la
 * revois ici, et tu peux la garder dans Photos (partage du téléphone).
 */
export function VideoForme({ autre }: { autre?: ReactNode }) {
  const [video, setVideo] = useState<File>()
  const url = useMemo(() => (video ? URL.createObjectURL(video) : undefined), [video])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  const partage = video && typeof navigator.canShare === 'function' && navigator.canShare({ files: [video] })
  return (
    <div className="mt-2">
      <div className="flex gap-2">
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-surface-2 px-3 py-2 text-[13px] font-semibold text-texte-2">
          <Video className="mr-1.5 inline h-4 w-4 align-[-3px]" strokeWidth={1.8} aria-hidden />Filmer
          <input type="file" accept="video/*" capture="environment" className="hidden" onChange={(ev) => setVideo(ev.target.files?.[0])} />
        </label>
        {autre}
      </div>
      {url && (
        <div className="mt-2">
          <video src={url} controls playsInline className="max-h-80 w-full rounded-xl bg-black" />
          <div className="mt-1.5 flex gap-3 text-[13px] font-semibold">
            {partage && <button type="button" onClick={() => navigator.share({ files: [video!] }).catch(() => {})} className="text-muscu">Garder dans Photos</button>}
            <button type="button" onClick={() => setVideo(undefined)} className="text-texte-2">Effacer</button>
          </div>
          <p className="mt-1 text-xs text-texte-3">Regarde : dos plat, genoux dans l’axe des pieds, descente lente. La vidéo n’est envoyée nulle part.</p>
        </div>
      )}
    </div>
  )
}

/** Les lignes d'un bilan de 6 semaines : avant → après par exercice, et le squat ÷ ton poids. */
export function DetailBilan({ b }: { b: Bilan }) {
  const ratio = useLiveQuery(async () => {
    const l = b.lignes.find((x) => x.id === 'squat')
    if (!l) return null
    const [pa, pb] = [await poidsAu(l.dateAvant), await poidsAu(l.dateApres)]
    return pa && pb ? { avant: l.avant / pa, apres: l.apres / pb } : null
  }, [b])
  return (
    <>
      <ul className="mt-2 space-y-0.5 text-[15px]">
        {b.lignes.map((l) => {
          const exo = exoParId(l.id)!
          return (
            <li key={l.id} className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate">{exo.nom}</span>
              <span className="shrink-0 tabular-nums text-texte-2">
                {exo.sansCharge ? formatNombre(l.avant) : formatNombre(Math.round(l.avant))} → {exo.sansCharge ? texteValeur(l.apres, exo) : kg(Math.round(l.apres))}
                <b className="ml-1.5" style={{ color: l.pct > 0 ? 'var(--color-bon)' : l.pct < 0 ? 'var(--color-attention)' : 'var(--color-texte-2)' }}>{l.pct > 0 ? '+' : ''}{l.pct} %</b>
              </span>
            </li>
          )
        })}
      </ul>
      {ratio && (
        <p className="mt-2 flex items-baseline justify-between border-t border-bordure pt-2 text-[15px]">
          <span>Squat ÷ ton poids</span>
          <b className="tabular-nums">{ratioTexte(ratio.avant)} → {ratioTexte(ratio.apres)}</b>
        </p>
      )}
    </>
  )
}

const jourLong = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })
export const titreBilan = (b: Bilan) => `du ${jourLong(b.debut)} au ${jourLong(b.fin)} · ${b.seances} séance${b.seances > 1 ? 's' : ''}`

export function useBilansMuscu() {
  const h = useHistoriqueMuscu()
  return useMemo(() => (h ? bilansMuscu(h, exoParId, aujourdhui()) : undefined), [h])
}

/**
 * Bilan toutes les 6 semaines sur Aujourd'hui (5/12/2026) : une seule fois, jusqu'à « OK » ; il reste ensuite dans la
 * page Ma muscu. Force estimée de chaque exercice avant → après, et le squat ÷ ton poids.
 */
export function CarteBilanMuscu() {
  const bilans = useBilansMuscu()
  const [force, modifier] = useReglage<ReglagesForce>('force', FORCE_DEFAUT)
  const b = bilans?.at(-1)
  if (!b || b.n <= (force.bilanVu ?? 0)) return null
  return (
    <section className="entree rounded-[14px] border-[1.5px] border-muscu bg-surface p-4">
      <p className="text-[17px] font-bold">Bilan de tes 6 semaines de muscu</p>
      <p className="text-[13px] text-texte-2">{titreBilan(b)}</p>
      <DetailBilan b={b} />
      <p className="mt-2 text-xs text-texte-3">Force estimée : ce que tu soulèverais une seule fois. Gainage : ta meilleure série.</p>
      <button type="button" onClick={() => modifier({ bilanVu: b.n })} className="mt-2 w-full py-2 text-[15px] font-semibold text-texte-2">OK</button>
    </section>
  )
}
