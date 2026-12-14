import { useState } from 'react'
import { aujourdhui } from '../../../core/dates'
import { formatDate, formatEuros, lireNombre, pluriel } from '../../../core/format'
import { Aide } from '../../../core/ui/Aide'
import { Bouton } from '../../../core/ui/Bouton'
import { Carte } from '../../../core/ui/Carte'
import { Repliable } from '../../../core/ui/Repliable'
import { Feuille } from '../../../core/ui/Feuille'
import { GraphiqueLignes } from '../../../core/ui/graphiques'
import { ageReleve, dernierReleve, derniersMois, figerPartDepart, interetsNetsAn, moisCourt, moisDe, partJoint, patrimoineAu, patrimoineParMois, soldeAu, soldeJointAu, valeurPropre, verseAu, type Donnees } from '../calculs'
import { ChampSolde } from '../ChampSolde'
import { enregistrerAbonnement, enregistrerCompte, enregistrerReleve, nouvelId, supprimerAbonnement, supprimerReleve, useBudget } from '../donnees'
import type { Abonnement, Compte, Joint, TypeCompte } from '../types'
import { ETAT } from '../ui'
import { CarteEpargne } from '../CarteObjectifs'

const GROUPES: { types: TypeCompte[]; titre: string }[] = [
  { types: ['courant', 'especes'], titre: 'Au quotidien' },
  { types: ['epargne'], titre: 'Épargne disponible' },
  { types: ['joint'], titre: 'Comptes joints' },
  { types: ['investissement'], titre: 'Investissements' },
]
const NOMS_TYPES: Record<TypeCompte, string> = { courant: 'Courant', epargne: 'Épargne disponible', especes: 'Espèces', investissement: 'Investissement', joint: 'Compte joint' }
const champ = 'w-full rounded-lg border border-bordure bg-surface-2 px-3 py-2.5 outline-none focus:border-accent'
const centimes = (t: string) => Math.round((lireNombre(t) ?? 0) * 100)
const texteEuros = (c: number) => String(c / 100).replace('.', ',')

/** Solde affiché d'un compte : pour un compte joint, avec le versement de l'autre depuis le dernier relevé (audit du 14/12/2026). */
const soldeAffiche = (c: Compte, d: Donnees, jour: string) => (c.type === 'joint'
  ? soldeJointAu(c, d.mouvements, d.releves, jour, d.abonnements?.find((a) => a.versCompteId === c.id)?.jour)
  : soldeAu(c, d.mouvements, d.releves, jour))


