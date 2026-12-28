const metaEnv = (import.meta as { env?: Record<string, string | boolean | undefined> }).env ?? {};

export const APP_ENV = {
  supabaseUrl: typeof metaEnv.VITE_SUPABASE_URL === 'string' ? metaEnv.VITE_SUPABASE_URL.trim() : '',
  supabaseAnonKey:
    typeof metaEnv.VITE_SUPABASE_ANON_KEY === 'string' ? metaEnv.VITE_SUPABASE_ANON_KEY.trim() : '',
  isDev: Boolean(metaEnv.DEV),
} as const;

export function isSupabaseConfigured(): boolean {
  if (!APP_ENV.supabaseUrl || !APP_ENV.supabaseAnonKey) return false;
  try {
    const parsed = new URL(APP_ENV.supabaseUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getSupabaseConfigError(): string | null {
  if (isSupabaseConfigured()) return null;
  if (!APP_ENV.supabaseUrl && !APP_ENV.supabaseAnonKey) {
    return 'Credenciais Supabase não configuradas (VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY). A aplicação funciona integralmente em Modo Convidado offline.';
  }
  return 'Configuração Supabase incompleta. Verifique VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.';
}
