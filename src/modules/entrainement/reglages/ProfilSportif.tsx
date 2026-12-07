import { estMineur, useProfil } from '../../../core/profil'
import { APPAREILS, conseilsConnexions } from '../appareils'
import { aujourdhui } from '../../../core/dates'
import { useState, type ReactNode } from 'react'
import { useReglage } from '../../../core/reglages'
import { Repliable } from '../../../core/ui/Repliable'
import type { ReponsesNiveau } from '../../../metrics/programme'
import { AIDES } from '../aides'

/**
 * Profil sportif : les réponses qui te décrivent (comme le questionnaire d'une appli de coaching).
 * Saison écrite à la main (7/12/2026) : il ne reste que le matériel, les appareils, les points sensibles et la nutrition.
 */
export interface ProfilSportif extends ReponsesNiveau {
  sports: string[]
  heuresSemaine?: string
  materiel: string[]
  /** Avec quoi tu enregistres tes sorties (Garmin, COROS, iGPSPORT…) : règle les conseils de connexion et les boutons d'envoi */
  appareils?: string[]
  pointsSensibles?: string
  muscu?: string
  /** Repas du jour (besoins du jour, repas du soir, bilan du dimanche) : absent = activé */
  nutrition?: boolean
  /** Nutrition à l'effort (glucides par heure sur les sorties longues et les courses) : absent = activée */
  nutritionEffort?: boolean
}
const DEFAUT: ProfilSportif = { sports: [], materiel: [] }

/** Nutrition à l'effort activée ? (repères de glucides des séances) */
export function useNutritionEffort() {
  const [ps] = useReglage<ProfilSportif>('profil-sportif', DEFAUT)
  return ps.nutritionEffort !== false
}

/** Module repas du jour activé ? (Réglages → Mon profil sportif → Repas du jour) */
export function useNutritionActive() {
  const [ps] = useReglage<ProfilSportif>('profil-sportif', DEFAUT)
  return ps.nutrition !== false
}

const MATERIEL = ['Home trainer connecté', 'Capteur de puissance', 'Ceinture cardio', 'Montre GPS']

const puce = (actif: boolean) => `rounded-full border px-3 py-1.5 text-sm ${actif ? 'border-accent bg-accent text-encre font-semibold' : 'border-bordure text-texte-2'}`

/** Une question : libellé, réponse, et sa modification juste en dessous quand on la touche. */
function Ligne({ libelle, valeur, ouvert, onBasculer, children }: { libelle: string; valeur: string; ouvert: boolean; onBasculer: () => void; children: ReactNode }) {
  return (
    <div className="border-b border-bordure last:border-0">
      <button type="button" onClick={onBasculer} className="flex w-full items-center justify-between gap-3 py-2.5 text-left">
        <span className="shrink-0 text-texte-2">{libelle}</span>
        <span className={`truncate text-right text-sm ${ouvert ? 'text-accent' : ''}`}>{valeur || 'à remplir'} {ouvert ? '▴' : '›'}</span>
      </button>
      {ouvert && <div className="pb-3">{children}</div>}
    </div>
  )
}

