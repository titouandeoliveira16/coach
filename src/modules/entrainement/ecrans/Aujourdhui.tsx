import { useJour } from '../../../core/useJour'
import { CarteCleIntervals } from '../forme/CarteCleIntervals'
import { useLiveQuery } from 'dexie-react-hooks'
import { TuilesForme } from '../forme/TuilesForme'
import { useState } from 'react'
import { aujourdhui } from '../../../core/dates'
import { CarteAujourdhui } from '../forme/CarteAujourdhui'
import { CarteNutrition } from '../forme/CarteNutrition'
import { useNutritionActive } from '../reglages/ProfilSportif'
import { CarteCalibration } from '../forme/CarteCalibration'
import { CarteCpEnHausse } from '../forme/CarteCpEnHausse'
import { CarteBilanNutrition } from '../forme/CarteBilanNutrition'
import { CarteFcMax } from '../forme/CarteFcMax'
import { CarteEnchainement } from '../forme/CarteEnchainement'
import { FeuillePesee } from '../forme/CartePesee'
import { CarteBilanMuscu } from '../muscu/SuiviMuscu'
import { SaisieMatin } from '../forme/SaisieMatin'
import { BandeauAVoir } from '../forme/BandeauAVoir'
import { AstuceDuJour, VisiteGuidee } from '../forme/VisiteGuidee'
import { BravoSeance, CarteVictoire } from '../forme/Celebration'
import { QUESTIONS, mesuresRecentes } from '../forme/donnees'
import { CarteQuestion } from '../forme/CarteQuestion'

/** Aujourd'hui sur un seul écran : ta forme, la séance (la plus grande), la nutrition, puis pesée et imprévu en bas.
 *  Les cartes se partagent toute la hauteur ; ce qu'on ouvre prend sa place, et la page ne défile qu'ensuite. */
export function Aujourdhui() {
  // Nouveau jour (appli restée ouverte depuis la veille) : tout l'écran repart de zéro
  const jour = useJour()
  return <AujourdhuiDuJour key={jour} />
}

function AujourdhuiDuJour() {
  const recentes = useLiveQuery(() => mesuresRecentes(1))
  const [edition, setEdition] = useState(false)
  const [nutriOuverte, setNutriOuverte] = useState(false)
  const [peseeOuverte, setPeseeOuverte] = useState(false)
  // Nutrition en option (Réglages → Mon profil sportif → Module nutrition)
  const nutrition = useNutritionActive()

  if (!recentes) return null
  const duJour = recentes.find((m) => m.date === aujourdhui())
  // Les chiffres peuvent arriver seuls de Garmin (Intervals.icu) : le matin n'est complet qu'avec le ressenti
  const complet = duJour !== undefined && QUESTIONS.some((q) => duJour[q.cle] !== undefined)

  return (
    <div className="flex min-h-full flex-col gap-2.5">
      {/* Cartes ponctuelles : un seul bandeau qui les ouvre */}
      <BravoSeance />
      {/* Question de l'entraîneur, déposée sur le compte : en haut, tant qu'elle attend une réponse */}
      <CarteQuestion />
      {/* Premiers jours : visite guidée (une fois les notes du matin remplies), puis une astuce par jour */}
      {complet && !edition && <VisiteGuidee />}
      <AstuceDuJour />
      <BandeauAVoir>
        <CarteVictoire />
        <CarteBilanMuscu />
        <CarteEnchainement />
        <CarteFcMax />
        <CarteCleIntervals />
        <CarteCpEnHausse />
        <CarteBilanNutrition lieu="aujourdhui" />
        <CarteCalibration />
      </BandeauAVoir>
      {peseeOuverte && <FeuillePesee onFermer={() => setPeseeOuverte(false)} />}
      {complet && !edition ? (
        <CarteAujourdhui onModifierMatin={() => setEdition(true)} autreOuvert={nutriOuverte} remplir={!nutrition} apresForme={(an) => <TuilesForme a={an} onPoids={() => setPeseeOuverte(true)} />} />
      ) : (
        <SaisieMatin key={duJour?.modifieLe} existante={duJour} onTermine={() => setEdition(false)} />
      )}
      {nutrition && <CarteNutrition ouverte={nutriOuverte} onBasculer={setNutriOuverte} />}
    </div>
  )
}
