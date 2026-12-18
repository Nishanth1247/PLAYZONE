import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

const PLACEHOLDER_KEY = 'YOUR_SUPABASE_PUBLISHABLE_KEY';

function validateSupabaseEnv(url, key) {
  const missing = [];
  if (!url) missing.push('VITE_SUPABASE_URL');
  if (!key || key === PLACEHOLDER_KEY) missing.push('VITE_SUPABASE_PUBLISHABLE_KEY');

  if (missing.length > 0) {
    if (import.meta.env.DEV) {
      console.warn(
        `[Supabase] Missing or unconfigured environment variable(s): ${missing.join(', ')}. ` +
          'Offline PLAYZONE gameplay continues normally; add your publishable key in .env.local to enable Supabase connectivity.'
      );
    }
    return false;
  }

  return true;
}

const isConfigured = validateSupabaseEnv(supabaseUrl, supabasePublishableKey);

// Maintain a single reusable client instance across module evaluations / Vite HMR
const GLOBAL_CLIENT_KEY = '__playzoneSupabaseClient';

function getOrCreateSupabaseClient() {
  if (!isConfigured) {
    return null;
  }

  if (globalThis[GLOBAL_CLIENT_KEY]) {
    return globalThis[GLOBAL_CLIENT_KEY];
  }

  const client = createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  globalThis[GLOBAL_CLIENT_KEY] = client;
  return client;
}

export const supabase = getOrCreateSupabaseClient();

/**
 * Development-only harmless connectivity check.
 * Confirms client initialization and checks project reachability without creating tables or inserting records.
 * Never throws or interrupts offline gameplay.
 */
export async function verifySupabaseConnection() {
  if (!import.meta.env.DEV) {
    return { skipped: true, ok: false, reason: 'production_mode' };
  }

  if (!supabase) {
    return {
      ok: false,
      initialized: false,
      reason: 'missing_or_placeholder_env',
    };
  }

  try {
    const { error: sessionError } = await supabase.auth.getSession();
    if (sessionError) {
      console.warn('[Supabase] Client initialized, session check returned warning:', sessionError.message);
    }

    const response = await fetch(`${supabaseUrl}/auth/v1/health`, {
      method: 'GET',
      headers: {
        apikey: supabasePublishableKey,
      },
    });

    if (!response.ok) {
      console.warn(`[Supabase] Client initialized, connectivity check returned HTTP ${response.status}.`);
      return {
        ok: false,
        initialized: true,
        status: response.status,
        reason: `http_${response.status}`,
      };
    }

    console.info('[Supabase] Client initialized and connected to project:', supabaseUrl);
    return {
      ok: true,
      initialized: true,
      status: response.status,
    };
  } catch (err) {
    console.warn('[Supabase] Connectivity check failed gracefully (offline mode unaffected):', err?.message || err);
    return {
      ok: false,
      initialized: true,
      reason: err?.message || 'network_error',
    };
  }
}
