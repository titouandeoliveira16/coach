import { useState } from 'react'
import { pluriel } from '../../../core/format'
import { aujourdhui } from '../../../core/dates'
import { formatEuros, lireNombre } from '../../../core/format'
import { Bouton } from '../../../core/ui/Bouton'
import { Repliable } from '../../../core/ui/Repliable'
import { Feuille } from '../../../core/ui/Feuille'
import { enregistrerAbonnement, enregistrerCompte, nouvelId, supprimerAbonnement } from '../donnees'
import { estRevenuAttendu, figerPartDepart, type Donnees } from '../calculs'
import type { Abonnement } from '../types'

const champ = 'w-full rounded-lg border border-bordure bg-surface-2 px-3 py-2.5 outline-none focus:border-accent'

const estVirement = (a: Abonnement) => !!a.versCompteId

/**
 * Ce qui revient chaque mois (14/12/2026), en trois groupes bien séparés : abonnements (sortent du compte), revenus
 * réguliers (arrivent), virements réguliers (entre tes comptes : compte joint, livret…). Comptés d'avance, confirmés
 * à la main le jour où ils passent.
 */
export function CarteAbonnements({ d }: { d: Donnees }) {
  const [ouvert, setOuvert] = useState<Abonnement>()
  const tous = [...(d.abonnements ?? [])].sort((a, b) => a.jour - b.jour)
  const virements = tous.filter(estVirement)
  const revenus = tous.filter((a) => !estVirement(a) && estRevenuAttendu(a, d))
  const abonnements = tous.filter((a) => !estVirement(a) && !estRevenuAttendu(a, d))
  const courant = d.comptes.find((c) => c.type === 'courant' && !c.archive)?.id ?? ''
  const nouveau = (): Abonnement => ({
    id: nouvelId(), nom: '', montant: 0, jour: Number(aujourdhui().slice(8)), actif: true, depuis: aujourdhui(),
    categorieId: d.categories.find((c) => c.genre === 'depense' && /abonnement/i.test(c.nom) && !c.parentId)?.id ?? '',
    compteId: courant,
  })
  const nomCompte = (id?: string) => d.comptes.find((c) => c.id === id)?.nom ?? '?'
  const ligne = (a: Abonnement, texte: string) => (
    <button key={a.id} type="button" onClick={() => setOuvert(a)} className="flex w-full items-center justify-between gap-3 py-2 text-left active:opacity-60">
      <span className={`min-w-0 ${a.actif ? '' : 'text-texte-3 line-through'}`}>{texte}</span>
      <span className="shrink-0 text-sm tabular-nums text-texte-2">{estRevenuAttendu(a, d) && !estVirement(a) ? '+' : ''}{formatEuros(a.montant)} · le {a.jour}</span>
    </button>
  )
  const groupe = (titre: string, aide: string, liste: Abonnement[], texte: (a: Abonnement) => string, ajout: string, creer: () => Abonnement) => (
    <div className="border-t border-bordure pt-3 first:border-t-0 first:pt-0">
      <p className="text-[13px] font-semibold text-texte-2">{titre} <span className="font-normal text-texte-3">· {aide}</span></p>
      {liste.map((a) => ligne(a, texte(a)))}
      <button type="button" onClick={() => setOuvert(creer())} className="py-2 text-sm font-semibold text-accent">{ajout}</button>
    </div>
  )
  return (
    <Repliable titre="Ce qui revient chaque mois"
      resume={[abonnements.length && pluriel(abonnements.length, 'abonnement'), revenus.length && pluriel(revenus.length, 'revenu'), virements.length && pluriel(virements.length, 'virement')].filter(Boolean).join(' · ') || 'Rien pour l’instant'}>
      <p className="mb-3 text-xs text-texte-3">Comptés d'avance dans ton reste à vivre. Le jour prévu, l'appli te demande s'il est bien passé. Un revenu reçu à partir du 25 compte pour le mois suivant.</p>
      <div className="space-y-3">
        {groupe('Abonnements', 'sortent de ton compte', abonnements, (a) => a.nom, '+ Abonnement', nouveau)}
        {groupe('Revenus réguliers', 'arrivent sur ton compte', revenus, (a) => a.nom, '+ Revenu régulier',
          () => ({ ...nouveau(), categorieId: d.categories.find((c) => c.genre === 'revenu' && !c.parentId && !c.archive)?.id ?? '' }))}
        {groupe('Virements réguliers', 'entre tes comptes', virements, (a) => `${nomCompte(a.compteId)} → ${nomCompte(a.versCompteId)}`, '+ Virement régulier',
          () => ({ ...nouveau(), categorieId: '', versCompteId: d.comptes.find((c) => !c.archive && c.id !== courant && c.type !== 'courant')?.id ?? '' }))}
      </div>
      {ouvert && (estVirement(ouvert)
        ? <FicheVirement initial={ouvert} d={d} existe={tous.some((a) => a.id === ouvert.id)} onFermer={() => setOuvert(undefined)} />
        : <FicheAbonnement initial={ouvert} d={d} existe={tous.some((a) => a.id === ouvert.id)} onFermer={() => setOuvert(undefined)} />)}
    </Repliable>
  )
}

