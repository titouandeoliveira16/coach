import { duree } from '../../../core/format'
import { IconeSport } from '../IconeSport'
import { useLiveQuery } from 'dexie-react-hooks'
import { ControleSeance } from './ControleSeance'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { db } from '../../../core/db'
import { formatNombre } from '../../../core/format'
import { enregistrer } from '../../../core/stockage'
import { blocTenu } from '../plan/blocs'
import { categorieDe, controleFc, questionReserve, texteReserve } from '../plan/controleFc'
import { chargerContexte, domaineDe } from '../seances/donnees'
import { LIBELLES_RPE } from '../seances/FormulaireSeance'
import { Aide } from '../../../core/ui/Aide'
import { AIDES } from '../aides'
import type { Seance } from '../types'
import { BilanMuscu, useHistoriqueMuscu } from '../muscu/SuiviMuscu'
import { useNutritionEffort } from '../reglages/ProfilSportif'
import { GlucidesPris } from './GlucidesPris'

/** Séances faites aujourd'hui : résumé, RPE en un toucher, watts des blocs. */
export function SeancesFaites({ jour }: { jour: string }) {
  const seances = useLiveQuery(() => db.seances.where('date').equals(jour).toArray(), [jour])
  if (!seances?.length) return null
  return (
    <div className="space-y-3">
      {seances.sort((a, b) => (a.debut ?? '').localeCompare(b.debut ?? '')).map((s) => <SeanceFaite key={s.id} s={s} />)}
    </div>
  )
}

const COULEURS = { vert: 'var(--color-bon)', orange: 'var(--color-attention)', rouge: 'var(--color-mauvais)', gris: 'var(--color-texte-3)' }

