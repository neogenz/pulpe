import { InjectionToken } from '@angular/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Builds the Supabase client, reached through DI, so a test can hand back a
 * double instead of opening a real connection.
 */
export const SUPABASE_CLIENT_FACTORY = new InjectionToken<
  (url: string, key: string) => SupabaseClient
>('SUPABASE_CLIENT_FACTORY', {
  providedIn: 'root',
  factory: () => (url, key) => createClient(url, key),
});
