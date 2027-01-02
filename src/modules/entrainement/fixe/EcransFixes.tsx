import { retablirPrevue } from '../plan/donnees'
import { Flag } from 'lucide-react'
import { chargerContexte, kjDe } from '../seances/donnees'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db } from '../../../core/db'
import { aujourdhui, decalerJour } from '../../../core/dates'
import { duree, formatNombre } from '../../../core/format'
import { Aide } from '../../../core/ui/Aide'
import { Carte } from '../../../core/ui/Carte'
import { GraphiqueBarres } from '../../../core/ui/graphiques'
import { AIDES } from '../aides'
import { useReglagesEntrainement } from '../reglagesEntrainement'
import { CLE_SAISON_FIXE, etapesDe, normaliserSaison, type JourFixe, type SaisonFixe, type SemaineFixe } from './saisonFixe'
import { DetailSeance } from './DetailSeance'
import { deplier } from '../../../metrics/programme'
import { COULEUR_A_FOND, couleurW } from '../../../core/zones'
import type { SeancePrevue } from '../types'
import { EnvoiSemaine } from '../plan/EnvoiSemaine'

const BLOCS_FIXES: Record<string, string> = {
  base: '1er seuil (SV1)', tire: '2e seuil tiré (SV2)', pousse: '2e seuil poussé (SV2)', vo2: 'VO2max', spe: 'Spécifique course', spe2: 'Spécifique course',
  aff: 'Affûtage', recup: 'Récupération', test: 'Test CP', xco: 'XCO',
}
const TYPES: Record<string, string> = { allegee: 'Allégée', affutage: 'Affûtage', course: 'Course', recuperation: 'Récupération' }
const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const lundiDe = (d: string) => decalerJour(d, -((new Date(`${d}T12:00:00`).getDay() + 6) % 7))
/** « 2 × 8 × 10″ » ne se coupe pas au milieu (audit visuel du 22/12/2026) */
const insecable = (t: string) => t.replace(/(\d) × (?=\d)/g, '$1\u00a0×\u00a0')
/** Date d'axe de graphique, en chiffres (« 28/12 ») : les mois en entier se chevauchaient (2/1/2027) */
const axe = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`
const court = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })

/** Saison fixe du compte (undefined : lecture en cours ; null : pas de saison fixe). */
export function useSaisonFixe() {
  return useLiveQuery(async () => {
    const v = (await db.reglages.get(CLE_SAISON_FIXE))?.valeur as SaisonFixe | undefined
    return v?.semaines?.length ? normaliserSaison(v) : null
  })
}

/** Jour d'origine d'une séance de la saison (« auto-2026-12-09-velo » → 2026-12-09), même déplacée. */
const origineDe = (p: SeancePrevue) => /^auto-(\d{4}-\d{2}-\d{2})-/.exec(p.id)?.[1]

/** Jour de la saison écrit pour une date. */
function jourFixeDe(saison: SaisonFixe, date: string): JourFixe | undefined {
  const w = saison.semaines.find((x) => x.lundi === lundiDe(date))
  return w?.jours[(new Date(`${date}T12:00:00`).getDay() + 6) % 7]
}

/** Mini-profil d'une séance (une ligne de la semaine) : même dessin que le profil, en petit. */
function MiniProfil({ j, cpRef, cpW, zones }: { j: JourFixe; cpRef: number; cpW: number; zones?: { wMax?: number }[] }) {
  const blocs = deplier(etapesDe(j, cpRef, cpW)).filter((e) => e.dureeSec > 0)
  const total = blocs.reduce((t, e) => t + e.dureeSec, 0)
  if (!total) return null
  const wMax = Math.max(...blocs.map((e) => e.w ?? 0), cpW * 1.3)
  // Abscisse de chaque bloc = somme des durées d'avant (calculée d'avance, sans variable modifiée pendant l'affichage)
  const xs = blocs.map((_, i) => (blocs.slice(0, i).reduce((t, e) => t + e.dureeSec, 0) / total) * 1000)
  return (
    <svg viewBox="0 0 1000 24" preserveAspectRatio="none" className="mt-1.5 block h-6 w-full rounded bg-surface-2" aria-hidden>
      {blocs.map((e, i) => {
        const w = (e.dureeSec / total) * 1000, h = e.w ? Math.max(0.15, e.w / wMax) * 22 : 22
        return <rect key={i} x={xs[i]} y={24 - h} width={Math.max(w - 2, 2)} height={h} rx="2" fill={e.w ? couleurW(e.w, cpW, zones) : COULEUR_A_FOND} />
      })}
    </svg>
  )
}

/** Semaine (maquette A validée le 3/12/2026) : une ligne par jour, son petit profil, le repos sur une ligne, le total en bas. */
export function SemaineFixe({ saison }: { saison: SaisonFixe }) {
  const [r] = useReglagesEntrainement()
  const cpW = r.cpW && r.cpW >= 50 ? r.cpW : saison.cpRef
  const k = cpW / saison.cpRef
  const [lundi, setLundi] = useState(() => lundiDe(aujourdhui()))
  useEffect(() => {
    const aller = (e: Event) => setLundi((e as CustomEvent<string>).detail)
    window.addEventListener(EVT_SEMAINE, aller)
    return () => window.removeEventListener(EVT_SEMAINE, aller)
  }, [])
  const i = saison.semaines.findIndex((s) => s.lundi === lundi)
  const s: SemaineFixe | undefined = saison.semaines[i]
  const prevues = useLiveQuery(() => db.prevues.where('date').between(lundi, decalerJour(lundi, 6), true, true).toArray(), [lundi])
  const faites = useLiveQuery(async () => {
    const c = await chargerContexte()
    // Sortie sans capteur de puissance : kJ estimés avec la FC (audit du 16/12/2026)
    return (await db.seances.where('date').between(lundi, decalerJour(lundi, 6), true, true).toArray()).filter((x) => x.sport === 'velo').map((x) => ({ ...x, kj: kjDe(x, c) }))
  }, [lundi])
  // Touche une séance : sa fiche (déroulé, envoi, changer de jour) monte du bas
  const [choisie, setChoisie] = useState<SeancePrevue | null>(null)
  const [message, setMessage] = useState<string[]>()
  const premier = saison.semaines[0].lundi
  const dernier = saison.semaines[saison.semaines.length - 1].lundi
  const auj = aujourdhui()
  const minFaites = Math.round((faites ?? []).reduce((t, x) => t + x.dureeSec, 0) / 60)
  const kjFaits = Math.round((faites ?? []).reduce((t, x) => t + (x.kj ?? 0), 0))
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <button type="button" aria-label="Semaine précédente" disabled={lundi <= premier} onClick={() => setLundi(decalerJour(lundi, -7))} className="flex min-h-11 min-w-11 items-center justify-center text-texte-2 disabled:opacity-30"><ChevronLeft size={22} /></button>
        <div className="text-center">
          <p className="font-semibold">{s ? `S${i + 1} · ${nomBloc(saison, i)}` : 'Hors saison'}{s && TYPES[s.type] && !nomBloc(saison, i).toLowerCase().includes(TYPES[s.type].slice(0, 4).toLowerCase()) && <span className="ml-1.5 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-texte-2">{TYPES[s.type]}</span>}</p>
          <p className="text-xs text-texte-3">{court(lundi)} – {court(decalerJour(lundi, 6))}{s?.min ? ` · ${duree(s.min)}` : ''}</p>
        </div>
        <button type="button" aria-label="Semaine suivante" disabled={lundi >= dernier} onClick={() => setLundi(decalerJour(lundi, 7))} className="flex min-h-11 min-w-11 items-center justify-center text-texte-2 disabled:opacity-30"><ChevronRight size={22} /></button>
      </div>
      {/* Bilan de la semaine en haut, avec sa jauge (rapport designer du 3/12/2026 ; avant : une petite ligne en bas) */}
      {s && (
        <div className="rounded-xl bg-surface px-3 py-2.5">
          <div className="flex items-baseline justify-between gap-2 whitespace-nowrap text-[13px] text-texte-2">
            <span><b className="text-texte">{duree(minFaites)}</b> / {duree(s.min ?? 0)}</span>
            <span><b className="text-texte">{formatNombre(kjFaits)}</b>{s.kj ? ` / ${formatNombre(Math.round(s.kj * k))}` : ''} kJ</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, s.kj ? (kjFaits / (s.kj * k)) * 100 : 0)}%` }} /></div>
        </div>
      )}
      {s && <EnvoiSemaine lundi={lundi} />}
      {message && <Carte><p className="text-sm">{message.join(' ')}</p><button type="button" onClick={() => setMessage(undefined)} className="mt-1 min-h-9 text-xs text-texte-3">OK</button></Carte>}
      {s?.note && (
        <details className="rounded-xl bg-surface px-3 py-2 text-sm">
          <summary className="cursor-pointer text-[13px] text-texte-2">Note de la semaine</summary>
          <p className="mt-1 text-texte-2">{s.note}</p>
        </details>
      )}
      {s ? s.jours.map((j, n) => {
        const date = decalerJour(lundi, n)
        const estAuj = date === auj
        // Jour en entier sur une ligne, sa date dessous (2/1/2027 : « Mercredi 30 » se coupait n'importe où)
        const nomJ = <><span className="block">{JOURS[n]}</span><b className="block text-[13px] text-texte-2">{Number(date.slice(8))}</b></>
        // Ce jour-là : les séances réellement prévues à cette date (déplacées ici comprises), pas seulement celles
        // écrites dans la saison (7/12/2026 : une séance déplacée vers un jour de repos disparaissait de la semaine)
        const ici = (prevues ?? []).filter((p) => p.date === date && p.statut !== 'abandonnee' && p.statut !== 'reportee')
        const velos = ici.filter((p) => p.sport !== 'renfo')
        const renfos = ici.filter((p) => p.sport === 'renfo')
        // Jour « fait » écrit dans la saison (avant l'appli) : pas de séance prévue derrière
        if (j.t === 'fait' && !ici.length) return (
          <div key={date} className="flex items-center gap-2.5 rounded-xl bg-surface px-3 py-2">
            <span className="w-16 shrink-0 text-xs leading-tight text-texte-3">{nomJ}</span>
            <span className="min-w-0 flex-1 line-clamp-2 text-sm leading-snug font-semibold">{insecable(j.titre.replace(/ \(fait\)$/, ''))}</span>
            <span className="shrink-0 text-xs font-semibold text-bon">faite ✓</span>
          </div>
        )
        if (!ici.length) {
          // Séance de la saison partie un autre jour (ou annulée) : le jour devient du repos
          const partie = j.t !== 'repos' ? (prevues ?? []).find((p) => origineDe(p) === date && p.date !== date) : undefined
          const annulees = j.t !== 'repos' && !partie ? (prevues ?? []).filter((p) => p.date === date && p.statut === 'abandonnee') : []
          const annulee = annulees.length > 0
          return (
            <div key={date} className={`flex items-center gap-2.5 rounded-xl px-3 py-1.5 ${estAuj ? 'bg-accent/10' : ''}`}>
              <span className="w-16 shrink-0 text-xs leading-tight text-texte-3">{nomJ}</span>
              <span className="text-sm text-texte-3">
                {/* Séance de la saison passée sans trace (audit du 13/12/2026) : son titre « pas faite », pas un faux repos */}
                {j.t === 'repos' ? j.titre : !partie && !annulee && date < auj ? <>{j.titre} · pas faite</> : 'Repos'}
                {partie && <> · séance déplacée au {JOURS[(new Date(`${partie.date}T12:00:00`).getDay() + 6) % 7].toLowerCase()} {Number(partie.date.slice(8))}</>}
                {annulee && ' · séance annulée'}
              </span>
              {/* Annuler l'annulation (25/12/2026) : aujourd'hui ou plus tard */}
              {annulee && date >= auj && (
                <button type="button" className="ml-auto min-h-9 shrink-0 rounded-lg border border-bordure px-3 text-xs font-semibold text-accent" onClick={() => Promise.all(annulees.map(retablirPrevue))}>Rétablir</button>
              )}
            </div>
          )
        }
        const lignes = velos.length ? velos : renfos.slice(0, 1)
        // Muscu après la Z2 : sa ligne juste en dessous (exercices et charges)
        const sousMuscu = velos.length ? renfos : renfos.slice(1)
        return (
          <div key={date} className="space-y-1">
          {lignes.map((p) => {
            const jf = jourFixeDe(saison, origineDe(p) ?? '')
            const faite = p.statut === 'faite'
            return (
              <button key={p.id} type="button" onClick={() => setChoisie(p)}
                className={`presse flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left ${estAuj ? 'bg-accent/15' : 'bg-surface'}`}>
                <span className="w-16 shrink-0 text-xs leading-tight text-texte-3">{nomJ}</span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 block text-sm leading-snug font-semibold">{insecable(p.titre.replace(/ \(fait\)$/, '').replace(sousMuscu.length ? / \+ muscu\b.*$/i : /$^/, ''))}</span>
                  {jf && jf.seg.length > 0 && jf.t !== 'muscu' && jf.t !== 'fait' && p.sport === 'velo' && <MiniProfil j={jf} cpRef={saison.cpRef} cpW={cpW} zones={r.zonesVelo} />}
                </span>
                <span className="shrink-0 text-xs">{faite ? <span className="font-semibold text-bon">faite ✓</span> : p.statut === 'non-faite' ? <span className="text-texte-3">non faite</span> : <span className="text-texte-2">{duree(p.dureeMin)}</span>}</span>
              </button>
            )
          })}
          {sousMuscu.map((m) => (
            <button key={m.id} type="button" onClick={() => setChoisie(m)} className="presse ml-[3.75rem] flex w-[calc(100%-3.75rem)] items-center justify-between rounded-xl bg-surface px-3 py-1.5 text-left text-[13px]">
              <span className="text-muscu">+ {m.titre.replace(/ \(après la Z2\)$/, '')}</span>
              {m.statut === 'faite' ? <span className="text-xs font-semibold text-bon">faite ✓</span> : m.statut === 'non-faite' ? <span className="text-xs text-texte-3">non faite</span> : <span className="text-xs text-texte-2">{/après la Z2/.test(m.titre) ? 'après la Z2' : duree(m.dureeMin)}</span>}
            </button>
          ))}
          </div>
        )
      }) : <Carte><p className="text-sm text-texte-2">Pas de semaine écrite ici : la suite de ta saison sera ajoutée plus tard.</p></Carte>}
      {choisie && prevues && (
        <DetailSeance p={choisie} jours={Array.from({ length: 7 }, (_, n) => decalerJour(lundi, n))} prevues={prevues} onFermer={() => setChoisie(null)} onMessage={setMessage} />
      )}
    </div>
  )
}