/** Virement régulier entre deux de tes comptes. Vers un compte joint : ton versement du mois, gardé d'accord avec la fiche du compte. */
function FicheVirement({ initial, d, existe, onFermer }: { initial: Abonnement; d: Donnees; existe: boolean; onFermer: () => void }) {
  const [a, setA] = useState(initial)
  const [montant, setMontant] = useState(initial.montant ? String(initial.montant / 100).replace('.', ',') : '')
  const m = lireNombre(montant)
  const actifs = d.comptes.filter((c) => !c.archive)
  const vers = d.comptes.find((c) => c.id === a.versCompteId)
  const valide = m && m > 0 && a.compteId && a.versCompteId && a.compteId !== a.versCompteId && a.jour >= 1 && a.jour <= 31
  return (
    <Feuille titre={existe ? 'Virement régulier' : 'Nouveau virement régulier'} onFermer={onFermer}>
      <div className="space-y-3">
        <label className="block text-sm text-texte-2">De
          <select value={a.compteId} onChange={(e) => setA({ ...a, compteId: e.target.value })} className={champ}>
            {actifs.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select></label>
        <label className="block text-sm text-texte-2">Vers
          <select value={a.versCompteId} onChange={(e) => setA({ ...a, versCompteId: e.target.value })} className={champ}>
            <option value="">Choisir…</option>
            {actifs.filter((c) => c.id !== a.compteId).map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select></label>
        <label className="flex items-center justify-between gap-3"><span className="text-texte-2">Montant (€)</span>
          <input value={montant} onChange={(e) => setMontant(e.target.value)} inputMode="decimal" className={`${champ} w-28 text-right`} /></label>
        <label className="flex items-center justify-between gap-3"><span className="text-texte-2">Jour du virement</span>
          <input value={a.jour} onChange={(e) => setA({ ...a, jour: Math.round(lireNombre(e.target.value) ?? 0) })} inputMode="numeric" className={`${champ} w-20 text-right`} /></label>
        <label className="flex items-center justify-between"><span className="text-texte-2">Actif</span>
          <input type="checkbox" checked={a.actif} onChange={(e) => setA({ ...a, actif: e.target.checked })} className="h-6 w-6 accent-[#facc15]" /></label>
        {vers?.type === 'joint' && <p className="text-xs text-texte-3">Ton versement au compte joint : le montant sert aussi à calculer ta part.</p>}
        <p className="text-xs text-texte-3">Ce n'est pas une dépense : l'argent change de compte. S'il part de ton compte courant, il est retiré d'avance de ton reste à vivre.</p>
        <Bouton disabled={!valide} onClick={async () => {
          const centimes = Math.round(m! * 100)
          const vc = d.comptes.find((c) => c.id === a.versCompteId)
          await enregistrerAbonnement({ ...a, categorieId: '', nom: `Virement vers ${vc?.nom ?? '?'}`, montant: centimes })
          // Compte joint : la fiche du compte suit (ta part se calcule sur ton versement)
          if (vc?.type === 'joint' && vc.joint && vc.joint.toi !== centimes) await enregistrerCompte({ ...vc, joint: { ...vc.joint, toi: centimes, ...figerPartDepart(vc, aujourdhui()) } })
          onFermer()
        }}>Enregistrer</Bouton>
        {existe && (
          <button type="button" className="w-full py-2 text-sm text-mauvais" onClick={async () => { await supprimerAbonnement(a.id); onFermer() }}>
            Supprimer : les virements déjà notés restent
          </button>
        )}
      </div>
    </Feuille>
  )
}

function FicheAbonnement({ initial, d, existe, onFermer }: { initial: Abonnement; d: Donnees; existe: boolean; onFermer: () => void }) {
  const [a, setA] = useState(initial)
  const [montant, setMontant] = useState(initial.montant ? String(initial.montant / 100).replace('.', ',') : '')
  const m = lireNombre(montant)
  const revenu = estRevenuAttendu(a, d)
  const categories = d.categories.filter((c) => !c.archive).sort((x, y) => (x.genre === y.genre ? 0 : x.genre === 'depense' ? -1 : 1))
  const nomCat = (id: string) => {
    const c = d.categories.find((x) => x.id === id)
    const parent = c?.parentId ? d.categories.find((x) => x.id === c.parentId) : undefined
    return c ? `${parent ? `${parent.nom} · ` : ''}${c.nom}` : ''
  }
  const valide = a.nom.trim() && m && m > 0 && a.categorieId && a.compteId && a.jour >= 1 && a.jour <= 31
  return (
    <Feuille titre={existe ? a.nom : revenu ? 'Nouveau revenu régulier' : 'Nouvel abonnement'} onFermer={onFermer}>
      <div className="space-y-3">
        <input value={a.nom} onChange={(e) => setA({ ...a, nom: e.target.value })} placeholder={revenu ? 'Nom (ex. Salaire, Bourse)' : 'Nom (ex. Spotify)'} className={champ} />
        <label className="flex items-center justify-between gap-3"><span className="text-texte-2">Montant (€)</span>
          <input value={montant} onChange={(e) => setMontant(e.target.value)} inputMode="decimal" className={`${champ} w-28 text-right`} /></label>
        <label className="flex items-center justify-between gap-3"><span className="text-texte-2">{revenu ? 'Jour du versement (environ)' : 'Jour du prélèvement'}</span>
          <input value={a.jour} onChange={(e) => setA({ ...a, jour: Math.round(lireNombre(e.target.value) ?? 0) })} inputMode="numeric" className={`${champ} w-20 text-right`} /></label>
        <label className="block text-sm text-texte-2">Catégorie
          <select value={a.categorieId} onChange={(e) => setA({ ...a, categorieId: e.target.value })} className={champ}>
            <option value="">Choisir…</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{nomCat(c.id)}{c.genre === 'revenu' ? ' (revenu)' : ''}</option>)}
          </select></label>
        <label className="block text-sm text-texte-2">{revenu ? 'Versé sur' : 'Payé avec'}
          <select value={a.compteId} onChange={(e) => setA({ ...a, compteId: e.target.value })} className={champ}>
            {/* Un abonnement ou un revenu régulier passe par le compte courant (14/12/2026) */}
            {d.comptes.filter((c) => c.type === 'courant' && (!c.archive || c.id === a.compteId)).map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select></label>
        <label className="flex items-center justify-between"><span className="text-texte-2">Actif</span>
          <input type="checkbox" checked={a.actif} onChange={(e) => setA({ ...a, actif: e.target.checked })} className="h-6 w-6 accent-[#facc15]" /></label>
        <Bouton disabled={!valide} onClick={async () => { await enregistrerAbonnement({ ...a, nom: a.nom.trim(), montant: Math.round(m! * 100) }); onFermer() }}>Enregistrer</Bouton>
        {existe && (
          <button type="button" className="w-full py-2 text-sm text-mauvais" onClick={async () => { await supprimerAbonnement(a.id); onFermer() }}>
            Supprimer (résilié) : les paiements déjà notés restent
          </button>
        )}
      </div>
    </Feuille>
  )
}
