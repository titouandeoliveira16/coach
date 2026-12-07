// Fonction serveur Supabase « inscription » (Deno). Garde ce nom pour les appareils déjà installés.
// Depuis le 7/12/2026, plus d'inscription par code (tables des codes supprimées) : il ne reste que
//   /inscription/supprimer-compte (connecté) → supprime le compte et TOUTES ses données (RGPD, art. 17) :
//                                              données, clé Intervals, rappels effacés en cascade
//
// Aucun secret à ajouter : la fonction utilise la clé « service role » du projet.

import { createClient } from 'npm:@supabase/supabase-js@2'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const route = new URL(req.url).pathname.split('/').pop()
  try {
    if (route === 'supprimer-compte') {
      const jeton = req.headers.get('authorization')?.replace(/^Bearer /, '')
      const { data } = jeton ? await admin.auth.getUser(jeton) : { data: { user: null } }
      if (!data.user) return json({ erreur: 'Connecte-toi d’abord.' }, 401)
      // Les tables liées au compte (donnees, intervals_cles, push_abonnements, coachs…) sont effacées en cascade
      const { error } = await admin.auth.admin.deleteUser(data.user.id)
      if (error) throw error
      return json({ ok: true })
    }
    return json({ erreur: 'Route inconnue.' }, 404)
  } catch (e) {
    console.error('inscription', route, (e as Error).message)
    return json({ erreur: 'Une erreur est survenue sur le serveur : réessaie dans un moment.' }, 500)
  }
})