/** Comptes, épargne de précaution, patrimoine total et son évolution. */
export function Patrimoine() {
  const d = useBudget()
  const [ouvert, setOuvert] = useState<Compte | 'nouveau'>()
  const [archives, setArchives] = useState(false)
  if (!d) return null
  const jour = aujourdhui()
  const total = patrimoineAu(d.comptes, d.mouvements, d.releves, jour)
  const mois = derniersMois(moisDe(jour), 12)
  const serie = patrimoineParMois(d, mois, jour)
  const premier = serie.findIndex((v) => v !== undefined)
  const actifs = d.comptes.filter((c) => !c.archive)

  return (
    <div className="space-y-3 pt-2">
      <Carte>
        <p className="text-sm text-texte-2">Patrimoine total<Aide titre="Patrimoine" texte="Somme de tous tes comptes : solde calculé pour le courant, les livrets et les espèces ; dernière valeur connue (relevé + versements depuis) pour les investissements ; seulement ta part d'un compte joint." /></p>
        <p className="text-[min(3rem,12vw)] leading-tight font-bold whitespace-nowrap tabular-nums">{formatEuros(total)}</p>
        {premier >= 0 && mois.length - premier >= 2 && (
          <div className="mt-3">
            <GraphiqueLignes etiquettes={mois.slice(premier).map(moisCourt)} zero
              series={[{ nom: 'Patrimoine', couleur: 'var(--color-argent)', valeurs: serie.slice(premier).map((v) => (v === undefined ? undefined : v / 100)) }]}
              format={(n) => formatEuros(Math.round(n * 100))}
              formatAxe={(n) => (n >= 1000 ? `${(n / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} k€` : `${Math.round(n)} €`)} />
          </div>
        )}
      </Carte>

      <CarteEpargne d={d} />

      {GROUPES.map((g) => {
        const comptes = actifs.filter((c) => g.types.includes(c.type))
        if (!comptes.length) return null
        return (
          <Carte key={g.titre} titre={g.titre}>
            {comptes.map((c) => <LigneCompte key={c.id} c={c} d={d} jour={jour} onToucher={() => setOuvert(c)} />)}
          </Carte>
        )
      })}

      <Bouton variante="secondaire" onClick={() => setOuvert('nouveau')}>+ Ajouter un compte</Bouton>
      {d.comptes.some((c) => c.archive) && (
        <Repliable titre="Comptes archivés" libelle="Voir" ouvert={archives} onBasculer={setArchives} resume={pluriel(d.comptes.filter((c) => c.archive).length, 'compte')}>
          {d.comptes.filter((c) => c.archive).map((c) => <LigneCompte key={c.id} c={c} d={d} jour={jour} onToucher={() => setOuvert(c)} />)}
        </Repliable>
      )}

      {ouvert === 'nouveau' && <NouveauCompte ordre={d.comptes.length} d={d} onFermer={() => setOuvert(undefined)} />}
      {ouvert && ouvert !== 'nouveau' && <FicheCompte c={d.comptes.find((x) => x.id === ouvert.id) ?? ouvert} d={d} onFermer={() => setOuvert(undefined)} />}
    </div>
  )
}

function LigneCompte({ c, d, jour, onToucher }: { c: Compte; d: Donnees; jour: string; onToucher: () => void }) {
  const valeur = soldeAffiche(c, d, jour)
  const invest = c.type === 'investissement'
  const joint = c.type === 'joint'
  const plusValue = invest ? valeur - verseAu(c, d.mouvements, jour) : 0
  const suivi = invest || joint
  const age = suivi ? ageReleve(c.id, d.releves, jour) : undefined
  return (
    <button type="button" onClick={onToucher} className="flex w-full items-center justify-between gap-3 py-2 text-left active:opacity-60">
      <span className="min-w-0">
        <span className="block font-medium">{c.nom}{joint && c.joint?.avec ? <span className="font-normal text-texte-3"> · avec {c.joint.avec}</span> : null}</span>
        {suivi && <span className="block text-xs text-texte-3">{age === undefined ? 'Pas encore de relevé' : age === 0 ? "Relevé aujourd'hui" : `Relevé il y a ${age} j`}</span>}
      </span>
      <span className="shrink-0 text-right">
        <span className="block font-semibold tabular-nums">{formatEuros(valeur)}</span>
        {joint && <span className="block text-xs tabular-nums text-texte-2">ta part {formatEuros(valeurPropre(c, d.mouvements, d.releves, jour))}</span>}
        {invest && plusValue !== 0 && <span className="block text-xs tabular-nums" style={{ color: plusValue > 0 ? ETAT.vert : ETAT.rouge }}>{formatEuros(plusValue, { signe: true })}</span>}
      </span>
    </button>
  )
}

/** Supprimer un relevé : une vraie cible au doigt et une confirmation (on ne le récupère pas). */
function SupprimerReleve({ id }: { id: string }) {
  const [confirmer, setConfirmer] = useState(false)
  return confirmer ? (
    <button type="button" onClick={() => supprimerReleve(id)} onBlur={() => setConfirmer(false)} className="min-h-11 rounded-lg px-2 text-sm font-semibold text-mauvais">Supprimer ?</button>
  ) : (
    <button type="button" aria-label="Supprimer le relevé" onClick={() => setConfirmer(true)} className="flex h-11 w-11 items-center justify-center text-xl text-texte-3">×</button>
  )
}

