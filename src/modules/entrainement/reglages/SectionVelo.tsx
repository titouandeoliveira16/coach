import { useSaisonFixe } from '../fixe/EcransFixes'
import { appliquerSaisonFixe } from '../fixe/saisonFixe'
import { FTP_SUR_CP } from '../../../metrics/puissance'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { zonesDepuisCp } from '../../../core/zones'
import { aujourdhui } from '../../../core/dates'
import { useReglage } from '../../../core/reglages'
import { ChampNombre } from '../../../core/ui/ChampNombre'
import { formatNombre } from '../../../core/format'
import { useProfil } from '../../../core/profil'
import { programmeDe, useReglagesEntrainement } from '../reglagesEntrainement'
import { niveauDuProfil, verifierSemaineType } from '../../../metrics/programme'
import { EditeurSemaine } from './EditeurSemaine'
import { SemainesAVenir } from './SemainesAVenir'
import type { ProfilSportif } from './ProfilSportif'
import { CalculateurCP } from './CalculateurCP'
import { poidsAu } from '../forme/pesees'
import { recalculerApresReglage, recalculerApresTest } from '../plan/programme'


/** Vélo : ta CP (modifiable, même si les tests la mettent à jour) et ta semaine type (‹ › par jour). */
export function SectionVelo() {
  const [reglages, modifier] = useReglagesEntrainement()
  const [profil] = useProfil()
  const [cpOuvert, setCpOuvert] = useState(false)
  const [calculateur, setCalculateur] = useState(false)
  const [message, setMessage] = useState<string>()
  const [ps] = useReglage<ProfilSportif>('profil-sportif', { sports: [], materiel: [] })
  const prog = programmeDe(reglages.programme)
  // Même W/kg que Progrès (audit du 18/11/2026) : poids du jour du dernier test, sinon ta dernière pesée, sinon le profil
  const poidsJour = useLiveQuery(() => poidsAu(aujourdhui()), []) ?? profil.poidsKg
  const poids = [...(reglages.tests ?? [])].reverse().find((t) => t.poidsKg)?.poidsKg ?? poidsJour
  const wkg = reglages.cpW && poids ? reglages.cpW / poids : undefined
  // Saison fixe : pas de semaine type (les jours viennent de ta saison) ; une nouvelle CP recale toutes les watts
  const fixe = !!useSaisonFixe()

  return (
    <section className={`rounded-2xl border bg-surface p-3.5 ${cpOuvert ? 'border-accent' : 'border-bordure'}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-semibold text-texte-2">Vélo</span>
        <button type="button" onClick={() => setCpOuvert(!cpOuvert)} className="text-sm">
          <span className="text-texte-2">CP</span> <b>{reglages.cpW ?? '—'} W</b>{wkg && <span className="text-texte-3"> · {formatNombre(wkg, 2)} W/kg</span>}
          <span className="font-semibold text-accent"> · {cpOuvert ? 'réduire ▴' : 'modifier'}</span>
        </button>
      </div>
      {cpOuvert && (
        <div className="mt-2">
          <ChampNombre libelle="CP" unite="W" decimales={0} min={80} max={600} valeur={reglages.cpW} onValider={async (v) => { if (v === undefined) return; await modifier({ cpW: v, zonesVelo: zonesDepuisCp(v, reglages.zonesVelo, reglages.cpW) }); if (fixe) await appliquerSaisonFixe() }} />
          <p className="text-xs text-texte-3">Elle se met à jour toute seule après chaque test CP.</p>
          <button type="button" onClick={() => setCalculateur(!calculateur)} className="mt-1 w-full py-2 text-left text-sm font-semibold text-accent">
            {calculateur ? '× Fermer le calculateur' : '+ Calculer depuis mon test'}
          </button>
          {calculateur && (
            <CalculateurCP
              cpActuelle={reglages.cpW}
              onRefaire={() => { setCalculateur(false); setMessage('D’accord : ta CP ne change pas. Refais le test frais (après un jour facile), à fond sur chaque effort.') }}
              onUtiliser={async (cpW, wPrimeKj, wPrimeComplet) => {
                // Zones de puissance recalculées en % de la nouvelle CP ; les bornes de FC restent
                const zonesVelo = zonesDepuisCp(cpW, reglages.zonesVelo, reglages.cpW)
                const poidsKg = await poidsAu(aujourdhui())
                await modifier({ cpW, wPrimeKj, wPrimeComplet, zonesVelo, tests: [...reglages.tests, { date: aujourdhui(), type: 'cp', valeur: cpW, poidsKg }] })
                setCalculateur(false)
                await recalculerApresTest()
                if (fixe) await appliquerSaisonFixe()
                setMessage(`CP ${cpW} W enregistrée : zones et watts de tes séances à venir recalculés. Mets ta FTP à ${Math.round(cpW * FTP_SUR_CP)} W (97 % de ta CP) dans Intervals.icu et dans Zwift (Menu → Paramètres → FTP), puis renvoie tes séances déjà envoyées.`)
              }}
            />
          )}
        </div>
      )}
      {message && <p className="mt-2 text-sm text-nutrition">{message}</p>}

      {!fixe && <>
      <p className="mt-3 mb-1 text-xs text-texte-3">Ma semaine type : l'appli place le vélo sur ces jours. Un changement s'applique à partir de lundi prochain : ta semaine en cours ne bouge pas.</p>
      <EditeurSemaine semaine={prog.semaineType} debutant={niveauDuProfil(ps) === 'debutant'} onChanger={async (semaineType) => {
        await modifier({ programme: { ...prog, semaineType } })
        // Semaine incomplète (ex. sortie longue pas encore placée) : on attend qu'elle soit valide
        if (verifierSemaineType(semaineType).ok) await recalculerApresReglage()
      }} />
      <SemainesAVenir prog={prog} onChanger={async (semainesTypesFutures) => {
        // Changées à la main : les conseils acceptés ne sont plus annulables un par un (ils font partie de tes semaines types)
        await modifier({ programme: { ...prog, semainesTypesFutures, conseils: undefined } })
        await recalculerApresReglage()
      }} />
      </>}
    </section>
  )
}