/** Nom d'un bloc : spécifique et affûtage prennent le nom de la course qui les suit (« Spécifique Flèche », « Affûtage 3 Ballons »). */
/** « COURSE A · FLÈCHE BISONTINE » → « Flèche Bisontine » */
/** Sigles gardés en capitales (« Course FFC », pas « Course Ffc ») */
const SIGLES = new Set(['FFC', 'UCI', 'XCO', 'VTT', 'UFOLEP', 'FSGT'])
// Audit du 16/12/2026 : seuls les mots tout en capitales sont remis en minuscules (« Saint-Étienne », « McKinley » gardés),
// avec une capitale après un trait d'union
const nomCourse = (titre: string) => titre.replace(/^COURSE( A)? · /i, '').split(' ').map((m) => SIGLES.has(m.toUpperCase()) ? m.toUpperCase()
  : m.length > 1 && m === m.toUpperCase() ? m.toLowerCase().replace(/(^|-)(\p{L})/gu, (_, a: string, l: string) => a + l.toUpperCase()) : m).join(' ')

function nomBloc(saison: SaisonFixe, i: number) {
  const s = saison.semaines[i]
  const base = (BLOCS_FIXES[s.bloc] ?? s.bloc).replace(' course', '')
  if (!['spe', 'spe2', 'aff'].includes(s.bloc)) return base
  for (const w of saison.semaines.slice(i)) {
    const c = w.jours.find((j) => j.t === 'course')
    if (!c) continue
    const mots = nomCourse(c.titre).split(' ')
    return `${base} ${/^\d/.test(mots[0]) ? mots.slice(0, 2).join(' ') : mots[0]}`
  }
  return base
}

