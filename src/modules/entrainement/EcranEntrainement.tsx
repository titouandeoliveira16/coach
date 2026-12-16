import { appliquerSaisonFixe } from './fixe/saisonFixe'
import { signalerErreur } from '../../core/erreurs'
import { Carte } from '../../core/ui/Carte'
import { useEffect, useMemo, useRef } from 'react'
import { Route, Routes } from 'react-router-dom'
import { MaMuscu } from './muscu/MaMuscu'
import { PageMuscu } from './muscu/PageMuscu'
import { aujourdhui } from '../../core/dates'
import { EnTete } from '../../core/ui/EnTete'
import { Onglets, useOngletActif } from '../../core/ui/Onglets'
import { BoutonsHaut } from '../../app/BoutonsHaut'
import { CalendarDays, ChartColumn, MessageCircle, Sun, TrendingUp } from 'lucide-react'
import { Pager } from '../../core/ui/Pager'
import { Aujourdhui } from './ecrans/Aujourdhui'
import { Progres } from './ecrans/Progres'
import { AideFit } from './import/AideFit'
import { importerIntervalsSiBesoin } from './import/intervals'
import { nettoyerPeseesEffacees } from './forme/pesees'
import { retirerCourseAVenir } from './plan/donnees'
import { nettoyerDoublons } from './seances/donnees'
import { FormulaireSeance } from './seances/FormulaireSeance'
import { SaisonFixeEcran, SemaineFixe, useSaisonFixe } from './fixe/EcransFixes'
import { CHEMIN_MESSAGES, EcranMessages } from './messages/EcranMessages'
import { demarrerMessagerie, publierEtat, rafraichir, useMessagerie } from './messages/messagerie'
import { nonLus } from './messages/calculs'
import { Questionnaire, CLE_QUESTIONNAIRE, type EtatQuestionnaire } from './arrivee/Questionnaire'
import { Attente } from './arrivee/Attente'
import { useReglage } from '../../core/reglages'

const ONGLETS = [
  { libelle: 'Aujourd’hui', vers: '/entrainement/aujourdhui', Icone: Sun },
  { libelle: 'Semaine', vers: '/entrainement/semaine', Icone: CalendarDays },
  { libelle: 'Saison', vers: '/entrainement/saison', Icone: ChartColumn },
  { libelle: 'Progrès', vers: '/entrainement/progres', Icone: TrendingUp },
]

/** Écran racine du module : onglets en haut (la date du jour à droite du titre). */
export function EcranEntrainement() {
  // Nouvelles données Intervals.icu à l'ouverture (au plus une fois par heure)
  // (et fusion des éventuels doublons déjà enregistrés)
  useEffect(() => {
    nettoyerDoublons().then(nettoyerPeseesEffacees).then(retirerCourseAVenir).then(importerIntervalsSiBesoin)
      // Compteur iGPSPORT relié ? (bouton « Envoyer à mon compteur »), demandé une fois par appareil
      .then(() => import('./import/igpsport')).then((m) => m.verifierRelie()).catch(() => {})
      // Séances déjà envoyées puis recalculées (hors connexion par exemple) : nouvelle version renvoyée
      .then(() => import('./plan/envois')).then((m) => m.mettreAJourTousEnvois()).catch(() => {})
    // Messages (7/12/2026) : lecture, puis le coaché publie son état pour son entraîneur (à l'ouverture et au retour)
    demarrerMessagerie()
    const etat = () => rafraichir().then(() => import('./messages/etat')).then((m) => publierEtat(m.etatDuJour)).catch(() => {})
    void etat()
    const retour = () => { if (document.visibilityState === 'visible') void etat() }
    document.addEventListener('visibilitychange', retour)
    return () => document.removeEventListener('visibilitychange', retour)
  }, [])

  return (
    <Routes>
      {/* Pages pleines (sans onglets) */}
      <Route path="seance/:id" element={<FormulaireSeance />} />
      <Route path="aide-fit" element={<AideFit />} />
      <Route path="muscu/:id" element={<PageMuscu />} />
      <Route path="ma-muscu" element={<MaMuscu />} />
      <Route path="*" element={<AvecOnglets />} />
    </Routes>
  )
}

