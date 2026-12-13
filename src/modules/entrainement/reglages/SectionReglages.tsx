import { useState } from 'react'
import { Groupe } from '../../../core/ui/Groupe'
import { Aide } from '../../../core/ui/Aide'
import { Carte } from '../../../core/ui/Carte'
import { Tuile } from '../../../core/ui/Repliable'
import { AIDES } from '../aides'
import { useReglagesEntrainement } from '../reglagesEntrainement'
import { CalageFc } from './CalageFc'
import { SectionProfilSportif } from './ProfilSportif'
import { SectionAgenda } from './SectionAgenda'
import { SectionIgpsport } from './SectionIgpsport'
import { SectionIntervals } from './SectionIntervals'
import { SectionProfil } from './SectionProfil'
import { SectionVelo } from './SectionVelo'
import { ZonesVelo } from './ZonesVelo'
import { Calculateurs } from '../analyse/Calculateurs'
import { useProfil } from '../../../core/profil'
import { InviterEleve } from './InviterEleve'

/**
 * Réglages du module Entraînement, en encarts courts qu'on ouvre et qu'on réduit :
 * profil, profil sportif, vélo (CP et semaine type), Intervals.icu, puis deux carrés (agenda, zones). Catalogue de séances retiré de l'appli le 3/12/2026 (le programme y pioche toujours).
 * Le programme, la charge de référence et l'historique des tests ne se règlent plus ici (l'appli les gère ; tests dans Progrès).
 */
export function SectionReglagesEntrainement() {
  const [r, modifier] = useReglagesEntrainement()
  const [agenda, setAgenda] = useState(false)
  const [avance, setAvance] = useState(false)
  const [profil] = useProfil()
  return (
    <>
      {/* Trois groupes (rapport designer du 3/12/2026) : Moi, Appareils, puis L'appli (posé par l'écran Réglages) */}
      <Groupe titre="Moi" />
      <SectionProfil />
      <SectionProfilSportif />
      <SectionVelo />
      <Groupe titre="Appareils et agenda" />
      <SectionIntervals />
      <SectionIgpsport />
      <div className="flex flex-col"><Tuile titre="Google Agenda" ouvert={agenda} onClick={() => setAgenda(!agenda)} /></div>
      {agenda && <SectionAgenda className="border-accent!" />}
      <InviterEleve />
      <Groupe titre="Avancé" />
      <div className="flex flex-col"><Tuile titre="Zones et calculs" ouvert={avance} onClick={() => setAvance(!avance)} /></div>
      {avance && (
        <Carte titre="Zones vélo" className="border-accent!">
          <p className="text-sm text-texte-2">En % de ta CP (domaines physiologiques).<Aide titre="Zones" texte={AIDES.zonesCp} /></p>
          <p className="mt-1 text-xs text-texte-3">À vélo, ce sont tes watts qui comptent : les bpm servent à vérifier.</p>
          <CalageFc zones={r.zonesVelo} cpW={r.cpW} onModifier={(zonesVelo) => modifier({ zonesVelo })} />
          <ZonesVelo zones={r.zonesVelo} cpW={r.cpW} onModifier={(zonesVelo) => modifier({ zonesVelo })} />
        </Carte>
      )}
      {avance && <Calculateurs cpW={r.cpW} wPrimeKj={r.wPrimeKj} poidsKg={profil.poidsKg} />}
    </>
  )
}
