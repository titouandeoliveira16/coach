import { Aide } from '../../../core/ui/Aide'
import { COULEUR_A_FOND, COULEURS_ZONES, couleurPctCP, couleurW } from '../../../core/zones'
import { AIDES } from '../aides'
import { tempsLimite } from '../../../metrics/col'
import { deplier, type Etape } from '../../../metrics/programme'
import { useReglagesEntrainement } from '../reglagesEntrainement'
import { CP_DEFAUT } from './envois'
import { ligneRepetition } from './lignesDeroule'

const horloge = (sec: number) => {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return h ? `${h}h${String(m).padStart(2, '0')}` : `${m}'${s ? String(s).padStart(2, '0') : '00'}`
}
const duree = (sec: number) => (sec >= 60 ? `${Math.floor(sec / 60)}'${sec % 60 ? String(sec % 60).padStart(2, '0') : ''}` : `${sec}"`)

/** Profil de la séance comme sur Zwift : une barre par étape, hauteur = watts, couleur = ta zone (Réglages → Zones). */
export function Profil({ etapes, cpW, extensible = false }: { etapes: Etape[]; cpW?: number; extensible?: boolean }) {
  const [r] = useReglagesEntrainement()
  const zones = r.zonesVelo
  // Répétitions déroulées : une barre par effort et par récup, comme sur Zwift
  const blocs = deplier(etapes).filter((e) => e.dureeSec > 0)
  const total = blocs.reduce((t, e) => t + e.dureeSec, 0)
  if (!total) return null
  const wMax = Math.max(...blocs.map((e) => e.w ?? 0), cpW ? cpW * 1.3 : 0) || 1
  const largeurs = blocs.map((e) => (e.dureeSec / total) * 1000)
  const departs = largeurs.map((_, i) => largeurs.slice(0, i).reduce((a, w) => a + w, 0))
  return (
    <>
      <svg viewBox="0 0 1000 60" preserveAspectRatio="none" className={`monte-svg mt-2 block w-full rounded-lg bg-surface-2 ${extensible ? 'h-auto min-h-8 flex-1' : 'h-14'}`} aria-hidden>
        {blocs.map((e, i) => {
          const h = e.w ? Math.max(0.12, e.w / wMax) * 56 : aFond(e) ? 56 : 20
          return <rect key={i} x={departs[i]} y={60 - h} width={Math.max(largeurs[i] - 1, aFond(e) ? 6 : 1)} height={h} rx="3" fill={couleur(e, cpW, zones)} style={{ animationDelay: `${Math.min(i * 12, 500)}ms` }} />
        })}
      </svg>
      {/* Légende des zones présentes (la couleur n'est jamais seule) */}
      {cpW && (
        <p className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] text-texte-3">
          {[...new Set(blocs.filter((e) => e.w || aFond(e)).map((e) => couleur(e, cpW, zones)))].map((c) => (
            <span key={c} className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm" style={{ background: c }} />{c === COULEUR_A_FOND ? 'à fond' : `Z${COULEURS_ZONES.indexOf(c as (typeof COULEURS_ZONES)[number]) + 1}`}</span>
          ))}
        </p>
      )}
    </>
  )
}

// Une étape sans watts n'est « à fond » que si elle le dit (sprint) : sinon gris neutre (16/11/2026 : une séance au seuil
// sans watts s'affichait toute « à fond »)
const aFond = (e: Pick<Etape, 'w' | 'libelle'>) => !e.w && /fond|sprint/i.test(e.libelle ?? '')
const couleur = (e: Pick<Etape, 'w' | 'libelle'>, cpW?: number, zones?: { wMax?: number }[]) => (e.w && cpW ? couleurW(e.w, cpW, zones) : aFond(e) ? couleurPctCP(undefined) : '#8b949e')

