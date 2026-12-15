import { duree } from '../../../core/format'
import { IconeSport } from '../IconeSport'
import { useLiveQuery } from 'dexie-react-hooks'
import { ControleSeance } from './ControleSeance'
import { Check, ChevronRight, Minus, X } from 'lucide-react'
import { bilanControle, MAX_AU_DESSUS_SEUIL1, reussite, REUSSITE } from '../../../metrics/controle'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { db } from '../../../core/db'
import { formatNombre } from '../../../core/format'
import { enregistrer } from '../../../core/stockage'
import { blocTenu } from '../plan/blocs'
import { alerteDerive, categorieDe, controleFc, deriveSeance, sortieValide } from '../plan/controleFc'
import { chargerContexte, domaineDe } from '../seances/donnees'
import { LIBELLES_RPE } from '../seances/FormulaireSeance'
import { Aide } from '../../../core/ui/Aide'
import { AIDES } from '../aides'
import type { Seance } from '../types'
import { BilanMuscu, useHistoriqueMuscu } from '../muscu/SuiviMuscu'
import { useNutritionEffort } from '../reglages/ProfilSportif'
import { GlucidesPris } from './GlucidesPris'

/** Séances faites aujourd'hui (7/12/2026) : verdict, chiffres, watts par bloc, pouls, puis ton retour (ressenti, glucides). */
export function SeancesFaites({ jour }: { jour: string }) {
  const seances = useLiveQuery(() => db.seances.where('date').equals(jour).toArray(), [jour])
  if (!seances?.length) return null
  return (
    <div className="mt-1 [&>*+*]:mt-4 [&>*+*]:border-t [&>*+*]:border-bordure [&>*+*]:pt-4">
      {seances.sort((a, b) => (a.debut ?? '').localeCompare(b.debut ?? '')).map((s) => <SeanceFaite key={s.id} s={s} />)}
    </div>
  )
}

const COULEURS = { vert: 'var(--color-bon)', orange: 'var(--color-attention)', rouge: 'var(--color-mauvais)', gris: 'var(--color-texte-3)' }

/** Titre-verdict de la carte, donné par les watts seuls (7/12/2026, choix de Titouan) : le pouls n'est qu'une ligne. */
function titreVerdict(s: Seance): { texte: string; couleur: keyof typeof COULEURS } | undefined {
  let n = 0
  let hors = 0
  if (s.controle) {
    const lignes = s.controle.lignes.filter((l) => !l.aFond)
    n = lignes.length
    hors = lignes.filter((l) => !l.tenu).length + ((s.controle.auDessusSeuil1 ?? 0) >= MAX_AU_DESSUS_SEUIL1 ? 1 : 0)
  } else if (s.blocs) {
    n = s.blocs.w.length
    hors = s.blocs.w.filter((w) => !blocTenu(w, s.blocs!)).length
  }
  // Séance sans plage à tenir (test, sprints à fond) : elle est faite, coche verte (9/12/2026, demande de Titouan)
  if (!n) return s.controle?.lignes.length ? { texte: 'Séance faite', couleur: 'vert' } : undefined
  if (!hors) return { texte: 'Bon travail fait', couleur: 'vert' }
  return hors * 2 <= n ? { texte: 'Presque', couleur: 'orange' } : { texte: 'Séance pas tenue', couleur: 'rouge' }
}

const PICTO = { vert: Check, orange: Minus, rouge: X, gris: Minus }

/** Rond de réussite : il se remplit selon le pourcentage, vert à 95 % et plus, orange dès 80 %, rouge en dessous. */
function RondReussite({ pct }: { pct: number }) {
  const r = 25
  const tour = 2 * Math.PI * r
  const couleur = COULEURS[pct >= REUSSITE.bien ? 'vert' : pct >= REUSSITE.moyen ? 'orange' : 'rouge']
  return (
    <svg width="60" height="60" viewBox="0 0 60 60" className="shrink-0" role="img" aria-label={`Séance réussie à ${pct} %`}>
      <circle cx="30" cy="30" r={r} fill="none" stroke="var(--color-surface-2)" strokeWidth="6" />
      <circle cx="30" cy="30" r={r} fill="none" stroke={couleur} strokeWidth="6" strokeLinecap="round"
        strokeDasharray={`${(tour * Math.max(0, Math.min(100, pct))) / 100} ${tour}`} transform="rotate(-90 30 30)" />
      <text x="30" y="31" textAnchor="middle" dominantBaseline="middle" fill="var(--color-texte)" fontWeight="700" fontSize={pct >= 100 ? 14 : 16} className="tabular-nums">
        {pct}<tspan fontSize="9">%</tspan>
      </text>
    </svg>
  )
}

