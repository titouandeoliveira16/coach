import { useState } from 'react'
import { pluriel } from '../../../core/format'
import { teinte } from '../teinte'
import { Bouton } from '../../../core/ui/Bouton'
import { Repliable } from '../../../core/ui/Repliable'
import { Feuille } from '../../../core/ui/Feuille'
import { COULEURS } from '../categoriesDepart'
import { enregistrerCategorie, nouvelId, useBudget, useReglagesBudget } from '../donnees'
import type { Categorie } from '../types'
import { CarteAbonnements } from './CarteAbonnements'
import { CarteExport } from './CarteExport'
import { CarteImport } from './CarteImport'
import { CarteRemiseAZero } from './CarteRemiseAZero'
import { ICONES_CATEGORIE, IconeCategorie } from '../IconeCategorie'

const champ = 'w-full rounded-lg border border-bordure bg-surface-2 px-3 py-2.5 outline-none focus:border-accent'
/** Heures proposées pour le rappel : tous les quarts d'heure de 6 h à 23 h 45 */
const HEURES = Array.from({ length: 72 }, (_, i) => `${String(6 + Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`)

/** Réglages du module Budget : rappel de saisie et catégories. */
export function SectionReglagesBudget() {
  const d = useBudget()
  const [r, modifier] = useReglagesBudget()
  const [ouverte, setOuverte] = useState<Categorie>()
  const [archivees, setArchivees] = useState(false)
  if (!d) return null

  const nouvelle = (genre: Categorie['genre'], parentId?: string): Categorie => ({
    id: nouvelId(), nom: '', emoji: genre === 'revenu' ? '💰' : '🏷️', couleur: COULEURS[d.categories.length % COULEURS.length],
    genre, parentId, ordre: d.categories.length,
  })
  const liste = (genre: Categorie['genre']) => d.categories.filter((c) => c.genre === genre && !c.parentId && !c.archive)

  return (
    <>
      <Repliable titre="Rappels"
        resume={[`le soir à ${r.rappelHeure.replace(':', ' h ')}`, r.rappelActif && 'saisie', r.rappelAbonnements !== false && 'à confirmer', r.rappelControle !== false && 'contrôle le dimanche', r.rappelReleves !== false && 'relevés le 5'].filter(Boolean).join(' · ')}>
        {/* L'heure sert à tous les rappels du soir, même sans le rappel de saisie (audit du 14/12/2026) */}
        <label className="flex items-center justify-between py-1.5">
          <span className="text-texte-2">Heure des rappels du soir</span>
          <select value={r.rappelHeure} onChange={(e) => modifier({ rappelHeure: e.target.value })} className="rounded-lg border border-bordure bg-surface-2 px-3 py-2 font-semibold">
            {HEURES.map((h) => <option key={h} value={h}>{h.replace(':', ' h ')}</option>)}
          </select>
        </label>
        <label className="flex items-center justify-between gap-3 py-1.5">
          <span className="text-texte-2">Saisir tes dépenses du jour</span>
          <input type="checkbox" checked={r.rappelActif} onChange={(e) => modifier({ rappelActif: e.target.checked })} className="h-6 w-6 shrink-0 accent-[#facc15]" />
        </label>
        <label className="flex items-center justify-between gap-3 py-1.5">
          <span className="text-texte-2">Prélèvements et virements à confirmer</span>
          <input type="checkbox" checked={r.rappelAbonnements !== false} onChange={(e) => modifier({ rappelAbonnements: e.target.checked })} className="h-6 w-6 shrink-0 accent-[#facc15]" />
        </label>
        <label className="flex items-center justify-between gap-3 py-1.5">
          <span className="text-texte-2">Contrôle du solde le dimanche</span>
          <input type="checkbox" checked={r.rappelControle !== false} onChange={(e) => modifier({ rappelControle: e.target.checked })} className="h-6 w-6 shrink-0 accent-[#facc15]" />
        </label>
        <label className="flex items-center justify-between gap-3 py-1.5">
          <span className="text-texte-2">Relevés du 5 (placements et compte joint), à 9 h</span>
          <input type="checkbox" checked={r.rappelReleves !== false} onChange={(e) => modifier({ rappelReleves: e.target.checked })} className="h-6 w-6 shrink-0 accent-[#facc15]" />
        </label>
        <p className="text-xs text-texte-3">Le soir, une seule notification regroupe ce qu'il y a à faire, et rien si tout est à jour : déjà saisi, « Rien dépensé aujourd'hui » ou « C'est à jour ». Le 1er du mois, elle annonce ton bilan s'il n'est pas déjà lu. Elle ne montre jamais de montant ni de nom. Les notifications s'activent une fois sur ce téléphone, plus bas dans « L'appli ».</p>
      </Repliable>

      {/* L'import du relevé, geste du mois, remonte sous les rappels (audit du 14/12/2026) */}
      <CarteImport />
      <CarteAbonnements d={d} />
      <CarteExport d={d} />

      {(['depense', 'revenu'] as const).map((genre) => (
        <Repliable key={genre} titre={genre === 'depense' ? 'Catégories de dépenses' : 'Catégories de revenus'} resume={liste(genre).map((c) => c.nom).join(' · ')}>
          {liste(genre).map((c) => {
            const sous = d.categories.filter((s) => s.parentId === c.id && !s.archive)
            return (
              <button key={c.id} type="button" onClick={() => setOuverte(c)} className="flex w-full items-center gap-3 py-2 text-left active:opacity-60">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: `color-mix(in srgb, ${c.couleur} 25%, transparent)`, color: teinte(c.couleur) }}><IconeCategorie cle={c.emoji} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{c.nom}{c.nature && <span className="ml-1 text-xs text-texte-3">{c.nature}</span>}{c.fixe && <span className="ml-1 text-xs text-texte-3">fixe</span>}</span>
                  {sous.length > 0 && <span className="block truncate text-xs text-texte-3">{sous.map((s) => s.nom).join(', ')}</span>}
                </span>
                <span className="text-texte-3">›</span>
              </button>
            )
          })}
          <button type="button" onClick={() => setOuverte(nouvelle(genre))} className="mt-1 w-full py-2 text-sm font-semibold text-accent">+ Ajouter une catégorie</button>
        </Repliable>
      ))}

      {d.categories.some((c) => c.archive && !c.parentId) && (
        <Repliable titre="Catégories archivées" libelle="Voir" ouvert={archivees} onBasculer={setArchivees}
          resume={pluriel(d.categories.filter((c) => c.archive && !c.parentId).length, 'catégorie')}>
          {archivees && (
            <div>
              {d.categories.filter((c) => c.archive && !c.parentId).map((c) => (
                <div key={c.id} className="flex items-center justify-between py-1.5">
                  <span className="text-texte-2">{c.nom}</span>
                  <button type="button" onClick={() => enregistrerCategorie({ ...c, archive: false })} className="text-sm font-semibold text-accent">Réactiver</button>
                </div>
              ))}
            </div>
          )}
        </Repliable>
      )}

      <CarteRemiseAZero />

      {ouverte && <FicheCategorie initiale={ouverte} toutes={d.categories} nouvelle={nouvelle} onFermer={() => setOuverte(undefined)} />}
    </>
  )
}

