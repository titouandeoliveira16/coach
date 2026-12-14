import { useState } from 'react'
import { aujourdhui } from '../../core/dates'
import { formatEuros, lireNombre } from '../../core/format'
import { Aide } from '../../core/ui/Aide'
import { Bouton } from '../../core/ui/Bouton'
import { Carte } from '../../core/ui/Carte'
import { Feuille } from '../../core/ui/Feuille'
import { epargnePrecaution, manquePourPrecaution, moisDe, moisDePrecaution, moyennesMensuelles, regle503020, resumeMois, verseEpargneDuMois, type Donnees } from './calculs'
import { enregistrerAbonnement, nomParts, nouvelId, PARTS_DEFAUT, useReglagesBudget, type Parts } from './donnees'
import { ETAT, Jauge } from './ui'

const champ = 'w-full rounded-lg border border-bordure bg-surface-2 px-3 py-2.5 outline-none focus:border-accent'
const texteEuros = (c?: number) => (c ? String(Math.round(c / 100)) : '')
const centimes = (t: string) => { const n = lireNombre(t); return n === undefined ? undefined : Math.round(n * 100) }

/** Épargne de précaution (et en mois de dépenses), objectifs du mois et calculateur 50/30/20 (3/12/2026). */
export function CarteEpargne({ d }: { d: Donnees }) {
  const [r] = useReglagesBudget()
  const [calcul, setCalcul] = useState(false)
  const jour = aujourdhui()
  const mois = moisDe(jour)
  const precaution = epargnePrecaution(d, jour)
  const moy = moyennesMensuelles(d, jour)
  const enMois = moy ? moisDePrecaution(precaution, moy.depenses) : undefined
  const verse = verseEpargneDuMois(d, mois)
  const investi = resumeMois(d, mois).investi
  const objectifs = !!(r.objectifEpargne || r.objectifInvest)
  return (
    <>
      <Carte>
        <p className="text-sm text-texte-2">Épargne de précaution<Aide titre="Épargne de précaution" texte="Ce qui est disponible tout de suite sur tes livrets (sauf ceux marqués « pour un projet ») : ton argent de côté en cas d'imprévu (panne, réparation, mois sans revenu). Repère courant : 3 à 6 mois de dépenses. Le nombre de mois est calculé sur tes dépenses moyennes des 3 derniers mois complets." /></p>
        <p className="chiffre text-3xl">{formatEuros(precaution)}</p>
        {enMois !== undefined && (
          <p className="mt-0.5 text-sm" style={{ color: enMois >= 3 ? ETAT.vert : 'var(--color-texte-2)' }}>
            ≈ {enMois.toLocaleString('fr-FR')} mois de dépenses
            {/* Un chiffre à atteindre plutôt qu'un repère abstrait (audit du 14/12/2026) */}
            <span className="text-texte-3">{enMois >= 3 ? ' ✓' : ` · il te manque ${formatEuros(manquePourPrecaution(precaution, moy!.depenses))} pour 3 mois`}</span>
          </p>
        )}
      </Carte>

      <Carte titre="Objectifs du mois">
        {objectifs ? (
          <div className="space-y-3">
            {!!r.objectifEpargne && <Ligne nom={d.comptes.some((c) => c.type === 'joint' && !c.archive) ? 'Mis sur tes livrets et le joint' : 'Mis sur tes livrets'} fait={verse} objectif={r.objectifEpargne} />}
            {!!r.objectifInvest && <Ligne nom="Investi" fait={investi} objectif={r.objectifInvest} />}
          </div>
        ) : (
          <p className="text-sm text-texte-2">Combien mettre de côté et investir chaque mois ? Le calculateur te le propose à partir de tes revenus.</p>
        )}
        <button type="button" onClick={() => setCalcul(true)} className="mt-3 block w-full text-center text-sm font-semibold text-accent">
          {objectifs ? `Modifier · calculateur ${nomParts(r.parts)} ›` : `Calculer avec la règle ${nomParts(r.parts)} ›`}
        </button>
      </Carte>

      {calcul && <Calculateur d={d} revenuMoyen={moy?.revenus} matelasMois={enMois} onFermer={() => setCalcul(false)} />}
    </>
  )
}

function Ligne({ nom, fait, objectif }: { nom: string; fait: number; objectif: number }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{nom}</span>
        <span className="shrink-0 tabular-nums"><b>{formatEuros(fait)}</b><span className="text-texte-3"> / {formatEuros(objectif)}</span></span>
      </div>
      <div className="mt-1"><Jauge part={Math.max(0, fait) / objectif} couleur={fait >= objectif ? ETAT.vert : 'var(--color-argent)'} /></div>
    </div>
  )
}

