import type { ReactNode } from 'react'
import { EnTete } from '../../core/ui/EnTete'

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

const B = ({ children }: { children: ReactNode }) => <b className="text-texte">{children}</b>

/** Mode d'emploi du module Budget. */
export function ModeEmploiBudget() {
  return (
    <>
      <EnTete titre="Mode d'emploi" />
      <div className="space-y-3 px-4">
        <Rubrique titre="L'idée en 30 secondes" ouverte>
          <p>Tu notes à la main ce qui entre et sort, ou tu importes le relevé de ta banque (aucune connexion à ta banque). L'appli calcule tes soldes, ton <B>reste à vivre</B> et ton <B>patrimoine</B>.</p>
          <p>Ton travail : <B>10 secondes par dépense</B>, et le 1er du mois, 5 minutes pour le bilan.</p>
        </Rubrique>
        <Rubrique titre="Saisir un mouvement">
          <p>Touche le <B>+</B>, tape le montant, choisis la catégorie, puis « Enregistrer ». Le compte courant et la date du jour sont déjà choisis.</p>
          <p><B>Dépense</B> : sort d'un compte, compte dans le budget. <B>Revenu</B> : entre sur un compte. <B>Virement</B> (ex. courant → Livret A, retrait d'espèces) : ni dépense ni revenu. <B>Investir</B> (ex. courant → PEA) : suivi à part.</p>
          <p>La date reste celle que tu as choisie pendant 15 minutes : pour rattraper plusieurs jours, choisis-la une fois (Hier, Avant-hier ou une autre date) puis enchaîne les saisies.</p>
          <p>Toucher un mouvement permet de le <B>modifier</B>, le <B>supprimer</B> ou le <B>dupliquer</B> (pratique pour un achat qui revient avec un autre montant).</p>
        </Rubrique>
        <Rubrique titre="Cas particuliers : la règle d'or">
          <p><B>Note ta part, le jour où l'argent sort vraiment de ton compte.</B></p>
          <p><B>Paiement en plusieurs fois (Klarna, 3×, 4×)</B> : une dépense à chaque prélèvement, avec son vrai montant et sa vraie date (pas le total le jour de l'achat).</p>
          <p><B>Tu avances pour des amis</B> : note la dépense entière, comme sur ton compte. Quand ils te remboursent, note un revenu « Remboursement » et choisis ce qu'ils te remboursent (ex. Restos) : il vient <B>en moins de cette dépense</B>, pas dans tes revenus. Ton solde colle à ta banque et tes catégories ne montrent que ta part.</p>
          <p><B>Un ami t'avance</B> : rien le jour même ; ta part en dépense le jour où tu le rembourses.</p>
          <p><B>Retrait d'espèces</B> : un virement courant → Espèces ; les achats en liquide se notent ensuite depuis « Espèces ».</p>
          <p><B>Remboursement d'un achat (retour, Sécu, mutuelle, un ami)</B> : un revenu « Remboursement », rattaché à la dépense remboursée (et à son mois, même si l'argent arrive le mois d'après) : il vient en moins de cette dépense, il ne compte pas comme un revenu.</p>
        </Rubrique>
        <Rubrique titre="Contrôle du dimanche">
          <p>Chaque dimanche, une carte te demande le solde affiché par ta banque pour ton compte courant (et une notification à l'heure du rappel du soir).</p>
          <p>Pile juste : parfait. Un écart : <B>« Saisir l'oubli »</B> ouvre la saisie avec le montant déjà rempli ; si tu ne retrouves pas, écris d'où il vient (frais bancaires, arrondi…) et <B>« Ajuster »</B> note l'écart comme une dépense (ou une rentrée) « À catégoriser » : ton solde colle à ta banque et ton mois ne paraît pas moins cher qu'il ne l'a été. Change sa catégorie plus tard si tu retrouves.</p>
          <p>Fais-le après avoir noté tes dépenses du jour. Attention aux paiements encore « en cours » à la banque : ils sont parfois déjà retirés du solde affiché, parfois pas.</p>
        </Rubrique>
        <Rubrique titre="Abonnements">
          <p>Réglages → <B>Ce qui revient chaque mois</B> : nom, montant, catégorie, compte et jour. Ils sont <B>comptés d'avance</B> dans ton reste à vivre.</p>
          <p><B>Revenus réguliers</B> (« + Revenu régulier » : salaire, job étudiant, bourse) : attendus jusqu'à leur arrivée, puis confirmés en un clic. Un revenu prévu à partir du 25 (salaire de fin de mois) sert au mois suivant : il n'entre pas dans le reste à vivre du mois en cours.</p>
          <p>Le jour du prélèvement, la carte « À faire » (et la notification du soir, qui se coupe dans Réglages) te demande : <B>est-ce passé sur ton compte ?</B> Oui (le mouvement est noté), autre montant, pas encore (redemandé demain) ou pas ce mois-ci. Une échéance de fin de mois pas confirmée est redemandée le mois suivant. Déjà saisie à la main (même catégorie, montant proche) : rien n'est redemandé.</p>
          <p>Résilié ? Supprime-le : les paiements déjà notés restent.</p>
        </Rubrique>
        <Rubrique titre="Revenus de fin de mois">
          <p>Un revenu reçu <B>à partir du 25</B> (ex. salaire versé le 30) sert à vivre le mois suivant : dans les bilans (revenus, 50/30/20), il compte pour le mois suivant. Ton solde, lui, change le jour où l'argent arrive.</p>
        </Rubrique>
        <Rubrique titre="Plafonds et jauges">
          <p>Dans « Mois », « Modifier les plafonds » : un plafond par catégorie. Change-les quand tu veux : les mois passés ne bougent pas, et le mois suivant reprend les mêmes.</p>
          <p>Jauge <span style={{ color: 'var(--color-bon)' }}>verte</span> sous 75 %, <span style={{ color: 'var(--color-attention)' }}>orange</span> jusqu'à 110 %, <span style={{ color: 'var(--color-mauvais)' }}>rouge</span> au-delà (un dépassement de quelques euros n'est pas une alerte). Le petit trait sur la jauge : où tu devrais en être aujourd'hui pour finir le mois pile au plafond. Un message t'avertit quand une catégorie atteint 90 % puis 100 %.</p>
          <p>Chaque catégorie est un <B>besoin</B> ou un <B>loisir</B> (Spotify et Apple comptent en loisir) : la barre « Besoins · loisirs · mis de côté » et le bilan te situent par rapport au repère 50/30/20. <B>Mis de côté</B> = ce que tu as versé ce mois-ci sur tes livrets et le compte joint, moins ce que tu en as repris ; ce qui va sur tes placements est dans <B>Investi</B> (chaque euro compté une fois).</p>
          <p><B>Reste à vivre</B> = l'argent que tu as vraiment (compte courant + espèces), moins les <B>charges fixes</B> et abonnements pas encore payés ce mois-ci, plus les revenus réguliers attendus avant le 25. Un salaire déjà reçu pour le mois suivant y reste : c'est ton vrai solde. Le chiffre va jusqu'à ta prochaine paie : ce qui tombe à partir du 25 attend son arrivée. « Voir le détail » te montre chaque ligne : une charge déjà payée mais pas saisie y apparaît comme « à venir ».</p>
        </Rubrique>
        <Rubrique titre="Livrets">
          <p>Quand tu mets de côté, note un <B>virement</B> (ex. courant → Livret A) : le solde du livret se met à jour tout seul. Pas de relevé à faire.</p>
          <p>Tu prends sur ton épargne ? Note un <B>virement</B> : <B>De</B> Livret A, <B>Vers</B> Compte courant, puis ta dépense comme d'habitude. Ou la dépense directement en choisissant « Payé avec : Livret A ».</p>
          <p>Une fois par an, quand les intérêts tombent, un relevé du livret remet le solde pile.</p>
        </Rubrique>
        <Rubrique titre="Placements (PEA, compte-titres, Bricks)">
          <p>Leur valeur bouge avec les marchés : le <B>5 de chaque mois</B> (une notification et une carte te le rappellent), ouvre Patrimoine → le compte → <B>Nouveau relevé</B>, et note la valeur affichée par ta banque.</p>
          <p>Ordre à suivre pour tout relevé ou contrôle : d'abord saisir tout ce que ta banque affiche déjà (dépenses, virement vers l'épargne…), ensuite seulement noter le solde de la banque.</p>
          <p>L'appli sépare <B>l'argent versé</B> et la <B>valeur actuelle</B> : la différence est ta plus-value (ou moins-value).</p>
        </Rubrique>
        <Rubrique titre="Le 1er du mois">
          <p>La carte « À faire » te propose le bilan du mois passé : revenus, dépenses, mis de côté ; « Voir le détail » pour le 50/30/20, les catégories en hausse ou en baisse, les plafonds dépassés et le patrimoine.</p>
          <p>Ajuste tes plafonds, puis « C'est noté ». Les relevés, c'est le <B>5</B>, une fois tes revenus de début de mois arrivés. Les anciens bilans restent dans Analyses.</p>
        </Rubrique>
        <Rubrique titre="Compte joint">
          <p>Dans Patrimoine, un compte de type <B>joint</B> : ce que tu y verses chaque mois et ce que l'autre personne y verse. Ta part du solde se calcule au prorata des versements ; seule ta part compte dans ton patrimoine, et rien dans ton épargne de précaution.</p>
          <p>Ton versement se note comme un <B>virement</B> vers le joint (ou en virement régulier, dans « Ce qui revient chaque mois »). Une dépense payée avec la carte du joint se note avec « Payé avec : » le joint. Le 5 du mois, un relevé du joint remet le solde pile.</p>
        </Rubrique>
        <Rubrique titre="Importer le relevé de ta banque">
          <p>Dans l'appli ou le site de ta banque : « Exporter mes opérations » au format CSV. Puis Réglages → <B>Importer des mouvements</B>. Le fichier est lu sur ton téléphone, rien n'est envoyé ailleurs.</p>
          <p>L'appli classe ce qu'elle reconnaît et retient tes corrections. Le reste va dans « À catégoriser » : tu peux le corriger quand tu veux dans la Liste, ce n’est pas obligatoire. Les lignes qui ressemblent à ce que tu as déjà saisi à la main sont barrées dans l'aperçu ; tu peux les importer quand même. Réimporter le même relevé ne crée pas de doublon, et une ligne supprimée ne revient pas.</p>
        </Rubrique>
        <Rubrique titre="Rappels">
          <p>Réglages → <B>Rappels</B>. Le soir, à l'heure choisie, <B>une seule</B> notification regroupe ce qu'il y a à faire : tes dépenses du jour, ce qui est à confirmer, le contrôle du dimanche. Rien si tout est à jour : déjà saisi, ou « Rien dépensé aujourd'hui » (en haut de la saisie). Elle ne montre jamais de montant ni de nom.</p>
          <p>Le 5 à 9 h : les relevés, seulement s'il y en a à faire. Le 1er : ton bilan, s'il n'est pas déjà lu. Rien noté depuis 3 jours ? La carte « À faire » te le signale et t'aide à rattraper.</p>
        </Rubrique>
      </div>
    </>
  )
}