function SeanceFaite({ s }: { s: Seance }) {
  const [edition, setEdition] = useState(false)
  const info = useLiveQuery(async () => {
    const prevue = s.prevueId ? await db.prevues.get(s.prevueId) : undefined
    const c = await chargerContexte()
    // Alerte dérive : sorties longues avec blocs au 1er seuil, valides, jusqu'à celle-ci (controleFc.ts)
    let alerte = false
    if (prevue && sortieValide(s, prevue)) {
      const avecBlocs = new Map((await db.prevues.toArray()).filter((p) => p.velo?.blocsSv1).map((p) => [p.id, p]))
      const derives = (await db.seances.toArray())
        .filter((x) => x.prevueId && avecBlocs.has(x.prevueId) && x.date <= s.date && sortieValide(x, avecBlocs.get(x.prevueId)))
        .sort((a, b) => (a.date + (a.debut ?? '')).localeCompare(b.date + (b.debut ?? '')))
      const jusqua = derives.slice(0, derives.findIndex((x) => x.id === s.id) + 1)
      alerte = alerteDerive(jusqua.map((x) => deriveSeance(x)!.valeur))
    }
    return { muscuFaite: prevue?.muscuFaite, categorie: categorieDe(s, prevue, domaineDe(s, c.bornes)), fcMax: c.fcMax, differente: !!prevue?.realiseDifferent, famille: prevue?.velo?.famille, aDesBlocs: !!prevue?.velo?.etapes?.length && prevue.velo.famille !== 'test', alerte }
  }, [s.id, s.prevueId, s.fcMoy, s.tempsZones?.join(), s.sansCeinture, s.glucidesEffort?.pris, s.controle])
  // Réalisé différent du prévu (13/11/2026) : seuls les kJ comptent, pas de ressenti
  const differente = !!info?.differente
  // Muscu (5/12/2026) : les séries de travail et leur évolution à la place du ressenti (il est compté tout seul)
  const historique = useHistoriqueMuscu()
  const nutrition = useNutritionEffort()
  const muscu = s.sport === 'renfo' && !!info?.muscuFaite?.some((f) => f.reps.length)
  const pouls = info ? controleFc(s, info.categorie, info.fcMax) : undefined
  // Réalisée autrement (15/12/2026, choix de Titouan) : une Z2 roulée en libre garde son score (temps prévu en Z2 fait
  // dans la plage) ; une séance d'intensité remplacée par autre chose n'en a pas (rien de comparable)
  const comparable = !differente || info?.famille === 'z2' || info?.famille === 'z2-long'
  const verdict = comparable ? titreVerdict(s) : undefined
  const pct = s.controle && comparable ? reussite(s.controle) : undefined
  // Avec le rond, le titre suit le score (15/12/2026 : « Séance pas tenue » à côté d'un rond vert à 96 %, c'était contradictoire)
  const titre = pct === undefined ? verdict?.texte : pct >= REUSSITE.bien ? 'Bon travail fait' : pct >= REUSSITE.moyen ? 'Presque' : 'Séance pas tenue'
  const Picto = verdict ? PICTO[verdict.couleur] : undefined
  const roule = s.sport === 'velo' || s.sport === 'course'
  const min = Math.round(s.dureeSec / 60)
  const chiffres: [string, string][] = [
    [duree(min), 'durée'],
    ...(s.distanceKm ? [[formatNombre(s.distanceKm, 1), 'km'] as [string, string]] : []),
    ...(s.kj ? [[String(s.kj), 'kJ'] as [string, string]] : []),
    // Charge (TSS) de la séance, seulement avec des watts (10/12/2026)
    ...(s.sport === 'velo' && s.tss !== undefined ? [[String(Math.round(s.tss)), 'TSS'] as [string, string]] : []),
    ...(s.parties && s.parties > 1 ? [[String(s.parties), 'parties'] as [string, string]] : []),
  ]
  const attente = !s.controle && !s.blocs && !differente && info?.aDesBlocs && s.source === 'intervals'
  return (
    <div>
      <Link to={`/entrainement/seance/${s.id}`} className="block">
        <p className="flex items-center justify-between gap-2 text-[13px] text-texte-3">
          <span className="min-w-0">Faite{verdict ? <> · <IconeSport sport={s.sport} />{s.titre ?? 'Séance'}</> : ''}</span>
          <ChevronRight className="h-4 w-4 shrink-0" aria-label="Voir la séance" />
        </p>
        {verdict && Picto && pct !== undefined ? (
          // Pourcentage de réussite dans un rond (15/12/2026, maquette A choisie par Titouan)
          <div className="mt-1 flex items-center justify-between gap-3">
            <p className="flex min-w-0 items-center text-[21px] font-bold leading-tight">
              <span>{titre}</span>
              <Aide titre="Contrôle de la séance" texte={`${bilanControleCourt(s)}${AIDES.controleSeance}`} />
            </p>
            <RondReussite pct={pct} />
          </div>
        ) : verdict && Picto ? (
          <p className="mt-1 flex items-center gap-2 text-[21px] font-bold leading-tight">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: COULEURS[verdict.couleur] }}>
              <Picto className="h-4 w-4 text-encre" strokeWidth={3} />
            </span>
            <span>{verdict.texte}</span>
            <Aide titre="Contrôle de la séance" texte={`${bilanControleCourt(s)}${AIDES.controleSeance}`} />
          </p>
        ) : (
          <p className="mt-0.5 text-[19px] font-bold leading-tight"><IconeSport sport={s.sport} />{s.titre ?? 'Séance'}</p>
        )}
      </Link>
      <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1">
        {chiffres.map(([v, l]) => (
          <p key={l} className="flex flex-col leading-tight">
            <b className="text-[17px] tabular-nums">{v}</b>
            <span className="text-xs text-texte-3">{l}</span>
          </p>
        ))}
      </div>

      {(s.controle || s.blocs || attente || (pouls && !muscu) || (s.fcMoy !== undefined && roule)) && (
        <div className="mt-3.5 border-t border-bordure pt-3">
          {(s.controle || s.blocs) && <p className="mb-1.5 text-[13px] font-semibold text-texte-2">Tes watts</p>}
          {s.controle ? <ControleSeance s={{ ...s, controle: s.controle }} /> : s.blocs && <Blocs b={s.blocs} />}
          {/* 26/11/2026 : fichier de watts pas encore prêt sur Intervals.icu à l'import ; il est redemandé tout seul (au plus une fois par heure) */}
          {attente && <p className="text-sm text-texte-3">Watts par bloc : en attente du fichier de ta séance sur Intervals.icu. Ils s'affichent tout seuls dès qu'il est prêt.</p>}
          {(pouls || (s.fcMoy !== undefined && roule)) && (
            <div className="mt-1.5 flex items-center justify-between gap-3 text-sm">
              <span className="text-texte-2">Pouls</span>
              <span className="flex min-w-0 items-center whitespace-nowrap">
                {pouls && <span className="tabular-nums" style={{ color: COULEURS[pouls.couleur] }}>{pouls.court}</span>}
                {pouls && <Aide titre="Pouls" texte={`${pouls.texte}. ${AIDES.controleFc}`} />}
                {s.fcMoy !== undefined && roule && <PastilleCeinture s={s} />}
              </span>
            </div>
          )}
          {info?.alerte && (
            <p className="mt-2 rounded-r-lg border-l-[3px] border-attention bg-attention/10 px-3 py-2 text-sm">
              <b className="text-attention">1er seuil peut-être un peu haut.</b> Contacte ton entraîneur.
              <Aide titre="Dérive du pouls" texte={AIDES.alerteDerive} />
            </p>
          )}
        </div>
      )}

      {muscu ? (
        <div className="mt-3.5 border-t border-bordure pt-3"><BilanMuscu faite={info!.muscuFaite!} date={s.date} historique={historique} /></div>
      ) : differente ? (
        <p className="mt-3 text-sm text-texte-3">Différente du prévu : seuls tes kJ comptent, pas besoin de ressenti.</p>
      ) : (
        <div className="mt-3.5 border-t border-bordure pt-3">
          {s.rpe === undefined || edition ? (
            <>
              <p className="text-sm font-semibold">Ton ressenti ?</p>
              <div className="mt-2 grid grid-cols-11 gap-[3px]">
                {Array.from({ length: 11 }, (_, n) => (
                  <button key={n} type="button" onClick={async () => { await enregistrer(db.seances, { ...s, rpe: n }); setEdition(false) }}
                    className={`presse rounded-lg py-2 text-sm font-semibold tabular-nums ${s.rpe === n ? 'bg-accent text-encre' : 'bg-surface-2 text-texte'}`}>{n}</button>
                ))}
              </div>
              <p className="mt-1 flex justify-between text-[11px] text-texte-3"><span>repos</span><span>modéré</span><span>dur</span><span>maximal</span></p>
            </>
          ) : (
            <button type="button" onClick={() => setEdition(true)} className="flex w-full items-baseline justify-between gap-3 py-1 text-left text-sm">
              <span className="text-texte-2">Ressenti</span>
              <span className="whitespace-nowrap"><b>{s.rpe}</b> · {LIBELLES_RPE[Math.round(s.rpe)]}</span>
            </button>
          )}
          {/* Glucides pris et ventre (6/12/2026) : suivi et entraînement du ventre */}
          {nutrition && roule && <GlucidesPris s={s} />}
        </div>
      )}
    </div>
  )
}

/** Le bilan détaillé des watts, en tête du « ? » du verdict. */
function bilanControleCourt(s: Seance) {
  return s.controle ? `${bilanControle(s.controle, '')} ` : ''
}

/** « sans ceinture » (7/12/2026) : petite pastille à côté du pouls ; la FC (au poignet) n'est ni jugée ni gardée comme FC max. */
function PastilleCeinture({ s }: { s: Seance }) {
  const sans = !!s.sansCeinture
  return (
    <button type="button" onClick={() => enregistrer(db.seances, { ...s, sansCeinture: sans ? undefined : true })} aria-pressed={sans}
      className={`ml-2 rounded-full border px-2 py-0.5 text-[11px] ${sans ? 'border-texte-2 bg-texte-2 font-semibold text-encre' : 'border-piste bg-surface-2 text-texte-2'}`}>
      {sans ? 'sans ceinture ✕' : 'sans ceinture'}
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

