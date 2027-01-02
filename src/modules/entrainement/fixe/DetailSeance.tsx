import { duree } from '../../../core/format'
import { MessageCircle } from 'lucide-react'
import { IconeSport } from '../IconeSport'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db } from '../../../core/db'
import { enregistrer } from '../../../core/stockage'
import { aujourdhui, decalerJour, depuisJour } from '../../../core/dates'
import { Aide } from '../../../core/ui/Aide'
import { Bouton } from '../../../core/ui/Bouton'
import { Feuille } from '../../../core/ui/Feuille'
import { Puces } from '../../../core/ui/Puces'
import { AIDES } from '../aides'
import { useNutritionEffort } from '../reglages/ProfilSportif'
import { BoutonsEnvoi } from '../plan/BoutonsEnvoi'
import { Deroule } from '../plan/Deroule'
import { NutritionSeance } from '../plan/NutritionSeance'
import { FormulairePrevue } from '../plan/FormulairePrevue'
import { annulerPrevue, changerDeJour, faireAujourdhui, joursPourDeplacer, retablirPrevue, supprimerPrevue } from '../plan/donnees'
import { nouvelId } from '../seances/donnees'
import { RAISONS, type Raison, type Seance, type SeancePrevue } from '../types'
import { useMessagerie } from '../messages/messagerie'
import { CHEMIN_MESSAGES } from '../messages/EcranMessages'
import { ControleSeance } from '../forme/ControleSeance'

