import { supabase } from './supabase'

// Two-step sign-in (a 6-digit code from an authenticator app), browser side. Every call to the sign-in service
// for it is here, so only this file and app/lib/auth.ts change if COR moves to another sign-in service.
// The server decides: getCaller() refuses a session that still owes its code.
//
// NEXT_PUBLIC_TWO_STEP=required → everyone must set it up. Not set → optional, but always enforced once turned on.

export const TWO_STEP_REQUIRED = process.env.NEXT_PUBLIC_TWO_STEP === 'required'

/** What this session still needs: a code, to set two-step sign-in up, or nothing. */
export async function twoStepNeeds(): Promise<'code' | 'setup' | null> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return null
  // With the token, this asks the server which authenticators exist, so one added on another device counts here too.
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel(session.access_token)
  if (!data?.currentLevel) return null
  if (data.nextLevel === 'aal2') return data.currentLevel === 'aal2' ? null : 'code'
  return TWO_STEP_REQUIRED ? 'setup' : null
}

function codeError(message: string | undefined): string {
  if (/invalid|expired/i.test(message || '')) return 'That code didn\'t work. Codes change every 30 seconds, so try the newest one.'
  return message || 'Something went wrong. Please try again.'
}

/** The turned-on authenticator, if there is one. */
export async function twoStepFactor(): Promise<string | null> {
  const { data, error } = await supabase.auth.mfa.listFactors()
  if (error) throw new Error(codeError(error.message))
  return data.totp[0]?.id || null
}

/** Finish signing in with a code. Returns an error to show, or null when it worked. */
export async function enterCode(code: string, factorId?: string): Promise<string | null> {
  try {
    const id = factorId || await twoStepFactor()
    if (!id) return 'Two-step sign-in isn\'t set up on this account.'
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code: code.replace(/\D/g, '') })
    return error ? codeError(error.message) : null
  } catch (e) { return codeError((e as Error)?.message) }
}

/** Start setup: a QR code to scan and the same secret as text. It counts only after enterCode() succeeds. */
export async function startSetup(): Promise<{ factorId: string; qr: string; secret: string }> {
  // Clear any setup that was started and never finished.
  const { data: old } = await supabase.auth.mfa.listFactors()
  for (const f of old?.all || []) if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id })
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'COR', friendlyName: 'Authenticator app' })
  if (error) throw new Error(codeError(error.message))
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret }
}

export async function turnOff(factorId: string): Promise<string | null> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId })
  if (error) return codeError(error.message)
  await supabase.auth.refreshSession()
  return null
}
