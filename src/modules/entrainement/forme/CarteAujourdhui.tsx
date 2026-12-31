import { retablirPrevue } from '../plan/donnees'
import { duree } from '../../../core/format'
import { NoteSansMontre, useSansMontre } from './NoteSansMontre'
import { QuestionMesure } from './QuestionMesure'
import { useLiveQuery } from 'dexie-react-hooks'
import { HeartPulse } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { db } from '../../../core/db'
import { aujourdhui } from '../../../core/dates'
import { formatNombre } from '../../../core/format'
import { enregistrer } from '../../../core/stockage'
import { Aide } from '../../../core/ui/Aide'
import { Carte } from '../../../core/ui/Carte'
import { AIDES } from '../aides'
import { analyser, type Analyse } from '../analyse/donnees'
import { CourbesRecuperation } from './CourbesRecuperation'
import { adapterDuJour } from '../plan/adaptation'
import { MuscuDuJour, MuscuDuSoir } from '../muscu/MuscuDuJour'
import { JOURS_REPRISE, repriseApresMaladie } from '../plan/imprevus'
import { CP_DEFAUT } from '../plan/envois'
import { BoutonsEnvoi } from '../plan/BoutonsEnvoi'
import { Deroule, Profil } from '../plan/Deroule'
import { chiffreCle, decouperTitre } from '../plan/lignesDeroule'
import { deplier } from '../../../metrics/programme'
import { NutritionSeance } from '../plan/NutritionSeance'
import { useReglagesEntrainement } from '../reglagesEntrainement'
import { useNutritionEffort } from '../reglages/ProfilSportif'
import { basculerSansMontre, QUESTIONS, scoreRessenti } from './donnees'
import { SeancesFaites } from './SeancesFaites'
import type { Seance, SeancePrevue } from '../types'
import type { Etape } from '../../../metrics/programme'
import { noterVersionDuJour } from '../plan/versionDuJour'
import { nouvelId } from '../seances/donnees'

