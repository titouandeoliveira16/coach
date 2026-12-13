import { useState } from 'react'
import { useReglage } from '../../../core/reglages'
import { db } from '../../../core/db'
import { enregistrer } from '../../../core/stockage'
import type { Profil } from '../../../core/profil'
import { Bouton } from '../../../core/ui/Bouton'
import { Carte } from '../../../core/ui/Carte'
import { lireNombre } from '../../../core/format'
import type { Lien } from '../messages/calculs'
import { envoyerQuestionnaire } from '../messages/messagerie'
import {
  DUREES_JOUR, ETAPES, JE_NE_SAIS_PAS, NOMS_JOURS, etatEtape, etapeFinie, libelleDuree, preparerEnvoi, premiereEtapeOuverte, profilDepuis, resumeEtape,
  texteReponse, type Jours, type Question, type Reponses, type Valeur,
} from './questions'

/** Réglage « questionnaire » : réponses gardées au fur et à mesure (on reprend plus tard, même sur un autre appareil). */
export interface EtatQuestionnaire {
  reponses: Reponses
  /** Étape affichée : absente = écran de début ; ETAPES.length = « Tout est bon ? » */
  etape?: number
  autre?: string
  envoyeLe?: string
}
export const CLE_QUESTIONNAIRE = 'questionnaire'

const champ = 'block h-12 w-full min-w-0 rounded-xl border border-bordure bg-surface-2 px-3 text-base outline-none focus:border-accent'

