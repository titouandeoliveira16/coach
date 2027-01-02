import { useLiveQuery } from 'dexie-react-hooks'
import { Watch } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { aujourdhui, decalerJour } from '../../../core/dates'
import { db } from '../../../core/db'
import { formatNombre } from '../../../core/format'
import { useReglage } from '../../../core/reglages'
import { enregistrer } from '../../../core/stockage'
import { enregistrerSeance } from '../seances/donnees'
import { estHalteres, chargeAjustee, chargeProposee, echauffementDe, etapesDe, exosDe, FORCE_DEFAUT, jambesLourdes, NOMS_PERIODES, preventionDe, progression, reposEntreSeries, repsDe, repsMaxDe, repsVisees, rpeMuscu, seriesDe, type ExoForce, type ReglagesForce, type SeanceForce } from './force'
import { Disques } from './Disques'
import { Picto } from './Picto'
import { FinMuscu, useHistoriqueMuscu, VideoForme } from './SuiviMuscu'

/**
 * Ce que tu as changé (le reste suit la proposition) : charge de chaque série (5/12/2026 : tu peux changer en route),
 * répétitions, séries cochées et répétitions encore en réserve.
 */
type Saisie = { kg: Record<number, number | undefined>; reps: Record<number, number | undefined>; faites: Record<number, boolean>; reserve: Record<number, number | undefined> }
const VIDE: Saisie = { kg: {}, reps: {}, faites: {}, reserve: {} }
const RESERVES = [0, 1, 2, 3]

/**
 * Séance en cours gardée sur le téléphone (20/12/2026 : fermer l'appli, ou une mise à jour qui s'installe en arrière-plan,
 * remettait toute la séance à zéro) : charges, répétitions, réserves, séries cochées, échauffement et heure de début.
 */
type Approche = { reps?: number; kg?: number; faite?: boolean }[]
type EnCours = { saisies: Record<string, Saisie>; echauffe: boolean; debut?: string; approches?: Record<string, Approche> }
const cleEnCours = (id?: string) => `muscu-en-cours:${id}`
function lireEnCours(id?: string): EnCours | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(cleEnCours(id)) ?? 'null') as EnCours | null
    // Une séance laissée en plan depuis plus de 2 jours ne revient pas
    return v && (!v.debut || Date.now() - Date.parse(v.debut) < 2 * 86_400_000) ? v : undefined
  } catch { return undefined }
}

