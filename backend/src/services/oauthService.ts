import { OAuth2Client } from 'google-auth-library';

// Jenis response dari Google User Info API
// https://www.googleapis.com/oauth2/v2/userinfo
interface GoogleUserInfo {
  id?: string;           // "sub" — Google user ID, stabil seumur hidup
  email?: string;
  verified_email?: boolean;
  name?: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
  locale?: string;
}

// ------------------------------------------------------------------
// Konfigurasi Google OAuth (wajib diisi di .env)
// ------------------------------------------------------------------
const G_CLIENT_ID     = process.env.GOOGLE_OAUTH_CLIENT_ID || '';
const G_CLIENT_SECRET = process.env.GOOGLE_OAUTH_CLIENT_SECRET || '';
const G_REDIRECT_URI  = process.env.GOOGLE_OAUTH_REDIRECT_URI || '';
const G_BASE_URL      = process.env.BASE_URL || 'http://localhost:4000';

const client = new OAuth2Client(G_CLIENT_ID, G_CLIENT_SECRET, G_REDIRECT_URI);

// ------------------------------------------------------------------
// Cek apakah OAuth sudah dikonfigurasi
// ------------------------------------------------------------------
export function isOAuthConfigured(): boolean {
  return !!(G_CLIENT_ID && G_CLIENT_SECRET && G_REDIRECT_URI);
}

// ------------------------------------------------------------------
// Generate URL untuk redirect ke Google Consent Screen
// ------------------------------------------------------------------
export function getAuthUrl(state: string): string {
  const url = client.generateAuthUrl({
    access_type:  'offline',
    scope:        ['email', 'profile'],
    state,
    prompt:       'select_account',   // user bisa pilih akun Google yang aktif
  });
  return url;
}

// ------------------------------------------------------------------
// Exchange authorization code → token → fetch userinfo dari API
// ------------------------------------------------------------------
export async function verifyCode(code: string): Promise<GoogleUserInfo | null> {
  if (!isOAuthConfigured()) return null;
  try {
    const { tokens } = await client.getToken(code);
    client.setCredentials(tokens);
    const accessToken = tokens.access_token || (await client.getAccessToken())?.token;
    if (!accessToken) return null;
    const resp = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!resp.ok) return null;
    return (await resp.json()) as GoogleUserInfo;
  } catch (e) {
    console.error('[Google OAuth] verifyCode gagal:', e);
    return null;
  }
}

// ------------------------------------------------------------------
// Helper: cari atau buat user dari data Google
// ------------------------------------------------------------------
export interface GoogleLoginResult {
  action: 'login' | 'created' | 'no_email' | 'oauth_not_configured' | 'error';
  /** userid yang akan dioper ke session() */
  userIdForSession: string | null;
  message: string;
}

export function resolveGoogleUser(
  userinfo: GoogleUserInfo,
  findUserByEmail: (email: string) => Promise<any | null>,
  getUserByGoogleId: (googleId: string) => Promise<any | null>,
  createUser: (params: {
    googleId: string;
    email: string;
    name: string;
    picture?: string;
  }) => Promise<any>,
  updateUserGoogleId: (userId: string, googleId: string, picture?: string) => Promise<void>,
): Promise<GoogleLoginResult> {
  return (async () => {
    // 1. Google wajib mengeluarkan email (hasil verified-by-Google)
    const email = (userinfo.email || '').toLowerCase().trim();
    if (!email) {
      return { action: 'no_email', userIdForSession: null, message: 'Akun Google tidak memiliki email yang terlihat. Hubungi admin.' };
    }

    const googleId  = userinfo.id || '';
    const name      = (userinfo.given_name || '') + ' ' + (userinfo.family_name || '');
    const picture   = userinfo.picture || undefined;

    // 2. Cek apakah user dengan email ini sudah terdaftar
    const existing = await findUserByEmail(email);

    if (existing) {
      // Email sudah ada → login langsung (Google sudah memverifikasi kepemilikan email)
      // Jika user sebelumnya belum punya googleId, link sekarang
      if (existing.googleId && existing.googleId !== googleId) {
        return {
          action: 'login',
          userIdForSession: existing.id,
          message: 'Email terdaftar dengan akun Google lain. Silakan login dengan password atau hubungi admin.',
        };
      }
      // Link googleId jika user tidak punya
      if (!existing.googleId) {
        await updateUserGoogleId(existing.id, googleId, picture || undefined);
      }
      return { action: 'login', userIdForSession: existing.id, message: `Login berhasil dengan akun Google (${name || email}).` };
    }

    // 3. Belum terdaftar → buat user baru
    const newUser = await createUser({ googleId, email, name: name.trim() || email.split('@')[0], picture });
    return { action: 'created', userIdForSession: newUser.id, message: `Akun berhasil dibuat dan login otomatis (${name || email}).` };
  })();
}

// Batching helper untuk inisialisasi state parameter
export function buildState(nonce: string, email?: string): string {
  return nonce + '|' + (email || '');
}
export function parseState(state: string): { nonce: string; email?: string } {
  const [nonce, ...rest] = state.split('|');
  return { nonce: nonce || '', email: rest[0] || undefined };
}