// Couleurs alignées sur les zones (audit du 16/12/2026) : l'endurance en bleu Z2, l'intensité en orange
const CATS = [['int', 'Intensité', 'var(--color-z5)'], ['z2', 'Endurance Z2', 'var(--color-z2)'], ['long', 'Sortie longue', 'var(--color-z4)'], ['course', 'Course', 'var(--color-sommeil)']] as const

/** Couleurs des blocs (frise) : validées pour le daltonisme (palette de la page saison, 2/12/2026). */
const COULEURS_BLOCS: Record<string, string> = { base: 'var(--color-z2)', tire: '#f47230', pousse: '#00b894', vo2: '#f2a600', spe: '#ee7fac', spe2: '#ee7fac', aff: '#6a4ce2', recup: 'var(--color-z1)', test: 'var(--color-z1)', xco: '#00a8a8' }
const COURT_BLOCS: Record<string, string> = { base: '1er seuil', tire: 'Tiré', pousse: 'Poussé', vo2: 'VO2', spe: 'Spécifique', spe2: 'Spécifique', aff: 'Affûtage', recup: '', test: 'Test', xco: 'XCO' }
/** Ouvre la Semaine sur un lundi donné (depuis la Saison) */
const EVT_SEMAINE = 'cycle-aller-semaine'

