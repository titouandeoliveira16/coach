import { appliquerSaisonFixe } from '../fixe/saisonFixe'
import { FTP_SUR_CP } from '../../../metrics/puissance'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { zonesDepuisCp } from '../../../core/zones'
import { aujourdhui } from '../../../core/dates'
import { ChampNombre } from '../../../core/ui/ChampNombre'
import { formatNombre } from '../../../core/format'
import { useProfil } from '../../../core/profil'
import { useReglagesEntrainement } from '../reglagesEntrainement'
import { CalculateurCP } from './CalculateurCP'
import { DEDANS_SUR_DEHORS, facteurDehors } from '../../../metrics/lieu'
import { Aide } from '../../../core/ui/Aide'
import { AIDES } from '../aides'
import { db } from '../../../core/db'
import { decalerJour, jourCourt } from '../../../core/dates'
import { cpDuDernierTest, ECART_CP_TEST_W } from '../calculs'
import { poidsAu } from '../forme/pesees'


/** Vélo : ta CP (modifiable, même si les tests la mettent à jour). */
export function SectionVelo() {
  const [reglages, modifier] = useReglagesEntrainement()
  const [profil] = useProfil()
  const [cpOuvert, setCpOuvert] = useState(false)
  const [calculateur, setCalculateur] = useState(false)
  const [message, setMessage] = useState<string>()
  // Même W/kg que Progrès (audit du 18/11/2026) : poids du jour du dernier test, sinon ta dernière pesée, sinon le profil
  const poidsJour = useLiveQuery(() => poidsAu(aujourdhui()), []) ?? profil.poidsKg
  const poids = [...(reglages.tests ?? [])].reverse().find((t) => t.poidsKg)?.poidsKg ?? poidsJour
  const wkg = reglages.cpW && poids ? reglages.cpW / poids : undefined
  // Saison écrite à la main : une nouvelle CP recale tous les watts de la saison

  return (
    // Même carte que les autres lignes des Réglages (audit visuel du 22/12/2026 : celle-ci était encadrée)
    <section className={`rounded-[14px] border-[1.5px] bg-surface p-4 ${cpOuvert ? 'border-accent' : 'border-transparent'}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">Vélo</span>
        <button type="button" onClick={() => setCpOuvert(!cpOuvert)} className="text-sm">
          <span className="text-texte-2">CP</span> <b>{reglages.cpW ? `${reglages.cpW} W` : 'à renseigner'}</b>{reglages.cpDehorsW ? <span className="text-texte-3"> · dehors {reglages.cpDehorsW} W</span> : wkg && <span className="text-texte-3"> · {formatNombre(wkg, 2)} W/kg</span>}
          <span className="font-semibold text-accent"> · {cpOuvert ? 'réduire ▴' : 'modifier'}</span>
        </button>
      </div>
      {cpOuvert && (
        <div className="mt-2">
          <ChampNombre libelle="CP" unite="W" decimales={0} min={80} max={600} valeur={reglages.cpW} onValider={async (v) => { if (v === undefined) return; if (!(await confirmerEcartTest(v))) return; await modifier({ cpW: v, zonesVelo: zonesDepuisCp(v, reglages.zonesVelo, reglages.cpW) }); await appliquerSaisonFixe() }} />
          <p className="text-xs text-texte-3">Après chaque test CP, entre tes 2 puissances avec « Calculer depuis mon test » : tes zones et les watts de toutes tes séances suivent tout seuls.</p>
          {/* CP de dehors (24/12/2026) : seulement pour les sorties dehors, au-delà de 3 % d'écart */}
          <ChampNombre libelle="CP dehors" unite="W" decimales={0} min={80} max={600} valeur={reglages.cpDehorsW} onValider={async (v) => { await modifier({ cpDehorsW: v }) }} />
          <p className="text-xs text-texte-3">Vide si tu n'as pas fait de test dehors. Elle sert seulement à la montre, au compteur et au contrôle de tes sorties dehors, si elle s'écarte de plus de 3 % de ta CP.<Aide titre="CP dedans et dehors" texte={AIDES.cpLieu} /></p>
          <button type="button" onClick={() => setCalculateur(!calculateur)} className="mt-1 w-full py-2 text-left text-sm font-semibold text-accent">
            {calculateur ? '× Fermer le calculateur' : '+ Calculer depuis mon test'}
          </button>
          {calculateur && (
            <CalculateurCP
              cpActuelle={reglages.cpW}
              onRefaire={() => { setCalculateur(false); setMessage('D’accord : ta CP ne change pas. Refais le test frais (après un jour facile), à fond sur chaque effort.') }}
              onUtiliser={async (cpTest, wPrimeKj, wPrimeComplet, dehors) => {
                const poidsKg = await poidsAu(aujourdhui())
                // Test dehors (24/12/2026) : c'est ta CP de dehors ; celle de dedans reste, sauf si tu n'en as pas encore
                // (alors 96 % de celle de dehors : une CP de dehors appliquée dedans ferait échouer les séances)
                if (dehors) {
                  const test = { date: aujourdhui(), type: 'cp' as const, valeur: cpTest, poidsKg, dehors: true }
                  setCalculateur(false)
                  if (reglages.cpW) {
                    await modifier({ cpDehorsW: cpTest, tests: [...reglages.tests, test] })
                    const k = facteurDehors(reglages.cpW, cpTest)
                    setMessage(k === 1
                      ? `CP dehors ${cpTest} W enregistrée : moins de 3 % d'écart avec celle de dedans (${reglages.cpW} W), tes séances ne changent pas.`
                      : `CP dehors ${cpTest} W enregistrée (dedans : ${reglages.cpW} W). Les séances envoyées à ta montre ou ton compteur et le contrôle de tes sorties dehors suivent ta CP de dehors ; Zwift garde celle de dedans. Renvoie tes séances déjà envoyées à ta montre ou ton compteur.`)
                  } else {
                    const cpW = Math.round(cpTest * DEDANS_SUR_DEHORS)
                    await modifier({ cpW, cpDehorsW: cpTest, wPrimeKj, wPrimeComplet, zonesVelo: zonesDepuisCp(cpW, reglages.zonesVelo, reglages.cpW), tests: [...reglages.tests, test] })
                    await appliquerSaisonFixe()
                    setMessage(`CP dehors ${cpTest} W enregistrée. Dedans, l'appli part de ${cpW} W (4 % de moins) tant que tu n'as pas fait de test sur home trainer.`)
                  }
                  return
                }
                const cpW = cpTest
                // Zones de puissance recalculées en % de la nouvelle CP ; les bornes de FC restent
                const zonesVelo = zonesDepuisCp(cpW, reglages.zonesVelo, reglages.cpW)
                await modifier({ cpW, wPrimeKj, wPrimeComplet, zonesVelo, tests: [...reglages.tests, { date: aujourdhui(), type: 'cp', valeur: cpW, poidsKg }] })
                setCalculateur(false)
                await appliquerSaisonFixe()
                setMessage(`CP ${cpW} W enregistrée : zones et watts de tes séances à venir recalculés. Mets ta FTP à ${Math.round(cpW * FTP_SUR_CP)} W (97 % de ta CP) dans Intervals.icu et dans Zwift (Menu → Paramètres → FTP), puis renvoie tes séances déjà envoyées.`)
              }}
            />
          )}
        </div>
      )}
      {message && <p className="mt-2 text-sm text-nutrition">{message}</p>}

    </section>
  )
}

/**
 * CP tapée à la main différente de celle de ton dernier test (20/12/2026) : on demande confirmation avant de l'enregistrer.
 * Vrai si on peut enregistrer.
 */
async function confirmerEcartTest(cpW: number) {
  const jour = aujourdhui()
  const test = cpDuDernierTest(await db.seances.where('date').between(decalerJour(jour, -14), jour, true, true).toArray(), jour)
  if (!test || Math.abs(cpW - test.cpW) <= ECART_CP_TEST_W) return true
  return window.confirm(`Ton test du ${jourCourt(test.date)} donne ${test.p3} W sur le 3′ et ${test.p12} W sur le 12′, soit une CP de ${test.cpW} W.\n\nEs-tu sûr de vouloir enregistrer une CP différente (${cpW} W) ?`)
}
