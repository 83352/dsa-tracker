// Public by design: the publishable key only allows what the RLS policies in supabase/schema.sql allow.
export const SUPABASE_URL = 'https://sxcpqberkijtjymsdgvt.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_tOPjP5dBk7zCXbfbHS53HA_Imt4CxOo';
// Cloudflare Turnstile site key (public). Empty = no "are you human" widget; the signup function then refuses new accounts.
export const TURNSTILE_KEY = '';
