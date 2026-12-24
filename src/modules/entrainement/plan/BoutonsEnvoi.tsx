import { useState } from 'react'
import type { Etape } from '../../../metrics/programme'
import { envoyerSeance, retirerSeance, useEnvoi, type Cible } from '../import/envoi'
import type { SeancePrevue } from '../types'
import { useReglage } from '../../../core/reglages'
import { envoyerSeanceIgpsport, type EnvoiIgpsport } from '../import/igpsport'
import { appliInterieur, libelleEnvoiMontre } from '../appareils'
import type { ProfilSportif } from '../reglages/ProfilSportif'
import { useReglagesEntrainement } from '../reglagesEntrainement'
import { facteurDehors } from '../../../metrics/lieu'


/** « Envoyer à Garmin » / « Envoyer à Zwift » : la séance part dans ton calendrier Intervals.icu, qui la transmet. */
export function BoutonsEnvoi({ p, etapes }: { p: SeancePrevue; etapes: Etape[] }) {
  const envoi = useEnvoi(p.id)
  const [igp] = useReglage<EnvoiIgpsport>('igpsport-envoi', {})
  // Boutons nommés d'après ton matériel (16/11/2026) : « Envoyer à ma COROS », Zwift seulement si tu l'as
  const [ps] = useReglage<Partial<ProfilSportif>>('profil-sportif', {})
  // Compteur iGPSPORT relié et coché dans tes appareils (3/12/2026) : c'est lui qui reçoit tes séances, la montre ne sert
  // plus qu'à tes mesures du matin ; un appareil retiré de « Mes appareils » n'a plus de bouton
  const appareils = ps.appareils ?? []
  const compteurIgp = !!igp.relie && (!appareils.length || appareils.includes('iGPSPORT'))
  const montre = compteurIgp ? undefined : libelleEnvoiMontre(ps.appareils)
  // Pas de Zwift pour une séance dehors, sur le terrain (VTT technique, spéciales)
  // Appli de home trainer (Zwift, MyWhoosh : 20/12/2026), même envoi « intérieur » par Intervals
  const interieur = appliInterieur(ps.appareils)
  const zwift = !!interieur && !['vtt-terrain', 'vtt-speciales'].includes(p.velo?.famille ?? '')
  const NOMS: Record<Cible, string> = { garmin: 'ta montre / ton compteur', zwift: interieur ?? 'Zwift' }
  const envoyeCompteur = igp.envois?.[p.id]
  const [occupe, setOccupe] = useState(false)
  const [message, setMessage] = useState<string>()
  const [menu, setMenu] = useState(false)
  // CP de dehors (24/12/2026) : la montre et le compteur reçoivent les watts de dehors
  const [r] = useReglagesEntrainement()
  const kDehors = facteurDehors(r.cpW, r.cpDehorsW)
  if (envoi === undefined) return null

  const agir = async (f: () => Promise<void>, ok: string) => {
    setOccupe(true)
    setMessage(undefined)
    try {
      await f()
      setMessage(ok)
    } catch (e) {
      setMessage(`Échec : ${(e as Error).message}`)
    } finally {
      setOccupe(false)
    }
  }
  const bouton = 'flex-1 rounded-xl border border-bordure bg-surface-2 py-2.5 text-sm font-semibold disabled:opacity-40'

  return (
    <div className={envoi ? 'mt-1.5' : 'mt-3'}>
      {envoi ? (
        <>
          {/* Déjà envoyée : une ligne discrète, Renvoyer / Retirer derrière « ⋯ » (7/12/2026, carte épurée) */}
          <button type="button" onClick={() => setMenu(!menu)} aria-expanded={menu}
            className="flex min-h-11 w-full items-center justify-between text-[13px] text-texte-2">
            <span>Envoyée à {NOMS[envoi.cible]} le {new Date(envoi.le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'numeric' })}</span>
            {/* Un vrai bouton à toucher (audit visuel du 22/12/2026 : le « ⋯ » était trop petit) */}
            <span className="rounded-lg border border-bordure px-3 py-1.5 font-semibold text-accent">{menu ? 'Fermer' : 'Renvoyer ou retirer'}</span>
          </button>
          {menu && (
            <div className="mt-1 flex gap-2">
              <button type="button" disabled={occupe} className={bouton} onClick={() => agir(() => envoyerSeance(p, etapes, envoi.cible), 'Mise à jour envoyée ✓')}>↻ Renvoyer</button>
              <button type="button" disabled={occupe} className={bouton} onClick={() => agir(() => retirerSeance(p), 'Retirée ✓')}>Retirer</button>
            </div>
          )}
        </>
      ) : (
        <div className="flex gap-2">
          {montre && <button type="button" disabled={occupe} className={bouton} onClick={() => agir(() => envoyerSeance(p, etapes, 'garmin'), 'Envoyée ✓ Intervals.icu la transmet à ta montre ou ton compteur (« Upload planned workouts » coché) : elle arrive à la prochaine synchro.')}>{montre}</button>}
          {zwift && <button type="button" disabled={occupe} className={bouton} onClick={() => agir(() => envoyerSeance(p, etapes, 'zwift'), `Envoyée ✓ ${interieur === 'MyWhoosh' ? 'Elle arrive dans les entraînements de MyWhoosh.' : 'Zwift → Workouts → Custom → Intervals.icu.'}`)}>Envoyer à {interieur}</button>}
        </div>
      )}
      {/* Compteur iGPSPORT (16/11/2026) : seulement quand tu le demandes */}
      {compteurIgp && (
        <button type="button" disabled={occupe} className={`${bouton} mt-2 w-full`}
          onClick={() => agir(() => envoyerSeanceIgpsport(p, etapes), 'Envoyée ✓ Ouvre l’appli iGPSPORT (compteur appairé) : elle est dans tes entraînements, au nom de son jour.')}>
          {envoyeCompteur ? `↻ Renvoyer à mon compteur (envoyée le ${new Date(envoyeCompteur).toLocaleDateString('fr-FR', { day: 'numeric', month: 'numeric' })})` : 'Envoyer à mon compteur (iGPSPORT)'}
        </button>
      )}
      {kDehors !== 1 && (montre || compteurIgp) && (
        <p className="mt-1 text-xs text-texte-3">Montre et compteur : watts de dehors ({kDehors > 1 ? '+' : '−'}{Math.round(Math.abs(kDehors - 1) * 100)} %, ta CP dehors {r.cpDehorsW} W){zwift ? ` ; ${interieur} : ceux de dedans` : ''}.</p>
      )}
      {occupe && <p className="mt-1 text-xs text-texte-3">Envoi…</p>}
      <p role="status" aria-live="polite" className={`text-xs text-texte-3 ${message ? 'mt-1' : ''}`}>{message}</p>
    </div>
  )
}
