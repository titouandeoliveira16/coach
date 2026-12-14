import { useState } from 'react'
import { useBloquerFond } from '../../core/ui/bloquerFond'
import { aujourdhui, decalerJour } from '../../core/dates'
import { formatEuros } from '../../core/format'
import { categoriesParUsage, decalerMois, moisDuRevenu, nomMois } from './calculs'
import { enregistrerMouvement, nouvelId, useBudget, useReglagesBudget } from './donnees'
import type { Mouvement, TypeMouvement } from './types'
import { IconeCategorie } from './IconeCategorie'

const TYPES: { id: TypeMouvement; nom: string }[] = [
  { id: 'depense', nom: 'Dépense' },
  { id: 'revenu', nom: 'Revenu' },
  { id: 'virement', nom: 'Virement' },
  { id: 'investissement', nom: 'Investir' },
]
const TOUCHES = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫']
const champ = 'w-full rounded-lg border border-bordure bg-surface-2 px-3 py-2.5 outline-none focus:border-accent'

/**
 * Mode rattrapage : la date choisie est gardée pour les saisies suivantes pendant 15 minutes
 * (on rattrape plusieurs jours de retard sans la rechoisir à chaque fois).
 */
let derniereDate: { date: string; a: number } | undefined
const DUREE_MEMOIRE = 15 * 60 * 1000
const dateParDefaut = () => (derniereDate && Date.now() - derniereDate.a < DUREE_MEMOIRE ? derniereDate.date : aujourdhui())

/** Centimes → texte du pavé ("12,5") */
const versTexte = (c?: number) => (c ? String(c / 100).replace('.', ',') : '')
const versCentimes = (t: string) => Math.round(Number(t.replace(',', '.') || '0') * 100)

/**
 * Saisie rapide d'un mouvement : le montant d'abord (pavé numérique), puis la catégorie en un toucher.
 * `initial` : mouvement à modifier (avec id) ou à dupliquer (sans id).
 */
