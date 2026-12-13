/**
 * Math CAPTCHA utilities
 * Generate random math questions, verify answers, track attempts per IP
 */

const questions: Array<{ a: number; b: number; op: string; answer: number; sessionId: string; createdAt: number }> = [];

export function generateMathCaptcha(): { question: string; answer: number; sessionId: string } {
  const a = Math.floor(Math.random() * 20) + 1;
  const b = Math.floor(Math.random() * 20) + 1;
  const ops = ['+', '-'];
  const op = ops[Math.floor(Math.random() * ops.length)];
  const answer = op === '+' ? a + b : a - b;
  const sessionId = `captcha_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  questions.push({ a, b, op, answer, sessionId, createdAt: Date.now() });
  answerStore[sessionId] = { answer, expiresAt: Date.now() + 5 * 60 * 1000 };
  if (questions.length > 50) questions.shift();
  return {
    question: `${a} ${op} ${b} = ?`,
    answer,
    sessionId,
  };
}

export function verifyMathCaptcha(sessionId: string, userAnswer: number): boolean {
  const q = questions.find(item => item.sessionId === sessionId);
  if (!q) return false;
  const correct = q.answer === userAnswer;
  return correct;
}

/**
 * Store captcha answer for verification
 * Uses a simple in-memory store keyed by sessionId
 */
const answerStore: Record<string, { answer: number; expiresAt: number }> = {};

export function storeCaptchaAnswer(sessionId: string, answer: number): void {
  answerStore[sessionId] = { answer, expiresAt: Date.now() + 5 * 60 * 1000 };
  setTimeout(() => { delete answerStore[sessionId]; }, 5 * 60 * 1000);
}

export function checkCaptchaAnswer(sessionId: string, userAnswer: number): boolean {
  const stored = answerStore[sessionId];
  if (!stored) return false;
  if (Date.now() > stored.expiresAt) {
    delete answerStore[sessionId];
    return false;
  }
  const correct = stored.answer === userAnswer;
  delete answerStore[sessionId];
  return correct;
}

export function getCaptchaQuestion(sessionId: string): string | null {
  const q = questions.find(item => item.sessionId === sessionId);
  if (!q) return null;
  return `${q.a} ${q.op} ${q.b} = ?`;
}

/**
 * Rate limiting for captcha attempts per IP
 */
const attemptStore: Record<string, { count: number; lastAttempt: number }> = {};

export function recordCaptchaAttempt(ip: string): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const record = attemptStore[ip] || { count: 0, lastAttempt: now };
  if (now - record.lastAttempt > 300000) {
    record.count = 0;
    record.lastAttempt = now;
  }
  record.count++;
  attemptStore[ip] = record;
  const allowed = record.count <= 10;
  const remaining = Math.max(0, 10 - record.count);
  const resetAt = record.lastAttempt + 300000;
  return { allowed, remaining, resetAt };
}

/**
 * reCAPTCHA v2 verification (need GOOGLE_RECAPTCHA_SECRET di env)
 */
export async function verifyRecaptcha(response: string, secret: string): Promise<boolean> {
  if (!response || !secret) return false;
  try {
    const res = await fetch(`https://www.google.com/recaptcha/api/siteverify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `secret=${encodeURIComponent(secret)}&response=${encodeURIComponent(response)}`,
    });
    const data = (await res.json()) as { success?: boolean; score?: number };
    return data.success === true && (data.score ?? 1) >= 0.5;
  } catch {
    return false;
  }
}

/**
 * OTP generation and verification (untuk Gmail OTP flow)
 */
const otpStore: Record<string, { code: string; expiresAt: number; used: boolean }> = {};

export function generateOTP(email: string): string {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  otpStore[email.toLowerCase()] = {
    code,
    expiresAt: Date.now() + 5 * 60 * 1000,
    used: false,
  };
  setTimeout(() => { delete otpStore[email.toLowerCase()]; }, 6 * 60 * 1000);
  return code;
}

export function verifyOTP(email: string, code: string): boolean {
  const record = otpStore[email.toLowerCase()];
  if (!record) return false;
  if (Date.now() > record.expiresAt) {
    delete otpStore[email.toLowerCase()];
    return false;
  }
  if (record.used) return false;
  if (record.code !== code) return false;
  record.used = true;
  return true;
}

/**
 * Rate limit OTP requests per email (max 3 per hour)
 */
const otpRequestStore: Record<string, { count: number; windowStart: number }> = {};

export function canSendOTP(email: string): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const record = otpRequestStore[email.toLowerCase()] || { count: 0, windowStart: now };
  if (now - record.windowStart > 3600000) {
    record.count = 0;
    record.windowStart = now;
  }
  record.count++;
  otpRequestStore[email.toLowerCase()] = record;
  const allowed = record.count <= 3;
  const remaining = Math.max(0, 3 - record.count);
  return { allowed, remaining };
}

export { answerStore, otpStore };