/** Questionnaire d'arrivée (maquettes du 13/12/2026) : une question à la fois, comme le questionnaire du matin. */
export function Questionnaire({ lien }: { lien: Lien }) {
  const [etat, modifier] = useReglage<EtatQuestionnaire>(CLE_QUESTIONNAIRE, { reponses: {} })
  const r: Reponses = { prenom: lien.nom_athlete, ...etat.reponses }
  const [edite, setEdite] = useState<string>()
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string>()
  const allerA = (etape: number | undefined) => { setEdite(undefined); void modifier({ etape }); window.scrollTo(0, 0) }
  const repondre = (cle: string, v: Valeur | undefined) => { setEdite(undefined); void modifier({ reponses: { ...r, [cle]: v } }) }

  const coque = (titre: string, droite: string | undefined, contenu: React.ReactNode, bas?: React.ReactNode) => (
    <div className="pt-sur mx-auto flex min-h-[100dvh] max-w-lg flex-col gap-2.5 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex items-baseline justify-between gap-2 pt-3 pb-1">
        <h1 className="text-[26px] font-extrabold tracking-[-.01em]">{titre}</h1>
        {droite && <span className="text-sm text-texte-3">{droite}</span>}
      </div>
      {contenu}
      {bas && <div className="mt-auto pt-2">{bas}</div>}
    </div>
  )

  // Écran de début
  if (etat.etape === undefined)
    return coque('Avant ta saison', undefined, (
      <>
        <Carte>
          <p className="text-[15px]">Ton entraîneur écrit ta saison <b>à la main</b>, à partir de tes réponses. Plus elles sont justes, plus ta saison te ressemble.</p>
          <p className="mt-2.5 text-xs text-texte-3">{ETAPES.length} étapes · environ 10 minutes · tu peux t’arrêter et reprendre plus tard</p>
        </Carte>
        <Carte className="py-1.5!">
          {ETAPES.map((e, i) => (
            <div key={e.titre} className={`flex justify-between gap-3 py-2.5 text-[15px] ${i ? 'border-t border-bordure' : ''}`}>
              <span>{e.titre}</span>
              <span className="text-sm text-texte-3">{etapeFinie(e, r) ? '✓' : `${etatEtape(e, r).questions.length} questions`}</span>
            </div>
          ))}
        </Carte>
        <p className="px-1 text-xs text-texte-3">« Je ne sais pas » est souvent possible : ne cherche pas, ton entraîneur fera avec.</p>
      </>
    ), <Bouton onClick={() => allerA(Object.keys(etat.reponses).length ? Math.min(premiereEtapeOuverte(r), ETAPES.length) : 0)}>{Object.keys(etat.reponses).length ? 'Reprendre' : 'Commencer'}</Bouton>)

  // Tout est bon ? puis envoi
  if (etat.etape >= ETAPES.length)
    return coque('Tout est bon ?', undefined, (
      <>
        <Progression n={ETAPES.length} />
        <Carte className="py-1!">
          {ETAPES.map((e, i) => (
            <button key={e.titre} type="button" onClick={() => allerA(i)} className={`presse flex w-full items-center justify-between gap-3 py-2.5 text-left text-sm ${i ? 'border-t border-bordure' : ''}`}>
              <span className="min-w-0"><b className="block">{e.titre}</b><span className="block truncate text-texte-2">{resumeEtape(e, r) || '—'}</span></span>
              <span className="shrink-0 font-semibold text-accent">Modifier</span>
            </button>
          ))}
        </Carte>
        <label className="block">
          <span className="mb-1 block text-sm text-texte-2">Autre chose que ton entraîneur doit savoir ? (facultatif)</span>
          <textarea value={etat.autre ?? ''} onChange={(e) => void modifier({ autre: e.target.value })} rows={3} maxLength={2000}
            placeholder="Ex. : je pars en stage à Pâques…" className="w-full rounded-xl border border-bordure bg-surface-2 px-3 py-2 text-base" />
        </label>
        {erreur && <p className="text-sm text-mauvais">{erreur}</p>}
      </>
    ), (
      <Bouton disabled={occupe || premiereEtapeOuverte(r) < ETAPES.length} onClick={async () => {
        setOccupe(true)
        setErreur(undefined)
        try {
          const le = new Date().toISOString()
          await envoyerQuestionnaire(lien, `📋 Mon questionnaire est rempli : mes réponses sont dans la fiche.`, preparerEnvoi(r, etat.autre ?? '', le))
          await modifier({ envoyeLe: le, reponses: r })
          await remplirProfil(r)
        } catch (e) {
          setErreur((e as Error).message)
        } finally {
          setOccupe(false)
        }
      }}>{occupe ? 'Envoi…' : premiereEtapeOuverte(r) < ETAPES.length ? `Il reste l’étape « ${ETAPES[premiereEtapeOuverte(r)].titre} »` : 'Envoyer à ton entraîneur'}</Bouton>
    ))

  // Une étape
  const i = etat.etape
  const e = ETAPES[i]
  const { questions, suivante } = etatEtape(e, r)
  const enCours = questions.find((q) => q.cle === edite) ?? suivante
  const n = enCours ? questions.indexOf(enCours) + 1 : questions.length
  const faites = questions.filter((q) => q !== enCours && r[q.cle] !== undefined)
  const notes = questions.map((q) => q.note?.(r)).filter((x) => x !== undefined)
  return coque(e.titre, `${i + 1} / ${ETAPES.length}`, (
    <>
      <Progression n={i} />
      <Carte>
        {faites.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {faites.map((q) => (
              <button key={q.cle} type="button" onClick={() => setEdite(q.cle)} className="presse max-w-full truncate rounded-full bg-surface-2 px-3 py-1.5 text-[13px] text-texte-2">
                {texteReponse(q, r[q.cle])}
              </button>
            ))}
          </div>
        )}
        {enCours ? (
          <div className={faites.length ? 'mt-3 border-t border-bordure pt-2.5' : ''}>
            <p className="text-xs text-texte-3">Question {n} sur {questions.length}</p>
            <div className="mt-1 mb-2.5 flex flex-wrap items-center gap-2">
              <p className="text-[19px] leading-tight font-bold">{enCours.libelle}</p>
              {enCours.badge && <span className="rounded-full bg-accent px-2 py-0.5 text-[11.5px] font-bold text-encre">{enCours.badge}</span>}
            </div>
            {enCours.aide && <p className="-mt-1 mb-2.5 text-sm text-texte-2">{enCours.aide}</p>}
            <Champ key={enCours.cle} q={enCours} valeur={r[enCours.cle]} onRepondre={(v) => repondre(enCours.cle, v)} />
          </div>
        ) : (
          <p className="mt-2 text-sm text-texte-2">Étape finie : touche une réponse pour la modifier.</p>
        )}
      </Carte>
      {notes.map((x) => (
        <div key={x.texte} className={`rounded-[14px] px-3.5 py-3 text-sm leading-snug ${x.ton === 'attention' ? 'bg-attention/15' : 'bg-accent-doux'}`}>
          {x.titre && <b className={x.ton === 'attention' ? 'text-attention' : ''}>{x.titre} </b>}{x.texte}
        </div>
      ))}
      {faites.length > 0 && enCours && <p className="px-1 text-xs text-texte-3">Touche une réponse pour la modifier.</p>}
    </>
  ), (
    <div className="flex gap-2">
      <Bouton variante="secondaire" className="flex-1" onClick={() => allerA(i ? i - 1 : undefined)}>Retour</Bouton>
      <Bouton className="flex-[2]" disabled={!etapeFinie(e, r)} onClick={() => allerA(i + 1)}>{i === ETAPES.length - 1 ? 'Relire' : 'Suivant'}</Bouton>
    </div>
  ))
}