/** Zwift, la montre et le compteur suivent la version du jour choisie (raccourcie par le feu ou complète). */
function SuivreVersion({ date, p, etapes, repos }: { date: string; p: SeancePrevue; etapes?: Etape[]; repos?: boolean }) {
  const cle = JSON.stringify([date, p.id, p.titre, etapes, repos])
  useEffect(() => {
    void noterVersionDuJour({ date, prevueId: p.id, ...(repos ? { repos: true } : etapes ? { titre: p.titre, etapes } : {}) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle])
  return null
}

const COULEUR = { vert: 'var(--color-bon)', orange: 'var(--color-attention)', rouge: 'var(--color-mauvais)' }

/** Choix bien visible entre la version conseillée par le feu et la séance prévue. */
function ChoixSeance({ maintenue, conseil, prevu, couleur, onChoisir }: {
  maintenue: boolean; conseil: string; prevu: string; couleur: string; onChoisir: (maintenir: boolean) => void
}) {
  const bouton = (actif: boolean) =>
    `flex-1 rounded-xl border-2 px-2 py-1 text-sm font-semibold leading-tight ${actif ? 'text-encre' : 'border-bordure bg-surface text-texte-3'}`
  return (
    <div className="mt-2 flex gap-2" role="radiogroup" aria-label="Séance à faire">
      <button type="button" role="radio" aria-checked={!maintenue} className={bouton(!maintenue)}
        style={!maintenue ? { background: couleur, borderColor: couleur } : undefined} onClick={() => onChoisir(false)}>
        {conseil}<span className="block text-[11px] font-normal leading-tight">conseillé</span>
      </button>
      <button type="button" role="radio" aria-checked={maintenue} className={bouton(maintenue)}
        style={maintenue ? { background: 'var(--color-bon)', borderColor: 'var(--color-bon)' } : undefined} onClick={() => onChoisir(true)}>
        {prevu}<span className="block text-[11px] font-normal leading-tight">je me sens bien</span>
      </button>
    </div>
  )
}

/** Signal du jour, raison, séance prévue et recommandation. */
export function CarteAujourdhui({ onModifierMatin, apresForme, remplir = false }: {
  /** Sans la nutrition : la carte de la séance prend toute la place jusqu'aux onglets (Aujourd'hui sans défilement) */
  remplir?: boolean
  /** Glissé entre « Ta forme » et la séance (tuiles Nuit et Poids) */
  /** Sous la carte du feu (cases Nuit, Poids, Charge) ; reçoit l'analyse du jour (charge) */
  apresForme?: (a: Analyse) => ReactNode
  onModifierMatin?: () => void
  /** Un autre encart (Nutrition du jour) est déplié : la séance garde sa taille et descend */
  autreOuvert?: boolean
} = {}) {
  const sansMontre = useSansMontre()
  const jour = aujourdhui()
  const [formeOuverte, setFormeOuverte] = useState(false)
  const [detailOuvert, setDetailOuvert] = useState(false)
  const [courbes, setCourbes] = useState(false)
  // La séance garde toute sa hauteur (boutons d'envoi et détail toujours visibles) : la page défile
  const seanceRef = useRef<HTMLElement>(null)
  const basculerForme = () => setFormeOuverte(!formeOuverte)
  const navigate = useNavigate()
  const [r] = useReglagesEntrainement()
  // Repères de glucides de la séance : nutrition à l'effort
  const nutrition = useNutritionEffort()
  const cpW = r.cpW ?? CP_DEFAUT
  const a = useLiveQuery(() => analyser(jour), [jour])
  const prevues = useLiveQuery(() => db.prevues.where('date').equals(jour).toArray(), [jour])
  // null = pas encore de décision ; undefined = lecture en cours
  const decision = useLiveQuery(async () => (await db.decisions.get(jour)) ?? null, [jour])
  const indispo = useLiveQuery(() => db.indispos.get(jour), [jour])
  const mesure = useLiveQuery(() => db.mesures.get(jour), [jour])
  const faites = useLiveQuery(async () => (await db.seances.where('date').equals(jour).count()) > 0, [jour])

  // On garde une trace du signal du jour (sans écraser un forçage)
  const couleur = a?.signal.couleur
  // « Je me sens bien » vaut pour le feu où il a été choisi (audit du 16/12/2026) : si le feu change ensuite (VFC
  // arrivée plus tard), la question revient
  useEffect(() => {
    if (!couleur || decision === undefined) return
    if (decision?.couleur !== couleur) enregistrer(db.decisions, { date: jour, couleur, force: false })
  }, [couleur, decision, jour])

  // Feu rouge sans maladie : l'intensité vélo est reportée (pas supprimée) ; sinon elle revient
  const maladie = a?.signal.alertes.some((x) => x.code === 'malade')
  // Reprise après au moins 3 jours malade : pas d'intensité pendant 3 jours
  const reprise = useLiveQuery(() => repriseApresMaladie(jour), [jour])
  if (!a || !prevues) return null
  const { signal } = a
  // Le vélo d'abord ; la muscu du jour (13/11/2026) prend la carte un jour sans vélo, sinon une ligne « ce soir »
  const aFaire = prevues.filter((p) => p.statut === 'prevue')
  const annuleeDuJour = prevues.find((p) => p.date === jour && p.sport === 'velo' && (p.statut === 'non-faite' || p.statut === 'abandonnee'))
  const muscu = aFaire.find((p) => p.muscu)
  const autres = aFaire.filter((p) => !p.muscu)
  const prevue = autres.find((p) => p.intensite !== 'basse') ?? autres[0] ?? muscu
  const adaptation = prevue ? adapterDuJour(prevue, signal.couleur, !!maladie, !!reprise) : undefined
  // Malade ou en reprise : pas de « séance prévue · je me sens bien » (audit du 16/12/2026)
  const sansChoix = !!reprise || (!!maladie && signal.couleur === 'rouge')
  const force = !!decision?.force && !sansChoix
  const malade = indispo?.raison === 'Malade' || indispo?.raison === 'Douleur / blessure'
  const troisJours = [signal, ...a.signauxPrecedents].every((s) => s.couleur !== 'vert' && s.alertes.some((x) => x.code === 'malade'))

  // Pourquoi la séance est adaptée : les signaux en alerte ce matin, en clair
  const enAlerte = signal.alertes.filter((x) => x.compte)
  const pourquoi = enAlerte.length
    ? `${enAlerte.length === 1 ? '1 signal en alerte' : `${enAlerte.length} signaux en alerte`} ce matin : ${enAlerte.map((x) => x.texte.replace(/^./, (c) => c.toLowerCase())).join(' ; ')}.`
    : ''
  // Version courte pour la carte (le détail chiffré est dans le « ? »)
  const pourquoiCourt = enAlerte.map((x) => x.texte.replace(/\s*\(.*?\)/g, '').replace(/^./, (c) => c.toLowerCase())).join(', ')
  const regle = signal.couleur === 'orange'
    ? 'Règle : 1 signal en alerte = séance raccourcie, mêmes watts (un tiers des efforts durs en moins ; pas de test ni de repères à fond). Si tu te sens très bien, tu peux garder la séance complète.'
    : 'Règle : 2 signaux en alerte ou plus = pas d’intensité aujourd’hui : endurance basse le temps prévu, ou repos ; on ne rattrape pas la séance dure (malade : repos). Si tu te sens vraiment bien et que tu n’es pas malade, tu peux garder la séance prévue.'
  const choisir = (maintenir: boolean) => enregistrer(db.decisions, { date: jour, couleur: signal.couleur, force: maintenir })


  const etapesDuJour = prevue && (force ? prevue.velo?.etapes : adaptation!.etapes)
  const minutesAdaptees = adaptation?.etapes ? Math.round(adaptation.etapes.reduce((t, e) => t + e.dureeSec, 0) / 60) : undefined
  // Version proposée par le feu (10/12/2026) : son titre, sa durée et ses glucides, envoyée telle quelle à Zwift / au compteur
  const adaptee = !!adaptation?.modifiee && !force
  // Même durée (sortie longue sans ses blocs) : « allégée », pas « raccourcie »
  const motOrange = minutesAdaptees !== undefined && prevue && minutesAdaptees >= prevue.dureeMin ? 'allégée' : 'raccourcie'
  const pDuJour: SeancePrevue | undefined = prevue && (adaptee ? {
    ...prevue, titre: adaptation!.titre ?? prevue.titre, dureeMin: minutesAdaptees ?? prevue.dureeMin,
    velo: prevue.velo && { ...prevue.velo, etapes: etapesDuJour ?? undefined },
  } : prevue)
  const autresSignaux = signal.details.filter((x) => !x.cle)
  const ressenti = mesure ? scoreRessenti(mesure) : undefined
  const couleurEtat = (e?: 'ok' | 'alerte' | 'info') => (e === 'alerte' ? COULEUR[signal.couleur === 'vert' ? 'orange' : signal.couleur] : e === 'ok' ? COULEUR.vert : 'var(--color-texte-2)')
  const petitBouton = (actif: boolean) => `min-h-11 flex-1 rounded-xl border px-1 text-[13px] font-semibold ${actif ? 'border-mauvais bg-mauvais text-encre' : 'border-bordure text-texte-2'}`

  return (
    <>
      {pDuJour?.sport === 'velo' && prevue?.date === jour && <SuivreVersion date={jour} p={pDuJour} etapes={adaptee ? etapesDuJour ?? undefined : undefined} repos={adaptee && !etapesDuJour} />}
      {/* Ta forme (maquette P, 12/11/2026) : le feu en un mot, puis tes 3 plages (ta normale en gris, ce matin = le point) */}
      <Carte visite="forme" className={`flex shrink-0 flex-col p-3.5! ${formeOuverte ? 'border-accent!' : ''}`}>
        <button type="button" onClick={basculerForme} className="flex items-center gap-2.5 text-left">
          <HeartPulse className="h-7 w-7 shrink-0" style={{ color: COULEUR[signal.couleur] }} strokeWidth={2} />
          <span className="min-w-0 flex-1">
            <span className="chiffre block text-[26px] leading-none" style={{ color: COULEUR[signal.couleur] }}>{signal.couleur[0].toUpperCase() + signal.couleur.slice(1)}</span>
            <span className="mt-1 block text-[13px] leading-snug text-texte-2">
              {enAlerte.length === 0 ? (signal.raison.startsWith('Pas assez') ? 'Pas assez de mesures de nuit cette semaine' : 'Tes signaux sont dans ta normale')
                // Le signal nommé tout de suite (audit du 17/11/2026 : feu orange avec les 3 jauges vertes, la fraîcheur était cachée)
                : `${pourquoiCourt.replace(/^./, (c) => c.toUpperCase())} · ${signal.couleur === 'rouge' ? 'pas d’intensité' : 'séance adaptée'}`}
            </span>
          </span>
          <span className={`shrink-0 self-start text-[13px] ${formeOuverte ? 'font-semibold text-accent' : 'text-texte-3'}`}>{formeOuverte ? 'Réduire ▴' : 'Détail ▾'}</span>
        </button>
        {formeOuverte && (
          <div className="mt-3.5 space-y-3 border-t border-bordure pt-3">
            {enAlerte.length === 0 && <p className="text-xs text-texte-3">{signal.raison.startsWith('Pas assez') ? `${signal.raison} ` : ''}{sansMontre ? 'Le feu suit ton ressenti, ta nuit et ton pouls au réveil.' : 'Le feu suit ton corps : VFC, pouls au repos, ressenti et nuit.'}<Aide titre="Règle du feu" texte={AIDES.feu} /></p>}
            {enAlerte.length > 0 && (
              <p className="rounded-xl px-3 py-2.5 text-[13px] leading-snug" style={{ background: `color-mix(in srgb, ${COULEUR[signal.couleur]} 12%, transparent)` }}>
                <b style={{ color: COULEUR[signal.couleur] }}>Pourquoi {signal.couleur} ?</b> {pourquoiCourt.replace(/^./, (c) => c.toUpperCase())}. {signal.couleur === 'orange' ? 'Une seule alerte de ton corps : séance dure raccourcie, mêmes watts.' : 'Deux alertes de ton corps ou plus : pas d’intensité aujourd’hui.'}<Aide titre="Règle du feu" texte={`${pourquoi} ${regle} ${AIDES.feu}`} />
              </p>
            )}
            {!sansMontre && <button type="button" onClick={() => setCourbes(!courbes)} className="min-h-9 text-[13px] font-semibold text-accent">{courbes ? 'Masquer tes courbes ▴' : 'Ta VFC et ton pouls sur 2 mois ›'}</button>}
            {courbes && !sansMontre && <CourbesRecuperation />}
            {signal.calibrationVfc && !sansMontre && <p className="text-xs text-texte-3">Récupération en calibration ({a.vfc.nBase}/14 jours de mesures)</p>}
            {mesure && (
              <div>
                <p className="text-xs text-texte-2">Tes notes du matin{ressenti !== undefined ? ` · ressenti ${formatNombre(ressenti, 1)} / 5` : ''}</p>
                <div className="mt-1.5 grid grid-cols-5 gap-1 text-center">
                  {QUESTIONS.map((q) => (
                    <span key={q.cle} className="rounded-[10px] bg-surface-2 py-1.5">
                      <span className="block text-[10px] text-texte-3">{q.libelle}</span>
                      <b className="text-base" style={{ color: (mesure[q.cle] ?? 5) <= 2 ? COULEUR.orange : undefined }}>{mesure[q.cle] ?? '–'}</b>
                    </span>
                  ))}
                </div>
                {onModifierMatin && <button type="button" onClick={onModifierMatin} className="mt-2 text-[13px] font-semibold text-accent">Modifier mes notes</button>}
              </div>
            )}
            {autresSignaux.length > 0 && (
              <ul className="space-y-0.5 text-[13px]">
                {autresSignaux.map((x) => (
                  <li key={x.texte} style={{ color: x.etat === 'alerte' ? couleurEtat('alerte') : undefined }} className={x.etat === 'alerte' ? '' : 'text-texte-3'}>{x.texte}</li>
                ))}
              </ul>
            )}
            {!sansMontre && <div className="flex gap-2">
              <button type="button" onClick={() => basculerSansMontre(jour)} className={`${petitBouton(false)} ${mesure?.sansMontre ? 'border-accent text-accent' : ''}`}>
                {mesure?.sansMontre ? '✓ Sans montre' : 'Nuit sans montre'}
              </button>
              <span className="shrink-0 self-center"><Aide titre="Nuit sans montre" texte={AIDES.nuitSansMontre} /></span>
            </div>}
          </div>
        )}
        {!sansMontre && <QuestionMesure />}
        <NoteSansMontre />
        {malade && <p className="mt-2 text-xs text-texte-3">Noté pour aujourd'hui : la journée est marquée indisponible.</p>}
        {troisJours && (
          <p className="mt-2 rounded-xl border border-mauvais/40 bg-mauvais/10 p-3 text-sm">
            3 jours de suite en alerte avec une maladie ou une douleur : prends l'avis d'un médecin avant de reprendre.
          </p>
        )}
      </Carte>

      {apresForme?.(a)}

      {/* Séance du jour : la carte qui prend toute la place restante (elle défile seule si besoin) */}
      <Carte ref={seanceRef} visite="seance" className={`flex flex-col p-3! ${detailOuvert ? 'border-accent!' : ''} ${remplir && !detailOuvert ? 'min-h-0 flex-1' : 'shrink-0'}`}
>
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-texte-3">Séance du jour</p>
          {/* Le feu du jour en pastille (7/12/2026, carte épurée) */}
          {prevue && !reprise && (
            <span className="flex items-center gap-1.5 text-xs font-bold" style={{ color: COULEUR[signal.couleur] }}>
              <span className="h-2 w-2 rounded-full" style={{ background: COULEUR[signal.couleur] }} />Feu {signal.couleur}
            </span>
          )}
        </div>
        {reprise ? (
          <p className="mt-2 rounded-xl bg-surface-2 p-3 text-sm">
            <b>Reprise en douceur (jour {reprise}/{JOURS_REPRISE})</b> : pas d'intensité, sorties très faciles de 45 min au plus. L'intensité revient ensuite, si le feu est vert. Une douleur qui dure plus de 3 jours ou qui gêne le pédalage : consulte un professionnel.
          </p>
        ) : null}
        {faites ? <SeancesFaites jour={jour} /> : null}
        {faites && prevue && <p className="mt-3 text-[13px] font-semibold text-texte-2">Encore prévu</p>}
        {prevue?.muscu ? (
          <MuscuDuJour p={prevue} couleur={signal.couleur} />
        ) : prevue ? (
          <>
            {muscu && <MuscuDuSoir p={muscu} couleur={reprise ? 'rouge' : signal.couleur} />}
            {(() => {
              // Carte épurée (7/12/2026, piste 1) : titre court, ce qui suit en sous-titre, puis 3 chiffres
              const t = decouperTitre(pDuJour!.titre)
              const sec = etapesDuJour ? deplier(etapesDuJour).reduce((x, e) => x + e.dureeSec, 0) : 0
              const cle = etapesDuJour ? chiffreCle(etapesDuJour, cpW) : null
              const kj = adaptation?.modifiee && !force ? undefined : prevue.kjPrevu
              return (
                <>
                  <p className="mt-0.5 text-[22px] font-bold leading-tight">{t.titre}{!etapesDuJour && prevue.sport === 'velo' && !/\d+ ?(min|h)/.test(prevue.titre) ? ` · ${prevue.dureeMin} min` : ''}</p>
                  {t.sous && <p className="text-[15px] font-semibold leading-snug text-texte-2">{t.sous}</p>}
                  {etapesDuJour && (
                    <div className="mt-2 flex shrink-0 gap-1.5 text-center text-[11px] text-texte-3">
                      {[[duree(Math.round(sec / 60)), 'durée'], ...(cle ? [[cle.valeur, cle.libelle]] : []), ...(kj ? [[`${kj} kJ`, 'travail']] : [])].map(([v, l]) => (
                        <span key={l} className="flex-1 rounded-[10px] bg-surface-2 px-1 py-1.5"><b className="block whitespace-nowrap text-base text-texte">{v}</b>{l}</span>
                      ))}
                    </div>
                  )}
                </>
              )
            })()}
            {adaptation?.modifiee && sansChoix ? (
              <p className="mt-1 text-[13px] leading-snug" style={{ color: COULEUR[reprise ? 'orange' : signal.couleur] }}>{adaptation.texte.replace(/^Feu \w+ : /, '').replace(/^./, (c) => c.toUpperCase())}</p>
            ) : adaptation?.modifiee ? (
              <>
                <p className="mt-1 text-sm"><b style={{ color: COULEUR[signal.couleur] }}>Pourquoi {signal.couleur === 'orange' ? motOrange : 'pas d’intensité'} ?</b> {pourquoiCourt}<Aide titre="Règle du feu" texte={`${pourquoi} ${regle} ${AIDES.feu}`} /></p>
                <ChoixSeance maintenue={!!force} couleur={COULEUR[signal.couleur]} onChoisir={choisir}
                  conseil={signal.couleur === 'orange' ? `${motOrange.replace(/^./, (c) => c.toUpperCase())}${minutesAdaptees ? ` · ${duree(minutesAdaptees)}` : ''}` : maladie ? 'Repos' : `Endurance basse${minutesAdaptees ? ` · ${duree(minutesAdaptees)}` : ''}`}
                  prevu={signal.couleur === 'orange' ? `Complète · ${duree(prevue.dureeMin)}` : 'Séance prévue'} />
                {force && <p className="mt-1.5 text-sm font-semibold" style={{ color: COULEUR.vert }}>Séance complète maintenue : arrête-toi si les watts ne tiennent pas.</p>}
                {!force && !etapesDuJour && <p className="mt-1 line-clamp-2 text-[13px] leading-snug" style={{ color: COULEUR[signal.couleur] }}>{adaptation.texte.replace(/^Feu \w+ : /, '').replace(/^./, (c) => c.toUpperCase())}</p>}
              </>
            ) : signal.couleur === 'vert' ? null : (
              <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug" style={{ color: COULEUR[signal.couleur] }}>
                {adaptation!.texte}
              </p>
            )}
            {etapesDuJour ? (
              <>
                <Profil etapes={etapesDuJour} cpW={cpW} extensible />
                {/* Une phrase de consigne ; tout le texte est dans « Détail » */}
                {prevue.detail && !adaptee && <p className="mt-1.5 line-clamp-2 shrink-0 text-sm leading-snug">{prevue.detail.split(' · ')[0]}</p>}
                {prevue.sport === 'velo' && <div className="shrink-0"><BoutonsEnvoi p={pDuJour!} etapes={etapesDuJour} /></div>}
              </>
            ) : (
              // Renfo, course, séance sans déroulé : le détail est visible directement
              <div className="mt-1.5 min-h-0 overflow-hidden whitespace-pre-line rounded-xl bg-surface-2 px-3 py-1.5 text-[13px] leading-[18px] text-texte-2">
                {prevue.detail || duree(prevue.dureeMin)}
              </div>
            )}
            {prevue.sport !== 'velo' ? (
              <div className="mt-2 flex shrink-0 gap-2">
                <button type="button" className="min-h-10 flex-[1.4] rounded-xl bg-accent text-sm font-bold text-encre" onClick={() => {
                  const seance: Seance = { id: nouvelId(), date: jour, sport: prevue.sport, type: prevue.type, titre: prevue.titre, dureeSec: prevue.dureeMin * 60, source: 'manuel', prevueId: prevue.id }
                  navigate('/entrainement/seance/nouvelle', { state: { seance } })
                }}>Faite</button>
                {nutrition && <button type="button" onClick={() => setDetailOuvert(!detailOuvert)}
                  className={`min-h-10 flex-1 rounded-xl border text-sm font-semibold ${detailOuvert ? 'border-accent text-accent' : 'border-bordure bg-surface-2 text-texte-2'}`}>
                  {detailOuvert ? 'Réduire ▴' : 'Nutrition ▾'}
                </button>}
              </div>
            ) : (
              <>
              {/* Espace libre de la carte au-dessus de « Détail », qui reste calé en bas */}
              <div aria-hidden className="min-h-2 flex-1" />
              <button type="button" onClick={() => setDetailOuvert(!detailOuvert)}
                className={`flex min-h-9 w-full shrink-0 items-center justify-between border-t border-bordure pt-2 text-sm font-semibold ${detailOuvert ? 'text-accent' : 'text-texte-2'}`}>
                <span>{nutrition ? 'Détail et nutrition' : 'Détail'}</span><span>{detailOuvert ? 'Réduire ▴' : '▾'}</span>
              </button>
              </>
            )}
            {detailOuvert && (
              <div className="shrink-0 space-y-2 pb-1">
                {etapesDuJour && <Deroule etapes={etapesDuJour} sansProfil />}
                {adaptee && etapesDuJour && <p className="text-[13px] leading-snug text-texte-2">{adaptation!.texte}</p>}
                {!adaptee && etapesDuJour && prevue.detail && prevue.detail.includes(' · ') && (
                  <ul className="list-disc space-y-0.5 pl-4 text-[13px] leading-snug text-texte-2">
                    {prevue.detail.split(' · ').slice(1).map((d) => <li key={d}>{d}</li>)}
                  </ul>
                )}
                {nutrition && !(adaptee && (signal.couleur === 'rouge' || reprise)) && <NutritionSeance p={pDuJour!} />}
              </div>
            )}
          </>
        ) : faites ? null : (
          // Repos (la séance de demain n'est pas montrée ici : elle est dans Semaine, demande de Titouan du 12/11/2026)
          <>
            <p className="mt-1 text-[22px] font-bold">{signal.couleur === 'rouge' ? 'Très facile ou repos' : 'Repos'}</p>
            <p className="mt-1 text-sm text-texte-2">
              {signal.couleur === 'rouge' ? 'Repos complet, ou au plus une sortie très facile.' : 'Marche, étirements, bien dormir : c’est aussi là que tu progresses.'}
            </p>
            {/* Séance du jour annulée par erreur ou envie revenue (25/12/2026) : la rétablir */}
            {annuleeDuJour && (
              <div className="mt-3 flex items-center gap-3 rounded-xl border border-bordure px-3 py-2">
                <span className="min-w-0 flex-1 text-sm text-texte-2">Annulée : {annuleeDuJour.titre}</span>
                <button type="button" className="min-h-9 shrink-0 rounded-lg px-3 text-sm font-semibold text-accent" onClick={() => retablirPrevue(annuleeDuJour)}>Rétablir</button>
              </div>
            )}
            {/* Si tu as envie de rouler (12/11/2026) : 20 à 30 min en zone 1, sur une ligne (Aujourd'hui sans défilement) */}
            <div className="mt-3 flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">Si tu veux rouler</span>
                <span className="block text-xs text-texte-3">20-30 min · Z1 · {Math.round(cpW * 0.45)}-{Math.round(cpW * 0.55)} W, en parlant facilement</span>
              </span>
              <span aria-hidden className="h-5 w-20 shrink-0 rounded" style={{ background: 'var(--color-z1)' }} />
            </div>
          </>
        )}
      </Carte>
    </>
  )
}
