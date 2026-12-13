import { useEffect, useState } from 'react'
import { activerInvitation, infosInvitation } from '../core/inscription'
import { seConnecter } from '../core/synchro'
import { RoueCycle } from './RoueCycle'
import { EcranInstallation } from './EcranInstallation'
import { doitInstaller } from './installation'

const champ = 'w-full rounded-xl border border-bordure bg-surface-2 px-4 py-3 text-lg outline-none focus:border-accent'

/** Code d'invitation dans l'adresse (?invitation=…) : lien envoyé par l'entraîneur (13/12/2026). */
export function codeInvitation() {
  try { return new URLSearchParams(location.search).get('invitation') ?? undefined } catch { return undefined }
}
/** Le code ne reste pas dans l'adresse (ni dans l'historique) une fois utilisé. */
const oublierCode = () => { try { history.replaceState(null, '', location.pathname + location.hash) } catch { /* rien */ } }

/**
 * « Choisis ton mot de passe » (maquette 1 du 13/12/2026). Sur iPhone dans Safari, on enchaîne sur l'installation de
 * l'appli (le questionnaire s'ouvre dans l'appli de l'écran d'accueil) ; ailleurs, on se connecte tout de suite.
 */
export function EcranInvitation({ code, onFini }: { code: string; onFini: () => void }) {
  const [infos, setInfos] = useState<{ prenom: string; email: string }>()
  const [erreur, setErreur] = useState<string>()
  const [mdp, setMdp] = useState('')
  const [mdp2, setMdp2] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [pret, setPret] = useState<string>()
  useEffect(() => { infosInvitation(code).then(setInfos).catch((e) => setErreur((e as Error).message)) }, [code])

  if (pret) return <EcranInstallation email={pret} />
  const ok = mdp.length >= 8 && mdp === mdp2 && !occupe
  const valider = async () => {
    setOccupe(true)
    setErreur(undefined)
    try {
      const { email } = await activerInvitation(code, mdp)
      oublierCode()
      if (doitInstaller()) setPret(email)
      else { await seConnecter(email, mdp); onFini() }
    } catch (e) {
      setErreur((e as Error).message)
    } finally {
      setOccupe(false)
    }
  }
  return (
    <div className="pt-sur mx-auto flex min-h-[100dvh] max-w-md flex-col justify-center gap-4 bg-fond px-6 pb-[max(2rem,env(safe-area-inset-bottom))]">
      <RoueCycle taille={72} />
      {!infos && !erreur && <p className="text-texte-2">Un instant…</p>}
      {!infos && erreur && (
        <>
          <p className="text-2xl font-bold">Lien plus valable</p>
          <p className="text-texte-2">{erreur}</p>
          <button type="button" className="text-left text-sm font-semibold text-accent" onClick={() => { oublierCode(); onFini() }}>J’ai déjà un mot de passe : me connecter</button>
        </>
      )}
      {infos && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (ok) void valider() }}>
          <div>
            <h1 className="text-[28px] leading-tight font-extrabold">Bienvenue {infos.prenom}</h1>
            <p className="mt-1.5 text-[15px] text-texte-2">Ton entraîneur t’a invité sur Cycle. Choisis ton mot de passe : il reste à toi, ton entraîneur ne le voit jamais.</p>
          </div>
          <input type="email" autoComplete="username" value={infos.email} readOnly aria-label="Ton e-mail" className={`${champ} text-texte-2`} />
          <input type="password" autoComplete="new-password" placeholder="Mot de passe" value={mdp} onChange={(e) => setMdp(e.target.value)} className={champ} />
          <input type="password" autoComplete="new-password" placeholder="Encore une fois" value={mdp2} onChange={(e) => setMdp2(e.target.value)} className={champ} />
          <p className="text-xs text-texte-3">{mdp2 && mdp !== mdp2 ? 'Les deux ne sont pas pareils.' : '8 caractères au moins.'}</p>
          <button type="submit" disabled={!ok} className="presse w-full rounded-xl bg-accent py-3.5 text-[17px] font-bold text-encre disabled:opacity-40">{occupe ? 'Un instant…' : 'Continuer'}</button>
          {erreur && <p className="text-sm text-mauvais">{erreur}</p>}
          <p className="text-xs text-texte-3">Tes réponses au questionnaire (santé comprise) ne sont lues que par ton entraîneur. Cycle donne des repères d’entraînement et ne remplace pas un avis médical.</p>
        </form>
      )}
    </div>
  )
}
