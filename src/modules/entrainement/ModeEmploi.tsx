import type { ReactNode } from 'react'
import { IconeReglages } from '../../core/ui/icones'
import { EnTete } from '../../core/ui/EnTete'

/** Une rubrique repliable. */
function Rubrique({ titre, children, ouverte = false }: { titre: string; children: ReactNode; ouverte?: boolean }) {
  return (
    <details open={ouverte} className="group rounded-[14px] bg-surface">
      <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3.5 font-semibold">
        {titre}
        <span className="text-texte-3 transition group-open:rotate-90">›</span>
      </summary>
      <div className="space-y-2 px-4 pb-4 text-[15px] leading-relaxed text-texte-2">{children}</div>
    </details>
  )
}

const Etape = ({ n, children }: { n: number; children: ReactNode }) => (
  <p className="flex gap-3">
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-texte text-sm font-bold text-fond">{n}</span>
    <span>{children}</span>
  </p>
)

/** Mode d'emploi : comment se servir de l'appli, en quelques gestes. */
export function ModeEmploi() {
  return (
    <>
      <EnTete titre="Mode d'emploi" />
      <div className="space-y-3 px-4">
        <Rubrique titre="L'idée en 30 secondes" ouverte>
          <p>Ta <b className="text-texte">saison vélo</b> est écrite à la main par ton entraîneur, jusqu'à ton objectif. L'appli te la montre jour par jour et adapte la séance du jour à ta forme du matin.</p>
          <p>Ton travail : <b className="text-texte">30 secondes le matin</b>, et noter ton ressenti après chaque séance.</p>
          <p>L'appli s'ouvre sur <b className="text-texte">Aujourd'hui</b>. Les onglets sont en bas, les réglages en haut à droite (<IconeReglages className="inline h-4 w-4 align-[-2px]" />).</p>
        </Rubrique>

        <Rubrique titre="Chaque matin : Aujourd'hui">
          <Etape n={1}>Remplis <b className="text-texte">Ton matin</b> : les chiffres de ta montre arrivent seuls, tu ajoutes juste tes 5 notes (sommeil, énergie, jambes, motivation, sérénité).</Etape>
          <Etape n={2}>Regarde ton <b className="text-texte">feu</b> et ta <b className="text-texte">séance du jour</b>.</Etape>
          <p><b className="text-bon">Vert</b> : fais la séance prévue.</p>
          <p><b className="text-attention">Orange</b> : fais la <b className="text-texte">version raccourcie</b> affichée (mêmes watts, moins de répétitions).</p>
          <p><b className="text-mauvais">Rouge</b> : pas d'intensité aujourd'hui : 30 à 45 min très facile, ou repos. Rien n'est reporté : la saison continue normalement.</p>
          <p>Tu choisis toujours : la séance conseillée, ou la séance prévue si tu te sens bien.</p>
          <p>Malade, une douleur, pas de vélo possible ? Préviens ton entraîneur.</p>
          <p><b className="text-texte">Poids</b> : touche la ligne quand tu veux te peser.</p>
        </Rubrique>

        <Rubrique titre="Chaque dimanche : Semaine">
          <Etape n={1}>Va sur la semaine suivante (flèche ›).</Etape>
          <Etape n={2}>Touche <b className="text-texte">Envoyer la semaine</b> : tes séances arrivent dans Zwift ou MyWhoosh et sur ta montre.</Etape>
          <p className="pt-1 font-semibold text-texte">Les couleurs</p>
          <p>Vert : faite · orange : à valider (rien n'est remonté) · rouge : pas faite · sans couleur : à venir.</p>
          <p>Touche une séance pour voir son <b className="text-texte">déroulé minute par minute</b> et sa nutrition.</p>
        </Rubrique>

        <Rubrique titre="Pendant une séance vélo">
          <p>Suis le <b className="text-texte">déroulé</b> : chaque ligne donne l'heure de départ, ce qu'il faut faire et les watts.</p>
          <p>Sous le déroulé : la <b className="text-texte">nutrition</b> de la séance (avant, pendant, boire, après).</p>
          <p>Enregistre la séance sur ta <b className="text-texte">montre, ton compteur ou Zwift</b> (avec le capteur de puissance) : reliée à Intervals.icu, elle remonte seule dans l'appli, avec tes kJ.</p>
          <p>Après la séance, la carte <b className="text-texte">Faite</b> montre tes watts bloc par bloc et ton pouls. Note ton <b className="text-texte">ressenti</b> et tes <b className="text-texte">glucides</b> : ton entraîneur s'en sert pour la suite.</p>
        </Rubrique>

        <Rubrique titre="Les tests CP">
          <p>Ils sont déjà dans ta saison (dates dans <b className="text-texte">Progrès → Mes prochains tests</b>).</p>
          <p>Pèse-toi dans les jours d'avant. Fais-le seulement un jour vert.</p>
          <p>Ensuite : <b className="text-texte">Réglages → Vélo → Calculer depuis mon test</b>, entre tes puissances moyennes. Zones et watts de tes séances se mettent à jour tout seuls.</p>
        </Rubrique>

        <Rubrique titre="Saison : où j'en suis">
          <p>Ton bloc du moment et les semaines à venir jusqu'à ton objectif : séances clés, semaines allégées, tests, course.</p>
        </Rubrique>

        <Rubrique titre="Progrès : est-ce que j'avance ?">
          <p><b className="text-texte">W/kg</b> : ta puissance rapportée à ton poids, test après test. C'est le meilleur signe de progrès.</p>
          <p><b className="text-texte">Efficacité</b> : plus de watts pour le même cœur en endurance = tu progresses.</p>
          <p><b className="text-texte">Forme et fatigue</b> et <b className="text-texte">Récupération</b> : pour vérifier que tu ne te crames pas.</p>
          <p>En bas : toutes tes séances.</p>
        </Rubrique>

        <Rubrique titre="Les petits « ? »">
          <p>Partout dans l'appli, touche un <b className="text-texte">?</b> pour savoir comment un chiffre est calculé et sur quelle étude il s'appuie.</p>
        </Rubrique>

        <Rubrique titre="Rappels">
          <p>Chaque matin à 8 h 30 pour tes 5 notes (les chiffres de ta montre arrivent seuls), les lundi, mardi, mercredi, samedi et dimanche à 7 h pour la pesée. Rien n'arrive si c'est déjà fait.</p>
          <p>À activer une fois dans <b className="text-texte">Réglages → Rappels</b>, sur l'iPhone.</p>
        </Rubrique>

        <Rubrique titre="Sauvegarde et mises à jour">
          <p>Tout se sauvegarde <b className="text-texte">seul sur le serveur</b> : téléphone et ordi voient les mêmes données.</p>
          <p>Après une mise à jour : <b className="text-texte">ferme complètement l'appli puis rouvre-la</b>. Le numéro de version est en bas des Réglages.</p>
        </Rubrique>
      </div>
    </>
  )
}
