import { Aide } from '../../../core/ui/Aide'
import { COULEUR_A_FOND, COULEURS_ZONES, couleurPctCP, couleurW } from '../../../core/zones'
import { AIDES } from '../aides'
import { tempsLimite } from '../../../metrics/col'
import { deplier, type Etape } from '../../../metrics/programme'
import { useReglagesEntrainement } from '../reglagesEntrainement'
import { CP_DEFAUT } from './envois'
import { decouperSeance, dureeCourte, ligneRepetition, lignesPartie, type LigneSimple } from './lignesDeroule'
import type { ReactNode } from 'react'

const horloge = (sec: number) => {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return h ? `${h}h${String(m).padStart(2, '0')}` : `${m}'${s ? String(s).padStart(2, '0') : '00'}`
}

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
  // Le cœur de la séance ressort, le reste est plus pâle (1/1/2027)
  const d = decouperSeance(etapes)
  const pale = (e: Etape) => !!d && (e.debutSec < d.debutCoeur || e.debutSec >= d.finCoeur)
  return (
    <>
      <svg viewBox="0 0 1000 60" preserveAspectRatio="none" className={`monte-svg mt-2 block w-full rounded-lg bg-surface-2 ${extensible ? 'h-auto min-h-8 flex-1' : 'h-14'}`} aria-hidden>
        {blocs.map((e, i) => {
          const h = e.w ? Math.max(0.12, e.w / wMax) * 56 : aFond(e) ? 56 : 20
          return <rect key={i} x={departs[i]} y={60 - h} width={Math.max(largeurs[i] - 1, aFond(e) ? 6 : 1)} height={h} rx="3" fill={couleur(e, cpW, zones)} opacity={pale(e) ? 0.45 : 1} style={{ animationDelay: `${Math.min(i * 12, 500)}ms` }} />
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
const estZ2Simple = (e: Etape) => e.libelle === 'Z2' || /^Z2/.test(e.controle ?? '')
const sousDe1 = (e: Etape) => e.repetition?.etapes[0] ?? e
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
      {(() => {
        const d = decouperSeance(etapes)
        const col = (e: { w?: number; libelle: string }) => couleur(e, cpW, r.zonesVelo)
        const watts = (c: { w?: number; wMin?: number; wMax?: number; libelle: string }, wFin?: number) =>
          wFin !== undefined && c.w !== undefined ? `${Math.min(c.w, wFin)}→${Math.max(c.w, wFin)} W` : c.wMin && c.wMax ? `${c.wMin}-${c.wMax} W` : c.w ? `${c.w} W` : aFond(c) ? 'à fond' : ''
        // Détails d'un effort : repère de cadence, temps limite à ces watts (modèle CP + W′)
        const details = (c: { w?: number; dureeSec: number; cadence?: string }, aide: boolean): ReactNode => {
          const tte = c.w && r.wPrimeKj ? tempsLimite(c.w, cpW, r.wPrimeKj) : undefined
          return (<>
            {c.cadence && <span className="block text-xs text-texte-3">↻ repère {c.cadence} tr/min</span>}
            {tte !== undefined && tte > c.dureeSec && tte <= 1200 && (
              <span className="block text-xs text-texte-3">⏱ à ces watts, tu tiendrais environ {tte >= 90 ? `${Math.round(tte / 60)} min` : `${Math.round(tte)} s`} à fond{aide && <Aide titre="Temps limite" texte={AIDES.tte} />}</span>
            )}
          </>)
        }
        // Une ligne d'échauffement ou de fin : « Z2 · 24′ », les pauses souples dessous, les watts à droite
        const ligne = (l: LigneSimple, k: number) => {
          const rep = l.etape?.repetition ? ligneRepetition(l.etape) : undefined
          const c = rep?.effort ?? l
          return (
            <li key={k} className="flex items-baseline gap-2 py-1">
              <span className="min-w-0 flex-1">
                {rep ? rep.titre : l.libelle}<span className="text-texte-3"> · {dureeCourte(l.dureeSec)}</span>
                {l.libelle.startsWith('Souffle') && <Aide titre="Échauffement" texte={AIDES.echauffement} />}
                {(rep?.sous ?? l.souples) && <span className="block text-xs text-texte-3">{rep?.sous ?? l.souples}</span>}
              </span>
              <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums" style={{ color: col(c) }}>{rep && /à fond$/.test(rep.titre) ? '' : watts(c, l.wFin)}</span>
            </li>
          )
        }
        const partie = (titre: string, e: Etape[]) => {
          const lignes = lignesPartie(e, horloge)
          if (!lignes.length) return null
          const total = e.reduce((t, x) => t + x.dureeSec, 0)
          return (
            <div className="py-2">
              {titre && <p className="text-[13px] font-bold text-texte-2">{titre} · {dureeCourte(total)}</p>}
              <ul className="mt-0.5">{lignes.map(ligne)}</ul>
            </div>
          )
        }
        if (!d) return <div className="mt-1 text-sm">{partie('', etapes)}</div>
        // Cœur : chaque série d'efforts en gros, ses watts, sa récup ; l'heure de départ de chaque bloc s'ils sont peu
        // nombreux et longs (≥ 3′)
        const reps = d.coeur.filter((e) => e.repetition).map((e) => ({ e, l: ligneRepetition(e) }))
        const seul = d.coeur.length === 1 && reps.length === 1
        const effort = reps[0]?.l.effort ?? d.coeur.map((e) => sousDe1(e)).reduce((a, b) => ((b.w ?? 0) > (a.w ?? 0) ? b : a))
        const departs = deplier(d.coeur).filter((x) => x.dureeSec >= 180 && (reps.length ? reps.some(({ l }) => l.effort.libelle === x.libelle && l.effort.w === x.w) : x.w === effort.w))
        const teinte = col(effort)
        // Plus de fond gris autour (audit du 2/1/2027 : carte dans une carte) : seul le cœur reste encadré
        return (
          <div className="mt-1 text-sm">
            {partie('Échauffement', d.avant)}
            <div className="-mx-1 rounded-xl border-[1.5px] px-3 py-2.5" style={{ borderColor: `${teinte}8c`, background: `${teinte}1a` }}>
              <p className="text-[13px] font-bold" style={{ color: teinte }}>Cœur de séance · {dureeCourte(d.finCoeur - d.debutCoeur)}</p>
              {d.coeur.map((e, k) => {
                const rep = e.repetition ? ligneRepetition(e) : undefined
                const c = rep?.effort ?? e
                if (!rep && (estZ2Simple(e) || /^souple/i.test(e.libelle))) return <p key={k} className="text-xs text-texte-3">{e.libelle} · {dureeCourte(e.dureeSec)}</p>
                return (
                  <div key={k} className={k ? 'mt-1.5' : 'mt-1'}>
                    <p className="flex items-baseline gap-2">
                      <b className={seul ? 'text-[26px] font-extrabold leading-tight' : 'text-base'} style={rep && /à fond$/.test(rep.titre) ? { color: col(c) } : undefined}>{rep ? rep.titre : `${e.libelle} · ${dureeCourte(e.dureeSec)}`}</b>
                      {!(rep && /à fond$/.test(rep.titre)) && <span className={`whitespace-nowrap font-bold tabular-nums ${seul ? 'text-[17px]' : ''}`} style={{ color: col(c) }}>{watts(c)}</span>}
                    </p>
                    {rep?.sous && <span className="block text-[13px] text-texte-2">{rep.sous}</span>}
                    {details(c, k === d.coeur.findIndex((x) => x.repetition || !estZ2Simple(x)))}
                  </div>
                )
              })}
              {departs.length >= 2 && departs.length <= 6 && (
                <div className="mt-2 flex gap-1.5">
                  {departs.map((x, k) => (
                    <div key={k} className="flex-1 rounded-lg bg-surface py-1 text-center text-xs text-texte-3">Bloc {k + 1}<b className="block text-[15px] tabular-nums text-texte">{Math.floor(x.debutSec / 3600)} h {String(Math.floor((x.debutSec % 3600) / 60)).padStart(2, '0')}</b></div>
                  ))}
                </div>
              )}
            </div>
            {partie('Fin', d.apres)}
          </div>
        )
      })()}
    </>
  )
}
