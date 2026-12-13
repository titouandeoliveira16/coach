import { ArrowUp, ChevronLeft, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { aujourdhui, jourCourt } from '../../../core/dates'
import { Bouton } from '../../../core/ui/Bouton'
import { Feuille } from '../../../core/ui/Feuille'
import { accuse, cleLien, heureMessage, jourLocal, ligneEtat, nomAutre, nonLus, parJour, titreJour, type Lien, type Message } from './calculs'
import { FicheQuestionnaire } from '../arrivee/FicheQuestionnaire'
import { abandonner, envoyer, marquerLus, rafraichir, renvoyer, repondre, useMessagerie } from './messagerie'

export const CHEMIN_MESSAGES = '/entrainement/messages'
type SeanceJointe = { date: string; titre: string }

/**
 * Onglet Messages (maquette C validée le 7/12/2026) : chez le coaché, sa conversation avec l'entraîneur ; chez
 * l'entraîneur, ses coachés (dernier message, feu du jour, séances de la semaine), puis la conversation choisie.
 */
export function EcranMessages() {
  const { moi, liens, messages } = useMessagerie()
  const { pathname, state, key } = useLocation()
  const actif = pathname === CHEMIN_MESSAGES
  const [ouvert, setOuvert] = useState<string>()
  const [jointe, setJointe] = useState<SeanceJointe>()
  // « En parler à … » depuis une séance : la conversation s'ouvre avec la séance jointe
  useEffect(() => {
    const s = (state as { seance?: SeanceJointe } | null)?.seance
    if (!s) return
    setJointe(s)
    const l = liens.find((x) => x.athlete_id === moi)
    if (l) setOuvert(cleLien(l))
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  // Onglet affiché : nouvelles toutes les 15 s
  useEffect(() => {
    if (!actif) return
    void rafraichir()
    const t = setInterval(() => { if (document.visibilityState === 'visible') void rafraichir() }, 15_000)
    return () => clearInterval(t)
  }, [actif])

  if (!moi || !liens.length) return null
  // Coaché d'un seul entraîneur, sans coachés à lui : directement la conversation
  const seul = liens.length === 1 && liens[0].athlete_id === moi
  const lien = seul ? liens[0] : liens.find((l) => cleLien(l) === ouvert)
  if (lien)
    return <Conversation key={cleLien(lien)} lien={lien} moi={moi} messages={messages.filter((m) => cleLien(m) === cleLien(lien))} actif={actif}
      jointe={jointe} onRetirer={() => setJointe(undefined)} onRetour={seul ? undefined : () => setOuvert(undefined)} />

  return (
    <div className="h-full touch-pan-y space-y-2 overflow-y-auto overscroll-contain pt-1 pb-4">
      {liens.map((l) => {
        const siens = messages.filter((m) => cleLien(m) === cleLien(l)).sort((a, b) => b.cree_le.localeCompare(a.cree_le))
        const dernier = siens[0]
        const n = nonLus(siens, moi)
        const nom = nomAutre(l, moi)
        return (
          <button key={cleLien(l)} type="button" onClick={() => setOuvert(cleLien(l))} className="presse flex w-full items-center gap-3 rounded-2xl bg-surface px-3 py-3 text-left">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-z2 text-lg font-extrabold text-encre">{nom.charAt(0)}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <b className="truncate">{nom}</b>
                {dernier && <span className="shrink-0 text-xs text-texte-3">{jourLocal(dernier.cree_le) === aujourdhui() ? heureMessage(dernier) : jourCourt(jourLocal(dernier.cree_le))}</span>}
              </span>
              <span className={`block truncate text-sm ${n ? 'font-semibold text-texte' : 'text-texte-2'}`}>
                {dernier ? `${dernier.de === moi ? 'Toi : ' : ''}${dernier.seance ? '↳ ' : ''}${dernier.texte}` : 'Pas encore de message'}
              </span>
              {l.coach_id === moi && <span className="block text-xs text-texte-3">{ligneEtat(l.etat, aujourdhui())}</span>}
            </span>
            {n > 0 && <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-encre">{n}</span>}
          </button>
        )
      })}
    </div>
  )
}

function Conversation({ lien, moi, messages, actif, jointe, onRetirer, onRetour }: {
  lien: Lien; moi: string; messages: Message[]; actif: boolean; jointe?: SeanceJointe; onRetirer: () => void; onRetour?: () => void
}) {
  const [texte, setTexte] = useState('')
  const [question, setQuestion] = useState(false)
  const fin = useRef<HTMLDivElement>(null)
  const nom = nomAutre(lien, moi)
  const coach = lien.coach_id === moi
  const auj = aujourdhui()
  const groupes = parJour(messages)
  const recu = accuse(messages, moi, auj)
  const derniers = messages.length ? messages.reduce((a, m) => (m.cree_le > a ? m.cree_le : a), '') : ''
  // Nouveau message : on descend tout en bas ; conversation à l'écran : les messages reçus passent en « lu »
  useEffect(() => {
    if (actif) fin.current?.scrollIntoView({ block: 'end', inline: 'nearest' })
  }, [actif, derniers, messages.length])
  useEffect(() => {
    if (!actif) return
    const lire = () => { if (document.visibilityState === 'visible') void marquerLus(lien) }
    lire()
    document.addEventListener('visibilitychange', lire)
    return () => document.removeEventListener('visibilitychange', lire)
  }, [actif, derniers, lien])

  const partir = () => {
    if (!texte.trim()) return
    void envoyer(lien, texte, jointe ? { seance: jointe } : {})
    setTexte('')
    onRetirer()
  }

  return (
    <div className="flex h-full flex-col">
      {onRetour ? (
        <div className="flex items-center gap-1 pb-2">
          <button type="button" onClick={onRetour} aria-label="Toutes les conversations" className="-ml-2 grid min-h-11 min-w-11 place-items-center text-texte-2"><ChevronLeft size={24} /></button>
          <div className="min-w-0">
            <p className="font-bold">{nom}</p>
            {coach && <p className="truncate text-xs text-texte-3">{ligneEtat(lien.etat, auj)}</p>}
          </div>
        </div>
      ) : (
        <p className="pb-1 text-center text-xs text-texte-3">Avec {nom} · il reçoit une notification à chaque message</p>
      )}
      <div className="-mx-4 min-h-0 flex-1 touch-pan-y space-y-1.5 overflow-y-auto overscroll-contain px-4 pb-3">
        {!messages.length && (
          <p className="mx-auto mt-6 max-w-72 text-center text-sm text-texte-2">
            {coach ? `Écris à ${nom} : il reçoit une notification sur son téléphone.` : `Une question, un ressenti après une séance : écris à ${nom}, il reçoit une notification.`}
          </p>
        )}
        {groupes.map((g) => (
          <div key={g.jour} className="space-y-1.5">
            <p className="pt-2 pb-0.5 text-center text-xs font-semibold text-texte-3 first-letter:uppercase">{titreJour(g.jour, auj)}</p>
            {g.messages.map((m) => <Bulle key={m.id} m={m} moi={moi} nom={nom} accuse={recu?.id === m.id ? recu.texte : undefined} />)}
          </div>
        ))}
        <div ref={fin} />
      </div>
      <div className="-mx-4 border-t border-bordure bg-fond px-3 pt-2 pb-2.5">
        {jointe && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-1.5 text-sm">
            <span className="min-w-0 truncate"><span className="text-texte-3">↳ </span><b>{jourCourt(jointe.date)}</b> · {jointe.titre}</span>
            <button type="button" onClick={onRetirer} aria-label="Retirer la séance" className="grid min-h-8 min-w-8 place-items-center text-texte-3"><X size={18} /></button>
          </div>
        )}
        <div className="flex items-end gap-2">
          {coach && <button type="button" onClick={() => setQuestion(true)} aria-label="Poser une question à choix" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-2 text-lg font-bold text-accent">?</button>}
          <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={Math.min(5, Math.max(1, texte.split('\n').length, Math.ceil(texte.length / 34)))}
            placeholder={`Écrire à ${nom}…`} maxLength={2000} className="min-h-10 flex-1 resize-none rounded-2xl border border-bordure bg-surface-2 px-3.5 py-2 text-base leading-snug" />
          <button type="button" onClick={partir} disabled={!texte.trim()} aria-label="Envoyer" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-encre disabled:opacity-30"><ArrowUp size={22} strokeWidth={2.6} /></button>
        </div>
      </div>
      {question && <NouvelleQuestion nom={nom} onFermer={() => setQuestion(false)} onEnvoyer={(t, choix) => { void envoyer(lien, t, { question: { choix: choix.map((titre) => ({ titre })) } }); setQuestion(false) }} />}
    </div>
  )
}

function Bulle({ m, moi, nom, accuse }: { m: Message; moi: string; nom: string; accuse?: string }) {
  const mien = m.de === moi
  return (
    <div className={`flex flex-col ${mien ? 'items-end' : 'items-start'}`}>
      <div className={`max-w-[84%] rounded-[20px] px-3.5 py-2 text-[15px] leading-snug ${mien ? 'rounded-br-md bg-accent text-encre' : 'rounded-bl-md bg-surface-2'} ${m.envoi ? 'opacity-60' : ''}`}>
        {m.seance && <span className={`mb-0.5 block text-xs font-semibold ${mien ? 'opacity-75' : 'text-accent-clair'}`}>↳ {jourCourt(m.seance.date)} · {m.seance.titre}</span>}
        {m.question && <span className={`mb-0.5 block text-xs font-bold ${mien ? 'opacity-75' : 'text-accent-clair'}`}>Question</span>}
        {m.questionnaire ? <FicheQuestionnaire q={m.questionnaire} nom={nom} mien={mien} /> : <p className="break-words whitespace-pre-wrap">{m.texte}</p>}
        {m.question && <Choix m={m} mien={mien} />}
        <span className={`mt-0.5 block text-right text-[11px] ${mien ? 'opacity-60' : 'text-texte-3'}`}>{heureMessage(m)}</span>
      </div>
      {m.envoi === 'echec' && (
        <p className="mt-0.5 text-xs text-mauvais">
          Pas parti (pas de réseau ?) · <button type="button" className="font-semibold underline" onClick={() => void renvoyer(m)}>Réessayer</button> · <button type="button" className="underline" onClick={() => abandonner(m)}>Supprimer</button>
        </p>
      )}
      {m.envoi === 'en-cours' && <p className="mt-0.5 text-xs text-texte-3">Envoi…</p>}
      {accuse && <p className="mt-0.5 text-xs text-texte-3">{accuse}</p>}
      {m.question && mien && !m.reponse && <p className="mt-0.5 text-xs text-texte-3">{nom} n’a pas encore répondu</p>}
    </div>
  )
}

/** Choix d'une question : le destinataire touche sa réponse (une fois) ; ensuite, la réponse est cochée. */
function Choix({ m, mien }: { m: Message; mien: boolean }) {
  const choisi = m.reponse?.choix
  const libre = !mien && !choisi
  return (
    <div className="mt-1.5 space-y-1.5">
      {m.question!.choix.map((c) => (
        <button key={c.titre} type="button" disabled={!libre} onClick={() => void repondre(m, c.titre)}
          className={`block w-full rounded-xl border-[1.5px] px-3 py-2 text-left text-sm font-semibold disabled:cursor-default ${
            mien ? `border-encre/25 ${choisi === c.titre ? 'bg-encre/15' : ''}` : choisi === c.titre ? 'border-accent' : 'border-bordure'} ${choisi && choisi !== c.titre ? 'opacity-50' : ''}`}>
          <span className="flex justify-between gap-2">{c.titre}{choisi === c.titre && <span>✓</span>}</span>
          {c.detail && <span className="mt-0.5 block text-xs font-normal opacity-80">{c.detail}</span>}
        </button>
      ))}
    </div>
  )
}

/** Question à choix (entraîneur) : le coaché répond d'un geste, la réponse revient dans la conversation. */
function NouvelleQuestion({ nom, onFermer, onEnvoyer }: { nom: string; onFermer: () => void; onEnvoyer: (texte: string, choix: string[]) => void }) {
  const [texte, setTexte] = useState('')
  const [choix, setChoix] = useState(['', ''])
  const remplis = choix.map((c) => c.trim()).filter(Boolean)
  const ok = texte.trim() && remplis.length >= 2 && new Set(remplis).size === remplis.length
  return (
    <Feuille titre={`Question à ${nom}`} onFermer={onFermer}>
      <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={2} maxLength={500} placeholder="Ta question" className="w-full rounded-xl border border-bordure bg-surface-2 px-3 py-2 text-base" />
      <p className="mt-3 mb-1.5 text-sm text-texte-2">Ses réponses possibles (2 à 4)</p>
      <div className="space-y-2">
        {choix.map((c, i) => (
          <input key={i} value={c} maxLength={80} onChange={(e) => setChoix(choix.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`Choix ${i + 1}`}
            className="w-full rounded-xl border border-bordure bg-surface-2 px-3 py-2.5 text-base" />
        ))}
      </div>
      {choix.length < 4 && <button type="button" onClick={() => setChoix([...choix, ''])} className="mt-2 min-h-10 text-sm font-semibold text-accent">+ Un autre choix</button>}
      <Bouton className="mt-3" disabled={!ok} onClick={() => onEnvoyer(texte.trim(), remplis)}>Envoyer la question</Bouton>
    </Feuille>
  )
}