function NouveauCompte({ ordre, d, onFermer }: { ordre: number; d: Donnees; onFermer: () => void }) {
  const [nom, setNom] = useState('')
  const [type, setType] = useState<TypeCompte>('epargne')
  const [solde, setSolde] = useState('')
  const [verse, setVerse] = useState('')
  const [joint, setJoint] = useState<ChampsJoint>({ avec: '', toi: '', autre: '', taux: '', jour: '' })
  const estJoint = type === 'joint'
  const invest = type === 'investissement'
  return (
    <Feuille titre="Nouveau compte" onFermer={onFermer}>
      <div className="space-y-2">
        <input value={nom} onChange={(e) => setNom(e.target.value)} aria-label="Nom du compte" placeholder="Nom (ex. LDDS)" className={champ} />
        <select value={type} onChange={(e) => setType(e.target.value as TypeCompte)} aria-label="Type de compte" className={champ}>
          {(Object.keys(NOMS_TYPES) as TypeCompte[]).map((t) => <option key={t} value={t}>{NOMS_TYPES[t]}</option>)}
        </select>
        <ChampSolde valeur={solde} onChanger={setSolde} placeholder={estJoint ? 'Solde total du compte aujourd’hui (€)' : 'Solde ce matin, avant tes dépenses du jour (€)'} />
        {estJoint && <ChampsCompteJoint v={joint} onChanger={setJoint} />}
        {/* Placement déjà ouvert : sans ce qui a été versé, la plus-value démarrait à 0 (audit du 14/12/2026) */}
        {invest && (
          <label className="block text-sm text-texte-2">Dont argent versé de ta poche (€)
            <input value={verse} onChange={(e) => setVerse(e.target.value)} inputMode="decimal" placeholder="Laisse vide s'il vient d'être ouvert" className={champ} />
          </label>
        )}
        <Bouton disabled={!nom.trim() || (estJoint && !joint.avec.trim())} onClick={async () => {
          const id = nouvelId()
          const verseInitial = invest && lireNombre(verse) !== undefined ? { verseInitial: centimes(verse) } : {}
          await enregistrerCompte({ id, nom: nom.trim(), type, soldeInitial: centimes(solde), dateDepart: aujourdhui(), ordre, ...verseInitial, ...(estJoint ? { joint: versJoint(joint) } : {}) })
          if (estJoint) await majVirementJoint(id, nom.trim(), joint, d)
          onFermer()
        }}>Ajouter</Bouton>
      </div>
    </Feuille>
  )
}

