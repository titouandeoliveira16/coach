import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { aujourdhui } from '../../../core/dates'
import { db } from '../../../core/db'
import { enregistrer } from '../../../core/stockage'
import { Carte } from '../../../core/ui/Carte'

/** Clé du réglage qui porte la question (déposée par le serveur sur le compte, jamais dans le code). */
export const CLE_QUESTION = 'question'

export interface Question {
  id: string
  /** Qui pose la question (« Titouan ») */
  de?: string
  texte: string
  detail?: string
  choix: { titre: string; detail?: string }[]
  reponse?: { choix: string; mot?: string; le: string }
}

/** Lit la question du compte ; null si absente ou mal formée. */
export function lireQuestion(v: unknown): Question | null {
  const q = v as Question | undefined
  if (!q || typeof q.texte !== 'string' || !Array.isArray(q.choix) || !q.choix.length) return null
  return q
}

/**
 * Question de l'entraîneur (7/12/2026) : déposée sur le compte, elle s'affiche en haut d'Aujourd'hui ; un choix, un mot
 * facultatif, « Envoyer ». La réponse repart avec la synchro ; le jour même, la carte dit « Réponse envoyée », puis disparaît.
 */
export function CarteQuestion() {
  const ligne = useLiveQuery(() => db.reglages.get(CLE_QUESTION), [], null)
  const [choisi, setChoisi] = useState<string | null>(null)
  const [mot, setMot] = useState('')
  const q = lireQuestion(ligne?.valeur)
  if (!q) return null
  if (q.reponse) {
    if (q.reponse.le.slice(0, 10) !== aujourdhui()) return null
    return (
      <Carte className="border-accent!">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent font-extrabold text-encre">✓</span>
          <div>
            <p className="font-bold">Réponse envoyée : {q.reponse.choix}</p>
            <p className="text-sm text-texte-2">{q.de ?? 'Ton entraîneur'} adapte ta saison, tu la retrouveras ici.</p>
          </div>
        </div>
      </Carte>
    )
  }
  const envoyer = () => {
    if (!choisi) return
    const reponse = { choix: choisi, ...(mot.trim() ? { mot: mot.trim().slice(0, 500) } : {}), le: new Date().toISOString() }
    void enregistrer(db.reglages, { id: CLE_QUESTION, valeur: { ...q, reponse } })
  }
  return (
    <Carte className="border-accent!">
      <p className="text-xs font-bold text-accent">Question de {q.de ?? 'ton entraîneur'}</p>
      <p className="mt-1 text-[17px] leading-snug font-bold">{q.texte}</p>
      {q.detail && <p className="mt-1 text-sm text-texte-2">{q.detail}</p>}
      <div className="mt-1">
        {q.choix.map((c) => (
          <button key={c.titre} type="button" onClick={() => setChoisi(c.titre)} aria-pressed={choisi === c.titre}
            className={`mt-2 block w-full rounded-xl border-[1.5px] px-3 py-2.5 text-left ${choisi === c.titre ? 'border-accent bg-surface-2' : 'border-bordure bg-surface-2'}`}>
            <span className="flex justify-between gap-2 font-semibold">{c.titre}{choisi === c.titre && <span className="text-accent">✓</span>}</span>
            {c.detail && <span className="mt-0.5 block text-[13px] leading-snug text-texte-2">{c.detail}</span>}
          </button>
        ))}
      </div>
      <textarea value={mot} onChange={(e) => setMot(e.target.value)} rows={2} placeholder="Un mot à ajouter (facultatif)"
        className="mt-2.5 w-full rounded-xl border border-bordure bg-surface-2 px-3 py-2 text-base" />
      <button type="button" onClick={envoyer} disabled={!choisi}
        className="mt-2 w-full rounded-xl bg-accent py-3 font-bold text-encre disabled:opacity-40">Envoyer</button>
    </Carte>
  )
}
