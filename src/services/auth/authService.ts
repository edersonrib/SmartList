import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/config/supabase';
import { db } from '@/services/database/schema';
import { nowISO } from '@/utils/uuid';
import { validateEmail } from '@/utils/validation';

export interface AuthActionResult {
  success: boolean;
  user: User | null;
  error: string | null;
  needsEmailConfirmation?: boolean;
}

export const authService = {
  async getSession(): Promise<Session | null> {
    const supabase = getSupabaseClient();
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session ?? null;
  },

  async signUp(input: {
    email: string;
    password: string;
    displayName: string;
  }): Promise<AuthActionResult> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return {
        success: false,
        user: null,
        error: 'Supabase não está configurado. Adicione VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.',
      };
    }

    const email = input.email.trim().toLowerCase();
    if (!validateEmail(email)) {
      return { success: false, user: null, error: 'Introduza um endereço de email válido.' };
    }
    if (input.password.length < 8) {
      return {
        success: false,
        user: null,
        error: 'A palavra-passe deve ter pelo menos 8 caracteres.',
      };
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password: input.password,
      options: {
        data: { display_name: input.displayName.trim() || email.split('@')[0] },
      },
    });

    if (error) {
      return { success: false, user: null, error: error.message };
    }

    if (data.user) {
      const timestamp = nowISO();
      await db.profiles.put({
        id: data.user.id,
        display_name: input.displayName.trim() || email.split('@')[0],
        email,
        created_at: timestamp,
        updated_at: timestamp,
        sync_status: data.session ? 'pending' : 'local_only',
      });
    }

    return {
      success: true,
      user: data.user,
      error: null,
      needsEmailConfirmation: !data.session,
    };
  },

  async signIn(emailInput: string, password: string): Promise<AuthActionResult> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return {
        success: false,
        user: null,
        error: 'Supabase não está configurado. A aplicação continua disponível em Modo Convidado.',
      };
    }

    const email = emailInput.trim().toLowerCase();
    if (!validateEmail(email)) {
      return { success: false, user: null, error: 'Introduza um endereço de email válido.' };
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      return { success: false, user: null, error: error.message };
    }

    if (data.user) {
      const timestamp = nowISO();
      const displayName =
        (data.user.user_metadata?.display_name as string | undefined) ||
        email.split('@')[0];
      await db.profiles.put({
        id: data.user.id,
        display_name: displayName,
        email,
        created_at: data.user.created_at || timestamp,
        updated_at: timestamp,
        sync_status: 'synced',
      });
    }

    return { success: true, user: data.user, error: null };
  },

  /**
   * Signs out from Supabase Auth while strictly preserving all local IndexedDB records.
   */
  async signOutPreservingLocalData(): Promise<{ success: boolean; error: string | null }> {
    const supabase = getSupabaseClient();
    if (!supabase) return { success: true, error: null };
    const { error } = await supabase.auth.signOut();
    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true, error: null };
  },

  onAuthStateChange(callback: (session: Session | null) => void): () => void {
    const supabase = getSupabaseClient();
    if (!supabase) return () => undefined;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      callback(session);
    });
    return () => data.subscription.unsubscribe();
  },
};
