// Only the project URL and publishable key belong here. Never add a secret or service-role key.
export const SUPABASE_URL = ''
export const SUPABASE_PUBLISHABLE_KEY = ''
export const INVITATION_BASE_URL = 'https://jcarmona-sys.github.io/JZ-inv/'

export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY)
