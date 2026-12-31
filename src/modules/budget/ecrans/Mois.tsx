import { useState } from 'react'
import { Link } from 'react-router-dom'
import { decalerJour, ecartJours } from '../../../core/dates'
import { useJour } from '../../../core/useJour'
import { formatDate, formatEuros } from '../../../core/format'
import { Aide } from '../../../core/ui/Aide'
import { Carte } from '../../../core/ui/Carte'
import { Feuille } from '../../../core/ui/Feuille'
import { Bilan } from '../Bilan'
import { AVerifier, nbAVerifier } from '../AVerifier'
import { Controle } from '../Controle'
import {
  controleAFaire, couleurJauge, debutSuivi, decalerMois, depensesParCategorie, detailFixesRestantes, echeance, joursDansMois, moisDe, nomMois,
  plafondDe, premierJour, resteAVivre, resumeMois, verseEpargneDuMois,
} from '../calculs'
import { useBudget, useReglagesBudget } from '../donnees'
import { useOuvrirSaisie } from '../ouvrirSaisie'
import { ETAT, Jauge, LigneMouvement, NavMois } from '../ui'
import { IconeCategorie } from '../IconeCategorie'

/** Jours sans rien noter à la main avant de le signaler (mode rattrapage) */
const JOURS_SANS_SAISIE = 3

