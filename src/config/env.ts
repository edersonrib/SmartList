export const APP_ENV = {
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '',
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '',
  isDev: Boolean(import.meta.env.DEV),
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