/** Saison : prochaine course et blocs jusqu'à elle (C4·2, 4/12/2026), histogramme, détail de la semaine touchée. */
export function SaisonFixeEcran({ saison }: { saison: SaisonFixe }) {
  const [r] = useReglagesEntrainement()
  const navigate = useNavigate()
  const k = (r.cpW && r.cpW >= 50 ? r.cpW : saison.cpRef) / saison.cpRef
  const S = saison.semaines
  const actuelle = S.findIndex((s) => s.lundi === lundiDe(aujourdhui()))
  const [choisie, setChoisie] = useState(() => Math.max(0, actuelle))
  const W = 330, H = 230, g = 26, b = 18, h = 14, larg = (W - g) / S.length
  const max = Math.ceil((Math.max(...S.map((s) => s.kj ?? 0)) * k) / 1000) * 1000 || 1000
  const y = (v: number) => H - b - (v / max) * (H - b - h)
  const blocs: { bloc: string; de: number; a: number }[] = []
  S.forEach((s, i) => { const d = blocs[blocs.length - 1]; if (d && d.bloc === s.bloc) d.a = i; else blocs.push({ bloc: s.bloc, de: i, a: i }) })
  const courses = S.flatMap((s, i) => s.jours.filter((j) => j.t === 'course').map((j) => ({ i, nom: nomBloc(saison, i).replace(/^(Affûtage|Spécifique) /, ''), date: s.lundi, titre: j.titre })))
  const sel = S[choisie]
  const blocSel = blocs.find((x) => choisie >= x.de && choisie <= x.a)
  // En tête (C4·2 validée le 4/12/2026) : la prochaine course, le compte à rebours, la barre des blocs jusqu'à elle
  const auj = aujourdhui()
  const avecJour = courses.map((c) => ({ ...c, nom: nomCourse(c.titre), jour: decalerJour(S[c.i].lundi, S[c.i].jours.findIndex((j) => j.t === 'course')) }))
  const iProchaine = avecJour.findIndex((c) => c.jour >= auj)
  const prochaine = avecJour[iProchaine]
  const suivante = iProchaine >= 0 ? avecJour[iProchaine + 1] : undefined
  const dans = prochaine ? Math.round((Date.parse(`${prochaine.jour}T12:00:00`) - Date.parse(`${auj}T12:00:00`)) / 86_400_000) : 0
  const fin = prochaine?.i ?? S.length - 1
  const segments = blocs.filter((x) => x.de <= fin).map((x) => ({ ...x, a: Math.min(x.a, fin) }))
  const enCours = blocs.find((x) => actuelle >= x.de && actuelle <= x.a)
  const longue = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })
  const ouvrirSemaine = () => { window.dispatchEvent(new CustomEvent(EVT_SEMAINE, { detail: sel.lundi })); navigate('/entrainement/semaine') }
  return (
    <div className="space-y-2.5">
      <Carte>
        <div className="flex items-center justify-between">
          <p className="text-[15px] font-semibold text-texte-2">Ta saison</p>
          <Aide titre="Saison fixe" texte={AIDES.saisonFixe} />
        </div>
        {prochaine && (
          <div className="mt-1.5 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13px] text-texte-3">Prochaine course</p>
              <p className="line-clamp-2 text-[17px] leading-snug font-bold"><Flag className="mr-1 inline h-4 w-4 align-[-2px]" strokeWidth={2.2} aria-hidden />{prochaine.nom}</p>
            </div>
            <div className="shrink-0 text-right">
              <b className="block text-[26px] leading-tight font-extrabold tabular-nums">{dans === 0 ? 'Aujourd’hui' : dans < 21 ? `${dans} j` : `${Math.round(dans / 7)} semaines`}</b>
              <span className="text-[13px] text-texte-3">{longue(prochaine.jour)}</span>
            </div>
          </div>
        )}
        <div className="mt-3 flex h-10 gap-0.5">
          {segments.map((x, n) => {
            const nb = x.a - x.de + 1
            const dedans = actuelle >= x.de && actuelle <= x.a
            return (
              <button key={n} type="button" onClick={() => setChoisie(x.de)} aria-label={`${nomBloc(saison, x.de)}, ${nb} semaines`}
                className="relative grid min-w-0 place-items-center overflow-hidden rounded-[7px] text-xs font-extrabold whitespace-nowrap"
                style={{ color: x.bloc === 'aff' ? '#fff' : '#000', flex: nb, background: COULEURS_BLOCS[x.bloc] ?? 'var(--color-z1)', opacity: actuelle >= 0 && x.a < actuelle ? 0.4 : 1 }}>
                {/* Le nom seulement s'il a la place (rapport du 3/12/2026 : « SpéAff » collés) */}
                {(nb / (fin + 1)) * 320 >= (COURT_BLOCS[x.bloc] ?? '').length * 6.5 + 6 ? COURT_BLOCS[x.bloc] ?? '' : ''}
                {dedans && <span className="absolute bottom-0 h-3 w-[3px] -translate-x-1/2 rounded-t-sm bg-white" style={{ left: `${((actuelle - x.de + 0.5) / nb) * 100}%` }} />}
              </button>
            )
          })}
        </div>
        {enCours && (
          <p className="mt-2.5 flex items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 truncate">En cours : <b style={{ color: COULEURS_BLOCS[enCours.bloc] ?? 'var(--color-z1)' }}>{nomBloc(saison, actuelle)}</b></span>
            <span className="shrink-0 text-[13px] text-texte-3">semaine {actuelle - enCours.de + 1} sur {enCours.a - enCours.de + 1}</span>
          </p>
        )}
        {suivante && <p className="mt-2.5 border-t border-bordure pt-2 text-[13px] text-texte-3">Puis : <Flag className="inline h-3.5 w-3.5 align-[-2px]" strokeWidth={2} aria-hidden /> {suivante.nom} le {longue(suivante.jour)}</p>}
      </Carte>
      <Carte>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[13px] text-texte-2">
          {CATS.map(([, l, c]) => <span key={l} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />{l}</span>)}
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 block h-auto w-full" role="img" aria-label="kJ par semaine">
          {Array.from({ length: max / 1000 + 1 }, (_, n) => n * 1000).map((v) => (
            <g key={v}><line x1={g} x2={W} y1={y(v)} y2={y(v)} stroke="var(--color-bordure)" /><text x={g - 4} y={y(v) + 3} textAnchor="end" fontSize="11" fill="var(--color-texte-3)">{v ? `${v / 1000}k` : '0'}</text></g>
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
                  return <rect key={c} x={x} y={y1} width={w} height={Math.max(0, y0 - y1 - 1)} rx="1.5" fill={couleur} opacity={actuelle >= 0 && i < actuelle ? 0.5 : 1} />
                })}
                {i % 4 === 0 && x + w / 2 < W - 16 && <text x={x + w / 2} y={H - 4} textAnchor="middle" fontSize="10.5" fill="var(--color-texte-3)">{axe(s.lundi)}</text>}
              </g>
            )
          })}
          {actuelle >= 0 && <><line x1={g + (actuelle + 0.5) * larg} x2={g + (actuelle + 0.5) * larg} y1={h - 4} y2={H - b} stroke="var(--color-accent)" strokeWidth="2" /><text x={g + (actuelle + 0.5) * larg + 4} y={h + 6} fontSize="11" fontWeight="700" fill="var(--color-accent)">aujourd’hui</text></>}
        </svg>
        {sel && (
          <button type="button" onClick={ouvrirSemaine} className="presse mt-2 block w-full border-t border-bordure pt-2 text-left">
            <span className="flex items-baseline justify-between gap-2">
              <b className="text-base">S{choisie + 1} · {nomBloc(saison, choisie)}{blocSel ? ` · semaine ${choisie - blocSel.de + 1} sur ${blocSel.a - blocSel.de + 1}` : ''}</b>
              <span className="text-accent">›</span>
            </span>
            <span className="mt-0.5 block text-sm text-texte-2"><span className="block">{court(sel.lundi)} – {court(decalerJour(sel.lundi, 6))}</span>{duree(sel.min ?? 0)} · {formatNombre(Math.round((sel.kj ?? 0) * k))} kJ · {sel.facile} % facile{TYPES[sel.type] && !nomBloc(saison, choisie).toLowerCase().includes(TYPES[sel.type].slice(0, 4).toLowerCase()) ? ` · ${TYPES[sel.type]}` : ''}</span>
            <span className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[13px] text-texte-2">
              {CATS.filter(([c]) => sel.cat?.[c]).map(([c, l, couleur]) => <span key={c} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: couleur }} />{l} {formatNombre(Math.round((sel.cat?.[c] ?? 0) * k))}</span>)}
            </span>
          </button>
        )}
      </Carte>
      <KjParSemaine saison={saison} k={k} />
    </div>
  )
}

