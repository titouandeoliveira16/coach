import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Bouton } from '../../../core/ui/Bouton'
import { Carte } from '../../../core/ui/Carte'
import { ChampHeures } from '../../../core/ui/ChampHeures'
import { ChampNombre } from '../../../core/ui/ChampNombre'
import { ChoixNote, COULEURS_NOTE } from '../../../core/ui/ChoixNote'
import { aujourdhui } from '../../../core/dates'
import { formatNombre, lireNombre } from '../../../core/format'
import type { MesureMatin } from '../types'
import { QUESTIONS, enregistrerMesure } from './donnees'
import { useSansMontre } from './NoteSansMontre'
import { useReglage } from '../../../core/reglages'
import { enregistrerPesee, lireSansPesee, marquerSansPesee, peseesValides } from './pesees'

const MONTRES = ['Garmin', 'COROS', 'Suunto', 'Polar', 'Wahoo']

/**
 * Formulaire du matin : chiffres de la montre, 5 pastilles de ressenti, puis la pesée (un poids ou « pas de pesée »,
 * 5/12/2026 : avant, deux boutons en bas de l'écran).
 * Objectif : moins de 15 secondes.
 */
export function SaisieMatin({ existante, onTermine }: { existante?: MesureMatin; onTermine: () => void }) {
  const [m, setM] = useState<Omit<MesureMatin, 'modifieLe'>>(existante ?? { date: aujourdhui() })
  // Une valeur changée à la main n'est plus remplacée par la montre aux imports suivants
  // Chiffres de la montre arrivés pendant la saisie (audit du 16/12/2026) : ajoutés sans effacer tes réponses en cours
  useEffect(() => {
    if (!existante) return
    setM((x) => {
      const plus: Partial<MesureMatin> = {}
      const importes = (existante.importes ?? []).filter((k) => x[k] === undefined || x.importes?.includes(k))
      for (const k of importes) if (x[k] !== existante[k]) plus[k] = existante[k]
      if (existante.pas !== undefined && x.pas !== existante.pas) plus.pas = existante.pas
      return Object.keys(plus).length ? { ...x, ...plus, importes: [...new Set([...(x.importes ?? []), ...importes])] } : x
    })
  }, [existante])
  const changer = (changements: Partial<MesureMatin>) => setM((x) => ({ ...x, ...changements, ...(x.importes ? { importes: x.importes.filter((k) => !(k in changements)) } : {}) }))
  // Ta montre (profil sportif → Mes appareils), pas « ta Garmin » pour tout le monde
  const [ps] = useReglage<{ appareils?: string[] }>('profil-sportif', {})
  const montre = ps.appareils?.find((a) => MONTRES.includes(a))
  // Pas de montre la nuit (questionnaire d'arrivée) : pas de case VFC, impossible à mesurer sans montre (audit du 13/12/2026)
  const [questionnaire] = useReglage<{ reponses?: { montreNuit?: string } }>('questionnaire', {})
  // Aucune VFC depuis 14 jours (28/12/2026) : même chose, la case VFC ne sert à rien
  const sansMontre = useSansMontre()
  const sansVfc = m.vfcMs === undefined && (sansMontre || (questionnaire.reponses?.montreNuit !== undefined && questionnaire.reponses.montreNuit !== 'Oui'))

  // Saisie plus courte (rapport designer du 3/12/2026) : une question à la fois ; celles déjà répondues tiennent sur
  // une ligne (toucher pour corriger) ; les chiffres de la montre déjà reçus aussi
  const [edite, setEdite] = useState<string>()
  const [chiffresOuverts, setChiffresOuverts] = useState(false)
  // Résumé replié seulement si les chiffres étaient déjà là à l'ouverture (montre, ou saisie rouverte) : sinon la carte se
  // repliait en quittant la case des heures, avant de pouvoir taper les minutes (9/12/2026)
  const [chiffresRecus] = useState(() => m.vfcMs !== undefined && m.fcRepos !== undefined && m.sommeilH !== undefined)
  const enCours = QUESTIONS.find((q) => q.cle === edite) ?? QUESTIONS.find((q) => m[q.cle] === undefined)
  const repondues = QUESTIONS.filter((q) => m[q.cle] !== undefined && q !== enCours)
  // Pesée : dernière étape, déjà faite si le poids du jour (ou « pas de pesée ») est enregistré. Refaite le 1/1/2027
  // (retour de Titouan) : case vide (le dernier poids écrit en dessous), « Valider » enregistre tout le matin d'un coup
  const peseeBase = useLiveQuery(async () => {
    const [derniere] = await peseesValides()
    const sans = (await lireSansPesee()).includes(aujourdhui())
    return { duJour: derniere?.date === aujourdhui() ? derniere.poidsKg : undefined, dernier: derniere?.poidsKg, sans }
  })
  const [pesee, setPesee] = useState<number | 'sans'>()
  const peseeActuelle = pesee ?? (peseeBase?.sans ? 'sans' : peseeBase?.duJour)
  const [kgTexte, setKgTexte] = useState<string>()
  const texteKg = kgTexte ?? (typeof peseeActuelle === 'number' ? formatNombre(peseeActuelle, 1) : '')
  const kgLu = lireNombre(texteKg)
  const kgValide = kgLu !== undefined && kgLu >= 30 && kgLu <= 250 ? Math.round(kgLu * 10) / 10 : undefined
  const peseeEnCours = !enCours && peseeBase !== undefined && (edite === 'poids' || peseeActuelle === undefined)
  const nEtapes = QUESTIONS.length + 1
  const fini = !enCours && !peseeEnCours
  const enregistrerTout = async (p: number | 'sans' | undefined = pesee) => {
    await enregistrerMesure(m)
    if (typeof p === 'number' && p !== peseeBase?.duJour) await enregistrerPesee(aujourdhui(), p)
    if (p === 'sans' && !peseeBase?.sans) await marquerSansPesee(aujourdhui(), true)
    onTermine()
  }
  const heures = (h: number) => `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}`

  return (
    <Carte titre="Ton matin">
      {chiffresRecus && !chiffresOuverts ? (
        <button type="button" onClick={() => setChiffresOuverts(true)} className="presse flex w-full items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-left text-sm">
          <span className="whitespace-nowrap"><span className="text-texte-3">VFC</span> <b>{m.vfcMs}</b> · <span className="text-texte-3">pouls</span> <b>{m.fcRepos}</b> · <span className="text-texte-3">nuit</span> <b>{heures(m.sommeilH!)}</b></span>
          <span className="shrink-0 text-xs font-semibold text-accent">Modifier</span>
        </button>
      ) : (
        <>
          <p className="mb-1 text-xs text-texte-3">
            {sansVfc ? 'Pouls au repos : au réveil, encore allongé, 1 minute au calme (ceinture cardio, ou compte 30 secondes au poignet × 2).' : montre === 'Garmin' || !montre ? 'Garmin Connect → Statut VFC (moyenne de la nuit) et FC au repos (ou l’appli de ta montre).' : `L'appli ${montre} → VFC de la nuit et FC au repos.`}
          </p>
          {!sansVfc && <ChampNombre libelle="VFC" unite="ms" decimales={0} min={10} max={250} valeur={m.vfcMs} onValider={(v) => changer({ vfcMs: v })} />}
          <ChampNombre libelle="Pouls au repos" unite="bpm" decimales={0} min={30} max={110} valeur={m.fcRepos} onValider={(v) => changer({ fcRepos: v })} />
          <ChampHeures libelle="Durée de sommeil" valeur={m.sommeilH} onValider={(v) => changer({ sommeilH: v })} />
        </>
      )}

      <div className="mt-2 border-t border-bordure pt-2">
        {(repondues.length > 0 || (peseeActuelle !== undefined && !peseeEnCours)) && (
          <div className="flex flex-wrap gap-1.5 py-1">
            {repondues.map((q) => (
              <button key={q.cle} type="button" onClick={() => setEdite(q.cle)} className="presse flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1.5 text-[13px] text-texte-2">
                {q.libelle} <b className="rounded-full px-1.5 text-encre" style={{ background: COULEURS_NOTE[m[q.cle]! - 1] }}>{m[q.cle]}</b>
              </button>
            ))}
            {peseeActuelle !== undefined && !peseeEnCours && (
              <button type="button" onClick={() => setEdite('poids')} className="presse flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1.5 text-[13px] text-texte-2">
                {peseeActuelle === 'sans' ? 'Pas de pesée' : <>Poids <b className="text-texte">{formatNombre(peseeActuelle, 1)} kg</b></>}
              </button>
            )}
          </div>
        )}
        {enCours && (
          <>
            <p className="pt-1 text-xs text-texte-3">Question {QUESTIONS.indexOf(enCours) + 1} sur {nEtapes}</p>
            <ChoixNote key={enCours.cle} libelle={enCours.libelle} bornes={enCours.bornes} valeur={m[enCours.cle]}
              onChoisir={(n) => { changer({ [enCours.cle]: n }); if (n !== undefined) setEdite(undefined) }} />
          </>
        )}
        {peseeEnCours && (
          <>
            <p className="pt-1 text-xs text-texte-3">Question {nEtapes} sur {nEtapes} · le matin, à jeun</p>
            <label className="flex items-center justify-between gap-3 py-1.5">
              <span className="text-texte-2">Poids</span>
              <span className="flex items-center gap-2">
                <input inputMode="decimal" value={texteKg} onChange={(e) => setKgTexte(e.target.value)} aria-label="Poids du jour en kg"
                  className="w-24 rounded-lg border border-bordure bg-surface-2 px-3 py-2 text-right text-lg font-semibold outline-none focus:border-accent" />
                <span className="w-10 text-sm text-texte-3">kg</span>
              </span>
            </label>
            {peseeBase?.dernier !== undefined && peseeActuelle === undefined && <p className="text-right text-xs text-texte-3">Dernière pesée : {formatNombre(peseeBase.dernier, 1)} kg</p>}
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={kgValide === undefined} onClick={() => { setPesee(kgValide); void enregistrerTout(kgValide) }}
                className="presse min-h-11 flex-1 rounded-xl bg-accent text-sm font-semibold text-encre disabled:opacity-40">
                Valider
              </button>
              <button type="button" onClick={() => { setPesee('sans'); void enregistrerTout('sans') }}
                className="presse min-h-11 flex-1 rounded-xl border border-bordure text-sm font-semibold text-texte-2">
                Pas de pesée
              </button>
            </div>
          </>
        )}
      </div>

      {/* Sans aucune note, « Enregistrer sans finir » ramenait au même formulaire (audit du 16/12/2026) : il n'apparaît
          qu'avec au moins une réponse */}
      {(fini || (!peseeEnCours && QUESTIONS.some((q) => m[q.cle] !== undefined))) && <Bouton
        className="mt-3"
        variante={fini ? undefined : 'secondaire'}
        onClick={() => void enregistrerTout()}
      >
        {fini ? 'Enregistrer' : 'Enregistrer sans finir'}
      </Bouton>}
    </Carte>
  )
}
