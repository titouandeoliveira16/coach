import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { db } from '../../../core/db'
import { aujourdhui, depuisJour } from '../../../core/dates'
import { useReglage } from '../../../core/reglages'
import { depuis, pluriel } from '../../../core/format'
import { useSynchro } from '../../../core/synchro'
import { Bouton } from '../../../core/ui/Bouton'
import { Repliable } from '../../../core/ui/Repliable'
import { delierIntervals, etatIntervalsServeur, importerIntervals, relierIntervals, type EtatIntervals } from '../import/intervals'

const champ = 'w-full rounded-xl border border-bordure bg-surface-2 px-4 py-3 outline-none focus:border-accent'

/** Intervals.icu : import automatique des séances et des données Garmin (VFC, pouls au repos, sommeil, poids). */
export function SectionIntervals() {
  const { session } = useSynchro()
  const etat = useLiveQuery(async () => ((await db.reglages.get('intervals'))?.valeur as EtatIntervals | undefined) ?? {})
  const [connecte, setConnecte] = useState<boolean>()
  const [cle, setCle] = useState('')
  const [athlete, setAthlete] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [message, setMessage] = useState<string>()

  useEffect(() => {
    if (session) etatIntervalsServeur().then((e) => setConnecte(e.connecte)).catch((e) => setMessage((e as Error).message))
  }, [session])

  const agir = async (action: () => Promise<string | void>) => {
    setOccupe(true)
    setMessage(undefined)
    try {
      const m = await action()
      if (m) setMessage(m)
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      setOccupe(false)
    }
  }

  const importer = () =>
    agir(async () => {
      const r = await importerIntervals((n) => setMessage(`${pluriel(n, 'séance importée', 'séances importées')}…`))
      const morceaux = [`✓ ${pluriel(r.seances, 'séance')}`, `${pluriel(r.mesures, 'jour')} de données de ta montre`]
      const strava = r.viaStrava ? ` · ${pluriel(r.viaStrava, 'activité venant de Strava ignorée', 'activités venant de Strava ignorées')} : relie ta montre et Zwift directement à Intervals.` : ''
      return `${morceaux.join(' et ')} importés.${strava}`
    })

  return (
    <Repliable titre="Intervals.icu" libelle="Gérer" resume={!session ? 'Connecte-toi à ton compte' : connecte ? <span className="text-nutrition">✓ Relié{etat?.dernierImport ? ` · dernier import ${depuis(etat.dernierImport)}` : ''}</span> : connecte === false ? 'Pas encore relié' : ''}>
      {!session ? (
        <p className="text-sm text-texte-2">Connecte-toi à ton compte (Réglages → L'appli → Compte) pour relier Intervals.icu.</p>
      ) : connecte ? (
        <div className="space-y-2">
          <p className="text-sm text-nutrition">✓ Intervals.icu relié{etat?.dernierImport ? ` · dernier import ${depuis(etat.dernierImport)}` : ''}</p>
          <Bouton disabled={occupe} onClick={importer}>
            {occupe ? 'Import en cours…' : etat?.dernierImport ? 'Synchroniser maintenant' : 'Importer mes 3 derniers mois'}
          </Bouton>
          <button type="button" className="w-full py-2 text-sm text-texte-3" disabled={occupe}
            onClick={() => confirm('Délier Intervals.icu ? Les données déjà importées restent.') && agir(async () => { await delierIntervals(); setConnecte(false) })}>
            Délier Intervals.icu
          </button>
          <NouvelleMontre />
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-texte-2">
            Importe automatiquement tes séances (Garmin, Zwift…) et les données de ta montre : VFC, pouls au repos, sommeil, poids.
            Ta clé reste chiffrée sur le serveur, jamais dans l'appli. Aucune trace GPS n'est récupérée.
          </p>
          <input placeholder="Clé API (Settings → Developer Settings)" value={cle} onChange={(e) => setCle(e.target.value)}
            autoComplete="off" autoCapitalize="off" spellCheck={false} className={champ} />
          <input placeholder="ID athlète, par exemple i123456 (facultatif)" value={athlete} onChange={(e) => setAthlete(e.target.value)}
            autoComplete="off" autoCapitalize="off" spellCheck={false} className={champ} />
          <Bouton disabled={occupe || cle.trim().length < 10} onClick={() => agir(async () => {
            const r = await relierIntervals(cle.trim(), athlete.trim() || undefined)
            setConnecte(true)
            setCle('')
            return `✓ Relié${r.nom ? ` au compte de ${r.nom}` : ''}. Lance maintenant l'import.`
          })}>
            {occupe ? 'Vérification…' : 'Relier Intervals.icu'}
          </Bouton>
        </div>
      )}
      {message && <p className="mt-2 text-sm text-texte-2">{message}</p>}
    </Repliable>
  )
}

/**
 * Nouvelle montre (audit du 18/11/2026) : chaque montre mesure la VFC et le pouls à sa façon. Ta normale repart de zéro,
 * sinon le feu restait orange des semaines.
 */
function NouvelleMontre() {
  const [montre, modifier] = useReglage<{ depuis?: string }>('montre', {})
  const [demande, setDemande] = useState(false)
  if (demande) return (
    <div className="rounded-xl border-[1.5px] border-attention/50 p-3 text-sm">
      <p className="text-texte-2">Ta normale de VFC et de pouls au repos repart de zéro à partir d'aujourd'hui : 2 semaines d'apprentissage, pendant lesquelles le feu ne juge que ton ressenti et ta nuit.</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" className="rounded-xl bg-accent py-2.5 font-semibold text-encre" onClick={async () => { await modifier({ depuis: aujourdhui() }); setDemande(false) }}>Oui, nouvelle montre</button>
        <button type="button" className="rounded-xl border border-bordure py-2.5 font-semibold text-texte-2" onClick={() => setDemande(false)}>Annuler</button>
      </div>
    </div>
  )
  return (
    <button type="button" className="w-full py-2 text-sm text-texte-3" onClick={() => setDemande(true)}>
      J'ai changé de montre{montre.depuis ? ` (dernière fois le ${depuisJour(montre.depuis).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })})` : ''}
    </button>
  )
}