function FicheCompte({ c, d, onFermer }: { c: Compte; d: Donnees; onFermer: () => void }) {
  const jour = aujourdhui()
  const invest = c.type === 'investissement'
  const joint = c.type === 'joint'
  const avecReleves = invest || joint || c.type === 'epargne'
  const virement = d.abonnements?.find((a) => a.versCompteId === c.id)
  const [champsJoint, setChampsJoint] = useState<ChampsJoint>(depuisJoint(c.joint, virement))
  const [nom, setNom] = useState(c.nom)
  const [releveDate, setReleveDate] = useState(jour)
  const [releveValeur, setReleveValeur] = useState('')
  const [soldeInitial, setSoldeInitial] = useState(texteEuros(c.soldeInitial))
  const [verseInitial, setVerseInitial] = useState(texteEuros(c.verseInitial ?? c.soldeInitial))
  const [avance, setAvance] = useState(false)
  const [archiver, setArchiver] = useState(false)
  const valeur = soldeAffiche(c, d, jour)
  const verse = verseAu(c, d.mouvements, jour)
  const releves = d.releves.filter((r) => r.compteId === c.id).sort((a, b) => b.date.localeCompare(a.date))
  const modifier = (changements: Partial<Compte>) => enregistrerCompte({ ...c, ...changements })

  return (
    <Feuille titre={c.nom} onFermer={onFermer}>
      <p className="text-3xl font-bold tabular-nums">{formatEuros(valeur)}</p>
      {invest && (
        <p className="mt-1 text-sm text-texte-2">
          Argent versé {formatEuros(verse)}
          {valeur !== verse && <> · <span style={{ color: valeur > verse ? ETAT.vert : ETAT.rouge }}>{valeur > verse ? 'plus-value' : 'moins-value'} {formatEuros(valeur - verse, { signe: true })}</span></>}
        </p>
      )}

      {joint && <ResumeJoint c={c} d={d} valeur={valeur} jour={jour} />}

      {avecReleves && (
        <div className="mt-4">
          <p className="text-[13px] font-semibold text-texte-2">Nouveau relevé</p>
          <p className="text-xs text-texte-3">{invest ? 'Regarde la valeur sur ton appli bancaire et note-la ici.' : joint ? 'Chaque mois, note le solde total du compte (vos versements à tous les deux et les intérêts) : ta part se recale.' : 'Pas besoin chaque mois : tes virements suffisent. Utile une fois par an, quand les intérêts arrivent.'}</p>
          <div className="mt-1 flex gap-2">
            <input type="date" aria-label="Date du relevé" value={releveDate} max={jour} min={c.dateDepart} onChange={(e) => e.target.value && setReleveDate(e.target.value)} className={`${champ} w-auto`} />
            <input value={releveValeur} onChange={(e) => setReleveValeur(e.target.value)} aria-label="Valeur du relevé en euros" inputMode="decimal" placeholder="Valeur (€)" className={champ} />
          </div>
          <Bouton className="mt-2" disabled={lireNombre(releveValeur) === undefined} onClick={async () => {
            await enregistrerReleve(c.id, releveDate, centimes(releveValeur))
            setReleveValeur('')
          }}>Enregistrer le relevé</Bouton>
          {releves.length > 0 && (
            <ul className="mt-2 text-sm">
              {releves.slice(0, 6).map((r) => (
                <li key={r.id} className="flex items-center justify-between py-1">
                  <span className="text-texte-2">{formatDate(r.date)}</span>
                  <span className="flex items-center gap-3"><b className="tabular-nums">{formatEuros(r.valeur)}</b>
                    <SupprimerReleve id={r.id} /></span>
                </li>
              ))}
            </ul>
          )}
          {dernierReleve(c.id, d.releves) === undefined && <p className="mt-1 text-xs text-texte-3">Sans relevé, la valeur = valeur de départ + versements.</p>}
        </div>
      )}

      <button type="button" onClick={() => setAvance(!avance)} className={`mt-4 flex w-full items-center justify-between border-t border-bordure pt-3 text-sm font-semibold ${avance ? 'text-accent' : 'text-texte-2'}`}>
        <span>Modifier le compte</span><span className="text-accent">{avance ? 'Réduire ▴' : 'Modifier ›'}</span>
      </button>
      {avance && (
        <div className="space-y-2">
          <label className="block text-sm text-texte-2">Nom
            <input value={nom} onChange={(e) => setNom(e.target.value)} onBlur={() => nom.trim() && nom !== c.nom && modifier({ nom: nom.trim() })} className={champ} />
          </label>
          <label className="block text-sm text-texte-2">Solde au départ ({formatDate(c.dateDepart)}), en €
            <input value={soldeInitial} inputMode="decimal" onChange={(e) => setSoldeInitial(e.target.value)} onBlur={() => garderSiValide(soldeInitial, c.soldeInitial, setSoldeInitial, (v) => modifier({ soldeInitial: v }))} className={champ} />
          </label>
          {joint && (
            <>
              <ChampsCompteJoint v={champsJoint} onChanger={setChampsJoint} />
              <Bouton variante="secondaire" disabled={!champsJoint.avec.trim()} onClick={async () => {
                await modifier({ joint: { ...versJoint(champsJoint), ...figerPartDepart(c, jour) } })
                await majVirementJoint(c.id, c.nom, champsJoint, d)
              }}>Enregistrer les versements et le taux</Bouton>
            </>
          )}
          {c.type === 'epargne' && (
            <label className="flex items-center justify-between gap-3 py-1 text-sm text-texte-2">
              <span>Livret pour un projet (voyage, permis…) : pas compté dans ton épargne de précaution</span>
              <input type="checkbox" checked={!!c.projet} onChange={(e) => modifier({ projet: e.target.checked || undefined })} className="h-6 w-6 shrink-0 accent-[#facc15]" />
            </label>
          )}
          {invest && (
            <label className="block text-sm text-texte-2">Dont argent versé de ta poche, en €
              <input value={verseInitial} inputMode="decimal" onChange={(e) => setVerseInitial(e.target.value)} onBlur={() => garderSiValide(verseInitial, c.verseInitial ?? c.soldeInitial, setVerseInitial, (v) => modifier({ verseInitial: v }))} className={champ} />
            </label>
          )}
          {archiver ? (
            // Un compte archivé qui garde de l'argent restait compté dans le patrimoine sans être visible (audit du 14/12/2026)
            <div className="rounded-xl bg-surface-2 p-3 text-sm">
              <p>Il reste {formatEuros(valeur)} sur ce compte. L'archiver le met à 0 € aujourd'hui. Si l'argent est parti sur un autre compte, note d'abord ce virement.</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setArchiver(false)} className="min-h-11 rounded-lg border border-bordure py-2 font-semibold">Annuler</button>
                <button type="button" onClick={async () => { await enregistrerReleve(c.id, jour, 0); await modifier({ archive: true }); onFermer() }}
                  className="min-h-11 rounded-lg bg-accent py-2 font-semibold text-encre">Archiver à 0 €</button>
              </div>
            </div>
          ) : (
            <Bouton variante="secondaire" onClick={async () => {
              if (!c.archive && valeur !== 0) return setArchiver(true)
              await modifier({ archive: !c.archive })
              onFermer()
            }}>
              {c.archive ? 'Réactiver le compte' : 'Archiver le compte'}
            </Bouton>
          )}
          {!c.archive && !archiver && <p className="text-xs text-texte-3">Archiver cache le compte de la saisie ; son historique reste.</p>}
        </div>
      )}
    </Feuille>
  )
}