function AvecOnglets() {
  // Saison écrite à la main (2/12/2026 ; seul mode depuis le 7/12/2026, moteur mis de côté) : Semaine et Saison viennent du fichier
  const fixe = useSaisonFixe()
  // Le titre dit l'onglet ouvert (3/12/2026) ; la date seulement sur Aujourd'hui
  // Onglet Messages seulement pour un compte relié à un entraîneur ou à des coachés
  const { moi, liens, messages } = useMessagerie()
  const onglets = liens.length ? [...ONGLETS, { libelle: 'Messages', vers: CHEMIN_MESSAGES, Icone: MessageCircle, pastille: moi ? nonLus(messages, moi) : 0 }] : ONGLETS
  const onglet = useOngletActif(onglets)
  // Nouvel élève (13/12/2026) : pas encore de saison → le questionnaire, puis l'écran d'attente sur Aujourd'hui
  const [questionnaire] = useReglage<EtatQuestionnaire>(CLE_QUESTIONNAIRE, { reponses: {} })
  const lienEleve = fixe === null ? liens.find((l) => l.athlete_id === moi) : undefined
  // Saison déposée ou mise à jour pendant que l'appli est ouverte (audit du 16/12/2026) : ses séances sont posées et les
  // écrans reconstruits, sans relancer l'appli (au démarrage, c'est main.tsx qui s'en charge après la 1re synchro)
  const cleSaison = useMemo(() => (fixe ? String(hacher(JSON.stringify(fixe))) : String(fixe)), [fixe])
  const avant = useRef<string>(undefined)
  useEffect(() => {
    if (fixe === undefined) return
    if (avant.current !== undefined && avant.current !== cleSaison) void appliquerSaisonFixe().catch((e) => signalerErreur(e, 'Saison (changement)'))
    avant.current = cleSaison
  }, [cleSaison, fixe])
  if (fixe === undefined) return null
  if (lienEleve && !questionnaire.envoyeLe) return <Questionnaire lien={lienEleve} />
  const date = new Date(`${aujourdhui()}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
  return (
    <>
      <EnTete titre={onglet?.libelle ?? 'Entraînement'} aDroite={<BoutonsHaut chemin="/entrainement" date={onglet?.vers === '/entrainement/aujourdhui' ? date : undefined} />}>
        <Onglets onglets={onglets} />
      </EnTete>
      <Pager pages={[
        { vers: '/entrainement/aujourdhui', element: lienEleve ? <Attente /> : <Aujourdhui />, cle: lienEleve ? 'attente' : 'jour' },
        { vers: '/entrainement/semaine', element: fixe ? <SemaineFixe saison={fixe} /> : <SaisonAVenir />, cle: cleSaison },
        { vers: '/entrainement/saison', element: fixe ? <SaisonFixeEcran saison={fixe} /> : <SaisonAVenir />, cle: cleSaison },
        { vers: '/entrainement/progres', element: <Progres /> },
        ...(liens.length ? [{ vers: CHEMIN_MESSAGES, element: <EcranMessages />, plein: true }] : []),
      ]} />
    </>
  )
}

/** Pas encore de saison sur ce compte : elle est écrite à la main par l'entraîneur, puis déposée sur le compte. */
function SaisonAVenir() {
  return (
    <Carte>
      <p className="font-semibold">Ta saison arrive</p>
      <p className="mt-1 text-sm text-texte-2">Elle est préparée à la main par ton entraîneur, puis ajoutée à ton compte. Tes séances apparaîtront ici.</p>
    </Carte>
  )
}

/** Petite empreinte d'un texte (pour savoir si la saison a changé). */
function hacher(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0
  return h
}
