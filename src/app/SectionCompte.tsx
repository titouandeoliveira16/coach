import { depuis } from '../core/format'
import { seDeconnecter, synchroniser, useSynchro } from '../core/synchro'
import { exporterToutesMesDonnees, supprimerMonCompte } from '../core/inscription'
import { supabase } from '../core/supabase'
import { Bouton } from '../core/ui/Bouton'
import { Carte } from '../core/ui/Carte'
import { FormulaireCompte } from './Entree'

/** Compte et synchronisation : connexion par email + mot de passe. */
export function SectionCompte() {
  const { session } = useSynchro()
  return <Carte titre="Compte et synchronisation">{session ? <Connecte /> : <FormulaireCompte />}</Carte>
}

function Connecte() {
  const { session, statut, derniereSynchro, erreur } = useSynchro()
  const libelles = {
    'en-cours': 'Synchronisation…',
    ok: `✓ Synchronisé${derniereSynchro ? ` (${depuis(derniereSynchro)})` : ''}`,
    'hors-ligne': 'Hors ligne : tes saisies partiront au retour du réseau',
    erreur: `Erreur : ${erreur}`,
    deconnecte: '',
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between py-1">
        <span className="text-texte-2">Connecté</span>
        <span className="font-semibold">{session?.user.email}</span>
      </div>
      <p className={`text-sm ${statut === 'erreur' ? 'text-mauvais' : statut === 'ok' ? 'text-nutrition' : 'text-texte-2'}`}>
        {libelles[statut]}
      </p>
      <Bouton variante="secondaire" disabled={statut === 'en-cours'} onClick={() => synchroniser()}>
        Synchroniser maintenant
      </Bouton>
      <button type="button" className="w-full py-2 text-sm text-texte-3"
        onClick={async () => {
          if (!confirm('Se déconnecter ? Les données seront effacées de CET appareil (elles restent sur ton compte et reviendront à la reconnexion).')) return
          try {
            await seDeconnecter()
          } catch (e) {
            alert((e as Error).message)
          }
        }}>
        Se déconnecter
      </button>
      <button type="button" className="w-full py-2 text-sm text-texte-3"
        onClick={async () => {
          if (!confirm('Déconnecter tes autres appareils ? Ils devront se reconnecter avec ton mot de passe. L’autre appli de ce téléphone (Cycle ou Budget) est aussi déconnectée.')) return
          const { error } = await supabase.auth.signOut({ scope: 'others' })
          alert(error ? 'Impossible pour l’instant : vérifie ta connexion internet et réessaie.' : 'C’est fait : seul ce téléphone reste connecté.')
        }}>
        Déconnecter mes autres appareils
      </button>
      <div className="space-y-1 border-t border-bordure pt-3">
        <p className="text-xs text-texte-3">Tes données sont rangées sur ton compte en ligne et sur ce téléphone. Personne d'autre ne peut les lire depuis l'appli, elles ne sont jamais vendues, et ne vont vers Intervals.icu ou iGPSPORT que si tu les relies. <a href={`${import.meta.env.BASE_URL}confidentialite.html`} className="font-semibold text-accent">Tout savoir sur tes données</a></p>
        <button type="button" className="w-full py-2 text-left text-sm font-semibold text-texte-2" onClick={() => {
            // Audit du 14/12/2026 : le fichier contient tout, en clair
            if (confirm('Ce fichier contient toutes tes données en clair (santé, argent…). Garde-le pour toi : ne l’envoie à personne et ne le laisse pas dans un dossier partagé.')) exporterToutesMesDonnees()
          }}>
          Exporter toutes mes données (fichier)
        </button>
        <button type="button" className="w-full py-2 text-left text-sm text-mauvais"
          onClick={async () => {
            if (!confirm('Supprimer ton compte et TOUTES tes données (séances, réglages, notes…) ? C’est définitif.')) return
            if (!confirm('Dernière confirmation : tout sera effacé, sur le serveur et sur ce téléphone.')) return
            try {
              await supprimerMonCompte()
            } catch (e) {
              alert((e as Error).message)
            }
          }}>
          Supprimer mon compte et mes données
        </button>
      </div>
    </div>
  )
}