export function SectionProfilSportif() {
  const [ps, modifierPs] = useReglage<ProfilSportif>('profil-sportif', DEFAUT)
  const [profil, modifierProfil] = useProfil()
  const [ligne, setLigne] = useState<string>()
  const resume = ps.materiel.join(', ')

  const props = (id: string) => ({ ouvert: ligne === id, onBasculer: () => setLigne(ligne === id ? undefined : id) })
  const choixMultiple = (liste: string[], valeurs: string[], onChanger: (v: string[]) => void) => (
    <div className="flex flex-wrap gap-1.5">
      {liste.map((x) => (
        <button key={x} type="button" className={puce(valeurs.includes(x))}
          onClick={() => onChanger(valeurs.includes(x) ? valeurs.filter((v) => v !== x) : [...valeurs, x])}>{x}</button>
      ))}
    </div>
  )
  const choixUnique = (liste: string[], valeur: string | undefined, onChanger: (v: string) => void) => (
    <div className="flex flex-wrap gap-1.5">
      {liste.map((x) => <button key={x} type="button" className={puce(valeur === x)} onClick={() => { onChanger(x); setLigne(undefined) }}>{x}</button>)}
    </div>
  )

  return (
    <Repliable titre="Mon profil sportif" resume={resume || 'à remplir'}>
      {/* Regroupé en blocs (16/11/2026), les lignes restent les mêmes */}
      <p className="mb-1 text-xs text-texte-3">Ta saison est écrite à la main : ici, seulement ton matériel, ta santé et la nutrition.</p>
      <p className="mt-4 mb-1 text-[13px] font-semibold text-texte-3 first:mt-0">Matériel, santé, nutrition</p>
      <Ligne {...props('materiel')} libelle="Matériel" valeur={ps.materiel.join(', ')}>{choixMultiple(MATERIEL, ps.materiel, (materiel) => modifierPs({ materiel }))}</Ligne>
      <Ligne {...props('appareils')} libelle="Mes appareils" valeur={(ps.appareils ?? []).join(', ')}>
        {choixMultiple([...APPAREILS], ps.appareils ?? [], (appareils) => modifierPs({ appareils }))}
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-texte-3">{conseilsConnexions(ps.appareils).map((x) => <li key={x}>{x}</li>)}</ul>
      </Ligne>
      <Ligne {...props('sensibles')} libelle="Points sensibles" valeur={ps.pointsSensibles ?? ''}>
        <input defaultValue={ps.pointsSensibles} placeholder="Ex. genoux, tendon d'Achille…" onBlur={(e) => modifierPs({ pointsSensibles: e.target.value.trim() || undefined })}
          className="w-full rounded-lg border border-bordure bg-surface-2 px-3 py-2 text-sm" />
        {/genou/i.test(ps.pointsSensibles ?? '') && <p className="mt-1.5 text-xs text-texte-3">{AIDES.profilGenoux}</p>}
      </Ligne>
      <Ligne {...props('nutrition')} libelle="Repas du jour" valeur={ps.nutrition === false ? 'Désactivé' : 'Activé'}>
        {choixUnique(['Activé', 'Désactivé'], ps.nutrition === false ? 'Désactivé' : 'Activé', (v) => modifierPs({ nutrition: v === 'Activé' }))}
        {/* Objectif nutrition : seulement quand le module est activé (11/2026) */}
        {ps.nutrition !== false && (
          <>
            <p className="mt-3 mb-1.5 text-[13px] font-semibold text-texte-2">Ton objectif</p>
            {estMineur(profil, aujourdhui())
              ? <p className="text-sm text-texte-2">Garder ton poids : avant 18 ans, pas de perte de gras avec l’appli (tu grandis encore : parles-en à un médecin si besoin).</p>
              : choixUnique(['Garder mon poids', 'Perte de gras légère'], profil.objectif === 'perte' ? 'Perte de gras légère' : 'Garder mon poids', (v) => modifierProfil({ objectif: v === 'Perte de gras légère' ? 'perte' : 'maintien' }))}
          </>
        )}
        <p className="mt-1.5 text-xs text-texte-3">Activé : tes besoins du jour selon ta séance, ce que tu as mangé et l'écart, et le bilan nutrition du dimanche.</p>
      </Ligne>
      <Ligne {...props('nutritionEffort')} libelle="Nutrition à l'effort" valeur={ps.nutritionEffort === false ? 'Désactivée' : 'Activée'}>
        {choixUnique(['Activée', 'Désactivée'], ps.nutritionEffort === false ? 'Désactivée' : 'Activée', (v) => modifierPs({ nutritionEffort: v === 'Activée' }))}
        <p className="mt-1.5 text-xs text-texte-3">Activée : les glucides et la boisson de chaque séance, et en fin de séance, ce que tu as pris et ton ventre, pour habituer ton ventre pas à pas.</p>
      </Ligne>
    </Repliable>
  )
}
