import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { db } from '../../../core/db'
import { useReglage } from '../../../core/reglages'
import { Bouton } from '../../../core/ui/Bouton'
import { Carte } from '../../../core/ui/Carte'
import { conseilsConnexions } from '../appareils'
import { importerIntervals, relierIntervals, type EtatIntervals } from '../import/intervals'
import { CHEMIN_MESSAGES } from '../messages/EcranMessages'
import { CLE_QUESTIONNAIRE, type EtatQuestionnaire } from './Questionnaire'

/**
 * Écran d'attente (maquette 8 du 13/12/2026) : le questionnaire est parti, l'entraîneur écrit la saison. Il disparaît
 * tout seul quand la saison est déposée sur le compte. Tant qu'Intervals.icu n'est pas relié, on le relie ici.
 */
export function Attente() {
  const [q] = useReglage<EtatQuestionnaire>(CLE_QUESTIONNAIRE, { reponses: {} })
  const relie = useLiveQuery(async () => !!((await db.reglages.get('intervals'))?.valeur as EtatIntervals | undefined)?.relie)
  const envoye = q.envoyeLe ? new Date(q.envoyeLe).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : ''
  const etapes: [string, string, 'fait' | 'ici' | 'apres'][] = [
    ['Questionnaire envoyé', envoye.charAt(0).toUpperCase() + envoye.slice(1), 'fait'],
    ['Ton entraîneur analyse tes réponses', 'Il peut t’écrire pour une précision', 'ici'],
    ['Ta saison est écrite', 'Semaine par semaine, jusqu’à ton objectif', 'apres'],
    ['Tes séances apparaissent ici', 'Et partent sur ta montre ou sur Zwift', 'apres'],
  ]
  return (
    <div className="flex flex-col gap-2.5">
      {relie === false && <RelierIntervals appareils={[...((q.reponses.appareils as string[] | undefined) ?? []), ...['Zwift', 'MyWhoosh'].filter((a) => String(q.reponses.homeTrainer ?? '').includes(a))]} />}
      <Carte>
        <p className="text-[22px] leading-tight font-bold">Ta saison arrive</p>
        <p className="mt-1 mb-4 text-sm text-texte-2">Ton entraîneur lit tes réponses et écrit ta saison à la main. Tu recevras une notification dès qu’elle est prête.</p>
        <ol className="relative grid gap-4 pl-[30px]">
          <span aria-hidden className="absolute top-2 bottom-2 left-[10px] w-[3px] rounded-full" style={{ background: 'linear-gradient(var(--color-bon) 0 22%, var(--color-accent) 22% 45%, var(--color-surface-2) 45%)' }} />
          {etapes.map(([titre, detail, e]) => (
            <li key={titre} className="relative">
              <span aria-hidden className={`absolute top-[3px] -left-[26px] h-[15px] w-[15px] rounded-full border-[3px] border-surface ${e === 'fait' ? 'bg-bon' : e === 'ici' ? 'attente-pouls bg-accent' : 'bg-surface-2'}`} />
              <b className="block text-[15px]">{titre}</b>
              <span className="text-[13px] text-texte-3">{detail}</span>
            </li>
          ))}
        </ol>
      </Carte>
      <Link to={CHEMIN_MESSAGES} className="presse entree flex items-center justify-between gap-3 rounded-[14px] bg-surface p-4">
        <span><b className="block text-[15px]">Une question ?</b><span className="text-[13px] text-texte-3">Écris à ton entraîneur dans Messages</span></span>
        <span className="rounded-full bg-accent px-3 py-1 text-xs font-bold text-encre">Écrire</span>
      </Link>
      <Carte>
        <b className="text-[15px]">En attendant</b>
        <p className="mt-1 text-sm text-texte-2">Roule comme d’habitude, sans forcer. Si ton entraîneur a une question, tu recevras une notification.</p>
      </Carte>
    </div>
  )
}

/** Intervals.icu pas encore relié : les 4 étapes (reprises de l'ancien questionnaire d'arrivée). */
function RelierIntervals({ appareils }: { appareils?: string[] }) {
  const [cle, setCle] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [message, setMessage] = useState<string>()
  const [ouvert, setOuvert] = useState(false)
  const noms = appareils?.map((a) => (a === 'Coros' ? 'COROS' : a)).filter((a) => a !== 'Aucun' && a !== 'Autre')
  const etapes: { titre: string; points: string[]; lien?: [string, string] }[] = [
    { titre: 'Crée ton compte Intervals.icu', points: ['C’est gratuit : inscris-toi avec ton e-mail (ou ton compte Google).', 'Intervals.icu récupère les sorties de presque toutes les montres et compteurs, et les transmet à l’appli et à ton entraîneur.'], lien: ['Ouvrir intervals.icu', 'https://intervals.icu'] },
    { titre: 'Relie ta montre et ton compteur', points: ['Sur Intervals : menu ☰ → Settings → rubrique « Connections ».', ...conseilsConnexions(noms), 'Ne passe pas par Strava : Strava interdit de transmettre tes sorties à d’autres applis.'], lien: ['Ouvrir les réglages Intervals', 'https://intervals.icu/settings'] },
    { titre: 'Copie ta clé', points: ['Toujours dans Settings, tout en bas : « Developer Settings ».', 'À la ligne « API Key », touche « View » (ou « Generate »), puis copie la clé.'] },
    { titre: 'Colle-la ici', points: ['Elle est gardée chiffrée sur le serveur et sert seulement à lire tes sorties (durée, puissance, fréquence cardiaque) et ta VFC de la nuit. Jamais ta trace GPS.'] },
  ]
  return (
    <Carte titre="Relie Intervals.icu · indispensable" className="border-accent!">
      <p className="text-sm text-texte-2">C’est par là que ton entraîneur voit tes séances, et que tes séances arrivent sur ta montre ou sur Zwift. 5 minutes, gratuit.</p>
      {!ouvert && <Bouton className="mt-3" onClick={() => setOuvert(true)}>Le relier maintenant</Bouton>}
      {ouvert && <>
      <ol className="mt-3 space-y-3">
        {etapes.map((e, i) => (
          <li key={e.titre}>
            <b className="text-[15px]">{i + 1}. {e.titre}</b>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-texte-2">{e.points.map((p) => <li key={p}>{p}</li>)}</ul>
            {e.lien && <a href={e.lien[1]} target="_blank" rel="noreferrer" className="mt-2 block rounded-xl bg-surface-2 px-4 py-2.5 text-center text-sm font-semibold text-accent">{e.lien[0]} ↗</a>}
          </li>
        ))}
      </ol>
      <div className="mt-3 space-y-2">
        <input value={cle} onChange={(x) => setCle(x.target.value)} aria-label="Ta clé API Intervals.icu" placeholder="Ta clé API Intervals.icu" autoComplete="off" autoCapitalize="off" spellCheck={false}
          className="block h-12 w-full rounded-xl border border-bordure bg-surface-2 px-3 text-base outline-none focus:border-accent" />
        <Bouton disabled={occupe || cle.trim().length < 10} onClick={async () => {
          setOccupe(true)
          setMessage(undefined)
          try {
            await relierIntervals(cle.trim())
            await importerIntervals().catch(() => {})
          } catch (err) {
            setMessage((err as Error).message)
          } finally {
            setOccupe(false)
          }
        }}>{occupe ? 'Vérification…' : 'Relier Intervals.icu'}</Bouton>
        {message && <p className="text-sm text-mauvais">{message}</p>}
      </div>
      </>}
    </Carte>
  )
}
