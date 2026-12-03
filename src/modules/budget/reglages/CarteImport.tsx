import { useEffect, useState } from 'react'
import { formatEuros } from '../../../core/format'
import { Bouton } from '../../../core/ui/Bouton'
import { Repliable } from '../../../core/ui/Repliable'
import { db } from '../../../core/db'
import { apprendre, lireCsv, texteDuFichier } from '../csvBanque'
import { importer, lireImport, ressemblants, resumeImport, type FichierImport } from '../importer'

/**
 * Importer des mouvements : le relevé CSV de ta banque (« Exporter mes opérations »), ou un fichier préparé pour toi
 * (ex. un mois passé). Aucune connexion à la banque : le fichier reste sur le téléphone.
 */
export function CarteImport() {
  const [fichier, setFichier] = useState<FichierImport>()
  const [infos, setInfos] = useState<string>()
  const [message, setMessage] = useState<string>()
  const [texte, setTexte] = useState('')
  const lire = async (t: string) => {
    setMessage(undefined)
    setInfos(undefined)
    try {
      if (t.trim().startsWith('{')) { setFichier(lireImport(t)); return }
      const csv = lireCsv(t, apprendre(await db.mouvements.toArray()), await db.comptes.toArray())
      setFichier(csv.fichier)
      setInfos([csv.aCategoriser && `${csv.aCategoriser} iront dans « À catégoriser » : corrige-les ensuite, l’appli retiendra ton choix pour les prochains relevés.`,
        csv.ignorees && `${csv.ignorees} ligne${csv.ignorees > 1 ? 's' : ''} sans date ou montant lisible ignorée${csv.ignorees > 1 ? 's' : ''}.`].filter(Boolean).join(' ') || undefined)
    } catch (e) {
      setFichier(undefined)
      setMessage((e as Error).message)
    }
  }
  const r = fichier && resumeImport(fichier)
  const [doublons, setDoublons] = useState(0)
  useEffect(() => { if (fichier) ressemblants(fichier).then(setDoublons) }, [fichier])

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
                <span className="min-w-0 flex-1 truncate">{m.note ?? m.categorie ?? m.type}</span>
                <span className="shrink-0 text-texte-3">{m.type === 'virement' ? 'virement' : (m.categorie ?? (m.type === 'revenu' ? 'autre' : 'à catégoriser'))}</span>
                <span className="chiffre shrink-0">{m.type === 'revenu' ? '+' : '−'}{formatEuros(Math.round(m.montant * 100))}</span>
              </li>
            ))}
          </ul>
          {infos && <p className="mt-1 text-texte-2">{infos}</p>}
          {doublons > 0 && <p className="mt-1" style={{ color: 'var(--color-attention)' }}>{doublons} ligne{doublons > 1 ? 's ressemblent' : ' ressemble'} à un mouvement déjà noté (même jour, même montant) : saisi à la main ? Il serait alors en double.</p>}
          <Bouton className="mt-2" onClick={async () => {
            let res
            try { res = await importer(fichier!) } catch (e) { setMessage((e as Error).message); return }
            setMessage(`✓ ${res.ajoutes} mouvement${res.ajoutes > 1 ? 's' : ''} ajouté${res.ajoutes > 1 ? 's' : ''}${res.deja ? ` (${res.deja} déjà présents)` : ''}.`)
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
