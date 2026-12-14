/** Verrou Face ID de l'appli Budget (voir app/Verrou.tsx). */
const CLE = 'verrou-budget'

export const lireVerrou = () => {
  try { return localStorage.getItem(CLE) ?? undefined } catch { return undefined }
}
const octets = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
const hasard = () => crypto.getRandomValues(new Uint8Array(32))

const verrouPossible = () => typeof window !== 'undefined' && 'PublicKeyCredential' in window && !!navigator.credentials

/** Vrai si le Face ID (ou Touch ID) de cet appareil peut servir de verrou. */
export async function faceIdDisponible() {
  if (!verrouPossible()) return false
  return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false)
}

/** Active le verrou : l'iPhone demande Face ID une première fois. */
export async function activerVerrou() {
  const cle = (await navigator.credentials.create({
    publicKey: {
      challenge: hasard(),
      rp: { name: 'Budget' },
      user: { id: hasard().slice(0, 16), name: 'Budget', displayName: 'Verrou du Budget' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null
  if (!cle) throw new Error('Face ID n’a pas répondu.')
  localStorage.setItem(CLE, btoa(String.fromCharCode(...new Uint8Array(cle.rawId))))
}

export function retirerVerrou() {
  try { localStorage.removeItem(CLE) } catch { /* stockage indisponible */ }
}
export const verrouActif = () => !!lireVerrou()

export async function deverrouiller(id: string) {
  const ok = await navigator.credentials.get({
    publicKey: { challenge: hasard(), allowCredentials: [{ type: 'public-key', id: octets(id) }], userVerification: 'required', timeout: 60_000 },
  })
  return !!ok
}