/** La séance de muscu pas à pas (maquette M2 validée le 13/11/2026) : montre, charges proposées, séries cochées. */
export function PageMuscu() {
  const { id } = useParams()
  const navigate = useNavigate()
  const p = useLiveQuery(() => (id ? db.prevues.get(id) : undefined), [id])
  const [force, modifierForce] = useReglage<ReglagesForce>('force', FORCE_DEFAUT)
  const [saisies, setSaisies] = useState<Record<string, Saisie>>(() => lireEnCours(id)?.saisies ?? {})
  const [ouvert, setOuvert] = useState<string>()
  // Plusieurs exercices dépliés à la fois (29/12/2026, demande de Titouan : voir toute la séance avant de la faire) ;
  // `ouvert` reste l'exercice en cours (cadre violet, « ensuite » après le repos)
  const [deplies, setDeplies] = useState<Set<string>>(new Set())
  const [aide, setAide] = useState<string>()
  // Minuteur de repos (5/12/2026) : part quand une série est cochée
  const [finRepos, setFinRepos] = useState<number>()
  // Exercice dont la série vient d'être cochée : son repos se règle à −30 s / +30 s et reste retenu (27/12/2026)
  const [exoRepos, setExoRepos] = useState<string>()
  // Repos court après une série d'approche (1 min), sans le réglage de l'exercice
  const [reposCourt, setReposCourt] = useState(false)
  const [maintenant, setMaintenant] = useState(() => Date.now())
  useEffect(() => {
    if (!finRepos) return
    const t = setInterval(() => setMaintenant(Date.now()), 500)
    return () => clearInterval(t)
  }, [finRepos])
  // Début de la séance (27/12/2026) : à ta 1re action (une série cochée, un chiffre tapé), pas à l'ouverture de la page
  // (ouverte le matin pour voir, faite le soir : 9 h 24 au lieu de 1 h 04). Échauffement coché en premier : ses 10 min comptent.
  const [debut, setDebut] = useState(() => lireEnCours(id)?.debut)
  // 10 min comptées avant ta 1re action (30/12/2026) : le cardio et les séries d'échauffement, qui ne se cochent pas
  const demarrer = (avantMin = 10) => setDebut((d) => d ?? new Date(Date.now() - avantMin * 60_000).toISOString())
  const [fin, setFin] = useState(false)
  // Ancienne case « Échauffement fait » (retirée le 30/12/2026), gardée dans la séance en cours
  const [echauffe] = useState(() => lireEnCours(id)?.echauffe ?? false)
  // Séries d'échauffement et d'approche tapées (27/12/2026) : nombre de séries, répétitions et charges, à toi
  const [approches, setApproches] = useState<Record<string, Approche>>(() => lireEnCours(id)?.approches ?? {})
  // Chaque saisie est gardée tout de suite ; rien n'est gardé tant que rien n'est commencé
  useEffect(() => {
    if (!id || (!Object.keys(saisies).length && !echauffe && !Object.keys(approches).length)) return
    try { localStorage.setItem(cleEnCours(id), JSON.stringify({ saisies, echauffe, debut, approches } satisfies EnCours)) } catch { /* stockage plein ou privé */ }
  }, [id, saisies, echauffe, debut, approches])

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
  // Séance à venir : tout replié, chaque exercice se déplie d'un toucher (29/12/2026) ; le jour même, le 1er est ouvert
  const apercu = !!p && p.date > aujourdhui()
  useEffect(() => { if (!ouvert && premier && !apercu) setOuvert(premier) }, [ouvert, premier, apercu])

  if (p === undefined) return null
  if (!p || !s) return <div className="pt-sur px-4"><button type="button" onClick={() => navigate(-1)} className="py-2 text-accent">‹ Retour</button><p className="mt-4 text-texte-2">Séance introuvable.</p></div>

  // Où tu en es : le réglage, sinon ta dernière fois dans l'historique (charge retrouvée)
  const etatDe = (e: ExoForce) => {
    if (force.exos[e.id]) return force.exos[e.id]
    const der = historique?.get(e.id)?.filter((f) => f.date < p.date && f.charge).at(-1)
    return der ? { charge: der.charge, repsRef: Math.max(...der.reps) } : undefined
  }
  const cible = (e: ExoForce) => repsVisees(s, e.id, etatDe(e)) + (e.sansCharge ? force.exos[e.id]?.repsEnPlus ?? 0 : 0)
  const reposDe = (eid: string) => force.exos[eid]?.repos ?? reposEntreSeries(s)
  const maj = (eid: string, f: (x: Saisie) => Saisie) => { demarrer(); setSaisies((a) => ({ ...a, [eid]: f(a[eid] ?? VIDE) })) }
  // Échauffement / approche d'un exercice : ce que tu as tapé, sinon ta dernière fois, sinon la proposition
  // Ta dernière fois en part de la charge de travail, recalée sur la charge du jour (arrondie au pas de l'exercice)
  const approcheDe = (e: ExoForce, premierExo: boolean): Approche => {
    if (approches[e.id]) return approches[e.id]
    const ch = chargeSerie(e, 0)
    const der = force.exos[e.id]?.approche
    const pas = estHalteres(e) && e.pas ? e.pas : Math.max(2.5, e.pas || 1)
    if (der?.length && ch) return der.map((x) => ({ reps: x.reps, kg: x.part ? Math.max(pas, Math.round((x.part * ch) / pas) * pas) : undefined }))
    return echauffementDe(e, ch, premierExo)
  }
  const majApproche = (e: ExoForce, premierExo: boolean, f: (a: Approche) => Approche) => { demarrer(); setApproches((a) => ({ ...a, [e.id]: f(a[e.id] ?? approcheDe(e, premierExo)) })) }
  const seriesE = (e: ExoForce) => Array.from({ length: seriesDe(s, e.id) }, (_, i) => i)
  // Charge proposée (au bas de la fourchette : la double progression monte les répétitions à charge égale)
  const charge = (e: ExoForce) => chargeProposee(e, etatDe(e), repsDe(s, e.id), s.facteur)
  // Charge de chaque série (20/12/2026) : celle que tu as tapée, sinon la proposée, ajustée sur tes séries d'avant
  // (répétitions manquées, réserve) ; une charge tapée sert de base aux séries suivantes
  const ajustee = (e: ExoForce, i: number) => {
    const x = saisies[e.id] ?? VIDE
    const series = seriesE(e).map((j) => ({ kg: x.kg[j], reps: x.reps[j], reserve: x.reserve[j], faite: x.faites[j] }))
    return chargeAjustee(e, charge(e), series, i, cible(e), s.legere)
  }
  const chargeSerie = (e: ExoForce, i: number) => saisies[e.id]?.kg[i] ?? ajustee(e, i).kg
  const changerKg = (e: ExoForce, i: number, v: number | undefined) => maj(e.id, (y) => ({ ...y, kg: { ...y.kg, [i]: v } }))
  const fini = (e: ExoForce) => seriesE(e).every((i) => saisies[e.id]?.faites[i])
  const nFaites = exos.filter(fini).length

  const faiteDe = () => exos.map((e) => {
    const x = saisies[e.id] ?? VIDE
    const faites = seriesE(e).filter((i) => x.faites[i])
    const charges = e.sansCharge ? [] : faites.map((i) => chargeSerie(e, i) ?? null)
    const connues = charges.filter((c): c is number => c !== null)
    return {
      id: e.id,
      // Charge retenue : celle de la dernière série (27/12/2026 ; avant, la plus basse : une 1re série à 70 puis 4 à 75
      // faisaient repartir de 70)
      charge: e.sansCharge ? undefined : connues.length ? connues.at(-1) : charge(e),
      ...(new Set(charges).size > 1 ? { charges } : {}),
      reps: faites.map((i) => x.reps[i] ?? cible(e)),
      ...(faites.some((i) => x.reserve[i] !== undefined) ? { reserve: faites.map((i) => x.reserve[i] ?? null) } : {}),
      // Approches cochées (2/1/2027) : gardées pour le tonnage, pas pour la progression
      ...(() => { const a = (approches[e.id] ?? []).filter((y) => y.faite && y.reps && y.kg).map((y) => ({ reps: y.reps!, kg: y.kg! })); return a.length ? { approches: a } : {} })(),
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
    setMaintenant(Date.now()); setExoRepos(e.id); setReposCourt(false); setFinRepos(Date.now() + reposDe(e.id) * 1000)
    // Exercice fini (20/12/2026) : il reste ouvert pour noter la réserve de la dernière série ; « Exercice suivant »
    // ouvre le suivant (avant, il s'ouvrait tout seul et la réserve de la dernière série ne pouvait plus être notée)
  }
  const suivantDe = (e: ExoForce) => {
    const k = exos.findIndex((x) => x.id === e.id)
    return [...exos.slice(k + 1), ...exos.slice(0, k)].find((x) => !fini(x))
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
  const changerRepos = async (sec: number) => {
    if (!exoRepos || !finRepos) return
    const n = Math.min(600, Math.max(30, reposDe(exoRepos) + sec))
    setFinRepos(Math.max(Date.now(), finRepos + (n - reposDe(exoRepos)) * 1000))
    await modifierForce({ exos: { ...force.exos, [exoRepos]: { ...force.exos[exoRepos], repos: n } } })
  }

  const terminer = async () => {
    const faite = faiteDe()
    // Progression : chaque exercice fait avance (ou non) selon ses répétitions
    const etats = { ...force.exos }
    for (const e of exos) {
      const f = faite.find((x) => x.id === e.id)!
      if (!f.reps.length) continue
      // L'échauffement tapé est retenu pour la prochaine fois (il ne compte pas dans la progression)
      const ch = chargeSerie(e, 0)
      const a = ch ? approches[e.id]?.filter((x) => x.reps && x.kg).map((x) => ({ reps: x.reps, part: Math.round((x.kg! / ch) * 100) / 100 })) : undefined
      etats[e.id] = { ...progressionDe(e, f).etat, ...(a ? { approche: a } : force.exos[e.id]?.approche ? { approche: force.exos[e.id]!.approche } : {}), ...(force.exos[e.id]?.repos ? { repos: force.exos[e.id]!.repos } : {}) }
    }
    await modifierForce({ exos: etats })
    await enregistrer(db.prevues, { ...p, statut: 'faite', muscuFaite: faite })
    const dureeSec = Math.max(600, Math.round((Date.now() - Date.parse(debut ?? new Date().toISOString())) / 1000))
    await enregistrerSeance({ id: crypto.randomUUID(), date: aujourdhui(), debut: debut ?? new Date(Date.now() - dureeSec * 1000).toISOString(), sport: 'renfo', titre: p.titre, dureeSec, source: 'manuel', prevueId: p.id, rpe: rpeMuscu(s) })
    try { localStorage.removeItem(cleEnCours(p.id)) } catch { /* rien */ }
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

      {/* Avant de commencer (30/12/2026, demande de Titouan) : un conseil, rien à cocher ; les séries d'échauffement sont
          dans le 1er exercice (relu le 15/11/2026 : plausible, Ribeiro 2021) */}
      <div className="mt-3 rounded-2xl bg-surface p-3">
        <b className="block text-[15px]">Avant de commencer · 5 min</b>
        <span className="block text-[13px] text-texte-2">Vélo ou cardio léger, puis quelques squats au poids du corps et fentes. Tes séries d’échauffement sont dans chaque exercice.</span>
      </div>

      {/* Aperçu (avant le jour J) lisible normalement : seuls les champs sont bloqués (rapport du 3/12/2026) ;
          chaque exercice se déplie d'un toucher, plusieurs à la fois (29/12/2026) */}
      <div className="mt-2 min-w-0 space-y-2">
        {exos.map((e) => {
          const x = saisies[e.id] ?? VIDE
          const ch = charge(e)
          const ouvertE = ouvert === e.id || deplies.has(e.id)
          const derniere = historique?.get(e.id)?.filter((f) => f.date < p.date).at(-1)
          return (
            <div key={e.id} className={`rounded-2xl border-[1.5px] bg-surface p-3 ${ouvert === e.id ? 'border-muscu' : 'border-transparent'}`}>
              <button type="button" onClick={() => {
                const autres = new Set(deplies)
                if (ouvertE) { autres.delete(e.id); if (ouvert === e.id) setOuvert('aucun') }
                else { if (ouvert && ouvert !== 'aucun') autres.add(ouvert); autres.delete(e.id); setOuvert(e.id) }
                setDeplies(autres)
              }} className="flex w-full items-center gap-3 text-left">
                <Picto type={e.picto} taille={ouvertE ? 48 : 38} />
                <span className="min-w-0 flex-1">
                  <b className="block text-[15px]">{fini(e) ? '✓ ' : ''}{e.nom}</b>
                  <span className={`block text-xs ${fini(e) ? 'text-bon' : 'text-texte-2'}`}>
                    {seriesDe(s, e.id)} × {cible(e)}{e.secondes ? ' s' : ''}{repsMaxDe(s, e.id) && !e.sansCharge ? <span className="text-texte-3"> ({repsDe(s, e.id)}-{repsMaxDe(s, e.id)})</span> : ''}{e.unilateral ? ' par jambe' : ''}
                    {e.secondes ? ' · tenu' : e.sansCharge ? ' · poids du corps' : ch ? <> à <b className="text-muscu">{formatNombre(ch, 1)} kg</b></> : ' · 1re fois'}
                    {/* La dernière fois, à côté (20/12/2026) : un repère, pas un défi (carnet CPA : on ne progresse pas d'une séance à l'autre) */}
                    {!e.sansCharge && derniere?.charge !== undefined && <span className="text-texte-3"> · la dernière fois {formatNombre(derniere.charge, 1)} kg</span>}
                  </span>
                </span>
                <span className="text-texte-3">{ouvertE ? '▴' : '›'}</span>
              </button>
              {ouvertE && (
                <fieldset disabled={p.date > aujourdhui()} className="mt-2 min-w-0">
                  {derniere && <p className="text-[13px] text-texte-2">La dernière fois : {!e.sansCharge && derniere.charge !== undefined ? `${formatNombre(derniere.charge, 1)} kg · ` : ''}{derniere.reps.join('-')}{e.secondes ? ' s' : ''}{derniere.reserve?.at(-1) != null ? ` · réserve ${derniere.reserve.at(-1) === 3 ? '3+' : derniere.reserve.at(-1)}` : ''}</p>}
                  {!e.sansCharge && (approches[e.id] || force.exos[e.id]?.approche || !!echauffementDe(e, chargeSerie(e, 0), e.id === exos[0]?.id).length) && (
                    <div className="mt-1.5">
                      <p className="text-[13px] text-texte-2">Échauffement : séries d'approche{e.unilateral ? ' (par jambe)' : ''}, repos court entre elles</p>
                      <LignesApproche lignes={approcheDe(e, e.id === exos[0]?.id)} changer={(f) => majApproche(e, e.id === exos[0]?.id, f)}
                        apresCoche={() => { setMaintenant(Date.now()); setExoRepos(e.id); setReposCourt(true); setFinRepos(Date.now() + 60_000) }} />
                    </div>
                  )}
                  {!e.sansCharge && !ch && <p className="mt-1 text-xs text-texte-3">1re fois : trouve la charge que tu peux soulever {cible(e)} fois en gardant {s.liste && s.legere && /3-4/.test(s.consigne ?? '') ? '3 ou 4' : '2'} répétitions en réserve.</p>}
                  {/* Disques de chaque côté pour la prochaine série, approches comprises (2/1/2027, demande de Titouan) */}
                  {/* Pas aux mollets : l'haltère se tient en main, rien à charger (2/1/2027) */}
                  {!e.sansCharge && (e.materiel.includes('barre') || (estHalteres(e) && !e.id.startsWith('mollets'))) && (() => {
                    const ap = approcheDe(e, e.id === exos[0]?.id)
                    const ia = ap.findIndex((y) => !y.faite && y.kg)
                    const is = seriesE(e).find((j) => !x.faites[j])
                    const [titre, kg] = ia >= 0 ? [`Approche ${ia + 1}`, ap[ia].kg] : is !== undefined ? [`Série ${is + 1}`, chargeSerie(e, is)] : [undefined, undefined]
                    const h = !e.materiel.includes('barre')
                    return titre && kg ? <Disques total={kg} barre={h ? force.poigneeKg ?? 2 : force.barreKg ?? 20} titre={titre} haltere={h} possedes={force.disquesHalteres} /> : null
                  })()}
                  {seriesE(e).map((i) => (
                    <div key={i}>
                      {/* Charge ajustée sur la série d'avant (20/12/2026) : dit pourquoi, la charge reste modifiable */}
                      {!x.faites[i] && seriesE(e).find((j) => !x.faites[j]) === i && !e.sansCharge && ajustee(e, i).raison && <p className="mt-2 pl-[3.25rem] text-xs font-semibold text-muscu">{ajustee(e, i).raison}</p>}
                      <div className="mt-2 flex items-center gap-1.5">
                        <span className="w-[4.6rem] shrink-0 text-[13px] text-texte-2">Série {i + 1}</span>
                        <input type="number" inputMode="numeric" aria-label={`Répétitions série ${i + 1}`} value={x.reps[i] ?? ''} placeholder={String(cible(e))} onChange={(ev) => maj(e.id, (y) => ({ ...y, reps: { ...y.reps, [i]: ev.target.value ? Number(ev.target.value) : undefined } }))}
                          className="h-10 w-12 rounded-lg border border-bordure bg-surface-2 px-2 text-right text-base" />
                        <span className="text-[13px] text-texte-3">{e.secondes ? 's' : 'répétitions'}</span>
                        {!e.sansCharge && <>
                          <input type="number" inputMode="decimal" aria-label={`Charge série ${i + 1}`} value={x.kg[i] ?? ''} placeholder={chargeSerie(e, i) !== undefined ? String(chargeSerie(e, i)).replace('.', ',') : '?'} onChange={(ev) => changerKg(e, i, ev.target.value ? Number(ev.target.value.replace(',', '.')) : undefined)}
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
                  {/* Exercice fini : la réserve de la dernière série se note, puis on passe au suivant (20/12/2026) */}
                  {fini(e) && (
                    <button type="button" onClick={() => {
                      const autres = new Set(deplies); autres.delete(e.id); autres.delete(suivantDe(e)?.id ?? '')
                      setDeplies(autres); setOuvert(suivantDe(e)?.id ?? 'aucun')
                    }} className="mt-3 min-h-11 w-full rounded-xl bg-surface-2 text-[15px] font-semibold text-muscu">
                      {suivantDe(e) ? `Exercice suivant : ${suivantDe(e)!.nom} ›` : 'Tous les exercices sont faits ✓'}
                    </button>
                  )}
                  {!e.sansCharge && e.materiel.includes('haltère') && !e.materiel.includes('barre') && <p className="mt-1.5 text-xs text-texte-3">Charge par haltère.</p>}
                  <VideoForme autre={<button type="button" onClick={() => setAide(aide === e.id ? undefined : e.id)} className="rounded-lg bg-surface-2 px-3 py-2 text-[13px] font-semibold text-muscu">Comment faire ?</button>} />
                  {aide === e.id && <div className="mt-2 rounded-xl bg-surface-2 px-3 py-2 text-[13px]">
                    <div className="flex justify-center"><Picto type={e.picto} taille={96} /></div>
                    <ol className="mt-2 space-y-1.5">
                      {etapesDe(e, s.genoux).map((t, i, l) => <li key={i} className="flex gap-2 text-texte-2"><b className="text-muscu">{i === l.length - 1 ? '!' : i + 1}</b><span>{t}</span></li>)}
                    </ol>
                    <p className="mt-2 text-xs text-texte-3">Matériel : {e.materiel}. {e.pourquoi}</p>
                  </div>}
                </fieldset>
              )}
            </div>
          )
        })}
      </div>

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
        <p className="mt-4 text-center text-[13px] text-texte-2"><Watch className="mr-1 inline h-4 w-4 align-[-3px]" strokeWidth={1.8} aria-hidden />Montre lancée en activité <b className="text-texte">Musculation</b> ? Sinon la séance ne compte pas dans ta charge.</p>
        <button type="button" onClick={() => setFin(true)} className="mt-2 min-h-12 w-full rounded-xl bg-muscu text-base font-bold text-encre">Terminer la séance</button>
        </>
      ) : (
        <div className="mt-4 rounded-2xl bg-surface p-3">
          <p className="text-lg font-extrabold">Séance terminée</p>
          <FinMuscu lignes={faiteDe().map((f) => { const e = exos.find((x) => x.id === f.id)!; return { f, exo: e, suite: f.reps.length ? progressionDe(e, f).texte : '' } })} date={p.date} historique={historique} />
          <button type="button" onClick={terminer} className="mt-3 min-h-12 w-full rounded-xl bg-muscu text-base font-bold text-encre">Enregistrer</button>
        </div>
      )}
      {resteRepos !== undefined && !fin && (
        <div className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+12px)] z-20 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-2xl border border-bordure bg-surface px-4 py-3 shadow-lg">
          {resteRepos > 0 ? (
            <span className="text-[15px]">Repos <b className="text-2xl tabular-nums text-muscu">{Math.floor(resteRepos / 60)}:{String(resteRepos % 60).padStart(2, '0')}</b></span>
          ) : <span className="text-[15px] font-bold text-bon">C’est reparti</span>}
          <span className="flex items-center gap-1.5">
            {resteRepos > 0 && exoRepos && !reposCourt && <>
              <button type="button" onClick={() => changerRepos(-30)} aria-label="30 secondes de repos en moins" className="h-9 rounded-lg bg-surface-2 px-2.5 text-sm font-semibold">−30 s</button>
              <button type="button" onClick={() => changerRepos(30)} aria-label="30 secondes de repos en plus" className="h-9 rounded-lg bg-surface-2 px-2.5 text-sm font-semibold">+30 s</button>
            </>}
            <button type="button" onClick={() => setFinRepos(undefined)} className="h-9 px-1.5 text-sm font-semibold text-texte-2">{resteRepos > 0 ? 'Passer' : 'OK'}</button>
          </span>
          {resteRepos > 0 && exoRepos && !reposCourt && <p className="basis-full text-xs text-texte-3">Repos {exos.find((x) => x.id === exoRepos)?.nom.toLowerCase() ?? ''} : {Math.floor(reposDe(exoRepos) / 60)}:{String(reposDe(exoRepos) % 60).padStart(2, '0')}, retenu pour la prochaine fois</p>}
          <p className="basis-full text-[13px] text-texte-2">Ensuite : {ensuite}</p>
        </div>
      )}
    </div>
  )
}

/**
 * Séries d'échauffement ou d'approche (27/12/2026, demande de Titouan) : répétitions et charge à taper, une série de plus
 * ou de moins. Elles ne comptent pas dans la progression ; l'appli les repropose la fois suivante.
 */
function LignesApproche({ lignes, changer, apresCoche }: { lignes: Approche; changer: (f: (a: Approche) => Approche) => void; apresCoche: () => void }) {
  const champ = 'h-9 rounded-lg border border-bordure bg-surface-2 px-2 text-right text-base'
  const nombre = (v: string) => (v ? Number(v.replace(',', '.')) : undefined)
  return (
    <div className="mt-1">
      {lignes.map((x, i) => (
        <div key={i} className="mt-1.5 flex items-center gap-1.5">
          <span className="w-[4.6rem] shrink-0 text-[13px] text-texte-3">Approche {i + 1}</span>
          <input type="number" inputMode="numeric" aria-label={`Répétitions échauffement ${i + 1}`} value={x.reps ?? ''} onChange={(ev) => changer((a) => a.map((y, j) => (j === i ? { ...y, reps: nombre(ev.target.value) } : y)))} className={`${champ} w-[3.25rem]`} />
          <span className="text-[13px] text-texte-3">répétitions</span>
          <input type="number" inputMode="decimal" aria-label={`Charge échauffement ${i + 1}`} value={x.kg ?? ''} onChange={(ev) => changer((a) => a.map((y, j) => (j === i ? { ...y, kg: nombre(ev.target.value) } : y)))} className={`${champ} ml-1 w-16`} />
          <span className="text-[13px] text-texte-3">kg</span>
          <button type="button" aria-label={`Approche ${i + 1} faite`} onClick={() => { changer((a) => a.map((y, j) => (j === i ? { ...y, faite: !y.faite } : y))); if (!x.faite) apresCoche() }}
            className={`ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base font-extrabold ${x.faite ? 'bg-bon text-encre' : 'border-[1.5px] border-bordure text-texte-3'}`}>✓</button>
        </div>
      ))}
      <div className="mt-1.5 flex gap-2">
        <button type="button" onClick={() => changer((a) => [...a, { reps: a.at(-1)?.reps, kg: a.at(-1)?.kg }])} className="h-9 rounded-lg bg-surface-2 px-3 text-[13px] font-semibold text-muscu">+ une approche</button>
        {lignes.length > 0 && <button type="button" onClick={() => changer((a) => a.slice(0, -1))} className="h-9 rounded-lg bg-surface-2 px-3 text-[13px] font-semibold text-texte-2">− une approche</button>}
      </div>
    </div>
  )
}