function Progression({ n }: { n: number }) {
  return (
    <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${ETAPES.length}, 1fr)` }}>
      {ETAPES.map((e, i) => <i key={e.titre} className={`h-[5px] rounded-full ${i < n ? 'bg-accent' : 'bg-surface-2'}`} />)}
    </div>
  )
}

const choixClasse = (pris: boolean) =>
  `presse flex min-h-12 w-full items-center justify-between gap-2 rounded-[14px] px-3.5 py-2.5 text-left text-[15px] ${pris ? 'bg-accent-doux font-semibold outline-2 outline-accent' : 'bg-surface-2'}`

/** La réponse à une question, selon son type. */
function Champ({ q, valeur, onRepondre }: { q: Question; valeur: Valeur | undefined; onRepondre: (v: Valeur | undefined) => void }) {
  const [texte, setTexte] = useState(typeof valeur === 'string' || typeof valeur === 'number' ? (valeur === JE_NE_SAIS_PAS ? '' : String(valeur)) : '')
  const [liste, setListe] = useState<string[]>(Array.isArray(valeur) ? valeur : [])
  const [jours, setJours] = useState<Jours>(valeur && typeof valeur === 'object' && !Array.isArray(valeur) ? valeur : { min: [0, 0, 0, 0, 0, 0, 0] })
  const nsp = q.nsp && <button type="button" className={`${choixClasse(valeur === JE_NE_SAIS_PAS)} text-texte-3!`} onClick={() => onRepondre(JE_NE_SAIS_PAS)}>{JE_NE_SAIS_PAS}{valeur === JE_NE_SAIS_PAS && <span>✓</span>}</button>
  const passer = q.facultatif && <Bouton variante="secondaire" className="flex-1" onClick={() => onRepondre('')}>Passer</Bouton>

  if (q.type === 'choix')
    return (
      <div className="grid gap-2">
        {q.options!.map((o) => <button key={o} type="button" className={choixClasse(valeur === o)} onClick={() => onRepondre(o)}>{o}{valeur === o && <span>✓</span>}</button>)}
        {nsp}
      </div>
    )

  if (q.type === 'multi') {
    const seuls = ['Aucun', JE_NE_SAIS_PAS]
    const basculer = (o: string) => setListe(liste.includes(o) ? liste.filter((x) => x !== o) : seuls.includes(o) ? [o] : [...liste.filter((x) => !seuls.includes(x)), o])
    return (
      <>
        <div className="flex flex-wrap gap-2">
          {q.options!.map((o) => (
            <button key={o} type="button" onClick={() => basculer(o)}
              className={`presse min-h-11 rounded-full px-4 text-[15px] ${liste.includes(o) ? 'bg-accent font-semibold text-encre' : 'bg-surface-2'}`}>{o}</button>
          ))}
        </div>
        <Bouton className="mt-3" disabled={!liste.length} onClick={() => onRepondre(liste)}>Valider</Bouton>
      </>
    )
  }

  if (q.type === 'jours') {
    const choisir = (j: number, m: number) => {
      const min = jours.min.map((x, k) => (k === j ? m : x))
      // Toucher à nouveau la durée choisie : ce jour devient celui de la sortie longue (ou ne l'est plus)
      const longue = m > 0 && jours.min[j] === m ? (jours.longue === j ? undefined : j) : jours.longue === j && m === 0 ? undefined : jours.longue
      setJours({ min, longue })
    }
    return (
      <>
        <div className="grid gap-1.5">
          {NOMS_JOURS.map((nom, j) => (
            <div key={nom} className="grid grid-cols-[2.4rem_1fr] items-center gap-2">
              <b className="text-sm">{nom}</b>
              <div className="grid grid-cols-5 rounded-[10px] bg-surface-2 p-0.5 text-center text-xs">
                {DUREES_JOUR.map((m) => (
                  <button key={m} type="button" onClick={() => choisir(j, m)}
                    className={`min-h-9 rounded-lg whitespace-nowrap ${jours.min[j] === m ? (m === 0 ? 'bg-fond font-semibold text-texte-2' : jours.longue === j ? 'bg-z2 font-bold text-encre' : 'bg-accent font-bold text-encre') : 'text-texte-3'}`}>
                    {libelleDuree(m)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <Bouton className="mt-3" disabled={!jours.min.some((m) => m > 0)} onClick={() => onRepondre(jours)}>Valider</Bouton>
      </>
    )
  }

  if (q.type === 'nombre') {
    const v = lireNombre(texte)
    const ok = v !== undefined && (q.min === undefined || v >= q.min) && (q.max === undefined || v <= q.max)
    return (
      <>
        <div className="flex items-center gap-2">
          <input inputMode="decimal" value={texte} onChange={(x) => setTexte(x.target.value)} aria-label={q.libelle} className={champ} />
          {q.unite && <span className="shrink-0 text-texte-2">{q.unite}</span>}
        </div>
        <div className="mt-2.5 grid gap-2">
          <Bouton disabled={!ok} onClick={() => onRepondre(Math.round(v! * 10) / 10)}>Valider</Bouton>
          {nsp}
          {passer}
        </div>
      </>
    )
  }

  // Texte court ou long, date
  const ok = q.type === 'date' ? /^\d{4}-\d{2}-\d{2}$/.test(texte) : texte.trim().length > 0
  return (
    <>
      {q.type === 'long'
        ? <textarea value={texte} onChange={(x) => setTexte(x.target.value)} rows={3} maxLength={1000} aria-label={q.libelle} className="w-full rounded-xl border border-bordure bg-surface-2 px-3 py-2 text-base" />
        : <input type={q.type === 'date' ? 'date' : 'text'} value={texte} onChange={(x) => setTexte(x.target.value)} maxLength={200} aria-label={q.libelle} className={champ} />}
      <div className="mt-2.5 flex gap-2">
        {passer}
        <Bouton className="flex-[2]" disabled={!ok} onClick={() => onRepondre(texte.trim())}>Valider</Bouton>
      </div>
    </>
  )
}

/** Le profil (âge, sexe, taille, poids, FC max) est rempli avec les réponses, là où il est encore vide (13/12/2026) */
async function remplirProfil(r: Reponses) {
  await db.transaction('rw', db.reglages, db.suppressions, async () => {
    const actuel = ((await db.reglages.get('profil'))?.valeur ?? {}) as Profil
    const ajout = profilDepuis(r, actuel)
    if (Object.keys(ajout).length) await enregistrer(db.reglages, { id: 'profil', valeur: { ...actuel, ...ajout } })
  })
}
