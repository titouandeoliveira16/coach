import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { aujourdhui } from '../../../core/dates'
import { db } from '../../../core/db'
import { formatNombre } from '../../../core/format'
import { useReglage } from '../../../core/reglages'
import { Aide } from '../../../core/ui/Aide'
import { AIDES } from '../aides'
import { evolutionExo, FORCE_DEFAUT, NOMS_PERIODES, type ExoForce, type ReglagesForce } from './force'
import { blocsMuscu, valeurFois, type FoisExo } from './suivi'
import { BilanMuscu, DetailBilan, exoParId, jourCourt, kg, texteReps, texteValeur, titreBilan, useBilansMuscu, useHistoriqueMuscu } from './SuiviMuscu'

const COULEURS: Record<string, string> = { apprentissage: 'var(--color-texte-3)', lourd: 'var(--color-muscu)', saison: 'var(--color-z3)', entretien: 'var(--color-z3)' }

/** Barre des blocs de muscu de la saison, curseur sur aujourd'hui. */
function Blocs() {
  const seances = useLiveQuery(async () => (await db.prevues.filter((p) => !!p.muscu).toArray()).map((p) => ({ date: p.date, periode: p.muscu!.periode })))
  if (!seances?.length) return null
  const blocs = blocsMuscu(seances).filter((b) => !['repos', 'affutage', 'reprise'].includes(b.periode))
  if (blocs.length < 2) return null
  const total = blocs.reduce((t, b) => t + b.n, 0)
  const jour = aujourdhui()
  const enCours = blocs.find((b) => b.debut <= jour && jour <= b.fin) ?? blocs.find((b) => b.debut > jour)
  // Curseur : la séance du jour (ou la prochaine) dans l'ordre des séances
  const triees = [...seances].sort((a, b) => a.date.localeCompare(b.date))
  const rang = triees.filter((s) => s.date < jour).length
  const numero = enCours ? triees.filter((s) => s.date >= enCours.debut && s.date < jour).length + 1 : 0
  return (
    <section className="rounded-2xl bg-surface p-4">
      <div className="flex items-baseline justify-between gap-2">
        <b className="text-[15px]">Bloc en cours</b>
        {enCours && <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs text-texte-2">{NOMS_PERIODES[enCours.periode]} · séance {Math.min(numero, enCours.n)} sur {enCours.n}</span>}
      </div>
      <div className="relative mt-3 flex h-2.5 gap-0.5">
        {blocs.map((b, i) => <span key={i} className="h-full rounded-full" style={{ flex: b.n, background: COULEURS[b.periode] ?? 'var(--color-texte-3)', opacity: b.fin < jour ? 0.45 : 1 }} />)}
        <span className="absolute -top-1 h-[18px] w-[3px] rounded bg-texte" style={{ left: `${Math.min(99, (rang / total) * 100)}%` }} />
      </div>
      <div className="mt-1.5 flex gap-0.5 text-xs text-texte-2">
        {blocs.map((b, i) => <span key={i} className="min-w-0 truncate" style={{ flex: b.n }}>{b.n / total > 0.12 ? NOMS_PERIODES[b.periode] : ''}</span>)}
      </div>
    </section>
  )
}

/** Grande courbe d'un exercice : force estimée (trait plein) et charge de travail (pointillés). */
function Courbe({ fois, exo }: { fois: FoisExo[]; exo: ExoForce }) {
  const pts = fois.map((f) => ({ v: valeurFois(f, exo), c: exo.sansCharge ? undefined : f.charge })).filter((p): p is { v: number; c: number | undefined } => p.v !== undefined)
  if (pts.length < 2) return null
  const toutes = [...pts.map((p) => p.v), ...pts.map((p) => p.c).filter((c): c is number => c !== undefined)]
  const min = Math.min(...toutes)
  const max = Math.max(...toutes)
  const L = 300
  const H = 90
  const x = (i: number) => 6 + (i / (pts.length - 1)) * (L - 12)
  const y = (v: number) => (max === min ? H / 2 : H - 8 - ((v - min) / (max - min)) * (H - 16))
  const ligne = (f: (p: (typeof pts)[number]) => number | undefined) => pts.map((p, i) => (f(p) === undefined ? null : `${x(i)},${y(f(p)!)}`)).filter(Boolean).join(' ')
  return (
    <svg viewBox={`0 0 ${L} ${H}`} className="mt-2 h-auto w-full" aria-hidden>
      <line x1={0} x2={L} y1={H - 2} y2={H - 2} stroke="var(--color-bordure)" />
      {!exo.sansCharge && <polyline points={ligne((p) => p.c)} fill="none" stroke="var(--color-texte-3)" strokeWidth={1.5} strokeDasharray="4 4" />}
      <polyline points={ligne((p) => p.v)} fill="none" stroke="var(--color-muscu)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(pts.length - 1)} cy={y(pts.at(-1)!.v)} r={4} fill="var(--color-muscu)" />
    </svg>
  )
}

/** Choix du pas des haltères (1, 2 ou 2,5 kg) : la charge monte de ce pas. */
function PasHalteres() {
  const [force, modifier] = useReglage<ReglagesForce>('force', FORCE_DEFAUT)
  const pas = force.pasHalteres ?? 2
  return (
    <section className="rounded-2xl bg-surface p-4">
      <p className="text-[15px] font-semibold">Tes haltères montent de</p>
      <div className="mt-2 flex gap-2">
        {[1, 2, 2.5].map((v) => (
          <button key={v} type="button" onClick={() => modifier({ pasHalteres: v })} className={`rounded-full border px-3 py-1.5 text-sm ${pas === v ? 'border-muscu bg-muscu font-semibold text-encre' : 'border-bordure text-texte-2'}`}>{formatNombre(v, 1)} kg</button>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-texte-3">La barre monte toujours de 2,5 kg.</p>
    </section>
  )
}

/**
 * Page « Ma muscu » (maquette validée le 5/12/2026), ouverte depuis Progrès : tes blocs, chaque exercice en grand,
 * tes bilans de 6 semaines et le journal de tes séances.
 */
export function MaMuscu() {
  const navigate = useNavigate()
  const h = useHistoriqueMuscu()
  const bilans = useBilansMuscu()
  const seances = useLiveQuery(async () => (await db.prevues.filter((p) => p.statut === 'faite' && !!p.muscuFaite?.some((f) => f.reps.length)).toArray()).sort((a, b) => b.date.localeCompare(a.date)))
  const [ouverte, setOuverte] = useState<string>()
  const lignes = h ? [...h].map(([id, fois]) => ({ exo: exoParId(id)!, fois })).filter((l) => l.exo) : []
  return (
    <div className="pt-sur space-y-3 px-3 pb-10">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => navigate(-1)} className="py-2 pr-2 text-2xl text-accent" aria-label="Retour">‹</button>
        <h1 className="text-xl font-extrabold">Ma muscu</h1>
        <span className="ml-auto"><Aide titre="Progression en muscu" texte={AIDES.muscuProgression} /></span>
      </div>
      <Blocs />
      {!lignes.length && <p className="rounded-2xl bg-surface p-4 text-sm text-texte-2">Pas encore de séance de muscu enregistrée.</p>}
      {lignes.map(({ exo, fois }) => {
        const valeurs = fois.map((f) => valeurFois(f, exo)).filter((v): v is number => v !== undefined)
        const rec = valeurs.length ? Math.max(...valeurs) : undefined
        const der = fois.at(-1)!
        const depuis = valeurs.length >= 2 ? Math.round(((valeurs.at(-1)! - valeurs[0]) / valeurs[0]) * 100) : undefined
        return (
          <section key={exo.id} className="rounded-2xl bg-surface p-4">
            <div className="flex items-baseline justify-between gap-2">
              <b className="text-[15px]">{exo.nom}</b>
              {rec !== undefined && <span className="text-[13px] text-texte-2">record {texteValeur(rec, exo)} 🏆</span>}
            </div>
            <Courbe fois={fois} exo={exo} />
            {valeurs.length >= 2 && <p className="mt-1 text-xs text-texte-3"><span className="text-muscu">━</span> {exo.sansCharge ? 'meilleure série' : 'force estimée'}{!exo.sansCharge && ' · ┅ charge de travail'}</p>}
            <p className="mt-1 text-[13px] text-texte-2">Dernière : {!exo.sansCharge && `${kg(der.charge)} · `}{texteReps(der.reps, exo.secondes)}</p>
            {depuis !== undefined && depuis !== 0 && <p className="text-[13px] font-semibold" style={{ color: depuis > 0 ? 'var(--color-bon)' : 'var(--color-attention)' }}>{depuis > 0 ? '+' : ''}{depuis} % depuis le début</p>}
          </section>
        )
      })}
      {!!bilans?.length && (
        <section className="rounded-2xl bg-surface p-4">
          <b className="text-[15px]">Bilans de 6 semaines</b>
          {[...bilans].reverse().map((b) => (
            <div key={b.n} className="mt-3">
              <p className="text-[13px] text-texte-2">{titreBilan(b)}</p>
              <DetailBilan b={b} />
            </div>
          ))}
        </section>
      )}
      {!!seances?.length && (
        <section className="rounded-2xl bg-surface p-4">
          <b className="text-[15px]">Journal</b>
          <ul className="mt-1 divide-y divide-bordure">
            {seances.map((p) => {
              // Évolution moyenne de la séance (exercices chargés comparés à leur fois d'avant)
              const evos = p.muscuFaite!.map((f) => { const e = exoParId(f.id); const avant = h?.get(f.id)?.filter((x) => x.date < p.date).at(-1); return e ? evolutionExo(f, avant, e.sansCharge) : undefined }).filter((x): x is number => x !== undefined)
              const moy = evos.length ? Math.round(evos.reduce((t, x) => t + x, 0) / evos.length) : undefined
              const premiere = p.muscuFaite!.every((f) => !h?.get(f.id)?.some((x) => x.date < p.date))
              const ouv = ouverte === p.id
              return (
                <li key={p.id} className="py-2">
                  <button type="button" onClick={() => setOuverte(ouv ? undefined : p.id)} className="flex w-full items-baseline justify-between gap-2 text-left text-[14px]">
                    <span className="min-w-0 truncate">{jourCourt(p.date)} · <span className="text-texte-2">{p.titre.replace(/^Muscu · /, '')}</span></span>
                    <span className="shrink-0 text-[13px] font-semibold tabular-nums" style={{ color: moy === undefined ? 'var(--color-texte-3)' : moy > 0 ? 'var(--color-bon)' : moy < 0 ? 'var(--color-attention)' : 'var(--color-texte-2)' }}>
                      {moy === undefined ? (premiere ? '1re fois' : '–') : `${moy > 0 ? '+' : ''}${moy} %`} {ouv ? '▴' : '›'}
                    </span>
                  </button>
                  {ouv && <BilanMuscu faite={p.muscuFaite!} date={p.date} historique={h} />}
                </li>
              )
            })}
          </ul>
        </section>
      )}
      <PasHalteres />
    </div>
  )
}
