import { useEffect, useState } from 'react'
import { formatEuros } from '../../../core/format'
import { Bouton } from '../../../core/ui/Bouton'
import { Repliable } from '../../../core/ui/Repliable'
import { db } from '../../../core/db'
import { apprendre, lireCsv, texteDuFichier } from '../csvBanque'
import { importer, lireImport, ressemblants, resumeImport, type FichierImport } from '../importer'
import type { Categorie } from '../types'

/**
 * Importer des mouvements : le relevé CSV de ta banque (« Exporter mes opérations »), ou un fichier préparé pour toi
 * (ex. un mois passé). Aucune connexion à la banque : le fichier reste sur le téléphone.
 */
export function CarteImport() {
  const [fichier, setFichier] = useState<FichierImport>()
  const [infos, setInfos] = useState<string>()
  const [message, setMessage] = useState<string>()
  const [texte, setTexte] = useState('')
  const [categories, setCategories] = useState<Categorie[]>([])
  const lire = async (t: string) => {
    setMessage(undefined)
    setInfos(undefined)
    setCategories(await db.categories.toArray())
    try {
      if (t.trim().startsWith('{')) { setFichier(lireImport(t)); return }
      const csv = lireCsv(t, apprendre(await db.mouvements.toArray()), await db.comptes.toArray())
      setFichier(csv.fichier)
      const s = (n: number) => (n > 1 ? 's' : '')
      setInfos([csv.aCategoriser && `${csv.aCategoriser} iront dans « À catégoriser » : corrige-les ensuite, l’appli retiendra ton choix pour les prochains relevés.`,
        csv.ignorees && `${csv.ignorees} ligne${s(csv.ignorees)} sans date ou montant lisible ignorée${s(csv.ignorees)}.`,
        csv.ecartees && `${csv.ecartees} opération${s(csv.ecartees)} annulée${s(csv.ecartees)} ou interne${s(csv.ecartees)} (rechargement, change) écartée${s(csv.ecartees)}.`].filter(Boolean).join(' ') || undefined)
    } catch (e) {
      setFichier(undefined)
      setMessage((e as Error).message)
    }
  }
  const r = fichier && resumeImport(fichier)
  // Lignes qui ressemblent à un mouvement déjà noté à la main : écartées par défaut (audit du 14/12/2026)
  const [doublons, setDoublons] = useState<number[]>([])
  const [sansDoublons, setSansDoublons] = useState(true)
  useEffect(() => { if (fichier) ressemblants(fichier).then(setDoublons) }, [fichier])
  /** Nom lisible d'une catégorie proposée (« Abonnements · Spotify » au lieu de son identifiant) */
  const nomCategorie = (id: string) => {
    const c = categories.find((x) => x.id === id)
    const parent = c?.parentId ? categories.find((x) => x.id === c.parentId) : undefined
    return c ? (parent ? `${parent.nom} · ${c.nom}` : c.nom) : id
  }

  return (
    <Repliable titre="Importer des mouvements" libelle="Ouvrir" resume="Relevé de ta banque (CSV)">
      <p className="text-sm text-texte-2">Le relevé de ta banque au format CSV (dans l’appli ou le site de ta banque : « Exporter mes opérations »), ou un fichier préparé pour toi. Pas de connexion à ta banque : le fichier reste sur ton téléphone. Réimporter le même relevé n’ajoute rien en double.</p>
      <label className="presse mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-[14px] bg-surface-2 py-3 font-semibold">
        Choisir le fichier
        <input type="file" accept=".csv,.json,.txt,text/csv,application/json,text/plain" className="hidden"
          onChange={async (e) => { const f = e.target.files?.[0]; if (f) lire(await texteDuFichier(f)); e.target.value = '' }} />
      </label>
      <textarea value={texte} onChange={(e) => setTexte(e.target.value)} onBlur={() => texte.trim() && lire(texte)} rows={2}
        placeholder="… ou colle le texte du fichier ici" className="mt-2 w-full rounded-lg border border-bordure bg-surface-2 px-3 py-2 text-sm outline-none" />
      {r && (
        <div className="mt-2 rounded-xl bg-surface-2 p-3 text-sm">
          <p>{r.lignes} mouvements · dépenses {formatEuros(r.depenses)} · revenus {formatEuros(r.revenus)}</p>
          {Object.entries(fichier!.soldes ?? {}).map(([id, e]) => <p key={id} className="text-texte-2">Solde du compte « {id} » réglé à {formatEuros(Math.round(e * 100))} aujourd'hui</p>)}
          <ul className="mt-2 max-h-56 overflow-y-auto border-y border-bordure text-xs">
            {fichier!.mouvements.slice(0, 100).map((m, i) => (
              <li key={i} className="flex gap-2 border-b border-bordure py-1.5 last:border-0">
                <span className="chiffre shrink-0 text-texte-3">{m.date.slice(8)}/{m.date.slice(5, 7)}</span>
                <span className={`min-w-0 flex-1 truncate ${sansDoublons && doublons.includes(i) ? 'text-texte-3 line-through' : ''}`}>{m.note ?? (m.categorie && nomCategorie(m.categorie)) ?? m.type}</span>
                <span className="max-w-[40%] shrink-0 truncate text-texte-3">{m.type === 'virement' ? 'virement' : m.type === 'investissement' ? 'investi' : m.rembourse ? `remb. ${nomCategorie(m.rembourse)}` : m.categorie ? nomCategorie(m.categorie) : m.type === 'revenu' ? 'autre' : 'à catégoriser'}</span>
                <span className="chiffre shrink-0">{m.type === 'revenu' ? '+' : '−'}{formatEuros(Math.round(m.montant * 100))}</span>
              </li>
            ))}
          </ul>
          {infos && <p className="mt-1 text-texte-2">{infos}</p>}
          {doublons.length > 0 && (
            <label className="mt-2 flex items-start gap-2">
              <input type="checkbox" checked={sansDoublons} onChange={(e) => setSansDoublons(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-accent)]" />
              <span style={{ color: 'var(--color-attention)' }}>{doublons.length} ligne{doublons.length > 1 ? 's ressemblent' : ' ressemble'} à un mouvement déjà noté (même montant, à 3 jours près) : ne pas {doublons.length > 1 ? 'les' : 'l’'}importer (barrée{doublons.length > 1 ? 's' : ''} ci-dessus)</span>
            </label>
          )}
          <Bouton className="mt-2" onClick={async () => {
            let res
            try { res = await importer(fichier!, new Set(sansDoublons ? doublons : [])) } catch (e) { setMessage((e as Error).message); return }
            const s = (n: number) => (n > 1 ? 's' : '')
            setMessage(`✓ ${res.ajoutes} mouvement${s(res.ajoutes)} ajouté${s(res.ajoutes)}${res.deja ? ` (${res.deja} déjà présent${s(res.deja)})` : ''}${res.ecartes ? `, ${res.ecartes} en double écarté${s(res.ecartes)}` : ''}.`)
            setFichier(undefined)
            setInfos(undefined)
            setTexte('')
          }}>Importer</Bouton>
        </div>
      )}
      {message && <p className="mt-2 text-sm text-texte-2">{message}</p>}
    </Repliable>
  )
}
