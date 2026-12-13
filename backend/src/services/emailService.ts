import nodemailer, { Transporter } from 'nodemailer';

// ------------------------------------------------------------------
// Konfigurasi dari environment
// ------------------------------------------------------------------
const SMTP_HOST     = process.env.SMTP_HOST || '';
const SMTP_PORT     = parseInt(process.env.SMTP_PORT || '587', 10);
const SMTP_USER     = process.env.SMTP_USER || '';
const SMTP_PASS     = process.env.SMTP_PASS || '';
const SMTP_SECURE   = process.env.SMTP_SECURE === 'true';   // true → SSL (465), false → TLS (587)
const EMAIL_FROM    = process.env.EMAIL_FROM || 'noreply@wayahetopup.my.id';
const EMAIL_REPLYTO = process.env.EMAIL_REPLYTO || EMAIL_FROM;

const TRANSPORT: Transporter | null =
  SMTP_HOST && SMTP_USER
    ? nodemailer.createTransport({
        host:     SMTP_HOST,
        port:     SMTP_PORT,
        secure:   SMTP_SECURE,            // true = SSL, false = STARTTLS
        auth:     SMTP_USER && SMTP_PASS ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
        tls:     SMTP_SECURE ? undefined : { rejectUnauthorized: false },
        pool:    true,
        maxConnections: 5,
        rateLimit: 10,
      })
    : null;

// ------------------------------------------------------------------
// Rate-limit sisi server: maks 1 OTP/kirim per email per 2 menit
// (selain rate-limit yang sudah ada di captchaService.ts)
// ------------------------------------------------------------------
const SEND_COOLDOWN = 2 * 60 * 1000;   // 2 menit
const _lastSent = new Map<string, number>();

function canSendEmailLocal(email: string): { ok: boolean; reason?: string } {
  const last = _lastSent.get(email.toLowerCase());
  if (last && Date.now() - last < SEND_COOLDOWN) {
    const remain = Math.ceil((SEND_COOLDOWN - (Date.now() - last)) / 1000);
    return { ok: false, reason: `Mohon tunggu ${remain} detik sebelum mengirim kode baru.` };
  }
  return { ok: true };
}

// ------------------------------------------------------------------
// Kirim OTP ke email
// ------------------------------------------------------------------
export interface SendOTPRequest {
  email:   string;
  code:    string;   // 6 digit
  purpose?: string;  // mis. 'registrasi', 'lupa password'
}

export async function sendOTPEmail({ email, code, purpose = 'verifikasi akun' }: SendOTPRequest): Promise<{ ok: boolean; message: string }> {
  const normEmail = email.toLowerCase().trim();

  // Cek cooldown lokal
  const cd = canSendEmailLocal(normEmail);
  if (!cd.ok) return { ok: false, message: cd.reason! };

  if (!TRANSPORT) {
    // Fallback: cetak ke log kalau SMTP belum dikonfigurasi
    console.log(`[OTP/EMAIL] SMTP belum dikonfigurasi — kode untuk ${normEmail}: ${code} (ekspirasi 5 menit)`);
    _lastSent.set(normEmail, Date.now());
    return { ok: true, message: `Kode OTP: ${code}. (Catatan: SMTP belum aktif, kode hanya dicetak di log server.)` };
  }

  try {
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #f9fafb; border-radius: 12px;">
        <div style="background: linear-gradient(135deg, #fbbf24 0%, #d97706 100%); border-radius: 10px; padding: 16px; text-align: center; margin-bottom: 20px;">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" style="margin: 0 auto 8px;">
            <path d="M12 15V9m0 0l3-3m-3 3l-3-3M4 12a8 8 0 1116 0 8 8 0 01-16 0z"/>
          </svg>
          <h2 style="color:#fff; margin: 0; font-size: 20px;">Kode Verifikasi</h2>
        </div>
        <p style="color:#374151; font-size: 15px; line-height: 1.6;">
          Hai, berikut adalah kode OTP untuk <strong>${purpose}</strong> di Wayah e-Digital:
        </p>
        <div style="text-align: center; margin: 24px 0; padding: 16px; background: #fff; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
          <span style="font-size: 40px; font-weight: 700; color: #14161F; letter-spacing: 6px; font-family: 'Courier New', monospace;">${code}</span>
        </div>
        <p style="color:#6b7280; font-size: 13px; line-height: 1.5;">
          Kode ini berlaku selama <strong>5 menit</strong>. Jika kamu tidak melakukan permintaan ini, abaikan saja.
        </p>
        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;">
        <p style="color:#9ca3af; font-size: 11px; text-align: center;">
          Wayah e-Digital · ${EMAIL_FROM}
        </p>
      </div>
    `;

    const info = await TRANSPORT.sendMail({
      from:      `"Wayah e-Digital" <${EMAIL_FROM}>`,
      to:       normEmail,
      subject:  `[Wayah e-Digital] Kode Verifikasi (${purpose})`,
      replyTo:  EMAIL_REPLYTO,
      text:     `Kode OTP kamu: ${code}. Berlaku 5 menit. Wayah e-Digital.`,
      html,
    });

    console.log(`[OTP/EMAIL] Sukses kirim ke ${normEmail}: messageId=${info.messageId}`);
    _lastSent.set(normEmail, Date.now());
    return { ok: true, message: `Kode OTP dikirim ke ${normEmail}. Silakan cek email Anda (box spam jika tidak muncul).` };
  } catch (e: any) {
    console.error(`[OTP/EMAIL] Gagal kirim ke ${normEmail}:`, e?.message || e);
    return { ok: false, message: 'Gagal mengirim email. Admin telah diberitahu. Coba lagi nanti.' };
  }
}

// Bersihkan cooldown saat user berhasil verifikasi atau logout
export function clearEmailCooldown(email: string) {
  _lastSent.delete(email.toLowerCase().trim());
}
