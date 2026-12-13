import { useState } from 'react'
import { inviterEleve } from '../../../core/inscription'
import { Bouton } from '../../../core/ui/Bouton'
import { Carte } from '../../../core/ui/Carte'
import { Groupe } from '../../../core/ui/Groupe'
import { useMessagerie } from '../messages/messagerie'

const champ = 'block h-12 w-full min-w-0 rounded-xl border border-bordure bg-surface-2 px-3 text-base outline-none focus:border-accent'

/** Le message que l'entraîneur envoie lui-même (son e-mail, SMS…) avec le lien d'invitation. */
export function messageInvitation(prenom: string, lien: string, jours: number) {
  return {
    sujet: 'Ton entraîneur t’attend sur Cycle',
    corps: `Salut ${prenom},

Je t’ai invité sur Cycle, l’appli où tu trouveras ta saison et tes séances.

Sur iPhone, en 3 gestes :
1. Ouvre ce lien dans Safari : ${lien}
2. Choisis ton mot de passe
3. Ajoute Cycle à ton écran d’accueil (Partager, puis « Sur l’écran d’accueil »), puis ouvre-la depuis son icône

Ensuite, ton questionnaire (environ 10 minutes) t’attend dans l’appli : il me sert à écrire ta saison à la main. Il te faudra aussi un compte Intervals.icu (gratuit) : l’appli t’explique tout.

Le lien marche ${jours} jours.

À bientôt !`,
  }
}

/** Entraîneur (13/12/2026) : crée le compte d'un nouvel élève, puis lui envoie le lien depuis sa propre messagerie. */
export function InviterEleve() {
  const { moi, liens } = useMessagerie()
  const [ouvert, setOuvert] = useState(false)
  const [prenom, setPrenom] = useState('')
  const [email, setEmail] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string>()
  const [fait, setFait] = useState<{ sujet: string; corps: string; email: string }>()
  const [copie, setCopie] = useState(false)
  if (!moi || !liens.some((l) => l.coach_id === moi)) return null
  const ok = prenom.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && !occupe
  return (
    <>
      <Groupe titre="Mes élèves" />
      {!ouvert && <Bouton variante="secondaire" onClick={() => setOuvert(true)}>Inviter un élève</Bouton>}
      {ouvert && (
        <Carte titre="Inviter un élève" className="border-accent!">
          {!fait ? (
            <div className="space-y-2.5">
              <p className="text-sm text-texte-2">Son compte est créé tout de suite ; il reçoit un lien pour choisir son mot de passe, installer l’appli et remplir son questionnaire. Tu le retrouves ensuite dans Messages.</p>
              <input value={prenom} onChange={(e) => setPrenom(e.target.value)} placeholder="Son prénom" maxLength={40} className={champ} />
              <input type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Son e-mail" autoCapitalize="off" className={champ} />
              <Bouton disabled={!ok} onClick={async () => {
                setOccupe(true)
                setErreur(undefined)
                try {
                  const r = await inviterEleve(email.trim(), prenom.trim())
                  setFait({ ...messageInvitation(prenom.trim(), r.lien, r.jours), email: email.trim() })
                } catch (e) {
                  setErreur((e as Error).message)
                } finally {
                  setOccupe(false)
                }
              }}>{occupe ? 'Création…' : 'Créer son compte'}</Bouton>
              {erreur && <p className="text-sm text-mauvais">{erreur}</p>}
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-sm"><b className="text-bon">Compte créé.</b> Envoie-lui ce message (le lien ne sert qu’une fois) :</p>
              <pre className="max-h-56 overflow-y-auto rounded-xl bg-surface-2 p-3 font-sans text-[13px] whitespace-pre-wrap text-texte-2">{fait.corps}</pre>
              <a href={`mailto:${encodeURIComponent(fait.email)}?subject=${encodeURIComponent(fait.sujet)}&body=${encodeURIComponent(fait.corps)}`}
                className="presse block rounded-[14px] bg-accent px-4 py-3.5 text-center font-bold text-encre">Écrire l’e-mail</a>
              <Bouton variante="secondaire" onClick={() => navigator.clipboard?.writeText(fait.corps).then(() => setCopie(true)).catch(() => {})}>{copie ? 'Message copié ✓' : 'Copier le message (SMS, WhatsApp…)'}</Bouton>
              <button type="button" className="w-full py-1 text-sm text-texte-3" onClick={() => { setFait(undefined); setPrenom(''); setEmail(''); setCopie(false); setOuvert(false) }}>Fermer</button>
            </div>
          )}
        </Carte>
      )}
    </>
  )
}
