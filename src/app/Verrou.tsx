import { useEffect, useState, type ReactNode } from 'react'
import { Lock } from 'lucide-react'
import { Carte } from '../core/ui/Carte'
import { activerVerrou, deverrouiller, faceIdDisponible, lireVerrou, retirerVerrou, verrouActif } from '../core/verrou'

const ABSENCE_MS = 60_000

/**
 * Verrou Face ID de l'appli Budget (audit du 14/12/2026, en option) : propre à ce téléphone (pas synchronisé).
 * Il passe par le Face ID / Touch ID de l'iPhone (WebAuthn) : l'appli ne voit jamais ton visage ni ton empreinte.
 * C'est une porte d'entrée, pas un coffre : il empêche quelqu'un qui prend ton téléphone déverrouillé d'ouvrir le Budget.
 * L'appli se reverrouille après 1 minute passée ailleurs.
 */
/** Cache l'appli tant que Face ID n'a pas répondu (si le verrou est activé sur ce téléphone). */
export function Verrou({ children }: { children: ReactNode }) {
  const [ferme, setFerme] = useState(() => verrouActif())
  const [erreur, setErreur] = useState<string>()

  useEffect(() => {
    let parti = 0
    const changer = () => {
      if (document.visibilityState === 'hidden') parti = Date.now()
      else if (parti && Date.now() - parti > ABSENCE_MS && verrouActif()) setFerme(true)
    }
    document.addEventListener('visibilitychange', changer)
    return () => document.removeEventListener('visibilitychange', changer)
  }, [])

  if (!ferme) return children
  const ouvrir = async () => {
    const id = lireVerrou()
    if (!id) return setFerme(false)
    setErreur(undefined)
    try {
      if (await deverrouiller(id)) setFerme(false)
    } catch {
      setErreur('Face ID n’a pas reconnu. Réessaie.')
    }
  }
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center p-6">
      <Carte>
        <Lock className="mx-auto h-10 w-10 text-texte-2" strokeWidth={1.8} aria-hidden />
        <p className="mt-2 text-center text-lg font-semibold">Budget verrouillé</p>
        <button type="button" onClick={ouvrir} className="mt-4 min-h-12 w-full rounded-xl bg-accent py-3 font-semibold text-encre">Ouvrir avec Face ID</button>
        {erreur && <p role="alert" className="mt-2 text-center text-sm text-mauvais">{erreur}</p>}
        <p className="mt-3 text-center text-xs text-texte-3">Face ID ne marche plus ? Supprime l'appli de l'écran d'accueil et réinstalle-la : tes données sont sur ton compte.</p>
      </Carte>
    </div>
  )
}

/** Réglage du verrou (Budget → Réglages → L'appli). */
export function ReglageVerrou() {
  const [actif, setActif] = useState(verrouActif)
  const [dispo, setDispo] = useState<boolean>()
  const [erreur, setErreur] = useState<string>()
  useEffect(() => { faceIdDisponible().then(setDispo) }, [])
  if (dispo === false && !actif) return null
  return (
    <Carte titre="Verrou Face ID">
      <label className="flex items-center justify-between gap-3 py-1">
        <span className="text-texte-2">Demander Face ID pour ouvrir le Budget sur ce téléphone</span>
        <input type="checkbox" checked={actif} disabled={dispo === undefined} className="h-6 w-6 shrink-0 accent-[#facc15]"
          onChange={async (e) => {
            setErreur(undefined)
            if (!e.target.checked) {
              retirerVerrou()
              return setActif(false)
            }
            try {
              await activerVerrou()
              setActif(true)
            } catch {
              setErreur('Face ID n’a pas été activé. Réessaie.')
            }
          }} />
      </label>
      {erreur && <p role="alert" className="text-sm text-mauvais">{erreur}</p>}
      <p className="text-xs text-texte-3">L'appli ne voit jamais ton visage : c'est l'iPhone qui vérifie. Elle se reverrouille après 1 minute passée ailleurs.</p>
    </Carte>
  )
}