/** Fiche d'une séance prévue (déroulé, envoi, nutrition, faite, changer de jour, annuler) : monte du bas depuis la Semaine. */
export function DetailSeance({ p, jours, prevues, onFermer, onMessage }: {
  p: SeancePrevue; jours: string[]; prevues: SeancePrevue[]; onFermer: () => void; onMessage: (m: string[]) => void
}) {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'actions' | 'annuler' | 'confirmer' | 'modifier' | 'jour'>('actions')
  const nutrition = useNutritionEffort()
  // Relié à un entraîneur : « En parler à … » ouvre Messages avec cette séance jointe (7/12/2026)
  const { moi, liens } = useMessagerie()
  const entraineur = liens.find((l) => l.athlete_id === moi)
  const [raison, setRaison] = useState<Raison>()
  const [supprimerOk, setSupprimerOk] = useState(false)
  const [plus, setPlus] = useState(false)
  const possibles = useLiveQuery(() => (mode === 'annuler' ? joursPourDeplacer(p) : Promise.resolve([])), [mode, p.id, p.date])
  const nomJour = (d: string) => depuisJour(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })
  // Séance manquée ces 3 derniers jours : la faire aujourd'hui (23/11/2026), même depuis la semaine d'avant
  const rattrapable = p.date < aujourdhui() && p.date >= decalerJour(aujourdhui(), -3) && (p.statut === 'prevue' || p.statut === 'non-faite') && p.sport === 'velo'
  // Séance faite (audit visuel du 22/12/2026) : ce que tu as fait d'abord, le prévu replié dessous
  const faite = useLiveQuery(async () => (p.statut === 'faite' ? (await db.seances.where('date').equals(p.date).toArray()).find((x) => x.prevueId === p.id) ?? null : null), [p.id, p.statut, p.date])
  const [voirPrevu, setVoirPrevu] = useState(false)
  const prevuReplie = !!faite && !p.realiseDifferent && !voirPrevu
  const duJour = useLiveQuery(async () => (rattrapable ? (await db.prevues.where('date').equals(aujourdhui()).toArray()).filter((x) => x.statut === 'prevue' && x.sport === 'velo') : []), [rattrapable])

  if (mode === 'modifier')
    return (
      <Feuille titre="Modifier la séance" onFermer={onFermer}>
        <FormulairePrevue initiale={p} jours={jours} onTermine={onFermer} />
      </Feuille>
    )

  return (
    <Feuille titre={p.titre} onFermer={onFermer}>
      {p.realiseDifferent && (
        <div className="mb-3 rounded-xl border border-[#facc15]/40 bg-[#facc15]/10 p-3 text-sm">
          <p className="text-[13px] font-semibold text-texte-2">Réalisé</p>
          <p><IconeSport sport={p.sport} />{p.titreRealise ?? 'Séance faite'}</p>
          <p className="mt-1.5 text-xs text-texte-2">Réalisé différent : seuls tes kJ comptent. Sa FC, sa dérive, ta progression et tes victoires l’ignorent.<Aide titre="Réalisé différent" texte={AIDES.realiseDifferent} /></p>
          <button type="button" className="presse mt-2.5 min-h-12 w-full rounded-xl border border-bordure bg-surface-2 py-3 text-sm font-semibold" onClick={async () => { await enregistrer(db.prevues, { ...p, realiseDifferent: false }); onFermer() }}>C’était bien la séance prévue</button>
          <p className="mt-2 text-[13px] font-semibold text-texte-2">Prévu</p>
        </div>
      )}
      {faite && !p.realiseDifferent && (
        <div className="mb-3 rounded-xl bg-surface-2 p-3">
          <p className="flex items-baseline justify-between text-[13px] font-semibold text-texte-2">
            <span>Ce que tu as fait</span>
            <span className="font-normal text-texte-3">{duree(Math.round(faite.dureeSec / 60))}{faite.kj ? ` · ${faite.kj} kJ` : ''}</span>
          </p>
          {faite.controle ? <div className="mt-2"><ControleSeance s={{ ...faite, controle: faite.controle }} /></div>
            : <p className="mt-1 text-sm text-texte-3">Watts par bloc : pas encore reçus.</p>}
        </div>
      )}
      {faite && !p.realiseDifferent && (
        <button type="button" className="mb-1 flex min-h-10 w-full items-center justify-between text-sm font-semibold text-texte-2" onClick={() => setVoirPrevu(!voirPrevu)}>
          <span>Le prévu</span><span className="text-accent">{voirPrevu ? 'Réduire ▴' : 'Voir ▾'}</span>
        </button>
      )}
      {!prevuReplie && (<>
      <p className={`text-sm text-texte-2 ${p.realiseDifferent ? 'line-through' : ''}`}>{duree(p.dureeMin)}{p.kjPrevu ? ` · ${p.kjPrevu} kJ` : ''}</p>
      {/* Une seule phrase courte : avec le déroulé, on retire ce qui répète les watts des blocs (rapport du 3/12/2026) */}
      {p.detail && (() => {
        // Course (13/12/2026) : un seul bloc au déroulé, donc le texte garde ses watts (bosses, 1re heure)
        const course = p.velo?.famille === 'course'
        const t = p.velo?.etapes && !course ? p.detail.split(' · ').map((x) => x.split(', ').filter((y) => !/\d\s?W\b/.test(y)).join(', ')).filter(Boolean).join(' · ') : p.detail
        return t ? <p className="mt-2 text-sm">{t.charAt(0).toUpperCase() + t.slice(1)}</p> : null
      })()}
      {p.velo?.etapes && p.velo.famille !== 'course' && <Deroule etapes={p.velo.etapes} />}
      {p.velo?.etapes && p.statut === 'prevue' && p.date >= aujourdhui() && <BoutonsEnvoi p={p} etapes={p.velo.etapes} />}
      {nutrition && <NutritionSeance p={p} />}
      {p.velo?.pourquoi && <p className="mt-2 text-xs text-texte-3">Pourquoi cette séance : {p.velo.pourquoi}</p>}
      {p.velo?.famille?.startsWith('vtt') && <p className="mt-1 text-xs text-texte-3">Sur le terrain : jugée sur ton effort perçu, pas sur la FC ni les watts.<Aide titre="Sortie VTT sur le terrain" texte={AIDES.vttTerrain} /></p>}
      {p.velo?.famille === 'sprints' && <p className="mt-1 text-xs text-texte-3">Sprints à fond : pas de watts à viser.<Aide titre="Sprints à fond" texte={AIDES.aFond} /></p>}
      {(p.velo?.famille === 'simulation-ligne' || p.velo?.famille === 'cyclo-montees' || p.velo?.famille === 'simulation-xco') && <p className="mt-1 text-xs text-texte-3">Séance de course : séance dure, 48 h sans autre intensité.<Aide titre="Simulation de course" texte={AIDES.simulationCourse} /></p>}
      {p.velo?.famille === 'z2-long' && <p className="mt-1 text-xs text-texte-3">Sortie longue : la plus longue de ta semaine.<Aide titre="Sortie longue" texte={AIDES.sortieLongue} /></p>}
      {!!p.velo?.blocsSv1 && <p className="mt-1 text-xs text-texte-3">Blocs au 1er seuil : haut de ta Z2{p.velo.fcSv1 ? `, FC ${p.velo.fcSv1[0]}-${p.velo.fcSv1[1]}` : ''}, le cœur ne dérive pas.<Aide titre="1er seuil" texte={AIDES.blocsSv1} /></p>}
      {p.velo?.etapes?.some((e) => e.repetition?.etapes.some((x) => x.libelle === 'Sprint à fond')) && <p className="mt-1 text-xs text-texte-3">Sprints à fond, longue récupération.<Aide titre="Sprints" texte={AIDES.sprintsSemaine} /></p>}
      </>)}
      {mode === 'actions' ? (
        <div className="mt-4 space-y-2">
          {/* Annuler l'annulation (25/12/2026) : aujourd'hui ou plus tard */}
          {(p.statut === 'non-faite' || p.statut === 'abandonnee') && p.date >= aujourdhui() && (
            <Bouton onClick={async () => { await retablirPrevue(p); onFermer() }}>Rétablir la séance</Bouton>
          )}
          {/* Muscu (13/11/2026) : la séance détaillée, même si ce n'est pas le jour */}
          {p.muscu && p.statut === 'prevue' && (
            <Bouton onClick={() => navigate(`/entrainement/muscu/${p.id}`)}>Voir la séance{p.date <= aujourdhui() ? ' et la commencer' : ''}</Bouton>
          )}
          {p.statut === 'prevue' && !p.muscu && (
            <Bouton onClick={() => {
              const seance: Seance = { id: nouvelId(), date: p.date <= aujourdhui() ? p.date : aujourdhui(), sport: p.sport, type: p.type, titre: p.titre, dureeSec: p.dureeMin * 60, source: 'manuel', prevueId: p.id, ...(p.velo?.famille?.startsWith('vtt') ? { terrainVtt: true } : {}) }
              navigate('/entrainement/seance/nouvelle', { state: { seance } })
            }}>✓ Faite : saisir</Bouton>
          )}
          {rattrapable && duJour && (duJour.length === 0
            ? <Bouton onClick={async () => { onMessage(await faireAujourdhui(p, 'seule')); onFermer() }}>La faire aujourd'hui</Bouton>
            : (
              <div className="rounded-xl bg-surface-2 p-3">
                <p className="mb-2 text-sm text-texte-2">La faire aujourd'hui ? Tu as déjà {duJour.map((x) => x.titre).join(' et ')}.</p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" className="min-h-11 rounded-lg border border-bordure font-semibold" onClick={async () => { onMessage(await faireAujourdhui(p, 'a-la-place')); onFermer() }}>À la place</button>
                  <button type="button" className="min-h-11 rounded-lg border border-bordure font-semibold" onClick={async () => { onMessage(await faireAujourdhui(p, 'ensemble')); onFermer() }}>Les deux</button>
                </div>
              </div>
            ))}
          {entraineur && (
            <Bouton variante="secondaire" onClick={() => { onFermer(); navigate(CHEMIN_MESSAGES, { state: { seance: { date: p.date, titre: p.titre } } }) }}><MessageCircle className="mr-1.5 inline h-4 w-4 align-[-3px]" strokeWidth={2} aria-hidden />En parler à mon entraîneur</Bouton>
          )}
          {/* Fiche allégée (audit du 16/12/2026) : un seul bouton pour déplacer ou annuler, le reste derrière « ⋯ » */}
          {p.statut === 'prevue' && <Bouton variante="secondaire" onClick={() => setMode('annuler')}>↔ Changer de jour ou annuler</Bouton>}
          {!plus ? (
            <button type="button" className="min-h-11 w-full py-2 text-sm text-texte-3" onClick={() => setPlus(true)}>⋯ Autres actions</button>
          ) : (<>
          {p.statut === 'faite' && !p.realiseDifferent && p.sport === 'velo' && (
            <button type="button" className="presse min-h-12 w-full rounded-xl border border-bordure bg-surface-2 px-4 py-3 text-left text-sm" onClick={async () => { await enregistrer(db.prevues, { ...p, realiseDifferent: true, titreRealise: p.titreRealise ?? 'Autre séance' }); onFermer() }}>
              <b className="block">J’ai fait autre chose que prévu</b>
              <span className="text-xs text-texte-3">Seuls tes kJ compteront : sa FC, sa dérive, ta progression et tes victoires l’ignoreront.</span>
            </button>
          )}
          <Bouton variante="secondaire" onClick={() => setMode('modifier')}>Modifier</Bouton>
          {supprimerOk ? (
            <div className="rounded-xl border border-mauvais/50 p-3 text-sm">
              <p>Supprimer la séance pour de bon (par exemple ajoutée par erreur) ? Elle disparaît de ta semaine.</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button type="button" className="rounded-lg border border-bordure py-2 font-semibold" onClick={() => setSupprimerOk(false)}>Non</button>
                {/* Séance de la saison : gardée « abandonnée » pour ne pas revenir à la prochaine ouverture (audit du 16/12/2026) */}
                <button type="button" className="rounded-lg bg-mauvais py-2 font-semibold text-encre" onClick={async () => { if (p.origine === 'auto') await annulerPrevue(p, 'Perso', 'abandonnee'); else await supprimerPrevue(p.id); onFermer() }}>Oui, supprimer</button>
              </div>
            </div>
          ) : (
            <button type="button" className="w-full py-2 text-mauvais" onClick={() => setSupprimerOk(true)}>Supprimer</button>
          )}
          </>)}
        </div>
      ) : mode === 'jour' ? (
        <div className="mt-4 space-y-2">
          <p className="text-texte-2">Vers quel jour ? Si une séance y est déjà prévue, tu peux échanger les deux, ou les garder le même jour (par exemple du renforcement le jour d'une endurance).</p>
          {/* Jamais un jour déjà passé (audit du 18/11/2026) */}
          {jours.filter((d) => d >= aujourdhui()).map((d) => {
            const la = prevues.filter((x) => x.date === d && x.statut === 'prevue' && x.id !== p.id)
            const jour = <span className="font-semibold capitalize">{depuisJour(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })}</span>
            if (la.length && d !== p.date) {
              return (
                <div key={d} className="rounded-xl border border-bordure px-3 py-2.5 text-sm">
                  <div className="flex items-center justify-between">{jour}<span className="text-texte-2">{la.map((x) => x.titre).join(', ')}</span></div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button type="button" className="rounded-lg border border-bordure py-1.5 font-semibold" onClick={async () => { onMessage(await changerDeJour(p, d)); onFermer() }}>↔ Échanger</button>
                    <button type="button" className="rounded-lg border border-bordure py-1.5 font-semibold" onClick={async () => { onMessage(await changerDeJour(p, d, true)); onFermer() }}>＋ Les deux ce jour</button>
                  </div>
                </div>
              )
            }
            return (
              <button key={d} type="button" disabled={d === p.date}
                onClick={async () => { onMessage(await changerDeJour(p, d)); onFermer() }}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-sm ${d === p.date ? 'border-accent opacity-60' : 'border-bordure'}`}>
                {jour}
                <span className="text-texte-2">{d === p.date ? 'actuel' : 'libre'}</span>
              </button>
            )
          })}
          <button type="button" onClick={() => setMode('annuler')} className="w-full py-2 text-sm text-texte-3">Retour</button>
        </div>
      ) : mode === 'annuler' ? (
        <div className="mt-4 space-y-2">
          <p className="font-semibold">Plutôt la déplacer ?</p>
          {possibles === undefined ? null : possibles.length ? (
            <>
              <p className="text-sm text-texte-2">Jours libres cette semaine{p.intensite === 'haute' ? ' (conseillé : pas de séance dure la veille ni le lendemain)' : ''} :</p>
              {possibles.map((j) => (
                <button key={j.date} type="button" onClick={async () => { onMessage(await changerDeJour(p, j.date)); onFermer() }}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-sm ${j.conseille ? 'border-accent' : 'border-bordure'}`}>
                  <span className="font-semibold capitalize">{nomJour(j.date)}</span>
                  <span className={j.conseille ? 'text-accent' : 'text-texte-3'}>{j.conseille ? (p.intensite === 'haute' ? 'conseillé' : 'libre') : j.note}</span>
                </button>
              ))}
            </>
          ) : (
            <p className="text-sm text-texte-2">Pas de jour libre d'ici dimanche pour la déplacer.</p>
          )}
          {p.date >= aujourdhui() && <button type="button" onClick={() => setMode('jour')} className="w-full rounded-xl border border-bordure py-2.5 text-sm font-semibold">Un autre jour (échanger deux séances)</button>}
          <button type="button" onClick={() => setMode('confirmer')} className="w-full rounded-xl border border-mauvais/50 py-2.5 text-sm font-semibold text-mauvais">Non, l'annuler</button>
          <button type="button" onClick={() => setMode('actions')} className="w-full py-2 text-sm text-texte-3">Retour</button>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <p className="font-semibold">Tu es sûr de l'annuler ?</p>
          <p className="text-sm text-texte-2">
            Elle ne sera pas rattrapée{p.sport === 'velo' && p.kjPrevu ? ` : ${p.kjPrevu} kJ de moins cette semaine` : ''}. La suite de ta saison ne change pas.
            {p.priorite === 'cle' ? ' C’est une séance clé : si tu peux, déplace-la plutôt.' : ''}
          </p>
          <p className="text-texte-2">Pourquoi ?</p>
          <Puces options={RAISONS} valeur={raison} onChoisir={setRaison} />
          <div className="grid grid-cols-2 gap-2">
            <Bouton variante="secondaire" onClick={() => setMode('annuler')}>Non, retour</Bouton>
            <Bouton disabled={!raison} onClick={async () => { onMessage(await annulerPrevue(p, raison!)); onFermer() }}>Oui, annuler</Bouton>
          </div>
        </div>
      )}
    </Feuille>
  )
}