/**
 * Champ en euros enregistré en quittant le champ, seulement s'il est lisible et a changé (audit du 14/12/2026 : vider le
 * champ pour retaper puis toucher ailleurs remettait le compte à 0 €). Sinon la valeur d'avant revient.
 */
function garderSiValide(texte: string, avant: number, remettre: (t: string) => void, enregistrerValeur: (v: number) => void) {
  const v = lireNombre(texte)
  if (v === undefined) return remettre(texteEuros(avant))
  if (Math.round(v * 100) !== avant) enregistrerValeur(Math.round(v * 100))
}

// ---------- Compte joint (14/12/2026) ----------

interface ChampsJoint { avec: string; toi: string; autre: string; taux: string; jour: string }
const versJoint = (v: ChampsJoint): Joint => {
  const taux = lireNombre(v.taux)
  return { avec: v.avec.trim(), toi: centimes(v.toi), autre: centimes(v.autre), ...(taux !== undefined && taux > 0 ? { taux } : {}) }
}
const depuisJoint = (j: Joint | undefined, a: Abonnement | undefined): ChampsJoint => ({
  avec: j?.avec ?? '', toi: j?.toi ? texteEuros(j.toi) : '', autre: j?.autre ? texteEuros(j.autre) : '',
  taux: j?.taux ? String(j.taux).replace('.', ',') : '', jour: a ? String(a.jour) : '',
})

