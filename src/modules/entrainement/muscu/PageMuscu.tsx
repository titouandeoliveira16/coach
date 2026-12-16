import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { aujourdhui, decalerJour } from '../../../core/dates'
import { db } from '../../../core/db'
import { formatNombre } from '../../../core/format'
import { useReglage } from '../../../core/reglages'
import { enregistrer } from '../../../core/stockage'
import { enregistrerSeance } from '../seances/donnees'
import { chargeProposee, echauffementDe, etapesDe, exosDe, FORCE_DEFAUT, jambesLourdes, NOMS_PERIODES, preventionDe, progression, reposEntreSeries, repsDe, repsMaxDe, repsVisees, rpeMuscu, seriesDe, type ExoForce, type ReglagesForce, type SeanceForce } from './force'
import { Picto } from './Picto'
import { FinMuscu, useHistoriqueMuscu, VideoForme } from './SuiviMuscu'

/**
 * Ce que tu as changé (le reste suit la proposition) : charge de chaque série (5/12/2026 : tu peux changer en route),
 * répétitions, séries cochées et répétitions encore en réserve.
 */
type Saisie = { kg: Record<number, number | undefined>; reps: Record<number, number | undefined>; faites: Record<number, boolean>; reserve: Record<number, number | undefined> }
const VIDE: Saisie = { kg: {}, reps: {}, faites: {}, reserve: {} }
const RESERVES = [0, 1, 2, 3]

