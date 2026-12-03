import type { FichierImport } from './importer'
import type { Compte, Mouvement } from './types'

/**
 * Import d'un relevé de banque au format CSV (3/12/2026) : le fichier « Exporter mes opérations » de n'importe quelle
 * banque. Aucune connexion à la banque : le fichier reste sur le téléphone. On reconnaît les colonnes (date, libellé,
 * montant ou débit / crédit), le séparateur (; , ou tabulation) et la virgule décimale. Une catégorie est proposée
 * d'après le libellé : d'abord ce que tu as déjà choisi pour un libellé semblable, puis quelques enseignes connues.
 */

/** Libellé ramené à l'essentiel : « CB CARREFOUR CITY 12/11 » et « CARTE X1234 CARREFOUR CITY » → « CARREFOUR CITY ». */
export function cleLibelle(libelle: string) {
  const mots = libelle
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((m) => m.length > 1 && !/\d/.test(m) && !BRUIT.has(m))
  return mots.slice(0, 2).join(' ')
}
const BRUIT = new Set(['CB', 'CARTE', 'PRLV', 'PRELEVEMENT', 'SEPA', 'VIR', 'VIREMENT', 'PAIEMENT', 'ACHAT', 'RETRAIT', 'DAB',
  'FACTURE', 'FACT', 'INST', 'INSTANTANE', 'EUROPEEN', 'RECU', 'EMIS', 'DE', 'DU', 'LA', 'LE', 'DES', 'ET', 'EN', 'PAR', 'POUR', 'SAS', 'SA', 'SARL', 'FR', 'WWW', 'COM'])

/** Enseignes courantes → catégorie (identifiants des catégories de départ). Le premier mot trouvé l'emporte. */
const ENSEIGNES: [RegExp, string][] = [
  [/CARREFOUR|LECLERC|AUCHAN|LIDL|INTERMARCHE|SUPER U|HYPER U|MONOPRIX|FRANPRIX|ALDI|CASINO|NETTO|GRAND FRAIS|PICARD|BIOCOOP/, 'courses'],
  [/SPOTIFY/, 'abonnements-spotify'],
  [/APPLE/, 'abonnements-apple'],
  [/FREEBOX|LIVEBOX|BBOX/, 'maison-internet'],
  [/FREE MOBILE|BOUYGUES|SFR|SOSH|ORANGE|RED BY/, 'abonnements-telephone'],
  [/EDF|ENGIE|TOTALENERGIES|VEOLIA/, 'maison-energie'],
  [/ESSO|SHELL|TOTAL|AVIA|STATION|CARBURANT/, 'transport-carburant'],
  [/SNCF|SANEF|APRR|VINCI|PEAGE|RATP|TCL|UBER|BLABLACAR|PARKING/, 'transport-peage'],
  [/NORAUTO|FEU VERT|SPEEDY|MIDAS|GARAGE/, 'transport-entretien'],
  [/PHARMACIE|DOCTOLIB|MEDECIN|DENTISTE|KINE/, 'sante-sante'],
  [/COIFF/, 'sante-coiffeur'],
  [/COTISATION|COMMISSION|FRAIS|AGIOS/, 'banque-frais'],
  [/MCDO|MC DO|BURGER|KFC|RESTAU|PIZZ|SUSHI|DELIVEROO|UBER EATS|BRASSERIE|CAFE|BAR /, 'sorties-restaurant'],
  [/CINEMA|PATHE|GAUMONT|UGC|CGR/, 'sorties-cinema'],
  [/DECATHLON|ALLTRICKS|ZWIFT|STRAVA|PROBIKESHOP|INTERSPORT|GO SPORT|CYCLES/, 'sport'],
  [/ZARA|KIABI|CELIO|JULES|PRIMARK|UNIQLO|NIKE|ADIDAS/, 'shopping-vetements'],
  [/FNAC|CULTURA|LIBRAIRIE/, 'shopping-livres'],
  [/AMAZON|LEROY MERLIN|IKEA|CASTORAMA|BRICO/, 'maison-equipement'],
  [/AIRBNB|BOOKING|HOTEL|RYANAIR|EASYJET|AIR FRANCE/, 'vacances'],
]
const REVENUS: [RegExp, string][] = [
  [/SALAIRE|PAIE|PAYE/, 'salaire'],
  [/BOURSE|CROUS|CAF/, 'bourse'],
  [/STAGE|GRATIFICATION/, 'stage'],
]

/** Ce que tu as déjà choisi : clé du libellé → catégorie du mouvement le plus récent qui l'a (tes corrections comptent). */
export function apprendre(mouvements: Mouvement[]) {
  const appris: Record<string, string> = {}
  for (const m of [...mouvements].sort((a, b) => a.date.localeCompare(b.date)))
    if (m.note && m.categorieId && m.categorieId !== 'divers' && m.categorieId !== 'autre-revenu') {
      const cle = cleLibelle(m.note)
      if (cle) appris[`${m.type}|${cle}`] = m.categorieId
    }
  return appris
}

export function suggerer(libelle: string, type: 'depense' | 'revenu', appris: Record<string, string>) {
  const cle = cleLibelle(libelle)
  if (cle && appris[`${type}|${cle}`]) return appris[`${type}|${cle}`]
  const texte = ` ${libelle.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()} `
  return (type === 'depense' ? ENSEIGNES : REVENUS).find(([r]) => r.test(texte))?.[1]
}