/** Ton versement du mois vers le compte joint : un virement régulier, confirmé d'un geste le jour venu (comme un abonnement). */
async function majVirementJoint(compteId: string, nom: string, v: ChampsJoint, d: Donnees) {
  const existant = d.abonnements?.find((a) => a.versCompteId === compteId)
  const montant = centimes(v.toi)
  const jour = Math.round(lireNombre(v.jour) ?? 0)
  if (!montant || jour < 1 || jour > 31) {
    if (existant) await supprimerAbonnement(existant.id)
    return
  }
  const courant = d.comptes.find((c) => c.type === 'courant' && !c.archive)
  if (!courant) return
  await enregistrerAbonnement({
    id: existant?.id ?? nouvelId(), nom: `Virement vers ${nom}`, montant, jour, actif: true, depuis: existant?.depuis ?? aujourdhui(),
    categorieId: '', compteId: existant?.compteId ?? courant.id, versCompteId: compteId,
  })
}

function ChampsCompteJoint({ v, onChanger }: { v: ChampsJoint; onChanger: (v: ChampsJoint) => void }) {
  const ch = (k: keyof ChampsJoint) => (e: { target: { value: string } }) => onChanger({ ...v, [k]: e.target.value })
  return (
    <div className="space-y-2">
      <label className="block text-sm text-texte-2">Avec qui ?
        <input value={v.avec} onChange={ch('avec')} placeholder="Prénom" className={champ} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-sm text-texte-2">Toi, par mois (€)
          <input value={v.toi} onChange={ch('toi')} inputMode="decimal" placeholder="150" className={champ} />
        </label>
        <label className="block text-sm text-texte-2">{v.avec.trim() || 'L’autre'}, par mois (€)
          <input value={v.autre} onChange={ch('autre')} inputMode="decimal" placeholder="150" className={champ} />
        </label>
        <label className="block text-sm text-texte-2">Jour de ton virement
          <input value={v.jour} onChange={ch('jour')} inputMode="numeric" placeholder="5" className={champ} />
        </label>
        <label className="block text-sm text-texte-2">Taux brut (%/an)
          <input value={v.taux} onChange={ch('taux')} inputMode="decimal" placeholder="2,5" className={champ} />
        </label>
      </div>
      <p className="text-xs text-texte-3">Ta part suit ce que chacun verse. Ton virement du mois t’est demandé le jour venu ; tu le retrouves aussi dans Réglages → Ce qui revient chaque mois → Virements réguliers. Ce compte ne compte pas dans ton épargne de précaution.</p>
    </div>
  )
}

function ResumeJoint({ c, d, valeur, jour }: { c: Compte; d: Donnees; valeur: number; jour: string }) {
  const j = c.joint
  const part = partJoint(c)
  const tienne = valeurPropre(c, d.mouvements, d.releves, jour)
  const interets = j?.taux ? interetsNetsAn(valeur, j.taux) : undefined
  return (
    <div className="mt-1 space-y-1 text-sm">
      <p className="text-texte-2">Ta part : <b className="text-texte tabular-nums">{formatEuros(tienne)}</b> ({Math.round(part * 100)} %){j?.avec ? ` · avec ${j.avec}` : ''}</p>
      {j && (j.toi > 0 || j.autre > 0) && <p className="text-texte-2">Chaque mois : toi {formatEuros(j.toi)} · {j.avec || 'l’autre'} {formatEuros(j.autre)}</p>}
      {interets !== undefined && (
        <p className="text-texte-2">
          Intérêts ≈ {formatEuros(interets)} nets par an
          <Aide titre="Intérêts estimés" texte={`Sur le solde total actuel, au taux brut de ${String(j!.taux).replace('.', ',')} % par an, moins la flat tax de 31,4 % au plus (12,8 % d’impôt + 18,6 % de prélèvements sociaux depuis 2026) : environ ${(j!.taux! * (1 - 0.314)).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} % net. Si tu n’es pas imposable, tu récupères les 12,8 % d’impôt (demande la dispense à ta banque, ou coche la case 2OP de ta déclaration). Le taux est fixé par ta banque et peut changer : mets-le à jour dans « Modifier le compte ». Le relevé du mois remet le solde pile.`} />
        </p>
      )}
    </div>
  )
}
