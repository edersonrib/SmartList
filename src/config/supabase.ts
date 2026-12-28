import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { APP_ENV, isSupabaseConfigured } from './env';

let cachedClient: SupabaseClient | null = null;

/**
 * Returns the configured Supabase client, or null if credentials are not provided.
 * Strictly uses only public anon key — never service_role keys in frontend code.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }
  if (!cachedClient) {
    cachedClient = createClient(APP_ENV.supabaseUrl, APP_ENV.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'smart-list-auth',
      },
    });
  }
  return cachedClient;
}
