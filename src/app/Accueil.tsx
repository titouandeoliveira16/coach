import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { aujourdhui, decalerJour, depuisJour } from '../core/dates'
import { db } from '../core/db'
import { IconeReglages } from '../core/ui/icones'
import { MODULES } from './modules'
import { useReglage } from '../core/reglages'
import type { ReglageCompte } from '../core/inscription'
import { useParametres } from '../modules/revision/donnees'
import { joursAvant } from '../modules/revision/programme'
import { useBudget } from '../modules/budget/donnees'
import { resteAVivre } from '../modules/budget/calculs'
import { formatEuros, formatNombre } from '../core/format'
import { chargesSemaine } from '../modules/entrainement/plan/donnees'
import { lundiDe } from '../modules/entrainement/seances/donnees'

const SOUS_TITRES: Record<string, string> = { revision: 'Tes rappels et ta notion du jour', budget: 'Ton mois et ton reste à vivre' }

/** Révision : jours avant l'écrit et rappels à faire aujourd'hui. */
const resumeRevision = (j: number, rappels: number) =>
  `${j > 0 ? `J-${j}` : 'Concours'} · ${rappels ? `${rappels} rappel${rappels > 1 ? 's' : ''} aujourd’hui` : 'aucun rappel aujourd’hui'}`

function Jauge({ part, couleur, texte }: { part: number; couleur: string; texte: string }) {
  return (
    <span className="mt-2 block">
      <span className="block h-1.5 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full" style={{ width: `${Math.min(100, part * 100)}%`, background: couleur }} /></span>
      <span className="mt-1 block text-xs text-texte-2">{texte}</span>
    </span>
  )
}