export function Saisie({ initial, onFermer }: { initial?: Partial<Mouvement>; onFermer: (message?: string) => void }) {
  const d = useBudget()
  useBloquerFond()
  const [texte, setTexte] = useState(versTexte(initial?.montant))
  const [type, setType] = useState<TypeMouvement>(initial?.type ?? 'depense')
  const [categorieId, setCategorieId] = useState(initial?.categorieId)
  const [compteId, setCompteId] = useState(initial?.compteId)
  const [versCompteId, setVersCompteId] = useState(initial?.versCompteId)
  const [date, setDate] = useState(initial?.date ?? dateParDefaut())
  const [rembourse, setRembourse] = useState(initial?.rembourse)
  const [moisDernier, setMoisDernier] = useState(!!initial?.rembourseMois && initial.rembourseMois !== initial.date?.slice(0, 7))
  const [note, setNote] = useState(initial?.note ?? '')
  const [occupe, setOccupe] = useState(false)
  const [toutes, setToutes] = useState(false)
  const [reglages, modifierReglages] = useReglagesBudget()
  if (!d) return null

  // En modification, le compte d'origine reste proposé même archivé (audit du 14/12/2026 : il basculait en silence sur le courant)
  const actifs = d.comptes.filter((c) => !c.archive || (!!initial?.id && (c.id === initial.compteId || c.id === initial.versCompteId)))
  const courant = actifs.find((c) => c.type === 'courant')?.id ?? actifs[0]?.id
  const investissements = actifs.filter((c) => c.type === 'investissement')
  // Comptes proposés selon le type ; le compte courant est pré-rempli
  const sources = type === 'investissement' ? actifs.filter((c) => c.type !== 'investissement') : actifs
  const de = compteId && sources.some((c) => c.id === compteId) ? compteId : courant
  const destinations = (type === 'investissement' ? investissements : actifs).filter((c) => c.id !== de)
  const vers = versCompteId && destinations.some((c) => c.id === versCompteId) ? versCompteId : destinations[0]?.id

  const genre = type === 'revenu' ? 'revenu' : 'depense'
  const principales = categoriesParUsage(d.categories, d.mouvements, genre, aujourdhui())
  const choisie = d.categories.find((c) => c.id === categorieId)
  const principale = choisie?.parentId ?? choisie?.id
  // 7 catégories (les plus utilisées) + « Autres » (audit du 3/12/2026 : avec 13, la date passait sous le bord) ;
  // une catégorie déjà choisie reste toujours visible
  const MAX = 7
  const visibles = toutes || principales.length <= MAX + 1 ? principales
    : [...principales.slice(0, MAX), ...principales.slice(MAX).filter((c) => c.id === principale)]
  const sousCategories = d.categories.filter((c) => c.parentId && c.parentId === principale && !c.archive)
  const categorieValide = choisie && choisie.genre === genre

  const montant = versCentimes(texte)
  const avecCategorie = type === 'depense' || type === 'revenu'
  // Remboursement d'un ami : il vient en moins d'une catégorie de dépense (au lieu de compter comme un revenu)
  const remboursement = type === 'revenu' && categorieId === 'remboursement'
  const depensesPrincipales = remboursement ? categoriesParUsage(d.categories, d.mouvements, 'depense', aujourdhui()) : []
  const pret = montant > 0 && !!de && (avecCategorie ? categorieValide && (!remboursement || !!rembourse) : !!vers)
  const jours = [{ nom: "Aujourd'hui", jour: aujourdhui() }, { nom: 'Hier', jour: decalerJour(aujourdhui(), -1) }, { nom: 'Avant-hier', jour: decalerJour(aujourdhui(), -2) }]

  const toucher = (t: string) => {
    if (t === '⌫') return setTexte(texte.slice(0, -1))
    if (t === ',') return setTexte(texte.includes(',') ? texte : `${texte || '0'},`)
    if (/,\d\d$/.test(texte) || texte.replace(',', '').length >= 8) return
    setTexte(texte === '0' ? t : texte + t)
  }

  const valider = async () => {
    if (!pret || occupe) return
    setOccupe(true)
    const m: Mouvement = {
      id: initial?.id ?? nouvelId(), type, montant, date, compteId: de!,
      ...(avecCategorie ? { categorieId } : { versCompteId: vers }),
      ...(remboursement && rembourse ? { rembourse, ...(moisDernier ? { rembourseMois: decalerMois(date.slice(0, 7), -1) } : {}) } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(initial?.abonnementId ? { abonnementId: initial.abonnementId } : {}),
    }
    // Mode rattrapage : seulement pour une nouvelle saisie (modifier un vieux mouvement ne date pas la suivante)
    if (!initial?.id) derniereDate = { date, a: Date.now() }
    const alerte = await enregistrerMouvement(m)
    onFermer(alerte ?? (initial?.id ? 'Mouvement modifié ✓' : `${formatEuros(montant)} enregistré ✓`))
  }

  return (
    <div className="fixed inset-0 z-40 flex touch-none items-end bg-black/60" onClick={() => onFermer()}>
      <div role="dialog" aria-modal="true" aria-label={initial?.id ? 'Modifier le mouvement' : 'Nouveau mouvement'} className="max-h-[96dvh] w-full touch-pan-y overflow-y-auto overscroll-contain rounded-t-3xl border-t border-bordure bg-surface px-4 pt-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="font-bold">{initial?.id ? 'Modifier' : 'Nouveau mouvement'}</p>
          <button type="button" onClick={() => onFermer()} aria-label="Fermer" className="-mr-2 flex h-11 w-11 items-center justify-center text-2xl text-texte-3">×</button>
        </div>
        {/* Pas de rappel du soir ce jour-là (audit du 14/12/2026) */}
        {!initial?.id && !texte && reglages.aJourLe !== aujourdhui() && (
          <button type="button" onClick={async () => { await modifierReglages({ aJourLe: aujourdhui() }); onFermer("Noté : rien dépensé aujourd'hui") }}
            className="mb-1 min-h-9 w-full text-center text-sm font-semibold text-accent">Rien dépensé aujourd'hui</button>
        )}

        {/* Montant */}
        <p aria-live="polite" aria-label={`Montant : ${texte || '0'} euros`} className={`py-1 text-center text-[min(3rem,12vw)] leading-tight font-bold whitespace-nowrap tabular-nums ${texte ? '' : 'text-texte-3'}`}>{texte || '0'} €</p>
        <div className="grid grid-cols-3 gap-1.5">
          {TOUCHES.map((t) => (
            <button key={t} type="button" onClick={() => toucher(t)}
              className="rounded-xl bg-surface-2 py-2.5 text-2xl font-semibold active:scale-95 active:bg-bordure">{t}</button>
          ))}
        </div>

        {/* Type */}
        <div className="mt-3 flex rounded-xl bg-surface-2 p-1">
          {TYPES.map((t) => (
            <button key={t.id} type="button" onClick={() => setType(t.id)} aria-pressed={type === t.id}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold ${type === t.id ? 'bg-accent text-encre' : 'text-texte-2'}`}>{t.nom}</button>
          ))}
        </div>

        {/* Catégorie (dépense, revenu) ou comptes (virement, investissement) */}
        {avecCategorie ? (
          <>
            <div className="mt-3 grid grid-cols-4 gap-1.5">
              {visibles.map((c) => (
                <button key={c.id} type="button" onClick={() => setCategorieId(c.id)} aria-pressed={principale === c.id}
                  className={`flex flex-col items-center gap-0.5 rounded-xl border px-1 py-2 active:scale-95 ${principale === c.id ? 'border-accent bg-accent/15' : 'border-bordure bg-surface-2'}`}>
                  <IconeCategorie cle={c.emoji} className="h-6 w-6 text-texte-2" />
                  <span className="line-clamp-2 w-full text-center text-xs leading-tight text-texte-2">{c.nom}</span>
                </button>
              ))}
              {visibles.length < principales.length && (
                <button type="button" onClick={() => setToutes(true)} className="flex flex-col items-center justify-center gap-0.5 rounded-xl border border-bordure bg-surface-2 px-1 py-2 active:scale-95">
                  <span className="text-xl leading-6 text-texte-2">⋯</span>
                  <span className="text-xs text-texte-2">Autres ({principales.length - visibles.length})</span>
                </button>
              )}
            </div>
            {sousCategories.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {sousCategories.map((s) => (
                  <button key={s.id} type="button" onClick={() => setCategorieId(categorieId === s.id ? s.parentId : s.id)} aria-pressed={categorieId === s.id}
                    className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${categorieId === s.id ? 'border-accent bg-accent text-encre' : 'border-bordure bg-surface-2 text-texte-2'}`}>{s.nom}</button>
                ))}
              </div>
            )}
            {remboursement && (
              <div className="mt-3">
                <p className="text-sm text-texte-2">Ce qu'on te rembourse (ça vient en moins de cette dépense) :</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {depensesPrincipales.map((c) => (
                    <button key={c.id} type="button" onClick={() => setRembourse(c.id)} aria-pressed={rembourse === c.id}
                      className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${rembourse === c.id ? 'border-accent bg-accent text-encre' : 'border-bordure bg-surface-2 text-texte-2'}`}>{c.nom}</button>
                  ))}
                </div>
                <p className="mt-3 text-sm text-texte-2">C'était une dépense de :</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {[false, true].map((avant) => (
                    <button key={String(avant)} type="button" aria-pressed={moisDernier === avant} onClick={() => setMoisDernier(avant)}
                      className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${moisDernier === avant ? 'border-accent bg-accent text-encre' : 'border-bordure bg-surface-2 text-texte-2'}`}>
                      {avant ? nomMois(decalerMois(date.slice(0, 7), -1)) : 'ce mois-ci'}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <label className="mt-3 flex items-center justify-between gap-3">
              <span className="shrink-0 whitespace-nowrap text-sm text-texte-2">{type === 'revenu' ? 'Sur le compte' : 'Payé avec'}</span>
              <select value={de} onChange={(e) => setCompteId(e.target.value)} className={`${champ} w-auto min-w-0`}>
                {sources.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
            </label>
          </>
        ) : (
          <div className="mt-3 flex items-end gap-2">
            <label className="min-w-0 flex-1 text-[13px] font-semibold text-texte-2">De
              <select value={de} onChange={(e) => setCompteId(e.target.value)} className={`${champ} mt-1 text-base font-normal normal-case tracking-normal text-texte`}>
                {sources.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
            </label>
            <span className="pb-3 text-texte-3">→</span>
            <label className="min-w-0 flex-1 text-[13px] font-semibold text-texte-2">Vers
              <select value={vers} onChange={(e) => setVersCompteId(e.target.value)} className={`${champ} mt-1 text-base font-normal normal-case tracking-normal text-texte`}>
                {destinations.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
            </label>
          </div>
        )}

        <div className="mt-2 flex gap-1.5">
          {jours.map((j) => (
            <button key={j.jour} type="button" onClick={() => setDate(j.jour)} aria-pressed={date === j.jour}
              className={`min-h-9 rounded-full border px-3 text-sm font-semibold ${date === j.jour ? 'border-accent bg-accent text-encre' : 'border-bordure bg-surface-2 text-texte-2'}`}>{j.nom}</button>
          ))}
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Autre date"
            className={`min-w-0 flex-1 rounded-full border px-2 text-sm outline-none ${jours.some((j) => j.jour === date) ? 'border-bordure bg-surface-2 text-texte-3' : 'border-accent bg-accent/15'}`} />
        </div>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (facultatif)" className={`${champ} mt-2`} />
        {type === 'revenu' && !remboursement && moisDuRevenu(date) !== date.slice(0, 7) && <p className="mt-1 text-xs text-texte-3">Reçu à partir du 25 : compté pour {nomMois(moisDuRevenu(date))} dans les bilans (ton solde, lui, change tout de suite).</p>}
        {date.slice(0, 7) !== aujourdhui().slice(0, 7) && <p className="mt-1 text-xs text-texte-3">Daté de {nomMois(date.slice(0, 7))} : il comptera dans ce mois-là.</p>}

        {/* Toujours visible en bas de la feuille, même quand elle défile */}
        <div className="pb-sur sticky bottom-0 -mx-4 mt-3 bg-surface px-4 pt-2">
          <button type="button" disabled={!pret || occupe} onClick={valider}
            className="mb-2 w-full rounded-xl bg-accent py-3.5 text-lg font-bold text-encre active:scale-[0.98] disabled:bg-surface-2 disabled:text-texte-2">
            {pret ? 'Enregistrer' : !montant ? 'Tape le montant' : !avecCategorie ? 'Choisis les comptes' : remboursement && categorieValide ? 'Choisis ce qu\'on te rembourse' : 'Choisis une catégorie'}
          </button>
        </div>
      </div>
    </div>
  )
}
