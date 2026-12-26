// Which backend this site uses. Public by design: the publishable key only allows what the database's policies allow.
// The address is also in steps.js and vercel.json, DOMAIN also in supabase/functions/_shared/kit.ts; the build compares them.
export const SUPABASE_URL = 'https://sxcpqberkijtjymsdgvt.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_tOPjP5dBk7zCXbfbHS53HA_Imt4CxOo';
// Accounts are <username>@DOMAIN, created by the "signup" Edge Function. No mail is ever sent there.
export const DOMAIN = 'dsa.tejam.tech';
// Set to true in the same go as raising app_config.signup_cap; until then the site doesn't offer sign-up.
const SIGNUP_OPEN = true;
// Cloudflare Turnstile site key (public by design; the secret lives only in Supabase). Empty = sign-up not offered.
export const TURNSTILE_KEY = SIGNUP_OPEN ? '0x4AAAAAAG9ZTpCZRR-a6jsX' : '';