/** La séance de muscu pas à pas (maquette M2 validée le 13/11/2026) : montre, charges proposées, séries cochées. */
export function PageMuscu() {
  const { id } = useParams()
  const navigate = useNavigate()
  const p = useLiveQuery(() => (id ? db.prevues.get(id) : undefined), [id])
  const [force, modifierForce] = useReglage<ReglagesForce>('force', FORCE_DEFAUT)
  const [saisies, setSaisies] = useState<Record<string, Saisie>>({})
  const [ouvert, setOuvert] = useState<string>()
  const [aide, setAide] = useState<string>()
  // Minuteur de repos (5/12/2026) : part quand une série est cochée
  const [finRepos, setFinRepos] = useState<number>()
  const [maintenant, setMaintenant] = useState(() => Date.now())
  useEffect(() => {
    if (!finRepos) return
    const t = setInterval(() => setMaintenant(Date.now()), 500)
    return () => clearInterval(t)
  }, [finRepos])
  const [debut] = useState(() => new Date().toISOString())
  const [fin, setFin] = useState(false)
  const [echauffe, setEchauffe] = useState(false)

  const historique = useHistoriqueMuscu()
  // Jambes lourdes au réveil (note ≤ 2) le lendemain des 2 dernières muscus : on garde les charges (5/12/2026)
  const courbatures = useLiveQuery(async () => {
    if (!historique || !p) return false
    const dates = [...historique.values()].flat().map((f) => f.date).filter((d) => d < p.date)
    const mesures = new Map((await db.mesures.toArray()).map((m) => [m.date, m.jambes]))
    return jambesLourdes(dates, (d) => mesures.get(d), (d) => decalerJour(d, 1))
  }, [historique, p?.date])
  const decision = useLiveQuery(async () => (await db.decisions.get(aujourdhui())) ?? null)
  const brute: SeanceForce | undefined = p?.muscu
  // Feu orange (sans « je maintiens ») : une série de moins, mêmes charges
  // Seulement pour la séance d'aujourd'hui : le feu du jour ne touche pas une séance d'un autre jour (audit du 17/11/2026)
  // Saison écrite à la main : une série de moins à chaque exercice qui en a plus d'une
  const orange = !!brute && p?.date === aujourdhui() && decision?.couleur === 'orange' && !decision.force
  const s: SeanceForce | undefined = brute && orange && brute.liste ? { ...brute, liste: brute.liste.map((x) => ({ ...x, series: Math.max(1, x.series - 1) })) }
    : brute && orange && brute.series > 1 ? { ...brute, series: brute.series - 1 } : brute
  const exos = s ? exosDe(s, force.pasHalteres) : []
  const premier = exos[0]?.id
  useEffect(() => { if (!ouvert && premier) setOuvert(premier) }, [ouvert, premier])

  if (p === undefined) return null
  if (!p || !s) return <div className="pt-sur px-4"><button type="button" onClick={() => navigate(-1)} className="py-2 text-accent">‹ Retour</button><p className="mt-4 text-texte-2">Séance introuvable.</p></div>

  // Où tu en es : le réglage, sinon ta dernière fois dans l'historique (charge retrouvée)
  const etatDe = (e: ExoForce) => {
    if (force.exos[e.id]) return force.exos[e.id]
    const der = historique?.get(e.id)?.filter((f) => f.date < p.date && f.charge).at(-1)
    return der ? { charge: der.charge, repsRef: Math.max(...der.reps) } : undefined
  }
  const cible = (e: ExoForce) => repsVisees(s, e.id, etatDe(e)) + (e.sansCharge ? force.exos[e.id]?.repsEnPlus ?? 0 : 0)
  const maj = (eid: string, f: (x: Saisie) => Saisie) => setSaisies((a) => ({ ...a, [eid]: f(a[eid] ?? VIDE) }))
  const seriesE = (e: ExoForce) => Array.from({ length: seriesDe(s, e.id) }, (_, i) => i)
  // Charge proposée (au bas de la fourchette : la double progression monte les répétitions à charge égale)
  const charge = (e: ExoForce) => chargeProposee(e, etatDe(e), repsDe(s, e.id), s.facteur)
  const chargeSerie = (e: ExoForce, i: number) => saisies[e.id]?.kg[i] ?? charge(e)
  // Changer la charge d'une série change aussi celles des séries suivantes pas encore faites
  const changerKg = (e: ExoForce, i: number, v: number | undefined) => maj(e.id, (y) => {
    const kg = { ...y.kg }
    for (const j of seriesE(e)) if (j === i || (j > i && !y.faites[j])) kg[j] = v
    return { ...y, kg }
  })
  const fini = (e: ExoForce) => seriesE(e).every((i) => saisies[e.id]?.faites[i])
  const nFaites = exos.filter(fini).length

  const faiteDe = () => exos.map((e) => {
    const x = saisies[e.id] ?? VIDE
    const faites = seriesE(e).filter((i) => x.faites[i])
    const charges = e.sansCharge ? [] : faites.map((i) => chargeSerie(e, i) ?? null)
    const connues = charges.filter((c): c is number => c !== null)
    return {
      id: e.id,
      // Charge retenue : la plus basse des séries faites (celle que tu as tenue partout)
      charge: e.sansCharge ? undefined : connues.length ? Math.min(...connues) : charge(e),
      ...(new Set(charges).size > 1 ? { charges } : {}),
      reps: faites.map((i) => x.reps[i] ?? cible(e)),
      ...(faites.some((i) => x.reserve[i] !== undefined) ? { reserve: faites.map((i) => x.reserve[i] ?? null) } : {}),
    }
  })
  const progressionDe = (e: ExoForce, f: ReturnType<typeof faiteDe>[number]) => progression(e, etatDe(e), {
    charge: f.charge, reps: f.reps, reserve: f.reserve, cible: cible(e), series: seriesDe(s, e.id), legere: s.legere,
    min: repsDe(s, e.id), max: repsMaxDe(s, e.id), garder: s.garder, courbatures: !!courbatures,
  })
  const cocher = (e: ExoForce, i: number) => {
    const faite = !(saisies[e.id] ?? VIDE).faites[i]
    maj(e.id, (y) => ({ ...y, faites: { ...y.faites, [i]: faite } }))
    if (!faite) return
    setMaintenant(Date.now()); setFinRepos(Date.now() + reposEntreSeries(s) * 1000)
    // Exercice fini : le suivant pas encore fait s'ouvre tout seul (5/12/2026)
    if (seriesE(e).every((j) => j === i || saisies[e.id]?.faites[j])) {
      const k = exos.findIndex((x) => x.id === e.id)
      const suivant = [...exos.slice(k + 1), ...exos.slice(0, k)].find((x) => !fini(x))
      // Tout fini : rien d'ouvert (« aucun » : le 1er exercice ne se rouvre pas tout seul)
      setOuvert(suivant?.id ?? 'aucun')
    }
  }
  // Ce qui vient après le repos : la 1re série pas faite de l'exercice ouvert, sinon du suivant
  const ensuite = (() => {
    const k = Math.max(0, exos.findIndex((x) => x.id === ouvert))
    for (const e of [...exos.slice(k), ...exos.slice(0, k)]) {
      const i = seriesE(e).find((j) => !saisies[e.id]?.faites[j])
      if (i === undefined) continue
      const kg = e.sansCharge ? undefined : chargeSerie(e, i)
      return `${e.nom} · série ${i + 1} · ${saisies[e.id]?.reps[i] ?? cible(e)}${e.secondes ? ' s' : ''}${kg ? ` × ${formatNombre(kg, 1)} kg` : ''}${e.unilateral && !e.secondes ? ' par jambe' : ''}`
    }
    return 'fin de la séance'
  })()
  const resteRepos = finRepos ? Math.ceil((finRepos - maintenant) / 1000) : undefined

  const terminer = async () => {
    const faite = faiteDe()
    // Progression : chaque exercice fait avance (ou non) selon ses répétitions
    const etats = { ...force.exos }
    for (const e of exos) {
      const f = faite.find((x) => x.id === e.id)!
      if (!f.reps.length) continue
      etats[e.id] = progressionDe(e, f).etat
    }
    await modifierForce({ exos: etats })
    await enregistrer(db.prevues, { ...p, statut: 'faite', muscuFaite: faite })
    const dureeSec = Math.max(600, Math.round((Date.now() - Date.parse(debut)) / 1000))
    await enregistrerSeance({ id: crypto.randomUUID(), date: aujourdhui(), debut, sport: 'renfo', titre: p.titre, dureeSec, source: 'manuel', prevueId: p.id, rpe: rpeMuscu(s) })
    navigate('/entrainement/aujourdhui')
  }

  return (
    <div className="pt-sur px-3 pb-28">
      <div className="mb-2 flex items-center gap-2">
        <button type="button" onClick={() => navigate(-1)} className="min-h-11 min-w-11 py-2 pr-2 text-left text-2xl text-accent" aria-label="Retour">‹</button>
        <h1 className="text-xl font-extrabold">{s.liste ? p.titre : `Muscu · ${NOMS_PERIODES[s.periode]}`}</h1>
      </div>
      {/* Date en haut si la séance n'est pas aujourd'hui (aperçu, champs grisés) et avancement en clair (16/11/2026) */}
      <p className="mb-2 text-[13px] text-texte-2">
        {p.date !== aujourdhui() ? <><b className="text-texte">{new Date(`${p.date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</b> · aperçu · </> : ''}
        {nFaites} exercice{nFaites > 1 ? 's' : ''} fait{nFaites > 1 ? 's' : ''} sur {exos.length}
      </p>
      {s.liste ? (
        <p className="mt-2 text-[13px] text-texte-2">
          {s.consigne ? `${s.consigne}. ` : s.legere ? 'Léger : garde 2 répétitions en réserve. ' : 'Lourd : une charge que tu pourrais soulever 1 ou 2 fois de plus, jamais jusqu’à l’échec. '}Descente lente (2-3 s), montée vive · repos 2-3 min entre les séries (minuteur à chaque série cochée).{orange ? ' Feu orange : une série de moins, mêmes charges.' : ''}
        </p>
      ) : <p className="mt-2 text-[13px] text-texte-2">
        {s.facteur ? `Reprise après un arrêt : charges à ${Math.round(s.facteur * 100)} %. ` : ''}{s.series} série{s.series > 1 ? 's' : ''} de {s.reps} répétitions{s.legere ? ' légères : garde 2 répétitions en réserve' : ' lourdes : une charge que tu pourrais soulever 1 ou 2 fois de plus, jamais jusqu’à l’échec'}{s.reduite ? ' · version réduite (demain, séance clé)' : ''} · descente lente (2-3 s), montée vive · repos 2-3 min entre les séries{s.soir ? ' · 3 h après le vélo au moins' : ''}.
      </p>}

      {/* Échauffement (relu le 15/11/2026 : plausible, Ribeiro 2021) : à cocher comme une série */}
      {(() => {
        const premier = exos[0]
        const ch0 = premier && !premier.sansCharge ? charge(premier) : undefined
        return (
          <button type="button" disabled={p.date > aujourdhui()} onClick={() => setEchauffe(!echauffe)} className={`mt-3 flex w-full items-start gap-3 rounded-2xl border-[1.5px] bg-surface p-3 text-left ${echauffe ? 'border-transparent' : 'border-muscu'}`}>
            <span className="min-w-0 flex-1">
              <b className="block text-[15px]">{echauffe ? '✓ ' : ''}Échauffement · 10 min</b>
              <span className="block text-xs text-texte-2">5 min de vélo ou de cardio léger, puis sur {premier?.nom.toLowerCase() ?? 'le 1er exercice'} :</span>
              {ch0 ? (
                <span className="mt-1 flex gap-1.5">
                  {echauffementDe(premier, ch0, true).map((x, i) => <span key={i} className="rounded-lg bg-surface-2 px-2 py-1 text-[13px] tabular-nums"><b>{x.reps}</b> × {formatNombre(x.kg, 1)} kg</span>)}
                </span>
              ) : <span className="block text-xs text-texte-2">8 répétitions à ~50 %, 4 à ~70 %, 2 à ~85 % de ta charge.</span>}
              <span className="mt-1 block text-xs text-texte-3">Repos court (1 min) entre ces séries, puis tes séries de travail.</span>
            </span>
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base font-extrabold ${echauffe ? 'bg-bon text-encre' : 'border-[1.5px] border-bordure text-texte-3'}`}>✓</span>
          </button>
        )
      })()}

      {/* Aperçu (avant le jour J) lisible normalement : seuls les champs sont bloqués (rapport du 3/12/2026) */}
      <fieldset disabled={p.date > aujourdhui()} className="mt-2 min-w-0 space-y-2">
        {exos.map((e) => {
          const x = saisies[e.id] ?? VIDE
          const ch = charge(e)
          const ouvertE = ouvert === e.id
          const derniere = historique?.get(e.id)?.filter((f) => f.date < p.date).at(-1)
          return (
            <div key={e.id} className={`rounded-2xl border-[1.5px] bg-surface p-3 ${ouvertE ? 'border-muscu' : 'border-transparent'}`}>
              <button type="button" onClick={() => setOuvert(ouvertE ? 'aucun' : e.id)} className="flex w-full items-center gap-3 text-left">
                <Picto type={e.picto} taille={ouvertE ? 48 : 38} />
                <span className="min-w-0 flex-1">
                  <b className="block text-[15px]">{fini(e) ? '✓ ' : ''}{e.nom}</b>
                  <span className={`block text-xs ${fini(e) ? 'text-bon' : 'text-texte-2'}`}>
                    {seriesDe(s, e.id)} × {cible(e)}{e.secondes ? ' s' : ''}{repsMaxDe(s, e.id) && !e.sansCharge ? <span className="text-texte-3"> ({repsDe(s, e.id)}-{repsMaxDe(s, e.id)})</span> : ''}{e.unilateral ? ' par jambe' : ''}
                    {e.secondes ? ' · tenu' : e.sansCharge ? ' · poids du corps' : ch ? <> à <b className="text-muscu">{formatNombre(ch, 1)} kg</b></> : ' · charge à trouver'}
                  </span>
                </span>
                <span className="text-texte-3">{ouvertE ? '▴' : '›'}</span>
              </button>
              {ouvertE && (
                <div className="mt-2">
                  {derniere && <p className="text-[13px] text-texte-2">La dernière fois : {!e.sansCharge && derniere.charge !== undefined ? `${formatNombre(derniere.charge, 1)} kg · ` : ''}{derniere.reps.join('-')}{e.secondes ? ' s' : ''}{derniere.reserve?.at(-1) != null ? ` · réserve ${derniere.reserve.at(-1) === 3 ? '3+' : derniere.reserve.at(-1)}` : ''}</p>}
                  {e.id !== exos[0]?.id && !!echauffementDe(e, ch, false).length && (
                    <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[13px] text-texte-2">
                      Approche{e.unilateral ? ' (par jambe)' : ''} :
                      {echauffementDe(e, ch, false).map((x, i) => <span key={i} className="rounded-lg bg-surface-2 px-2 py-1 tabular-nums"><b className="text-texte">{x.reps}</b> × {formatNombre(x.kg, 1)} kg</span>)}
                    </p>
                  )}
                  {!e.sansCharge && !ch && <p className="mt-1 text-xs text-texte-3">1re fois : trouve la charge que tu peux soulever {cible(e)} fois en gardant {s.liste && s.legere && /3-4/.test(s.consigne ?? '') ? '3 ou 4' : '2'} répétitions en réserve.</p>}
                  {seriesE(e).map((i) => (
                    <div key={i}>
                      <div className="mt-2 flex items-center gap-1.5">
                        <span className="w-[3.25rem] shrink-0 text-[13px] text-texte-2">Série {i + 1}</span>
                        <input type="number" inputMode="numeric" aria-label={`Répétitions série ${i + 1}`} value={x.reps[i] ?? ''} placeholder={String(cible(e))} onChange={(ev) => maj(e.id, (y) => ({ ...y, reps: { ...y.reps, [i]: ev.target.value ? Number(ev.target.value) : undefined } }))}
                          className="h-10 w-12 rounded-lg border border-bordure bg-surface-2 px-2 text-right text-base" />
                        <span className="text-[13px] text-texte-3">{e.secondes ? 's' : 'rép.'}</span>
                        {!e.sansCharge && <>
                          <input type="number" inputMode="decimal" aria-label={`Charge série ${i + 1}`} value={x.kg[i] ?? ''} placeholder={ch !== undefined ? String(ch).replace('.', ',') : '?'} onChange={(ev) => changerKg(e, i, ev.target.value ? Number(ev.target.value.replace(',', '.')) : undefined)}
                            className="ml-1 h-10 w-16 rounded-lg border border-bordure bg-surface-2 px-2 text-right text-base" />
                          <span className="text-[13px] text-texte-3">kg</span>
                        </>}
                        <button type="button" aria-label={`Série ${i + 1} faite`} onClick={() => cocher(e, i)}
                          className={`ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base font-extrabold ${x.faites[i] ? 'bg-bon text-encre' : 'border-[1.5px] border-bordure text-texte-3'}`}>✓</button>
                      </div>
                      {/* Répétitions en réserve (5/12/2026) : décide de la charge suivante */}
                      {x.faites[i] && !e.sansCharge && (
                        <div className="mt-1.5 flex items-center gap-1.5 pl-[3.25rem]">
                          <span className="mr-1 text-xs text-texte-2">En réserve</span>
                          {RESERVES.map((r) => (
                            <button key={r} type="button" onClick={() => maj(e.id, (y) => ({ ...y, reserve: { ...y.reserve, [i]: y.reserve[i] === r ? undefined : r } }))}
                              className={`h-8 min-w-8 rounded-full px-2 text-[13px] font-semibold ${x.reserve[i] === r ? 'bg-muscu text-encre' : 'bg-surface-2 text-texte-2'}`}>{r === 3 ? '3+' : r}</button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  {!e.sansCharge && e.materiel.includes('haltère') && !e.materiel.includes('barre') && <p className="mt-1.5 text-xs text-texte-3">Charge par haltère.</p>}
                  <VideoForme autre={<button type="button" onClick={() => setAide(aide === e.id ? undefined : e.id)} className="rounded-lg bg-surface-2 px-3 py-2 text-[13px] font-semibold text-muscu">Comment faire ?</button>} />
                  {aide === e.id && <div className="mt-2 rounded-xl bg-surface-2 px-3 py-2 text-[13px]">
                    <div className="flex justify-center"><Picto type={e.picto} taille={96} /></div>
                    <ol className="mt-2 space-y-1.5">
                      {etapesDe(e, s.genoux).map((t, i, l) => <li key={i} className="flex gap-2 text-texte-2"><b className="text-muscu">{i === l.length - 1 ? '!' : i + 1}</b><span>{t}</span></li>)}
                    </ol>
                    <p className="mt-2 text-xs text-texte-3">Matériel : {e.materiel}. {e.pourquoi}</p>
                  </div>}
                </div>
              )}
            </div>
          )
        })}
      </fieldset>

      {(!s.liste || !!s.extras?.length) && <div className="mt-2 rounded-2xl bg-surface p-3">
        <p className="text-[15px] font-semibold">{s.liste ? 'Pour finir' : 'Prévention'} <span className="text-xs font-normal text-texte-3">· sans suivi de charge</span></p>
        <ul className="mt-1 space-y-0.5 text-[13px] text-texte-2">
          {preventionDe(s).map((x) => <li key={x.nom}>{x.nom}{x.dose ? ` · ${x.dose}` : ''}</li>)}
        </ul>
      </div>}

      {p.date > aujourdhui() ? (
        <p className="mt-4 rounded-xl bg-surface px-3 py-3 text-center text-sm text-texte-2">Séance prévue le {new Date(`${p.date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} : tu pourras la commencer ce jour-là.</p>
      ) : !fin ? (
        <>
        <p className="mt-4 text-center text-[13px] text-texte-2">⌚ Montre lancée en activité <b className="text-texte">Musculation</b> ? Sinon la séance ne compte pas dans ta charge.</p>
        <button type="button" onClick={() => setFin(true)} className="mt-2 min-h-12 w-full rounded-xl bg-muscu text-base font-bold text-encre">Terminer la séance</button>
        </>
      ) : (
        <div className="mt-4 rounded-2xl bg-surface p-3">
          <p className="text-lg font-extrabold">Séance terminée 💪</p>
          <FinMuscu lignes={faiteDe().map((f) => { const e = exos.find((x) => x.id === f.id)!; return { f, exo: e, suite: f.reps.length ? progressionDe(e, f).texte : '' } })} date={p.date} historique={historique} />
          <button type="button" onClick={terminer} className="mt-3 min-h-12 w-full rounded-xl bg-muscu text-base font-bold text-encre">Enregistrer</button>
        </div>
      )}
      {resteRepos !== undefined && !fin && (
        <div className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+12px)] z-20 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-2xl border border-bordure bg-surface px-4 py-3 shadow-lg">
          {resteRepos > 0 ? (
            <span className="text-[15px]">Repos <b className="text-2xl tabular-nums text-muscu">{Math.floor(resteRepos / 60)}:{String(resteRepos % 60).padStart(2, '0')}</b></span>
          ) : <span className="text-[15px] font-bold text-bon">C’est reparti</span>}
          <button type="button" onClick={() => setFinRepos(undefined)} className="text-sm font-semibold text-texte-2">{resteRepos > 0 ? 'Passer' : 'OK'}</button>
          <p className="basis-full text-[13px] text-texte-2">Ensuite : {ensuite}</p>
        </div>
      )}
    </div>
  )
}
