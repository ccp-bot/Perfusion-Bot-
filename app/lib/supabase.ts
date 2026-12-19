import { createClient } from '@supabase/supabase-js'
import { supabaseFetch } from './timeouts'

// Every Supabase request (sign-in, session refresh, storage) gets a time limit, so a stall shows an error
// instead of spinning forever (app/lib/timeouts.ts).
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  { global: { fetch: supabaseFetch() } }
)
