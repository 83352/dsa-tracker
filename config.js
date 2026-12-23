// Public by design: the publishable key only allows what the RLS policies in supabase/schema.sql allow.
export const SUPABASE_URL = 'https://sxcpqberkijtjymsdgvt.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_tOPjP5dBk7zCXbfbHS53HA_Imt4CxOo';
// Set to true in the same go as raising app_config.signup_cap; until then the site doesn't offer sign-up.
const SIGNUP_OPEN = false;
// Cloudflare Turnstile site key (public by design; the secret lives only in Supabase). Empty = sign-up not offered.
export const TURNSTILE_KEY = SIGNUP_OPEN ? '0x4AAAAAAG9ZTpCZRR-a6jsX' : '';