/**
 * Après l'objectif « livrets » : le transformer en virement régulier le jour de la paie (audit du 14/12/2026). Un
 * virement programmé dans ta banque part tout seul ; l'appli le compte alors d'avance dans le reste à vivre.
 */
function propositionVirement(d: Donnees, montant: number | undefined) {
  if (!montant) return undefined
  const livret = d.comptes.find((c) => c.type === 'epargne' && !c.archive && !c.projet)
  const courant = d.comptes.find((c) => c.type === 'courant' && !c.archive)
  if (!livret || !courant || (d.abonnements ?? []).some((a) => a.actif && a.versCompteId === livret.id)) return undefined
  const paie = (d.abonnements ?? []).filter((a) => a.actif && d.categories.find((c) => c.id === a.categorieId)?.genre === 'revenu').sort((a, b) => b.montant - a.montant)[0]
  return { livret, courant, jour: paie?.jour ?? 1, montant }
}

function Calculateur({ d, revenuMoyen, matelasMois, onFermer }: { d: Donnees; revenuMoyen?: number; matelasMois?: number; onFermer: () => void }) {
  const [r, modifier] = useReglagesBudget()
  const [proposition, setProposition] = useState<ReturnType<typeof propositionVirement>>()
  const [revenu, setRevenu] = useState(texteEuros(revenuMoyen))
  const c = centimes(revenu)
  // Tes propres % (14/12/2026) : besoins, loisirs, mis de côté ; le calcul n'est fait que si le total fait 100
  const [parts, setParts] = useState<string[]>((r.parts ?? PARTS_DEFAUT).map(String))
  const nombres = parts.map((t) => lireNombre(t) ?? NaN)
  const total = nombres.reduce((s, n) => s + (Number.isFinite(n) ? n : 0), 0)
  const p: Parts | undefined = nombres.every((n) => Number.isFinite(n) && n >= 0) && Math.abs(total - 100) < 0.01 ? (nombres as Parts) : undefined
  const regle = c && p ? regle503020(c, matelasMois, p) : undefined
  const [epargne, setEpargne] = useState(texteEuros(r.objectifEpargne))
  const [invest, setInvest] = useState(texteEuros(r.objectifInvest))
  if (proposition) return (
    <Feuille titre="Le faire tout seul ?" onFermer={onFermer}>
      <p className="text-texte-2">Programme dans ta banque un <b className="text-texte">virement de {formatEuros(proposition.montant)} vers {proposition.livret.nom}</b> chaque mois, le {proposition.jour}{proposition.jour === 1 ? 'er' : ''} (le jour de ta paie) : l'argent est mis de côté avant d'être dépensé.</p>
      <p className="mt-2 text-sm text-texte-3">L'appli le compte alors d'avance dans ton reste à vivre et te demande s'il est bien passé. Tu peux le changer dans Réglages → « Ce qui revient chaque mois ».</p>
      <Bouton className="mt-3" onClick={async () => {
        await enregistrerAbonnement({ id: nouvelId(), nom: `Virement vers ${proposition.livret.nom}`, montant: proposition.montant, categorieId: '', compteId: proposition.courant.id,
          versCompteId: proposition.livret.id, jour: proposition.jour, actif: true, depuis: aujourdhui() })
        onFermer()
      }}>Ajouter ce virement régulier</Bouton>
      <Bouton className="mt-2" variante="secondaire" onClick={onFermer}>Non merci</Bouton>
    </Feuille>
  )
  return (
    <Feuille titre={`Calculateur ${p ? nomParts(p) : nomParts(r.parts)}`} onFermer={onFermer}>
      <label className="block text-sm text-texte-2">Ton revenu du mois (€)
        <input value={revenu} onChange={(e) => setRevenu(e.target.value)} inputMode="decimal" className={`${champ} mt-1`} placeholder="Ex. 1 200" />
      </label>
      {revenuMoyen !== undefined && <p className="mt-1 text-xs text-texte-3">Prérempli avec ta moyenne des derniers mois complets ({formatEuros(revenuMoyen)}).</p>}
      <p className="mt-3 text-sm text-texte-2">Tes pourcentages</p>
      <div className="mt-1 grid grid-cols-3 gap-2">
        {['Besoins', 'Loisirs', 'Mis de côté'].map((nom, i) => (
          <label key={nom} className="min-w-0 text-xs text-texte-3">{nom} (%)
            <input value={parts[i]} inputMode="decimal" onChange={(e) => setParts(parts.map((x, j) => (j === i ? e.target.value : x)))} className={`${champ} mt-1 tabular-nums`} />
          </label>
        ))}
      </div>
      {!p && <p className="mt-1 text-xs text-attention">Total : {total.toLocaleString('fr-FR')} % : il faut 100 %.</p>}
      {p && nomParts(p) !== nomParts(PARTS_DEFAUT) && (
        <button type="button" onClick={() => setParts(PARTS_DEFAUT.map(String))} className="mt-1 min-h-9 text-xs font-semibold text-accent">Remettre 50/30/20</button>
      )}
      {regle && (
        <div className="mt-3 rounded-xl bg-surface-2 p-3 text-sm">
          <div className="flex justify-between"><span className="text-texte-2">{p![0]} % besoins (courses, voiture, santé…)</span><b className="tabular-nums">{formatEuros(regle.besoins)}</b></div>
          <div className="mt-1 flex justify-between"><span className="text-texte-2">{p![1]} % loisirs (sorties, shopping…)</span><b className="tabular-nums">{formatEuros(regle.loisirs)}</b></div>
          <div className="mt-1 flex justify-between"><span className="text-texte-2">{p![2]} % mis de côté</span><b className="tabular-nums">{formatEuros(regle.epargne)}</b></div>
          <p className="mt-2 border-t border-bordure pt-2 text-texte-2">
            {matelasMois === undefined ? 'Sans mois complet, on ne connaît pas encore ton épargne de précaution en mois : tout va d’abord sur tes livrets.'
              : matelasMois < 3 ? `Ton épargne de précaution couvre ${matelasMois.toLocaleString('fr-FR')} mois de dépenses : d’abord la compléter jusqu’à 3 mois, tout sur tes livrets.`
              : matelasMois < 6 ? `Ton épargne de précaution couvre ${matelasMois.toLocaleString('fr-FR')} mois : moitié livrets, moitié placements.`
              : 'Ton épargne de précaution couvre plus de 6 mois : tout peut aller en placements.'}
          </p>
          <div className="mt-1 flex justify-between"><span>→ sur tes livrets</span><b className="tabular-nums">{formatEuros(regle.precaution)}</b></div>
          <div className="mt-1 flex justify-between"><span>→ investi</span><b className="tabular-nums">{formatEuros(regle.investissement)}</b></div>
          <Bouton className="mt-3" variante="secondaire" onClick={() => { setEpargne(texteEuros(regle.precaution)); setInvest(texteEuros(regle.investissement)) }}>Prendre ces montants</Bouton>
        </div>
      )}
      <p className="mt-4 text-[13px] font-semibold text-texte-2">Tes objectifs chaque mois</p>
      <div className="mt-1 flex gap-2">
        <label className="min-w-0 flex-1 text-sm text-texte-2">Livrets (€)
          <input value={epargne} onChange={(e) => setEpargne(e.target.value)} inputMode="decimal" className={`${champ} mt-1`} />
        </label>
        <label className="min-w-0 flex-1 text-sm text-texte-2">Investi (€)
          <input value={invest} onChange={(e) => setInvest(e.target.value)} inputMode="decimal" className={`${champ} mt-1`} />
        </label>
      </div>
      <Bouton className="mt-3" disabled={!p} onClick={async () => {
        await modifier({ objectifEpargne: centimes(epargne) || undefined, objectifInvest: centimes(invest) || undefined, ...(p ? { parts: nomParts(p) === nomParts(PARTS_DEFAUT) ? undefined : p } : {}) })
        const prop = propositionVirement(d, centimes(epargne))
        if (prop) setProposition(prop)
        else onFermer()
      }}>Enregistrer</Bouton>
      <p className="mt-2 text-xs text-texte-3">Règle 50/30/20 (Elizabeth Warren) : un repère simple, pas une obligation ; adapte les % à ta vie (loyer élevé, études…). Ton budget réel se règle avec les plafonds. Investir : un PEA en fonds indiciels (ETF) est diversifié ; Bricks (immobilier en financement participatif) est plus risqué : l’argent est bloqué plusieurs années et peut être perdu si un projet échoue. Ne mets jamais en placement l’argent de ton épargne de précaution.</p>
    </Feuille>
  )
}