function FicheCategorie({ initiale, toutes, nouvelle, onFermer }: {
  initiale: Categorie; toutes: Categorie[]; nouvelle: (g: Categorie['genre'], parentId?: string) => Categorie; onFermer: () => void
}) {
  const existe = toutes.some((c) => c.id === initiale.id)
  const [c, setC] = useState(initiale)
  const [sousNom, setSousNom] = useState('')
  const sous = toutes.filter((s) => s.parentId === c.id && !s.archive)
  const enregistrerSiExiste = (nv: Categorie) => {
    setC(nv)
    if (existe && nv.nom.trim()) enregistrerCategorie(nv)
  }

  return (
    <Feuille titre={existe ? c.nom : 'Nouvelle catégorie'} onFermer={onFermer}>
      <div className="space-y-3">
        <input value={c.nom} onChange={(e) => setC({ ...c, nom: e.target.value })} onBlur={() => enregistrerSiExiste(c)} placeholder="Nom" aria-label="Nom de la catégorie" className={champ} />
        <div className="grid grid-cols-8 gap-1.5" role="group" aria-label="Icône">
          {ICONES_CATEGORIE.map(([cle, I, nom]) => (
            <button key={cle} type="button" aria-label={nom} aria-pressed={c.emoji === cle} onClick={() => enregistrerSiExiste({ ...c, emoji: cle })}
              className={`flex h-10 items-center justify-center rounded-lg border ${c.emoji === cle ? 'border-accent bg-accent/15 text-accent' : 'border-bordure bg-surface-2 text-texte-2'}`}>
              <IconeCategorie icone={I} />
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {COULEURS.map((k) => (
            <button key={k} type="button" aria-label={`Couleur ${k}`} onClick={() => enregistrerSiExiste({ ...c, couleur: k })}
              className={`h-9 w-9 rounded-full ${c.couleur === k ? 'ring-2 ring-texte ring-offset-2 ring-offset-surface' : ''}`} style={{ background: k }} />
          ))}
        </div>
        {c.genre === 'depense' && !c.parentId && (
          <div className="flex items-center justify-between">
            <span className="text-texte-2">Pour la règle 50/30/20</span>
            <div className="flex rounded-lg bg-surface-2 p-0.5">
              {(['besoin', 'loisir'] as const).map((n) => (
                <button key={n} type="button" onClick={() => enregistrerSiExiste({ ...c, nature: c.nature === n ? undefined : n })}
                  className={`rounded-md px-3 py-1.5 text-sm font-semibold ${c.nature === n ? 'bg-accent text-encre' : 'text-texte-2'}`}>{n === 'besoin' ? 'Besoin' : 'Loisir'}</button>
              ))}
            </div>
          </div>
        )}
        {c.genre === 'depense' && (
          <label className="flex items-center justify-between">
            <span className="text-texte-2">Charge fixe (loyer, abonnements…)</span>
            <input type="checkbox" checked={!!c.fixe} onChange={(e) => enregistrerSiExiste({ ...c, fixe: e.target.checked })} className="h-6 w-6 accent-[#facc15]" />
          </label>
        )}

        {!existe ? (
          <Bouton disabled={!c.nom.trim()} onClick={async () => { await enregistrerCategorie({ ...c, nom: c.nom.trim() }); onFermer() }}>Créer</Bouton>
        ) : (
          <>
            {c.genre === 'depense' && (
              <div>
                <p className="text-[13px] font-semibold text-texte-2">Sous-catégories (facultatif)</p>
                {sous.map((s) => (
                  <div key={s.id} className="flex items-center justify-between py-1.5">
                    <span>{s.nom}</span>
                    <button type="button" onClick={() => enregistrerCategorie({ ...s, archive: true })} className="min-h-11 px-2 text-sm text-texte-3">Archiver</button>
                  </div>
                ))}
                <div className="mt-1 flex gap-2">
                  <input value={sousNom} onChange={(e) => setSousNom(e.target.value)} placeholder="ex. Vélo" className={champ} />
                  <button type="button" disabled={!sousNom.trim()} className="rounded-lg bg-surface-2 px-4 font-semibold disabled:opacity-40"
                    onClick={async () => {
                      await enregistrerCategorie({ ...nouvelle('depense', c.id), nom: sousNom.trim(), emoji: c.emoji, couleur: c.couleur })
                      setSousNom('')
                    }}>Ajouter</button>
                </div>
              </div>
            )}
            <Bouton variante="secondaire" onClick={async () => { await enregistrerCategorie({ ...c, archive: true }); onFermer() }}>Archiver la catégorie</Bouton>
            <p className="text-xs text-texte-3">Archiver la retire de la saisie ; les anciens mouvements la gardent.</p>
          </>
        )}
      </div>
    </Feuille>
  )
}