const COULEURS_CARRES: Record<string, string> = { fait: 'var(--color-bon)', auj: 'var(--color-entrainement)', avenir: 'var(--color-surface-2)', manque: 'var(--color-surface-2)', repos: 'var(--color-surface-2)' }
/** Semaine de la saison fixe en 7 carrés : vert = fait, orange = aujourd'hui, gris = à venir, pâle = repos. */
function SemaineCarres({ s, kjPrevus }: { s: { jours: string[]; faites: number; total: number; minFaites: number; minPrevues: number; kjFaits: number }; kjPrevus: number }) {
  const h = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}` : `${m} min`)
  return (
    <>
      <span className="flex gap-1.5" aria-label={`${s.faites} séances faites sur ${s.total}`}>
        {s.jours.map((e, i) => (
          <span key={i} className="flex-1 text-center">
            <span className="block h-5 rounded-md" style={{ background: COULEURS_CARRES[e], opacity: e === 'repos' ? 0.35 : 1 }} />
            <span className="mt-0.5 block text-[10px] text-texte-3">{'LMMJVSD'[i]}</span>
          </span>
        ))}
      </span>
      {/* Une seule ligne (3/12/2026) : séances, heures, kJ, chacun d'un bloc */}
      <span className="mt-1 flex justify-between gap-2 whitespace-nowrap text-xs text-texte-2">
        <span><b className="text-texte">{s.faites}</b>/{s.total} séances</span>
        <span><b className="text-texte">{h(s.minFaites)}</b> / {h(s.minPrevues)}</span>
        <span><b className="text-texte">{formatNombre(s.kjFaits)}</b> / {formatNombre(Math.round(kjPrevus))} kJ</span>
      </span>
    </>
  )
}

/** Accueil (maquette V2) : la date, puis une carte par module avec son résumé et une jauge (kJ de la semaine, notions apprises). */
export function Accueil() {
  const heure = new Date().getHours()
  const salut = heure < 18 ? 'Bonjour' : 'Bonsoir'
  const jour = aujourdhui()
  // Compte créé avec un code : l'Entraînement seulement (Budget et CAPEPS sont propres à Titouan)
  const [compte] = useReglage<ReglageCompte>('compte', {})
  const [paramRevision] = useParametres()
  const budget = useBudget()
  // Budget : le reste à vivre du jour (une fois les comptes de départ saisis)
  const reste = budget?.comptes.length ? resteAVivre(budget, jour).reste : undefined
  const resumeBudget = reste !== undefined ? `Reste à vivre : ${formatEuros(reste)}` : undefined
  const resume = useLiveQuery(async () => {
    const rappels = (await db.revisions.toArray()).filter((r) => !r.fait && !r.annule && r.prevu <= jour).length
    const seance = (await db.prevues.where('date').equals(jour).toArray()).find((p) => p.sport === 'velo' && p.statut !== 'non-faite')
    // Semaine vélo : kJ faits sur kJ prévus
    const lundi = lundiDe(jour)
    const kj = await chargesSemaine(lundi).catch(() => undefined)
    const finies = (await db.notions.toArray()).filter((n) => n.statut === 'finie').length
    // Saison fixe (maquette B, 3/12/2026) : la semaine en 7 carrés (fait, aujourd'hui, à venir, repos), heures et kJ
    const fixe = !!(await db.reglages.get('saison-fixe'))
    const prevuesSem = fixe ? (await db.prevues.where('date').between(lundi, decalerJour(lundi, 6), true, true).toArray()).filter((p) => p.sport === 'velo' && p.statut !== 'abandonnee') : []
    const faitesSem = fixe ? (await db.seances.where('date').between(lundi, decalerJour(lundi, 6), true, true).toArray()).filter((x) => x.sport === 'velo') : []
    const semaine = fixe ? {
      jours: Array.from({ length: 7 }, (_, n) => {
        const d = decalerJour(lundi, n), duJour = prevuesSem.filter((p) => p.date === d)
        return duJour.some((p) => p.statut === 'faite') ? 'fait' : d === jour && duJour.length ? 'auj' : duJour.length ? (d < jour ? 'manque' : 'avenir') : 'repos'
      }),
      faites: prevuesSem.filter((p) => p.statut === 'faite').length, total: prevuesSem.length,
      minFaites: Math.round(faitesSem.reduce((t, x) => t + x.dureeSec, 0) / 60), minPrevues: prevuesSem.reduce((t, p) => t + p.dureeMin, 0),
      kjFaits: Math.round(faitesSem.reduce((t, x) => t + (x.kj ?? 0), 0)),
    } : undefined
    return { rappels, semaine, kjFaits: kj?.kjRealises ?? 0, kjPrevus: kj?.kjPrevus ?? 0, finies, seance: seance ? `${seance.statut === 'faite' ? 'Faite : ' : 'Aujourd’hui : '}${seance.titre}` : 'Pas de vélo aujourd’hui' }
  }, [jour])
  const date = depuisJour(jour).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  return (
    <div className="pt-sur fixed inset-0 flex flex-col overflow-y-auto overscroll-none px-[18px] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex items-start justify-between pt-6">
        <div>
          <p className="text-sm text-texte-2">{salut}</p>
          <h1 className="titre-ecran text-[28px]">{date}</h1>
        </div>
        <Link to="/reglages" aria-label="Réglages" className="presse p-1 text-texte-3"><IconeReglages className="h-6 w-6" /></Link>
      </div>
      <div className="mt-6 flex flex-col gap-2.5">
        {MODULES.filter((m) => !m.masque && (!compte.invite || m.id === 'entrainement')).map(({ id, nom, bientot, chemin, couleur, Icone }, i) => (
          <Link key={id} to={chemin} style={{ animationDelay: `${i * 60}ms` }}
            className={`presse entree flex flex-wrap items-center gap-x-3.5 gap-y-3 rounded-[14px] bg-surface p-4 ${bientot ? 'opacity-60' : ''}`}>
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-2" style={{ color: couleur }}>
              <Icone className="h-6 w-6" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-bold">{nom}</span>
              <span className="block truncate text-sm leading-snug text-texte-2">{id === 'entrainement' ? resume?.seance : id === 'revision' && resume ? resumeRevision(joursAvant(jour, paramRevision), resume.rappels) : id === 'budget' && resumeBudget ? resumeBudget : SOUS_TITRES[id] ?? ''}</span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-texte-3" strokeWidth={1.8} />
            {resume && <span className="basis-full pl-[62px]">{
              id === 'entrainement' && resume.semaine ? <SemaineCarres s={resume.semaine} kjPrevus={resume.kjPrevus} />
              : id === 'entrainement' ? resume.kjPrevus > 0 ? <Jauge part={resume.kjFaits / resume.kjPrevus} couleur={couleur} texte={`${formatNombre(Math.round(resume.kjFaits))} / ${formatNombre(Math.round(resume.kjPrevus))} kJ cette semaine`} /> : null
              : id === 'revision' ? <Jauge part={resume.finies / 41} couleur={couleur} texte={`${resume.finies} notion${resume.finies > 1 ? 's' : ''} sur 41 apprises`} />
              : null}</span>}
          </Link>
        ))}
      </div>
    </div>
  )
}
