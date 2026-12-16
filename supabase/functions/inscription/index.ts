// Fonction serveur Supabase « inscription » (Deno). Garde ce nom pour les appareils déjà installés.
// Depuis le 7/12/2026, plus d'inscription libre. Routes :
//   /inscription/supprimer-compte (connecté) → supprime le compte et TOUTES ses données (RGPD, art. 17) :
//                                              données, clé Intervals, rappels effacés en cascade
//   /inscription/inviter (connecté, entraîneur) { email, prenom } → crée le compte de l'élève (sans mot de passe), la
//                                              paire entraîneur / élève (coaching), et rend un lien à code unique (14 j)
//   /inscription/inviter-serveur (en-tête secret « x-coach-cron », table secret_cron) { email, prenom, coach_id } → la
//                                              même chose, lancée depuis le serveur (invitation envoyée par Claude)
//   /inscription/infos { code }               → prénom et e-mail de l'invitation (écran « Choisis ton mot de passe »)
//   /inscription/activer { code, motDePasse } → pose le mot de passe choisi par l'élève (une seule fois)
// Le code n'est gardé que haché (sql/16, table invitations). Aucun e-mail n'est envoyé par Supabase : l'entraîneur
// envoie lui-même le lien depuis l'appli (le serveur d'e-mails par défaut de Supabase n'écrit qu'aux membres du projet).
//
// Aucun secret à ajouter : la fonction utilise la clé « service role » du projet.

import { createClient } from 'npm:@supabase/supabase-js@2'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const APPLI = 'https://titouandeoliveira16.github.io/coach/'
const JOURS_VALIDITE = 14

async function hacher(code: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('')
}
function nouveauCode() {
  const o = crypto.getRandomValues(new Uint8Array(18))
  return btoa(String.fromCharCode(...o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
async function utilisateur(req: Request) {
  const jeton = req.headers.get('authorization')?.replace(/^Bearer /, '')
  const { data } = jeton ? await admin.auth.getUser(jeton) : { data: { user: null } }
  return data.user
}
/** Invitation valable (pas utilisée, pas expirée) pour ce code, ou rien. */
async function invitation(code: unknown) {
  if (typeof code !== 'string' || code.length < 16 || code.length > 64) return null
  const { data } = await admin.from('invitations').select('*').eq('code_hash', await hacher(code)).maybeSingle()
  if (!data || data.utilisee_le || Date.parse(data.expire_le) < Date.now()) return null
  return data as { code_hash: string; athlete_id: string; email: string; prenom: string }
}

const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const route = new URL(req.url).pathname.split('/').pop()
  try {
    const corps = await req.json().catch(() => ({})) as Record<string, unknown>
    if (route === 'supprimer-compte') {
      const user = await utilisateur(req)
      if (!user) return json({ erreur: 'Connecte-toi d’abord.' }, 401)
      // Les tables liées au compte (donnees, intervals_cles, push_abonnements, coachs…) sont effacées en cascade
      const { error } = await admin.auth.admin.deleteUser(user.id)
      if (error) throw error
      return json({ ok: true })
    }
    if (route === 'inviter' || route === 'inviter-serveur') {
      let user: { id: string } | null = null
      if (route === 'inviter-serveur') {
        const { data: sc } = await admin.from('secret_cron').select('valeur').eq('id', 1).single()
        if (!sc?.valeur || req.headers.get('x-coach-cron') !== sc.valeur) return json({ erreur: 'Refusé.' }, 401)
        user = typeof corps.coach_id === 'string' ? { id: corps.coach_id } : null
      } else user = await utilisateur(req)
      if (!user) return json({ erreur: 'Connecte-toi d’abord.' }, 401)
      // Seul un entraîneur (déjà relié à un élève) invite ; son prénom d'entraîneur est repris
      const { data: siens } = await admin.from('coaching').select('nom_coach').eq('coach_id', user.id).limit(1)
      if (!siens?.length) return json({ erreur: 'Seul un entraîneur peut inviter un élève.' }, 403)
      const email = String(corps.email ?? '').trim().toLowerCase()
      const prenom = String(corps.prenom ?? '').trim().slice(0, 40)
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !prenom) return json({ erreur: 'Il faut son prénom et une adresse e-mail valide.' }, 400)
      // Compte déjà créé (invitation renvoyée) : on le reprend s'il n'a jamais été activé
      let athleteId: string | undefined
      const { data: cree, error } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { prenom } })
      if (cree?.user) athleteId = cree.user.id
      else {
        const { data: anciennes } = await admin.from('invitations').select('athlete_id, utilisee_le').eq('email', email).eq('coach_id', user.id)
        if (!anciennes?.length || anciennes.some((a) => a.utilisee_le)) return json({ erreur: error?.message?.includes('already') ? 'Cette adresse a déjà un compte.' : 'Compte impossible à créer.' }, 409)
        athleteId = anciennes[0].athlete_id
        await admin.from('invitations').delete().eq('email', email).eq('coach_id', user.id)
      }
      // Une étape ratée après la création du compte (audit du 16/12/2026) : le compte tout neuf est retiré, sinon
      // l'adresse restait bloquée (« déjà un compte ») et l'élève impossible à réinviter
      const annuler = async (e: unknown) => {
        if (cree?.user) await admin.auth.admin.deleteUser(cree.user.id).catch(() => {})
        throw e
      }
      const { error: e2 } = await admin.from('coaching').upsert({ coach_id: user.id, athlete_id: athleteId, nom_coach: siens[0].nom_coach, nom_athlete: prenom }, { onConflict: 'coach_id,athlete_id' })
      if (e2) await annuler(e2)
      const code = nouveauCode()
      const { error: e3 } = await admin.from('invitations').insert({
        code_hash: await hacher(code), coach_id: user.id, athlete_id: athleteId, email, prenom,
        expire_le: new Date(Date.now() + JOURS_VALIDITE * 86_400_000).toISOString(),
      })
      if (e3) await annuler(e3)
      return json({ lien: `${APPLI}?invitation=${code}`, jours: JOURS_VALIDITE })
    }
    if (route === 'infos') {
      const inv = await invitation(corps.code)
      if (!inv) return json({ erreur: 'Ce lien n’est plus valable : demande un nouveau lien à ton entraîneur.' }, 404)
      return json({ prenom: inv.prenom, email: inv.email })
    }
    if (route === 'activer') {
      const inv = await invitation(corps.code)
      if (!inv) return json({ erreur: 'Ce lien n’est plus valable : demande un nouveau lien à ton entraîneur.' }, 404)
      const motDePasse = String(corps.motDePasse ?? '')
      if (motDePasse.length < 8 || motDePasse.length > 72) return json({ erreur: 'Choisis un mot de passe de 8 caractères au moins.' }, 400)
      const { error } = await admin.auth.admin.updateUserById(inv.athlete_id, { password: motDePasse })
      if (error) return json({ erreur: error.message.includes('weak') ? 'Ce mot de passe est trop simple : choisis-en un autre.' : 'Mot de passe refusé : choisis-en un autre.' }, 400)
      await admin.from('invitations').update({ utilisee_le: new Date().toISOString() }).eq('code_hash', inv.code_hash)
      return json({ email: inv.email })
    }
    return json({ erreur: 'Route inconnue.' }, 404)
  } catch (e) {
    console.error('inscription', route, (e as Error).message)
    return json({ erreur: 'Une erreur est survenue sur le serveur : réessaie dans un moment.' }, 500)
  }
})