/** Découpe une ligne CSV (guillemets compris : "Carrefour; City" reste un seul champ). */
function champs(ligne: string, sep: string) {
  const res: string[] = []
  let cur = ''
  let guillemets = false
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i]
    if (c === '"') {
      if (guillemets && ligne[i + 1] === '"') { cur += '"'; i++ } else guillemets = !guillemets
    } else if (c === sep && !guillemets) { res.push(cur.trim()); cur = '' } else cur += c
  }
  res.push(cur.trim())
  return res
}

/** « 1 234,56 », « -12,50 € », « 12.50 », « +3,00 » → euros. undefined si vide ou illisible. */
export function lireMontant(t: string) {
  let s = t.replace(/[\s  €]|EUR/gi, '').replace(/[−–]/g, '-')
  if (!s) return undefined
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  else s = s.replace(',', '.')
  if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return undefined
  return Number(s)
}

/** « 15/11/2026 », « 15/11/26 », « 15-11-2026 », « 15.11.2026 », « 2026-11-15 » → « 2026-11-15 ». */
export function lireDate(t: string) {
  let m = t.trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = t.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/)
  if (!m) return undefined
  const an = m[3].length === 2 ? `20${m[3]}` : m[3]
  const date = `${an}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  const d = new Date(`${date}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date ? date : undefined
}

const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export interface LectureCsv {
  fichier: FichierImport
  /** Lignes du fichier qu'on n'a pas su lire (montant ou date illisible) */
  ignorees: number
  /** Lignes sans catégorie trouvée (iront dans « À catégoriser ») */
  aCategoriser: number
}

/**
 * Lit le CSV d'une banque. Les mouvements vont sur le compte courant ; un libellé qui parle d'un livret devient un
 * virement vers (ou depuis) ton premier livret. Lève une erreur claire si les colonnes ne sont pas trouvées.
 */
export function lireCsv(texte: string, appris: Record<string, string> = {}, comptes: Compte[] = []): LectureCsv {
  const lignes = texte.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim())
  // Certaines banques mettent quelques lignes d'infos avant les titres des colonnes
  const iTitres = lignes.findIndex((l) => /date/i.test(l) && /(libell|montant|d[ée]bit|cr[ée]dit|description|intitul|op[ée]ration)/i.test(l))
  if (iTitres < 0) throw new Error('Colonnes introuvables : il faut au moins une date, un libellé et un montant (ou débit / crédit).')
  const t = lignes[iTitres]
  const sep = [';', '\t', ','].map((s) => [s, t.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  const titres = champs(t, sep).map(sansAccents)
  const col = (r: RegExp, sauf?: number) => titres.findIndex((x, i) => i !== sauf && r.test(x))
  const cDate = [col(/^date (de l.)?op/), col(/^date$/), col(/date/)].find((i) => i >= 0)!
  const cLibelle = [col(/libelle|description|intitule|detail|nature|operation/, cDate), col(/^type/, cDate)].find((i) => i >= 0) ?? -1
  const cMontant = col(/montant|amount|somme/)
  const cDebit = col(/debit/)
  const cCredit = col(/credit/)
  if (cLibelle < 0 || (cMontant < 0 && cDebit < 0 && cCredit < 0)) throw new Error('Colonnes introuvables : il faut au moins une date, un libellé et un montant (ou débit / crédit).')

  const livret = comptes.find((c) => c.type === 'epargne' && !c.archive)
  const mouvements: FichierImport['mouvements'] = []
  let ignorees = 0
  let aCategoriser = 0
  for (const l of lignes.slice(iTitres + 1)) {
    const c = champs(l, sep)
    const date = lireDate(c[cDate] ?? '')
    const libelle = (c[cLibelle] ?? '').replace(/\s+/g, ' ').trim()
    let euros: number | undefined
    if (cMontant >= 0) euros = lireMontant(c[cMontant] ?? '')
    else {
      const debit = cDebit >= 0 ? lireMontant(c[cDebit] ?? '') : undefined
      const credit = cCredit >= 0 ? lireMontant(c[cCredit] ?? '') : undefined
      euros = debit ? -Math.abs(debit) : credit ? Math.abs(credit) : undefined
    }
    if (!date || euros === undefined || euros === 0) { ignorees++; continue }
    const montant = Math.round(Math.abs(euros) * 100) / 100
    if (livret && /LIVRET|LDDS?\b|\bLEP\b/i.test(sansAccents(libelle).toUpperCase())) {
      mouvements.push(euros < 0
        ? { type: 'virement', montant, date, compte: 'courant', vers: livret.id, note: libelle }
        : { type: 'virement', montant, date, compte: livret.id, vers: 'courant', note: libelle })
      continue
    }
    const type = euros < 0 ? 'depense' : 'revenu'
    const categorie = suggerer(libelle, type, appris)
    if (!categorie) aCategoriser++
    mouvements.push({ type, montant, date, compte: 'courant', ...(categorie ? { categorie } : {}), ...(libelle ? { note: libelle } : {}) })
  }
  if (!mouvements.length) throw new Error('Aucune opération lue dans ce fichier.')
  return { fichier: { mouvements }, ignorees, aCategoriser }
}

/** Texte d'un fichier : UTF-8, ou Windows-1252 (beaucoup de banques françaises) si le UTF-8 ne passe pas. */
export async function texteDuFichier(f: Blob) {
  const octets = await f.arrayBuffer()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(octets)
  } catch {
    return new TextDecoder('windows-1252').decode(octets)
  }
}