function SeanceFaite({ s }: { s: Seance }) {
  const [edition, setEdition] = useState(false)
  const info = useLiveQuery(async () => {
    const prevue = s.prevueId ? await db.prevues.get(s.prevueId) : undefined
    const c = await chargerContexte()
    return { muscuFaite: prevue?.muscuFaite, categorie: categorieDe(s, prevue, domaineDe(s, c.bornes)), fcMax: c.fcMax, famille: prevue?.velo?.famille ?? '', differente: !!prevue?.realiseDifferent, aDesBlocs: !!prevue?.velo?.etapes?.length && prevue.velo.famille !== 'test' }
  }, [s.id, s.prevueId, s.fcMoy, s.tempsZones?.join()])
  // Réalisé différent du prévu (13/11/2026) : seuls les kJ comptent, ni RPE ni question « en réserve »
  const differente = !!info?.differente
  // Muscu (5/12/2026) : les séries de travail et leur évolution à la place du ressenti (il est compté tout seul)
  const historique = useHistoriqueMuscu()
  const nutrition = useNutritionEffort()
  const muscu = s.sport === 'renfo' && !!info?.muscuFaite?.some((f) => f.reps.length)
  const categorie = info?.categorie
  const verdict = info ? controleFc(s, info.categorie, info.fcMax) : undefined
  // Question « en réserve » seulement pour les séances faciles : elle sert au bilan de la semaine (sorties faciles
  // ressenties comme dures) ; sur l'intensité, elle n'était qu'un message (retirée le 6/11/2026)
  const reserve = categorie === 'facile' && (s.sport === 'velo' || s.sport === 'course') ? questionReserve(categorie) : undefined
  const min = Math.round(s.dureeSec / 60)
  const resume = [duree(min), s.distanceKm && `${formatNombre(s.distanceKm, 1)} km`, s.kj && `${s.kj} kJ`, s.parties && s.parties > 1 && `${s.parties} parties`].filter(Boolean).join(' · ')
  return (
    <div>
      <p className="font-semibold">Faite · <IconeSport sport={s.sport} />{s.titre ?? 'Séance'}</p>
      <p className="text-sm text-texte-2">{resume}</p>
      {s.controle ? <ControleSeance s={{ ...s, controle: s.controle }} famille={info?.famille ?? ''} /> : s.blocs && <Blocs b={s.blocs} />}
      {/* 26/11/2026 : fichier de watts pas encore prêt sur Intervals.icu à l'import ; il est redemandé tout seul (au plus une fois par heure) */}
      {!s.controle && !s.blocs && !differente && info?.aDesBlocs && s.source === 'intervals' && (
        <p className="mt-1 text-sm text-texte-3">Watts par bloc : en attente du fichier de ta séance sur Intervals.icu. Ils s'affichent tout seuls dès qu'il est prêt.</p>
      )}
      {verdict && <p className="mt-1 text-sm" style={{ color: COULEURS[verdict.couleur] }}><span className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: COULEURS[verdict.couleur] }} />{verdict.texte}<Aide titre="Contrôle FC" texte={AIDES.controleFc} /></p>}
      {muscu ? (
        <BilanMuscu faite={info!.muscuFaite!} date={s.date} historique={historique} />
      ) : differente ? (
        <p className="mt-1 text-sm text-texte-3">Différente du prévu : seuls tes kJ comptent, pas besoin de ressenti.</p>
      ) : s.rpe === undefined || edition ? (
        <div className="mt-2">
          <p className="text-sm">Ton ressenti (RPE) ?</p>
          <div className="mt-1 grid grid-cols-11 gap-1">
            {Array.from({ length: 11 }, (_, n) => (
              <button key={n} type="button" onClick={async () => { await enregistrer(db.seances, { ...s, rpe: n }); setEdition(false) }}
                className={`rounded-md py-2 text-sm font-semibold ${s.rpe === n ? 'bg-accent text-encre' : 'bg-surface text-texte-2'}`}>{n}</button>
            ))}
          </div>
          <p className="mt-1 text-xs text-texte-3">0 repos · 3 modéré · 5 dur · 7 très dur · 10 maximal</p>
        </div>
      ) : (
        <p className="mt-1 text-sm text-texte-2">
          RPE <b className="text-texte">{s.rpe}</b> · {LIBELLES_RPE[Math.round(s.rpe)]}
          <button type="button" onClick={() => setEdition(true)} className="ml-2 text-texte-3 underline">modifier</button>
        </p>
      )}
      {s.fcMoy !== undefined && (s.sport === 'velo' || s.sport === 'course') && <CaseCeinture s={s} />}
      {reserve && !differente && s.rpe !== undefined && !edition && (
        <div className="mt-2">
          <p className="text-sm">{reserve.question}</p>
          <div className="mt-1 grid grid-cols-3 gap-1.5">
            {reserve.ordre.map((r) => (
              <button key={r} type="button" onClick={() => enregistrer(db.seances, { ...s, reserve: r })}
                className={`rounded-md py-2 text-sm font-semibold ${s.reserve === r ? 'bg-accent text-encre' : 'bg-surface text-texte-2'}`}>{reserve.choix[r]}</button>
            ))}
          </div>
          {s.reserve && <p className="mt-1 text-xs text-texte-3">{texteReserve(categorie!, s.reserve)}</p>}
        </div>
      )}
      {/* Glucides pris et ventre (6/12/2026) : suivi et entraînement du ventre */}
      {nutrition && !differente && (s.sport === 'velo' || s.sport === 'course') && <GlucidesPris s={s} />}
      <Link to={`/entrainement/seance/${s.id}`} className="mt-1 inline-block text-sm text-accent">Voir la séance ›</Link>
    </div>
  )
}

/** « Pas de ceinture cardio » : la FC (au poignet) n'est ni jugée ni gardée comme FC max. */
function CaseCeinture({ s }: { s: Seance }) {
  const sans = !!s.sansCeinture
  return (
    <button type="button" onClick={() => enregistrer(db.seances, { ...s, sansCeinture: sans ? undefined : true })} aria-pressed={sans}
      className={`mt-2 w-full rounded-xl border px-3 py-2 text-left text-sm ${sans ? 'border-accent bg-accent/15 font-semibold text-texte' : 'border-bordure text-texte-2'}`}>
      {sans ? 'Sans ceinture cardio : FC au poignet, pas jugée · annuler' : 'J’avais pas ma ceinture cardio'}
    </button>
  )
}

/** « 4 blocs : 248 · 251 · 246 · 240 W (cible 250) » */
export function Blocs({ b }: { b: NonNullable<Seance['blocs']> }) {
  return (
    <p className="mt-1 text-sm text-texte-2">
      {b.w.length} bloc{b.w.length > 1 ? 's' : ''} de {Math.round(b.dureeSec / 60)} min :{' '}
      {b.w.map((w, i) => (
        <span key={i}>
          {i > 0 && ' · '}
          <b style={{ color: blocTenu(w, b) ? 'var(--color-bon)' : 'var(--color-attention)' }}>{w}</b>
        </span>
      ))}{' '}
      W <span className="text-texte-3">({b.minW && b.maxW ? `plage ${b.minW}-${b.maxW}` : `cible ${b.cibleW}`})</span>
    </p>
  )
}

