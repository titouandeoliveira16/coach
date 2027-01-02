import { duree } from '../../../core/format'
import { Repartition } from '../analyse/RecordsEtRepartition'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { depuisJour } from '../../../core/dates'
import { formatNombre } from '../../../core/format'
import { Aide } from '../../../core/ui/Aide'
import { Carte } from '../../../core/ui/Carte'
import { GraphiqueLignes, SERIES } from '../../../core/ui/graphiques'
import { Repliable } from '../../../core/ui/Repliable'
import { AIDES } from '../aides'
import { lundiDe } from '../seances/donnees'
import { donneesProgres, HAUSSE_CP } from '../analyse/progres'
import { construireTest } from '../../../metrics/programme'
import { useSaisonFixe } from '../fixe/EcransFixes'
import { aujourdhui, decalerJour, ecartJours } from '../../../core/dates'

/** Durée réelle d'un test (celle de sa fiche), ex. « 1 h 52 » */
const dureeTest = () => { const m = construireTest(250).dureeMin; return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` }
import { Historique } from './Historique'
import { ListeVictoires } from '../forme/Celebration'
import { victoiresRecentes } from '../forme/victoires'
import { CourbePuissance } from '../analyse/CourbePuissance'
import { CarteSuiviMuscu } from '../muscu/SuiviMuscu'
import { CarteVentre } from '../forme/CarteVentre'

const jj = (d: string) => depuisJour(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'numeric' })

/** Progrès : est-ce que je progresse, sans me cramer ? Évolutions, tests, graphiques puis l'historique. */
export function Progres() {
  const t = useLiveQuery(donneesProgres)
  const [testsOuverts, setTestsOuverts] = useState(false)
  const nVictoires = useLiveQuery(async () => (await victoiresRecentes(30)).length)
  const fixe = useSaisonFixe()
  if (!t || fixe === undefined) return null
  // Saison fixe : les tests viennent de la saison écrite à la main (on ne les ajoute plus ici)
  const semaines = fixe?.semaines ?? []
  const testsPrevus = semaines.flatMap((s) => s.jours.map((j, k) => (j.t === 'test' ? decalerJour(s.lundi, k) : ''))).filter((d) => d && d >= aujourdhui())
  // Petits tests (4/12/2026, demande de Titouan) : les repères à fond 10″, 30″, 1′ de la saison fixe, dans la même liste
  const reperes = semaines.flatMap((s) => s.jours.map((j, k) => (/repères à fond/.test(j.titre) ? decalerJour(s.lundi, k) : ''))).filter((d) => d && d >= aujourdhui())
  const listeTests = [...testsPrevus.map((d) => ({ d, quoi: '3′ + 12′', cp: true })), ...reperes.map((d) => ({ d, quoi: '10″ · 30″ · 1′ à fond', cp: false }))]
    .sort((a, b) => a.d.localeCompare(b.d))
  const pct = (a?: number, b?: number) => (a !== undefined && b ? ((a - b) / b) * 100 : undefined)
  const progresse = !!t.cpEstimee && !!t.cpW && t.cpEstimee >= t.cpW * HAUSSE_CP
  const premierTest = t.tests[0]
  const dernierTest = t.tests[t.tests.length - 1]
  const avantDernier = t.tests[t.tests.length - 2]

  const prochain = testsPrevus[0]

  return (
    <div className="space-y-3">
      {/* Progrès allégé (maquette validée le 18/11/2026) : CP et prochain test, puis ce qui dit « je progresse » */}
      <div className="grid grid-cols-2 gap-2">
        {/* Audit du 16/12/2026 : l'écart du dernier test en watts (« = » sous 3 W), sans la FTP */}
        <Tuile libelle="CP" aide={AIDES.wkg} valeur={t.cpW ?? fixe?.cpRef ? `${Math.round((t.cpW ?? fixe?.cpRef)!)} W` : '–'}
          sous={t.cpW ? (dernierTest?.wkg ? `${formatNombre(dernierTest.wkg, 2)} W/kg` : 'ta CP du dernier test') : 'celle de ta saison, à confirmer au test'}
          evolution={dernierTest && avantDernier ? (Math.abs(dernierTest.w - avantDernier.w) < 3 ? '= depuis le test d’avant' : `${dernierTest.w > avantDernier.w ? '+' : ''}${Math.round(dernierTest.w - avantDernier.w)} W depuis le test d’avant`) : undefined}
          hausse={dernierTest && avantDernier && Math.abs(dernierTest.w - avantDernier.w) >= 3 ? dernierTest.w > avantDernier.w : undefined} />
        <button type="button" onClick={() => setTestsOuverts(!testsOuverts)} className={`entree rounded-[14px] border-[1.5px] bg-surface p-3 text-left ${testsOuverts ? 'border-accent' : 'border-transparent'}`}>
          <p className="text-[13px] font-semibold text-texte-2">Prochain test</p>
          <p className="chiffre mt-0.5 text-2xl">{prochain ? depuisJour(prochain).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : '–'}</p>
          <p className="text-xs text-texte-3">{prochain ? "3′ + 12′" : 'aucun prévu'}</p>
          <p className="text-xs font-semibold text-accent">{listeTests.length ? `${listeTests.length} test${listeTests.length > 1 ? 's' : ''} prévu${listeTests.length > 1 ? 's' : ''} ${testsOuverts ? '▴' : '›'}` : 'les courses servent de test'}</p>
        </button>
      </div>
      {testsOuverts && (
        <Carte titre="Mes prochains tests" className="border-accent!">
          <p className="text-sm text-texte-2">Chaque test recale tes zones et les watts de tes séances à venir.</p>
          {listeTests.map(({ d, quoi, cp }) => (
            <div key={d} className="flex items-center justify-between py-1 text-sm">
              <span>
                <span className={`inline-block first-letter:uppercase ${cp ? '' : 'text-texte-2'}`}>{depuisJour(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
                <span className="text-texte-3"> · {quoi}</span>
              </span>
            </div>
          ))}
          {reperes.length > 0 && <p className="mt-1 text-xs text-texte-3">Petits tests (10″, 30″, 1′ à fond) : au milieu d'une Z2, sans préparation spéciale. Leurs watts s'affichent dans la séance et dans ta courbe de puissance.</p>}
          <p className="mt-2 text-xs text-texte-3">Tes tests sont placés dans ta saison par ton entraîneur ; en saison, tes courses servent de test. Durée : {dureeTest()} (3′ à fond, 30′ très facile, 12′ à fond). Résultat à saisir dans <Link to="/entrainement/reglages" className="text-accent">Réglages → Vélo</Link>.</p>
        </Carte>
      )}

      <CourbePuissance pied={t.effRecente && t.effSemaines.length < 3 ? (
        <p className="mt-2 flex items-center justify-between border-t border-bordure pt-2 text-xs text-texte-3">
          <span>Efficacité aérobie ({t.effDedans ? 'home trainer' : 'dehors'})<Aide titre="Efficacité aérobie" texte={AIDES.efficacite} /></span>
          <b className="text-texte">{formatNombre(t.effRecente, 2)} W/bpm{signe(pct(t.effRecente, t.effAvant)) && <span className={sens(t.effRecente, t.effAvant, 0.03) === undefined ? 'text-texte-3' : sens(t.effRecente, t.effAvant, 0.03) ? 'text-bon' : 'text-mauvais'}> {signe(pct(t.effRecente, t.effAvant))}</span>}</b>
        </p>
      ) : undefined} />

      <CarteMoteur t={t} />

      {/* Audit visuel du 22/12/2026 : plus d'estimation « ~193 W » à côté de la CP (déroutant) ; seulement tes tests, et
          l'alerte quand tes efforts récents montrent une vraie progression */}
      {(t.tests.length >= 2 || progresse) && (
      <Carte titre="Évolution de mes tests">
        {t.tests.length === 0 ? null : (
          <>
            {t.tests.length >= 2 && (
              <GraphiqueTests tests={t.tests} />
            )}
            {premierTest && dernierTest && t.tests.length >= 2 && (
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                <Ecart libelle="W/kg" a={premierTest.wkg} b={dernierTest.wkg} decimales={2} />
                <Ecart libelle="CP (W)" a={premierTest.w} b={dernierTest.w} />
                <Ecart libelle="Poids (kg)" a={premierTest.poidsKg} b={dernierTest.poidsKg} decimales={1} inverse />
              </div>
            )}
            <p className="mt-2 text-xs text-texte-3">Depuis le {depuisJour(t.tests[0].date).toLocaleDateString('fr-FR')} · {t.tests.length} test{t.tests.length > 1 ? 's' : ''}</p>
          </>
        )}
        {progresse && (
          <p className="mt-2 text-sm font-semibold text-nutrition">
            Tes efforts récents montrent une progression : parles-en à ton entraîneur.<Aide titre="Estimation entre deux tests" texte={AIDES.cpEstimee} />
          </p>
        )}
      </Carte>
      )}


      <CarteSuiviMuscu />
      <CarteVentre />

      <Repliable titre="Répartition des zones" libelle="Voir" resume="Ton vélo des 4 dernières semaines">
        <Repartition nu />
      </Repliable>

      <Repliable titre="Historique des séances" libelle="Voir" resume={nVictoires ? `Tes séances semaine par semaine · ${nVictoires} victoire${nVictoires > 1 ? 's' : ''} ce mois-ci` : 'Tes séances, semaine par semaine'}>
        <ListeVictoires />
        <PetitesVictoires t={t} nu />
        <div className="mt-3"><Historique /></div>
      </Repliable>
    </div>
  )
}

/**
 * Tests sur un axe du temps (audit du 16/12/2026) : une graduation par semaine, pour voir l'écart réel entre deux tests ;
 * en W/kg seulement si chaque test a son poids, sinon en watts.
 */
function GraphiqueTests({ tests }: { tests: Donnees['tests'] }) {
  const enWkg = tests.every((x) => x.wkg)
  const debut = lundiDe(tests[0].date)
  const n = Math.floor(ecartJours(debut, tests[tests.length - 1].date) / 7) + 1
  const semaines = Array.from({ length: n }, (_, i) => decalerJour(debut, 7 * i))
  const valeurs = semaines.map((l) => {
    const x = [...tests].reverse().find((t) => t.date >= l && t.date <= decalerJour(l, 6))
    return x ? (enWkg ? x.wkg : x.w) : undefined
  })
  return (
    <GraphiqueLignes etiquettes={semaines.map(jj)} relier format={(v) => (enWkg ? v.toFixed(2).replace('.', ',') : String(Math.round(v)))}
      series={[{ nom: enWkg ? 'W/kg' : 'CP (W)', couleur: SERIES[1], valeurs }]} />
  )
}

/** Écart entre le premier et le dernier test (vert = progrès ; pour le poids, une baisse compte comme un progrès). */
function Ecart({ libelle, a, b, decimales = 0, inverse = false }: { libelle: string; a?: number; b?: number; decimales?: number; inverse?: boolean }) {
  const d = a !== undefined && b !== undefined ? b - a : undefined
  const bien = d !== undefined && (inverse ? d <= 0 : d >= 0)
  return (
    <div className="rounded-xl bg-surface-2 py-2">
      <p className="text-xs text-texte-3">{libelle}</p>
      <p className={`text-lg font-bold tabular-nums ${d === undefined ? '' : bien ? 'text-nutrition' : 'text-mauvais'}`}>
        {d === undefined ? '–' : `${d >= 0 ? '+' : ''}${formatNombre(d, decimales)}`}
      </p>
      {a !== undefined && b !== undefined && a !== 0 && <p className="text-[11px] text-texte-3">{signe(((b - a) / a) * 100)}</p>}
    </div>
  )
}

/** « +3 % » ; « = » quand l'écart est sous 0,5 % (pas un « +0 % » en vert) */
const signe = (n?: number) => (n === undefined ? undefined : Math.abs(n) < 0.5 ? '=' : `${n >= 0 ? '+' : ''}${Math.round(n)} %`)
const sens = (a?: number, b?: number, seuil = 0.005) => (a === undefined || !b || Math.abs((a - b) / b) < seuil ? undefined : a >= b)

function Tuile({ libelle, valeur, aide, sous, evolution, hausse }: { libelle: string; valeur: string; aide?: string; sous?: string; evolution?: string; hausse?: boolean }) {
  return (
    <div className="entree rounded-[14px] bg-surface p-3">
      <p className="flex items-center text-[13px] font-semibold text-texte-2">{libelle}{aide && <Aide titre={libelle} texte={aide} />}</p>
      <p className="chiffre mt-0.5 text-2xl">{valeur}</p>
      {evolution && <p className={`text-xs font-semibold ${hausse === undefined ? 'text-texte-3' : hausse ? 'text-bon' : 'text-mauvais'}`}>{hausse === undefined ? '' : hausse ? '▲ ' : '▼ '}{evolution}</p>}
      {sous && <p className="text-xs text-texte-3">{sous}</p>}
    </div>
  )
}


type Donnees = NonNullable<Awaited<ReturnType<typeof donneesProgres>>>

/** Petites victoires : régularité, ta dernière Z2 et ta dernière séance d'intervalles comparées aux précédentes du même type. */
function PetitesVictoires({ t, nu = false }: { t: Donnees; nu?: boolean }) {
  const [z2a, z2b] = t.victoires.z2
  const [ia, ib] = t.victoires.intervalles
  if (!t.regularite && !(z2a && z2b) && !(ia && ib)) return nu ? <p className="text-sm text-texte-3">Rien à comparer pour l'instant : il faut au moins deux séances du même type.</p> : null
  const ecart = (b: number, a: number, unite: string, inverse = false) => {
    const d = b - a
    const bien = inverse ? d < 0 : d > 0
    return <b className={d === 0 ? 'text-texte' : bien ? 'text-nutrition' : 'text-mauvais'}>{d > 0 ? '+' : ''}{formatNombre(d, unite === '%' ? 1 : 0)} {unite}</b>
  }
  const contenu = (
    <>
      <ul className="space-y-2 text-sm text-texte-2">
        {t.regularite && (
          <li>Régularité (4 semaines) : <b className="text-texte">{t.regularite.faites}/{t.regularite.prevues}</b> séances prévues faites.</li>
        )}
        {z2a && z2b && (
          <li>
            Z2 du {jj(z2b.date)} ({duree(z2b.dureeMin)}) vs {jj(z2a.date)} : {ecart(z2b.w, z2a.w, 'W')} {Math.round(z2b.fc - z2a.fc) === 0 ? 'au même cœur' : <>pour {ecart(z2b.fc, z2a.fc, 'bpm', true)}</>}
            {z2a.decouplage !== undefined && z2b.decouplage !== undefined && <> · dérive {z2a.decouplage.toFixed(1).replace('.', ',').replace('-', '−')} → {z2b.decouplage.toFixed(1).replace('.', ',').replace('-', '−')} %</>}.
            <span className="block text-xs text-texte-3">Plus de watts ou moins de battements pour la même sortie : tu progresses.</span>
          </li>
        )}
        {ia && ib && (
          <li>
            {ib.titre ?? 'Intervalles'} du {jj(ib.date)} vs {jj(ia.date)} : blocs à {ib.w} W ({ecart(ib.w, ia.w, 'W')})
            {ia.fc && ib.fc ? <>, FC de fin de bloc {ecart(ib.fc, ia.fc, 'bpm', true)}</> : null}
            {ia.rpe !== undefined && ib.rpe !== undefined ? <>, RPE {ia.rpe} → {ib.rpe}</> : null}.
          </li>
        )}
      </ul>
      <Aide titre="Petites victoires" texte={AIDES.victoires} />
    </>
  )
  return nu ? contenu : <Carte titre="Petites victoires">{contenu}</Carte>
}


/**
 * Data science (26/12/2026, demande de Titouan) : ton moteur sans test. Efficacité aérobie semaine par semaine,
 * durabilité (tes efforts tard dans une sortie) et « ce qui marche pour toi » (feu, nuit et séances dures tenues).
 */
function CarteMoteur({ t }: { t: Donnees }) {
  const pct = (a?: number, b?: number) => (a !== undefined && b ? ((a - b) / b) * 100 : undefined)
  const sem = t.effSemaines
  const ok = sem.length >= 3 || t.durabilite.length > 0 || t.ceQuiMarche
  if (!ok) return null
  // Axe des 12 semaines, une graduation par semaine (les semaines sans sortie restent vides)
  const lundis = sem.length ? Array.from({ length: Math.round(ecartJours(sem[0].lundi, sem.at(-1)!.lundi) / 7) + 1 }, (_, i) => decalerJour(sem[0].lundi, i * 7)) : []
  const parLundi = new Map(sem.map((x) => [x.lundi, x.ef]))
  const DUREE: Record<number, string> = { 300: '5′', 1200: '20′' }
  return (
    <Carte titre="Mon moteur">
      {sem.length >= 3 && (
        <>
          <p className="flex items-baseline justify-between gap-2 text-sm text-texte-2">
            <span>Watts par battement · {t.effDedans ? 'home trainer' : 'dehors'}<Aide titre="Watts par battement" texte={AIDES.efficaciteSemaines} /></span>
            {t.effRecente && <b className="shrink-0 text-texte">{formatNombre(t.effRecente, 2)}{signe(pct(t.effRecente, t.effAvant)) && <span className={sens(t.effRecente, t.effAvant, 0.03) === undefined ? 'text-texte-3' : sens(t.effRecente, t.effAvant, 0.03) ? 'text-bon' : 'text-mauvais'}> {signe(pct(t.effRecente, t.effAvant))}</span>}</b>}
          </p>
          <GraphiqueLignes etiquettes={lundis.map(jj)} relier format={(v) => v.toFixed(2).replace('.', ',')}
            series={[{ nom: 'W/bpm', couleur: SERIES[0], valeurs: lundis.map((l) => parLundi.get(l)) }]} />
        </>
      )}
      <div className={sem.length >= 3 ? 'mt-3 border-t border-bordure pt-3' : ''}>
        <p className="text-sm text-texte-2">Durabilité : tes efforts tard dans une sortie<Aide titre="Durabilité" texte={AIDES.durabilite} /></p>
        {t.durabilite.length ? t.durabilite.map((l) => (
          <div key={`${l.seuil}-${l.duree}`} className="mt-1 flex items-baseline justify-between gap-2 text-sm">
            <span className="text-texte-2">{DUREE[l.duree]} après {t.poidsKg ? `${formatNombre(Math.round((l.seuil * t.poidsKg) / 50) * 50)} kJ` : `${l.seuil} kJ/kg`}</span>
            <span><b>{l.apres} W</b> <span className={l.pct >= 95 ? 'text-bon' : l.pct >= 90 ? 'text-texte-2' : 'text-mauvais'}>· {Math.round(l.pct)} %</span></span>
          </div>
        )) : <p className="mt-1 text-xs text-texte-3">Pas encore de vrai effort tard dans une sortie (12 dernières semaines) : il apparaîtra avec un bloc en fin de sortie longue ou une course.</p>}
      </div>
      {t.ceQuiMarche && (
        <div className="mt-3 border-t border-bordure pt-3">
          <p className="text-sm text-texte-2">Ce qui marche pour toi : séances dures tenues<Aide titre="Ce qui marche pour toi" texte={AIDES.ceQuiMarche} /></p>
          {t.ceQuiMarche.lignes.map((l) => (
            <div key={l.cle} className="mt-1 flex items-baseline justify-between gap-2 text-sm">
              <span className="text-texte-2">{l.libelle}</span>
              <span><b>{l.tenues}/{l.n}</b> <span className="text-texte-3">· {Math.round((l.tenues / l.n) * 100)} %</span></span>
            </div>
          ))}
          <p className="mt-1 text-xs text-texte-3">Sur tes {t.ceQuiMarche.total} séances dures des 6 derniers mois.</p>
        </div>
      )}
    </Carte>
  )
}