/** Format court des kJ au-dessus des barres : 2 345 → « 2,3k » */
const kjCourt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace('.', ',')}k` : String(Math.round(n)))

/**
 * kJ vélo faits chaque semaine (maquette A validée le 22/12/2026) : les 12 dernières semaines jusqu'à celle en cours,
 * avec en pointillés les kJ prévus par la saison (watts recalés sur la CP actuelle). Le passé seulement.
 */
function KjParSemaine({ saison, k }: { saison: SaisonFixe; k: number }) {
  const auj = aujourdhui()
  const lundis = Array.from({ length: 12 }, (_, i) => decalerJour(lundiDe(auj), -7 * (11 - i)))
  const faits = useLiveQuery(async () => {
    const c = await chargerContexte()
    const seances = (await db.seances.where('date').between(lundis[0], auj, true, true).toArray()).filter((x) => x.sport === 'velo')
    return lundis.map((l) => Math.round(seances.filter((x) => x.date >= l && x.date <= decalerJour(l, 6)).reduce((t, x) => t + (kjDe(x, c) ?? 0), 0)))
  }, [lundis[0], auj])
  if (!faits) return null
  // Pas de semaines vides avant la première sortie
  const debut = Math.max(0, faits.findIndex((v) => v > 0))
  const prevu = (l: string) => { const w = saison.semaines.find((s) => s.lundi === l); return w?.kj ? Math.round(w.kj * k) : undefined }
  const garde = lundis.slice(debut)
  return (
    <Carte titre="kJ par semaine">
      <GraphiqueBarres etiquettes={garde.map((l) => axe(l))} toutesEtiquettes valeurBarre={kjCourt}
        format={(n) => `${formatNombre(Math.round(n))} kJ`} formatAxe={(n) => (n === 0 ? "0" : n % 1000 === 0 ? `${n / 1000}k` : kjCourt(n))}
        series={[{ nom: 'Fait', couleur: 'var(--color-accent)', valeurs: faits.slice(debut) }]}
        repere={{ nom: 'Prévu', valeurs: garde.map(prevu) }} />
    </Carte>
  )
}