/** Déroulé minute par minute d'une séance vélo (à suivre sur le compteur), en couleurs de zones comme sur Zwift. */
export function Deroule({ etapes, sansProfil = false }: { etapes: Etape[]; sansProfil?: boolean }) {
  const [r] = useReglagesEntrainement()
  // Même CP que celle qui a servi à calculer les watts (CP provisoire tant qu'aucun test n'est saisi)
  const cpW = r.cpW ?? CP_DEFAUT
  return (
    <>
      {!sansProfil && <Profil etapes={etapes} cpW={cpW} />}
      {(() => {
        // Jargon gardé dans les séances, expliqué une fois sous le déroulé (audit rédaction du 18/11/2026)
        const txt = etapes.map((e) => [e.libelle, ...(e.repetition?.etapes.map((x) => x.libelle) ?? [])].join(' ')).join(' ')
        const mots = [
          /\bZ1\b/.test(txt) && 'Z1 : récupération, très facile',
          /\bZ2\b/.test(txt) && 'Z2 : endurance, tu peux parler en phrases',
          /\bRPE\b/.test(txt) && 'RPE : ton effort ressenti sur 10',
          /W′|W'/.test(txt) && 'W′ : ta réserve d’énergie au-dessus de ta CP',
        ].filter(Boolean)
        // « Vise la plage… » rangé dans le « ? » (audit visuel du 22/12/2026) : la phrase revenait dans chaque séance
        const plages = etapes.some((e) => e.wMin)
        return (mots.length > 0 || plages) && (
          <p className="mt-1.5 text-xs text-texte-3">
            {mots.length > 0 ? mots.join(' · ') : 'Vise la plage de watts'}
            {plages && <Aide titre="Plages et cadence" texte={`Vise la plage : c'est la moyenne de chaque répétition qui compte. ${AIDES.plagesCadence}`} />}
          </p>
        )
      })()}
      <ol className="mt-2 divide-y divide-bordure overflow-hidden rounded-xl bg-surface-2 text-sm">
        {etapes.map((e, i) => {
          // Série répétée dite simplement (7/12/2026) : « 4 sprints de 8″ à fond », la récup dessous ; couleur et watts
          // de l'effort, jamais de la récup
          const ligne = e.repetition ? ligneRepetition(e) : undefined
          const cible = ligne?.effort ?? e
          // Temps limite à ces watts (modèle CP + W′) : à quel point la répétition approche de l'échec
          const tte = cible.w && r.wPrimeKj ? tempsLimite(cible.w, cpW, r.wPrimeKj) : undefined
          return (
            <li key={i} className="flex gap-2 border-l-4 px-2.5 py-2" style={{ borderLeftColor: e.dureeSec > 0 ? couleur(cible, cpW, r.zonesVelo) : 'transparent' }}>
              <span className="w-11 shrink-0 tabular-nums text-texte-3">{horloge(e.debutSec)}</span>
              <span className="min-w-0 flex-1">
                {ligne ? <b className="font-semibold">{ligne.titre}</b> : e.libelle}
                {e.dureeSec > 0 && !ligne && <span className="text-texte-3"> · {duree(e.dureeSec)}</span>}
                {ligne?.sous && <span className="block text-xs text-texte-3">{ligne.sous}</span>}
                {e.libelle.startsWith('Souffle') && <Aide titre="Échauffement" texte={AIDES.echauffement} />}
                {cible.cadence && <span className="block text-xs text-texte-3">↻ repère {cible.cadence} tr/min</span>}
                {tte !== undefined && tte > (cible.dureeSec ?? 0) && tte <= 1200 && (
                  <span className="block text-xs text-texte-3">
                    ⏱ à ces watts, tu tiendrais environ {tte >= 90 ? `${Math.round(tte / 60)} min` : `${Math.round(tte)} s`} à fond
                    {i === etapes.findIndex((x) => (x.repetition?.etapes[0] ?? x).w === cible.w) && <Aide titre="Temps limite" texte={AIDES.tte} />}
                  </span>
                )}
              </span>
              {e.dureeSec > 0 && <span className="shrink-0 font-semibold tabular-nums" style={{ color: couleur(cible, cpW, r.zonesVelo) }}>{cible.wMin && cible.wMax ? `${cible.wMin}-${cible.wMax} W` : cible.w ? `${cible.w} W` : aFond(cible) ? 'à fond' : ''}</span>}
            </li>
          )
        })}
      </ol>
    </>
  )
}