/** Écran principal (4 blocs depuis l'audit du 3/12/2026) : reste à vivre, ce qu'il y a à faire, jauges par catégorie. */
export function Mois() {
  const d = useBudget()
  const [reglages, modifierReglages] = useReglagesBudget()
  const ouvrirSaisie = useOuvrirSaisie()
  // Le jour suit l'horloge : appli restée ouverte d'un mois à l'autre (audit du 14/12/2026), on revient au nouveau mois
  const jour = useJour()
  const actuel = moisDe(jour)
  const [mois, setMois] = useState(actuel)
  const [moisVu, setMoisVu] = useState(actuel)
  if (moisVu !== actuel) { setMoisVu(actuel); setMois(actuel) }
  const [voirReste, setVoirReste] = useState(false)
  const [voirBilan, setVoirBilan] = useState(false)
  if (!d) return null

  const enCours = mois === actuel
  const objectifs = !!(reglages.objectifEpargne || reglages.objectifInvest)
  const r = resumeMois(d, mois)
  const reste = enCours ? resteAVivre(d, jour) : undefined
  const parCat = depensesParCategorie(d.mouvements, d.categories, mois)
  const principales = d.categories.filter((c) => c.genre === 'depense' && !c.parentId)
  const jauges = principales
    .map((c) => ({ c, depense: parCat.get(c.id) ?? 0, plafond: plafondDe(c.id, mois, d.plafonds) }))
    .filter((j) => j.depense > 0 || (!j.c.archive && (j.plafond ?? 0) > 0))
  // Repère du jour sur les jauges des dépenses variables : où tu devrais en être au même rythme tout le mois
  const repere = enCours ? Number(jour.slice(8)) / joursDansMois(mois) : undefined

  // ---- À faire (mois en cours) ----
  const precedent = decalerMois(actuel, -1)
  const debut = debutSuivi(d.comptes)
  const bilanAMontrer = enCours && reglages.bilanVu !== precedent && !!debut && debut < premierJour(actuel)
  const controle = enCours && reglages.rappelControle !== false && controleAFaire(reglages.dernierControle, jour)
  const aVerifier = enCours ? nbAVerifier(d) : 0
  // À partir du 5 : placements et comptes joints sans relevé ce mois-ci (les livrets se suivent tout seuls avec les virements)
  const aReleverCeMois = enCours && Number(jour.slice(8)) >= 5
    ? d.comptes.filter((c) => !c.archive && (c.type === 'investissement' || c.type === 'joint') && c.dateDepart < premierJour(actuel)
      && !d.releves.some((r) => r.compteId === c.id && r.date >= premierJour(actuel)))
    : []
  // Remboursements d'avant la 14.7 (ou importés) sans catégorie : comptés comme revenus tant qu'ils ne sont pas rattachés
  const aRattacher = enCours ? d.mouvements.filter((m) => m.type === 'revenu' && m.categorieId === 'remboursement' && !m.rembourse && m.date >= premierJour(precedent)) : []
  // « À catégoriser » : plus de rappel dans « À faire » (15/12/2026, Titouan : le solde est juste, la catégorie n'est pas obligatoire)
  // Rien noté à la main depuis plusieurs jours : le reste à vivre est sans doute faux
  const derniereSaisie = d.mouvements.find((m) => !m.abonnementId && m.date <= jour)?.date
  // Un contrôle du solde sans écart, ou « C'est à jour », vaut une saisie : le compte est à jour ce jour-là (14/12/2026)
  const aJour = [derniereSaisie, reglages.dernierControle, reglages.aJourLe].filter((x): x is string => !!x).sort().at(-1)
  const enRetard = enCours && !!aJour && ecartJours(aJour, jour) >= JOURS_SANS_SAISIE
  const aFaire = bilanAMontrer || controle || aVerifier > 0 || aReleverCeMois.length > 0 || aRattacher.length > 0 || enRetard

  const v = reste?.ceMois
  const section = 'border-t border-bordure pt-3 first:border-t-0 first:pt-0'

  return (
    <div className="space-y-3 pb-20">
      <NavMois mois={mois} onChanger={setMois} max={actuel} />

      {reste ? (
        <Carte className={voirReste ? 'border-accent!' : ''}>
          <p className="text-sm text-texte-2">
            {reste.jusqua ? `Reste à vivre jusqu'à ta paie de ${nomMois(reste.jusqua).split(' ')[0]}` : 'Reste à vivre ce mois-ci'}
            <Aide titre="Reste à vivre" texte="L'argent que tu as vraiment aujourd'hui (compte courant + espèces), moins ce qui doit encore sortir ce mois-ci (charges fixes pas encore payées, abonnements pas encore passés, virements réguliers vers un livret ou un compte joint), plus les revenus réguliers attendus avant le 25. Dès que ton salaire du mois suivant est arrivé, il doit payer tout ce mois-là : ses abonnements, virements réguliers et charges fixes sont retirés aussi, jusqu'à ta paie suivante (au plus tôt le 25) : le chiffre va jusqu'à cette paie. Ce qui tombe à partir du 25 n'est compté que quand cette paie arrive, ou le jour où ça doit sortir. Un salaire reçu en fin de mois pour le mois suivant reste compté ici : c'est ton vrai solde (dans les bilans, il compte pour le mois suivant). Ce que tu mets de côté sur un livret sort tout de suite de ton compte, donc du reste à vivre." />
          </p>
          <p className="chiffre text-[min(3rem,12vw)] leading-tight whitespace-nowrap" style={{ color: reste.reste < 0 ? ETAT.rouge : undefined }}>{formatEuros(reste.reste)}</p>
          <p className="mt-1 text-sm text-texte-3">
            {formatEuros(reste.courant)} sur {d.comptes.filter((c) => c.type === 'courant' && !c.archive).length > 1 ? 'tes comptes courants' : 'ton compte'}{reste.especes ? ` ${reste.especes < 0 ? '−' : '+'} ${formatEuros(Math.abs(reste.especes))} en espèces` : ''}
            {reste.fixesRestantes > 0 && ` − ${formatEuros(reste.fixesRestantes)} de charges fixes à venir`}
            {reste.abonnements > 0 && ` − ${formatEuros(reste.abonnements)} d'abonnements à venir`}
            {reste.virements > 0 && ` − ${formatEuros(reste.virements)} de virements prévus`}
            {reste.revenusAttendus > 0 && ` + ${formatEuros(reste.revenusAttendus)} de revenus attendus`}
          </p>
          {(reste.fixesRestantes > 0 || reste.abonnements > 0 || reste.virements > 0 || reste.revenusAttendus > 0) && (
            <button type="button" onClick={() => setVoirReste(!voirReste)} className="mt-1 min-h-9 text-sm font-semibold text-accent">{voirReste ? 'Réduire ▴' : 'Voir le détail ›'}</button>
          )}
          {voirReste && v && (
            <ul className="mt-2 space-y-1 border-t border-bordure pt-2 text-sm">
              {detailFixesRestantes(d, mois).map((x) => (
                <li key={x.categorie.id} className="flex justify-between gap-2"><span className="text-texte-2">{x.categorie.nom} <span className="text-xs text-texte-3">(charge fixe pas encore payée)</span></span><span className="shrink-0 whitespace-nowrap tabular-nums">− {formatEuros(x.montant)}</span></li>
              ))}
              {[...v.depenses, ...v.virements, ...v.revenus].sort((a, b) => a.jour - b.jour).map((a) => {
                const revenu = v.revenus.includes(a)
                return (
                  <li key={a.id} className="flex justify-between gap-2">
                    <span className="text-texte-2">{a.nom} <span className="text-xs text-texte-3">(prévu le {Number(echeance(a, mois).slice(8))})</span></span>
                    <span className="shrink-0 whitespace-nowrap tabular-nums" style={revenu ? { color: ETAT.vert } : undefined}>{revenu ? '+' : '−'} {formatEuros(a.montant)}</span>
                  </li>
                )
              })}
              {reste.ensuite && (() => {
                const e = reste.ensuite, nom = nomMois(reste.jusqua!).split(' ')[0]
                return (
                  <>
                    <li className="pt-2 text-xs font-semibold text-texte-3">En {nom}, avant ta prochaine paie</li>
                    {e.fixes.map((x) => (
                      <li key={'s' + x.categorie.id} className="flex justify-between gap-2"><span className="text-texte-2">{x.categorie.nom} <span className="text-xs text-texte-3">(charge fixe)</span></span><span className="shrink-0 whitespace-nowrap tabular-nums">− {formatEuros(x.montant)}</span></li>
                    ))}
                    {[...e.depenses, ...e.virements, ...e.revenus].sort((a, b) => a.jour - b.jour).map((a) => {
                      const revenu = e.revenus.includes(a)
                      return (
                        <li key={'s' + a.id} className="flex justify-between gap-2">
                          <span className="text-texte-2">{a.nom} <span className="text-xs text-texte-3">(le {Number(echeance(a, reste.jusqua!).slice(8))} {nom})</span></span>
                          <span className="shrink-0 whitespace-nowrap tabular-nums" style={revenu ? { color: ETAT.vert } : undefined}>{revenu ? '+' : '−'} {formatEuros(a.montant)}</span>
                        </li>
                      )
                    })}
                  </>
                )
              })()}
              <li className="pt-1 text-xs text-texte-3">Une charge déjà payée mais pas saisie apparaît ici comme « à venir » : saisis-la pour la retirer.</li>
            </ul>
          )}
        </Carte>
      ) : (
        <Carte>
          <p className="text-sm text-texte-2">Mis de côté en {nomMois(mois).split(' ')[0]}</p>
          <p className="chiffre text-[min(3rem,12vw)] leading-tight whitespace-nowrap" style={{ color: r.epargne < 0 ? ETAT.rouge : undefined }}>{formatEuros(r.epargne, { signe: true })}</p>
          <p className="mt-1 text-sm text-texte-3">Versé sur tes livrets et le compte joint, moins ce que tu en as repris</p>
          <button type="button" onClick={() => setVoirBilan(true)} className="mt-1 min-h-9 text-sm font-semibold text-accent">Bilan du mois ›</button>
        </Carte>
      )}

      {/* Une ligne au lieu de deux cartes (audit du 3/12/2026). « Mis de côté » tout le mois depuis le 22/12/2026 : c'est
          l'argent vraiment versé sur l'épargne, juste dès le 1er */}
      {enCours && (objectifs ? (
        // Objectifs du mois (3/12/2026) : livrets et placements, réglés dans Patrimoine
        <Link to="/budget/patrimoine" className="flex justify-between gap-2 whitespace-nowrap rounded-[14px] bg-surface px-4 py-2.5 text-sm text-texte-2">
          {!!reglages.objectifEpargne && <span>{d.comptes.some((c) => c.type === 'joint' && !c.archive) ? 'Livrets et joint' : 'Livrets'} <b className="chiffre text-texte">{formatEuros(verseEpargneDuMois(d, mois))}</b> / {formatEuros(reglages.objectifEpargne)}</span>}
          {!!reglages.objectifInvest && <span>Investi <b className="chiffre text-texte">{formatEuros(r.investi)}</b> / {formatEuros(reglages.objectifInvest)}</span>}
        </Link>
      ) : (
        <div className="flex justify-between gap-2 rounded-[14px] bg-surface px-4 py-2.5 text-sm text-texte-2">
          <span>Mis de côté <b className="chiffre" style={{ color: r.epargne < 0 ? ETAT.rouge : 'var(--color-texte)' }}>{formatEuros(r.epargne, { signe: true })}</b><Aide titre="Mis de côté ce mois-ci" texte="Tout ce que tu as mis ce mois-ci sur tes livrets et le compte joint (virements, argent reçu directement dessus), moins ce que tu en as repris. Un passage d'un livret à l'autre ne compte pas. Ce qui va sur tes placements (PEA, CTO, Bricks…) est dans « Investi » : un passage du livret au PEA sort du mis de côté et entre dans « Investi », compté une seule fois." /></span>
          <span>Investi <b className="chiffre text-texte">{formatEuros(r.investi)}</b></span>
        </div>
      ))}

      {aFaire && (
        <Carte titre="À faire" className="border-accent!">
          <div className="space-y-3">
            {enRetard && (
              <div className={section}>
                <p className="font-semibold">Rien noté depuis le {formatDate(aJour!)}</p>
                <p className="text-sm text-texte-2">Ouvre ta banque : s'il manque quelque chose, rattrape (la date que tu choisis reste la même d'une saisie à l'autre). Si tout y est, dis-le.</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => ouvrirSaisie({ date: decalerJour(aJour!, 1) })} className="min-h-11 rounded-xl bg-surface-2 py-2.5 text-sm font-semibold">Rattraper</button>
                  <button type="button" onClick={() => modifierReglages({ aJourLe: jour })} className="min-h-11 rounded-xl bg-accent py-2.5 text-sm font-semibold text-encre">C'est à jour</button>
                </div>
              </div>
            )}
            {aVerifier > 0 && <div className={section}><AVerifier d={d} /></div>}
            {aRattacher.length > 0 && (
              <div className={section}>
                <p className="font-semibold">Remboursements à rattacher</p>
                <p className="text-sm text-texte-2">Dis ce qu'on t'a remboursé : ça viendra en moins de cette dépense au lieu de compter comme un revenu.</p>
                {aRattacher.map((m) => <LigneMouvement key={m.id} m={m} categories={d.categories} comptes={d.comptes} onToucher={() => ouvrirSaisie(m)} avecDate />)}
              </div>
            )}
            {controle && <div className={section}><Controle d={d} /></div>}
            {aReleverCeMois.length > 0 && (
              <Link to="/budget/patrimoine" className={`${section} block`}>
                <p className="font-semibold">Relevés du mois</p>
                <p className="mt-1 text-sm text-texte-2">Note la valeur du jour de : {aReleverCeMois.map((c) => c.nom).join(', ')} ›</p>
              </Link>
            )}
            {bilanAMontrer && (
              <button type="button" onClick={() => setVoirBilan(true)} className={`${section} block w-full text-left`}>
                <p className="font-semibold">Bilan de {nomMois(precedent)} ›</p>
                <p className="mt-1 text-sm text-texte-2">Ce que tu as gagné, dépensé et mis de côté le mois dernier.</p>
              </button>
            )}
          </div>
        </Carte>
      )}

      <Carte titre="Catégories">
        {jauges.length === 0 && <p className="pr-20 text-sm text-texte-3">Fixe tes plafonds pour suivre chaque catégorie.</p>}
        <div className="space-y-3">
          {jauges.map(({ c, depense, plafond }) => {
            const etat = plafond ? couleurJauge(depense, plafond) : undefined
            return (
              <div key={c.id}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="flex min-w-0 items-center gap-1.5 truncate font-medium"><IconeCategorie cle={c.emoji} className="h-4 w-4 shrink-0 text-texte-2" />{c.nom}{c.fixe && <span className="ml-1 text-xs text-texte-3">fixe</span>}</span>
                  <span className="shrink-0 tabular-nums">
                    <b>{formatEuros(depense)}</b>
                    {!!plafond && <span className="text-texte-3"> / {formatEuros(plafond)}</span>}
                  </span>
                </div>
                {plafond ? (
                  <>
                    <div className="mt-1"><Jauge part={depense / plafond} couleur={ETAT[etat!]} repere={c.fixe ? undefined : repere} /></div>
                    <p className="mt-0.5 text-xs" style={{ color: etat === 'rouge' ? ETAT.rouge : 'var(--color-texte-3)' }}>
                      {depense > plafond ? `Dépassé de ${formatEuros(depense - plafond)}` : `Reste ${formatEuros(plafond - depense)}`}
                    </p>
                  </>
                ) : null}
              </div>
            )
          })}
        </div>
        {repere !== undefined && jauges.some((j) => j.plafond && !j.c.fixe) && (
          <p className="mt-2 text-xs text-texte-3">Le petit trait : où tu devrais en être aujourd'hui pour finir le mois pile au plafond.</p>
        )}
        <Link to={`/budget/plafonds?mois=${mois}`} className="mt-3 block text-center text-sm font-semibold text-accent">Modifier les plafonds ›</Link>
      </Carte>

      {voirBilan && (
        <Feuille titre={`Bilan de ${nomMois(enCours ? precedent : mois)}`} onFermer={() => setVoirBilan(false)}>
          <Bilan d={d} mois={enCours ? precedent : mois} rituel={enCours} />
          {enCours && (
            <button type="button" onClick={async () => { await modifierReglages({ bilanVu: precedent }); setVoirBilan(false) }} className="mt-3 w-full rounded-xl bg-surface-2 py-2.5 font-semibold">C'est noté</button>
          )}
        </Feuille>
      )}
    </div>
  )
}
