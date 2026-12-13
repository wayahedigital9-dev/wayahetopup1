import React, { useState, useEffect } from 'react';
import { 
  User as UserIcon, 
  LogIn, 
  UserPlus, 
  LogOut, 
  ReceiptText, 
  Ticket, 
  ShieldCheck, 
  Copy, 
  Phone, 
  Mail, 
  CheckCircle2, 
  Lock, 
  Sparkles,
  Gift,
  Zap,
  Smartphone,
  Check,
  Star,
  Wallet,
  Award,
  Clock,
  Key,
  Shield,
  Tag,
  AlertCircle,
  Crown,
  Eye,
  EyeOff,
  AtSign,
  X,
} from 'lucide-react';
import { User, Order, RegisteredMemberAccount } from '../types';
import { storage } from '../services/storage';
import { formatRupiah, formatDateWIB } from '../utils/operator';
import { PaymentStatusBadge, FulfillmentStatusBadge } from '../components/StatusBadge';
import { ProductLogo } from '../components/ProductLogo';
import { MemberInsightsPanel } from '../components/MemberInsightsPanel';

interface AkunPageProps {
  currentUser: User | null;
  orders: Order[];
  initialAuthRole?: 'LOGIN' | 'REGISTER';
  onUserChange: (user: User | null) => void;
  onOpenInvoice: (order: Order) => void;
  onCopyText: (text: string, label: string) => void;
  onShowToast: (title: string, message: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export function AkunPage({
  currentUser,
  orders,
  initialAuthRole,
  onUserChange,
  onOpenInvoice,
  onCopyText,
  onShowToast,
}: AkunPageProps) {
  // Auth Role: 'LOGIN' vs 'REGISTER'
  const [authRole, setAuthRole] = useState<'LOGIN' | 'REGISTER'>(() => {
    if (initialAuthRole) return initialAuthRole;
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.toLowerCase();
      const path = window.location.pathname.toLowerCase();
      if (hash.includes('daftar') || hash.includes('register') || path.includes('daftar') || path.includes('register')) {
        return 'REGISTER';
      }
    }
    return 'LOGIN';
  });

  useEffect(() => {
    if (initialAuthRole) {
      setAuthRole(initialAuthRole);
    }
  }, [initialAuthRole]);

  // Form Fields
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  // CAPTCHA state
  const [captchaQuestion, setCaptchaQuestion] = useState('');
  const [captchaSessionId, setCaptchaSessionId] = useState('');
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [captchaVerified, setCaptchaVerified] = useState(false);
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [captchaError, setCaptchaError] = useState('');
  const [recaptchaResponse, setRecaptchaResponse] = useState('');
  const [recaptchaLoaded, setRecaptchaLoaded] = useState(false);
  const [showMathCaptcha, setShowMathCaptcha] = useState(true);

  // Dashboard Sub-Tab (Ketika sudah login)
  const [memberTab, setMemberTab] = useState<'SUMMARY' | 'VOUCHERS' | 'PROMOS' | 'SETTINGS'>('SUMMARY');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Edit Profile form state
  const [profileName, setProfileName] = useState(currentUser?.name || '');
  const [profilePhone, setProfilePhone] = useState(currentUser?.phone || '');

  // Top Up Saldo Simulation Modal
  const [showTopUpModal, setShowTopUpModal] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState<number>(50000);

  const [memberBusy, setMemberBusy] = useState(false);
  // Google OAuth login state
  const [googleLoginSuccess, setGoogleLoginSuccess] = useState(false);
  const [googleLoginError, setGoogleLoginError] = useState('');
  // Cek apakah backend sudah mengaktifkan Google OAuth (berdasarkan respons API)
  const [isOAuthConfigured, setIsOAuthConfigured] = useState(true);  // default true, akan diverifikasi saat load
  const [userOrders, setUserOrders] = useState<Order[]>(() => {
    if (!currentUser) return [];
    const direct = storage.getMemberOrders();
    if (direct.length > 0) return direct;
    return orders.filter(o => o.userId === currentUser.id);
  });

  useEffect(() => {
    setProfileName(currentUser?.name || '');
    setProfilePhone(currentUser?.phone || '');
    if (currentUser) {
      storage.hydrateMemberOrders().then((ords) => {
        if (Array.isArray(ords)) setUserOrders(ords);
      }).catch(() => {});
    } else {
      setUserOrders([]);
    }
  }, [currentUser?.id]);

  // Deteksi OAuth callback dari Google: ?login=google di URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const loginMethod = params.get('login');
    if (loginMethod === 'google') {
      setGoogleLoginSuccess(true);
      // Hapus parameter dari URL supaya tidak terulang saat refresh
      window.history.replaceState({}, document.title, window.location.pathname);
      // Otomatis hilang setelah 5 detik
      const t = setTimeout(() => setGoogleLoginSuccess(false), 5000);
      return () => clearTimeout(t);
    }
  }, []);

  // Cek apakah backend Google OAuth sudah dikonfigurasi
  useEffect(() => {
    fetch('/api/auth/google', { method: 'HEAD', credentials: 'same-origin' })
      .then(res => {
        if (res.status === 503) setIsOAuthConfigured(false);
        else setIsOAuthConfigured(true);
      })
      .catch(() => setIsOAuthConfigured(true));
  }, []);

  useEffect(() => {
    const handleSync = () => {
      if (currentUser) {
        const fresh = storage.getMemberOrders();
        setUserOrders(fresh);
      }
    };
    window.addEventListener('wayahe_storage_synced', handleSync);
    return () => window.removeEventListener('wayahe_storage_synced', handleSync);
  }, [currentUser?.id]);

  useEffect(() => {
    if (currentUser) {
      const fromProp = orders.filter(o => o.userId === currentUser.id);
      if (fromProp.length > 0) {
        const direct = storage.getMemberOrders();
        setUserOrders(direct.length > 0 ? direct : fromProp);
      }
    }
  }, [orders, currentUser?.id]);

  // Load CAPTCHA question when showing registration form
  useEffect(() => {
    if (authRole === 'REGISTER' && !captchaSessionId) {
      fetch('/api/captcha')
        .then(r => r.json())
        .then(data => {
          if (data.success && data.data) {
            setCaptchaQuestion(data.data.question);
            setCaptchaSessionId(data.data.sessionId);
            setCaptchaAnswer('');
            setCaptchaVerified(false);
          }
        })
        .catch(() => {});
    }
  }, [authRole, captchaSessionId]);

  // Load reCAPTCHA v2 script dan render widget saat form registrasi ditampilkan
  useEffect(() => {
    if (authRole === 'REGISTER' && (import.meta as any).env?.VITE_GOOGLE_RECAPTCHA_SITE_KEY) {
      // Load script jika belum ada
      if (!(window as any).grecaptcha) {
        const script = document.createElement('script');
        script.src = `https://www.google.com/recaptcha/api.js?onload=onRecaptchaLoad&render=${(import.meta as any).env?.VITE_GOOGLE_RECAPTCHA_SITE_KEY}`;
        script.async = true;
        script.defer = true;
        script.onload = () => {
          setRecaptchaLoaded(true);
        };
        document.head.appendChild(script);
      } else {
        setRecaptchaLoaded(true);
      }
    } else {
      setRecaptchaLoaded(false);
    }
  }, [authRole]);

  // Render reCAPTCHA widget setelah script selesai loading
  useEffect(() => {
    if (recaptchaLoaded && authRole === 'REGISTER' && (import.meta as any).env?.VITE_GOOGLE_RECAPTCHA_SITE_KEY && (window as any).grecaptcha?.render) {
      // Hapus widget lama kalau ada
      if ((window as any).recaptchaWidgetId) {
        (window as any).grecaptcha.remove((window as any).recaptchaWidgetId);
      }
      (window as any).recaptchaWidgetId = (window as any).grecaptcha.render('recaptcha-wrapper', {
        sitekey: (import.meta as any).env?.VITE_GOOGLE_RECAPTCHA_SITE_KEY,
        callback: (response: string) => {
          setRecaptchaResponse(response);
          setCaptchaVerified(true);
        },
        'expired-callback': () => {
          setRecaptchaResponse('');
          setCaptchaVerified(false);
        },
        'error-callback': () => {
          setCaptchaError('Gagal memuat CAPTCHA. Coba lagi.');
        },
      });
      setShowMathCaptcha(false);
    } else {
      setShowMathCaptcha(true);
    }
  }, [recaptchaLoaded, authRole]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault(); if (memberBusy) return; setMemberBusy(true);
    try {
      // Verify CAPTCHA first (math captcha atau reCAPTCHA — keduanya_derivative)
      if (!captchaVerified && captchaSessionId) {
        setCaptchaLoading(true);
        const verifyRes = await fetch('/api/captcha/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: captchaSessionId,
            answer: Number(captchaAnswer),
            recaptchaResponse: recaptchaResponse || undefined,
          }),
        });
        const verifyData = await verifyRes.json();
        setCaptchaLoading(false);
        if (!verifyData.success) {
          onShowToast('CAPTCHA Gagal', verifyData.message || 'Jawaban tidak tepat. Coba lagi.', 'error');
          setCaptchaError(verifyData.message || 'Jawaban tidak tepat.');
          return;
        }
        setCaptchaVerified(true);
      }
      const user = await storage.registerMember({ username: regUsername.trim().toLowerCase(), email: regEmail.trim().toLowerCase(), password: regPassword, name: regName.trim(), phone: regPhone.trim(), captchaSessionId, captchaAnswer: Number(captchaAnswer) });
      setRegPassword(''); onUserChange(user);
      setProfileName(user.name); setProfilePhone(user.phone);
      onShowToast('Pendaftaran Berhasil', 'Akun tersimpan di database dan dapat digunakan di perangkat lain. Saldo awal Rp 0.', 'success');
    } catch (e) { onShowToast('Pendaftaran Gagal', e instanceof Error ? e.message : 'Silakan coba lagi.', 'error'); }
    finally { setMemberBusy(false); }
  };
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault(); if (memberBusy) return; setMemberBusy(true);
    try {
      const user = await storage.loginMember(loginIdentifier, loginPassword);
      setLoginPassword(''); onUserChange(user);
      setProfileName(user.name); setProfilePhone(user.phone);
      onShowToast('Berhasil Masuk', `Selamat datang, ${user.name}.`, 'success');
    } catch (e) { onShowToast('Login Gagal', e instanceof Error ? e.message : 'Silakan coba lagi.', 'error'); }
    finally { setMemberBusy(false); }
  };
  // Login dengan Google OAuth — redirect ke halaman consent Google
  const handleGoogleLogin = async () => {
    setGoogleLoginError('');
    try {
      const res = await fetch('/api/auth/google');
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Gagal memulai login Google.');
      }
      // Redirect langsung ke Google (backend mengirim redirect)
      // Browser akan otomatis diarahkan ke Google Consent Screen
    } catch (e) {
      setGoogleLoginError(e instanceof Error ? e.message : 'Silakan coba lagi.');
    }
  };
  const handleLogout = async () => {
    try { await storage.logoutMember(); onUserChange(null); onShowToast('Keluar Akun', 'Sesi server telah berakhir.', 'info'); }
    catch (e) { onShowToast('Logout Gagal', e instanceof Error ? e.message : 'Silakan coba lagi.', 'error'); }
  };
  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault(); if (!currentUser || memberBusy) return; setMemberBusy(true);
    try { const user = await storage.updateMemberProfile(profileName); onUserChange(user); onShowToast('Profil Disimpan', 'Profil dikonfirmasi tersimpan di database.', 'success'); }
    catch (e) { onShowToast('Simpan Gagal', e instanceof Error ? e.message : 'Silakan coba lagi.', 'error'); }
    finally { setMemberBusy(false); }
  };
  const handleConfirmTopUp = () => {
    setShowTopUpModal(false);
    onShowToast('Top Up Belum Tersedia', 'Saldo hanya berubah setelah pembayaran yang diverifikasi server. Simulasi saldo dinonaktifkan.', 'warning');
  };

  // User Vouchers (WiFi Hotspot & Akun Premium)
  const filteredOrders = userOrders.filter(
    (o: Order) => o.paymentStatus === 'PAID' &&
      o.fulfillmentStatus === 'SUCCESS' &&
      Boolean(o.fulfillmentResult?.voucherCode) &&
      (o.category === 'wifi' || o.category === 'premium')
  );
  const userVouchers = filteredOrders;

  const activePromos = [
    {
      code: 'MEMBERBARU',
      title: 'Diskon Spesial Member Baru',
      discount: 'Rp 5.000',
      minTx: 'Rp 10.000',
      tag: 'Eksklusif Member',
      desc: 'Berlaku untuk semua voucher WiFi hotspot, paket kuota & lisensi premium.'
    },
    {
      code: 'WAYAHEHEMAT',
      title: 'Potongan Belanja Digital Warga',
      discount: 'Rp 3.000',
      minTx: 'Rp 20.000',
      tag: 'Semua Produk',
      desc: 'Nikmati kupon hemat otomatis untuk transaksi di atas Rp 20.000.'
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8 text-gray-900 dark:text-[#F8FAFC]">
      {/* 1. JIKA PENGGUNA BELUM LOGIN: FORM LOGIN GMAIL DENGAN KODE VERIFIKASI */}
      {!currentUser ? (
        <div className="max-w-lg mx-auto space-y-6">
          {/* Header Card */}
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-3xl bg-gradient-to-tr from-[#F59E0B]/30 to-[#F59E0B]/10 border-2 border-[#F59E0B] text-[#F59E0B] flex items-center justify-center mx-auto shadow-lg shadow-[#F59E0B]/20">
              <Crown size={28} />
            </div>
            <h1 className="text-2xl sm:text-3xl font-black dark:text-[#F8FAFC] text-[#14161F] tracking-tight">
              {authRole === 'REGISTER' ? 'Pendaftaran Member Wayahe' : 'Masuk Akun Member'}
            </h1>
            <p className="text-xs sm:text-sm dark:text-[#B4B8C7] text-[#4B5063]">
              {authRole === 'REGISTER'
                ? 'Daftar dengan username, email & kata sandi untuk bergabung menjadi member Wayahe Digital.'
                : 'Masuk dengan Username atau Gmail & kata sandi Anda untuk akses brankas voucher dan riwayat pesanan.'}
            </p>
          </div>

          {/* Mandatory Buyer Registration Notice */}
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 dark:text-amber-200 text-[#7C550E] text-xs flex items-center gap-2.5">
            <AlertCircle size={18} className="dark:text-amber-400 text-[#A87A1F] shrink-0" />
            <p className="leading-relaxed">
              <strong>Ketentuan Pembeli:</strong> Semua pembeli wajib mendaftar akun member terlebih dahulu sebelum membeli. Setelah mendaftar, Anda otomatis mendapatkan dashboard pribadi dengan <strong>sisa saldo dompet</strong> dan <strong>riwayat transaksi</strong>.
            </p>
          </div>

          {/* Main Auth Card (Squircle) */}
          <div className="bg-gradient-to-b from-ink-900 to-ink-950 border border-ink-700/80 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
            {/* Primary Role Switcher: [Masuk / Login] vs [Daftar Akun Baru] */}
            <div className="grid grid-cols-2 p-1.5 rounded-2xl bg-ink-950 border border-ink-700/80 text-xs font-bold gap-1">
              <button
                type="button"
                onClick={() => setAuthRole('LOGIN')}
                className={`py-2.5 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  authRole === 'LOGIN'
                    ? 'bg-gold-500 text-ink-950 shadow-md font-black'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                <LogIn size={15} />
                <span>Masuk (Login)</span>
              </button>

              <button
                type="button"
                onClick={() => setAuthRole('REGISTER')}
                className={`py-2.5 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  authRole === 'REGISTER'
                    ? 'bg-gold-500 text-ink-950 shadow-md font-black'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                <UserPlus size={15} />
                <span>Daftar Akun</span>
              </button>
            </div>

            {/* FORM UTAMA (ROLE DAFTAR ATAU ROLE LOGIN) */}
            <div className="space-y-5">
                {/* 1. ROLE DAFTAR: NAMA, NO HP, USERNAME, EMAIL, PASSWORD */}
                {authRole === 'REGISTER' && (
                  <form onSubmit={handleRegister} className="space-y-3.5">
                    {/* Input Nama Lengkap */}
                    <div>
                      <label className="block text-xs font-bold text-fg-muted mb-1 flex items-center justify-between">
                        <span>Nama Lengkap / Panggilan</span>
                        <span className="text-[10px] text-gold-500">Untuk sapaan di dashboard</span>
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          required
                          placeholder="contoh: Joko Prasetyo"
                          value={regName}
                          onChange={(e) => setRegName(e.target.value)}
                          className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm rounded-2xl bg-ink-800 border border-ink-700 text-fg placeholder:text-fg-subtle focus:outline-none focus:border-gold-500 focus:ring-2 focus:ring-gold-500/20"
                        />
                        <UserIcon size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-muted" />
                      </div>
                    </div>

                    {/* Input Nomor WhatsApp / HP */}
                    <div>
                      <label className="block text-xs font-bold text-fg-muted mb-1 flex items-center justify-between">
                        <span>Nomor WhatsApp / HP</span>
                        <span className="text-[10px] text-fg-subtle">Bisa digunakan untuk login & notif</span>
                      </label>
                      <div className="relative">
                        <input
                          type="tel"
                          required
                          placeholder="contoh: 081234567890"
                          value={regPhone}
                          onChange={(e) => setRegPhone(e.target.value.replace(/[^0-9]/g, ''))}
                          className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm rounded-2xl bg-ink-800 border border-ink-700 text-fg placeholder:text-fg-subtle focus:outline-none focus:border-gold-500 focus:ring-2 focus:ring-gold-500/20"
                        />
                        <Smartphone size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-muted" />
                      </div>
                    </div>

                    {/* Input Username */}
                    <div>
                      <label className="block text-xs font-bold text-fg-muted mb-1 flex items-center justify-between">
                        <span>Username Member</span>
                        <span className="text-[10px] text-fg-subtle">Min. 3 karakter (huruf/angka)</span>
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          required
                          placeholder="contoh: joko_digital"
                          value={regUsername}
                          onChange={(e) => setRegUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                          className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm rounded-2xl bg-ink-800 border border-ink-700 text-fg placeholder:text-fg-subtle focus:outline-none focus:border-gold-500 focus:ring-2 focus:ring-gold-500/20"
                        />
                        <AtSign size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-muted" />
                      </div>
                    </div>

                    {/* Input Email (Gmail) */}
                    <div>
                      <label className="block text-xs font-bold text-fg-muted mb-1 flex items-center justify-between">
                        <span>Alamat Email (Gmail)</span>
                        <span className="text-[10px] text-gold-500">Untuk bukti order & invoice</span>
                      </label>
                      <div className="relative">
                        <input
                          type="email"
                          required
                          placeholder="nama.anda@gmail.com"
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm rounded-2xl bg-ink-800 border border-ink-700 text-fg placeholder:text-fg-subtle focus:outline-none focus:border-gold-500 focus:ring-2 focus:ring-gold-500/20"
                        />
                        <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-muted" />
                      </div>
                    </div>

                    {/* Input Password */}
                    <div>
                      <label className="block text-xs font-bold text-fg-muted mb-1 flex items-center justify-between">
                        <span>Kata Sandi (Password)</span>
                        <span className="text-[10px] text-fg-subtle">Min. 8 karakter</span>
                      </label>
                      <div className="relative">
                        <input
                          type={showRegPassword ? 'text' : 'password'}
                          required
                          placeholder="Minimal 8 karakter rahasia"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          className="w-full pl-10 pr-10 py-2.5 text-xs sm:text-sm rounded-2xl bg-ink-800 border border-ink-700 text-fg placeholder:text-fg-subtle focus:outline-none focus:border-gold-500 focus:ring-2 focus:ring-gold-500/20"
                        />
                        <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-muted" />
                        <button
                          type="button"
                          onClick={() => setShowRegPassword(!showRegPassword)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-fg-muted hover:text-fg cursor-pointer"
                        >
                          {showRegPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>

                    {/* CAPTCHA - reCAPTCHA v2 atau Soal Matematika (fallback) */}
                    <div>
                      <label className="block text-xs font-bold text-fg-muted mb-1 flex items-center justify-between">
                        <span>Verifikasi CAPTCHA</span>
                        <span className="text-[10px] text-fg-muted">
                          {showMathCaptcha ? 'Jawaban soal di bawah' : 'Centang kotak di bawah'}
                        </span>
                      </label>

                      {/* reCAPTCHA v2 Widget (utama) */}
                      {!showMathCaptcha && (
                        <div id="recaptcha-wrapper" className="mt-2"></div>
                      )}

                      {/* Math Captcha (fallback) */}
                      {showMathCaptcha && (
                        <div className="relative mt-2">
                          <input
                            type="text"
                            required
                            placeholder="Masukkan jawaban angka"
                            value={captchaAnswer}
                            onChange={(e) => setCaptchaAnswer(e.target.value.replace(/[^0-9]/g, ''))}
                            className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm rounded-2xl bg-ink-800 border border-ink-700 text-fg focus:outline-none focus:border-gold-500 focus:ring-2 focus:ring-gold-500/20"
                          />
                          <ShieldCheck size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-muted" />
                          {captchaLoading && (
                            <div className="absolute right-3.5 top-1/2 -translate-y-1/2">
                              <div className="w-4 h-4 border-2 border-gold-500 border-t-transparent rounded-full animate-spin" />
                            </div>
                          )}
                        </div>
                      )}

                      <p className="text-[10px] text-gold-500 mt-1 font-bold flex items-center gap-1">
                        <Zap size={10} />
                        {showMathCaptcha ? (captchaQuestion || 'Loading soal...') : 'Klik "Saya bukan robot" untuk verifikasi'}
                        {captchaError && <span className="text-rose-400 ml-2">({captchaError})</span>}
                      </p>
                      {!captchaVerified && showMathCaptcha && captchaQuestion && (
                        <p className="text-[10px] text-fg-muted mt-0.5">
                          Jawab soal di atas dengan benar sebelum mendaftar.
                        </p>
                      )}
                      {captchaVerified && (
                        <p className="text-[10px] text-emerald-400 mt-0.5 flex items-center gap-1">
                          <CheckCircle2 size={10} />
                          CAPTCHA terverifikasi. Silakan daftar.
                        </p>
                      )}
                    </div>

                    {/* Member Welcome Bonus Highlight */}
                    <div className="p-3 rounded-2xl bg-gradient-to-r from-gold-500/15 to-emerald-500/10 border border-gold-500/40 flex items-center gap-3">
                      <div className="w-8 h-8 rounded-xl bg-gold-500/20 text-gold-500 flex items-center justify-center shrink-0">
                        <Gift size={18} />
                      </div>
                      <div className="text-xs">
                        <p className="font-black text-gold-500">Akun tersimpan aman di database</p>
                        <p className="text-[11px] text-fg-muted">
                          Gunakan akun yang sama di perangkat lain. Saldo awal Rp 0; tidak ada bonus saldo otomatis.
                        </p>
                      </div>
                    </div>

                    {/* Submit Register Button */}
                    <button
                      type="submit"
                      disabled={memberBusy}
                      className="w-full py-3 px-4 rounded-2xl font-black text-xs sm:text-sm bg-gradient-to-r from-[#F59E0B] via-[#FBBF24] to-[#D97706] text-[#0B0F17] hover:brightness-110 active:scale-[0.99] transition-all shadow-lg shadow-[#F59E0B]/20 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <UserPlus size={16} />
                      <span>Daftar Akun</span>
                    </button>

                    {/* Daftar dengan Google OAuth */}
                    {isOAuthConfigured ? (
                      <button
                        type="button"
                        onClick={() => { setGoogleLoginError(''); handleGoogleLogin(); }}
                        disabled={memberBusy || !!googleLoginError}
                        className="w-full py-3 px-6 rounded-full font-medium text-sm flex items-center justify-center gap-3 cursor-pointer active:scale-[0.99] transition-all border border-[#DADCE0] bg-white hover:bg-[#F8F9FA] focus:outline-none focus:ring-2 focus:ring-[#DADCE0] mt-3"
                        style={{ color: '#3C4043' }}
                      >
                        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                          <path d="M19.64 10.15c0-.73-.09-1.45-.26-2.12l9.14-4.9c.18-.09.27-.29.27-.47 0-.23-.15-.43-.36-.53l-9.9-5.34c-.2-.1-.44-.13-.67-.04-.23.09-.43.29-.53.53l-4.12 9.96c-.12.29-.03.62.22.85l8.46 4.54c.19.1.29.3.29.5 0 .2-.1.38-.28.47L19.64 10.15zM12.58 7.96l-5.94 3.2c-.18.1-.33.28-.38.48l-2.28 7.02c-.07.22-.03.45.1.64l3.9 7.8c.14.28.37.5.67.61l7.44 2.42c.27.09.54.09.8-.02l7.98-3.94c.23-.11.4-.3.48-.52l2.04-7.68c.08-.28.06-.56-.06-.82l-1.74-6.98c-.13-.48-.45-.87-.85-.97l-7.98-1.32z" fill="#4285F4"/>
                          <path d="M10 15.5c-2.48 0-4.5-2.02-4.5-4.5s2.02-4.5 4.5-4.5 4.5 2.02 4.5 4.5-2.02 4.5-4.5 4.5z" fill="#34A853"/>
                        </svg>
                        {googleLoginError ? (
                          <span style={{ color: '#EA4335' }}>{googleLoginError}</span>
                        ) : (
                          'Daftar dengan Google'
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => { setGoogleLoginError(''); handleGoogleLogin(); }}
                        disabled={memberBusy}
                        className="w-full py-3 px-6 rounded-full font-medium text-sm flex items-center justify-center gap-3 cursor-pointer active:scale-[0.99] transition-all border border-[#DADCE0] bg-white opacity-50 cursor-not-allowed mt-3"
                        style={{ color: '#3C4043' }}
                      >
                        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                          <path d="M19.64 10.15c0-.73-.09-1.45-.26-2.12l9.14-4.9c.18-.09.27-.29.27-.47 0-.23-.15-.43-.36-.53l-9.9-5.34c-.2-.1-.44-.13-.67-.04-.23.09-.43.29-.53.53l-4.12 9.96c-.12.29-.03.62.22.85l8.46 4.54c.19.1.29.3.29.5 0 .2-.1.38-.28.47L19.64 10.15zM12.58 7.96l-5.94 3.2c-.18.1-.33.28-.38.48l-2.28 7.02c-.07.22-.03.45.1.64l3.9 7.8c.14.28.37.5.67.61l7.44 2.42c.27.09.54.09.8-.02l7.98-3.94c.23-.11.4-.3.48-.52l2.04-7.68c.08-.28.06-.56-.06-.82l-1.74-6.98c-.13-.48-.45-.87-.85-.97l-7.98-1.32z" fill="#9CA3AF"/>
                          <path d="M10 15.5c-2.48 0-4.5-2.02-4.5-4.5s2.02-4.5 4.5-4.5 4.5 2.02 4.5 4.5-2.02 4.5-4.5 4.5z" fill="#9CA3AF"/>
                        </svg>
                        Setup Google OAuth
                      </button>
                    )}
                  </form>
                )}

                {/* 2. ROLE LOGIN: GMAIL / USERNAME / NO WHATSAPP & PASSWORD */}
                {authRole === 'LOGIN' && (
                  <form onSubmit={handleLogin} className="space-y-4">
                    {/* Input Identifier */}
                    <div>
                      <label className="block text-xs font-bold text-fg-muted mb-1.5 flex items-center justify-between">
                        <span>Username, Gmail, atau No. WhatsApp</span>
                        <span className="text-[10px] text-gold-500">Pilih salah satu</span>
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          required
                          placeholder="Masukkan username, email@gmail.com, atau 08xxx"
                          value={loginIdentifier}
                          onChange={(e) => setLoginIdentifier(e.target.value)}
                          className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm rounded-2xl bg-ink-800 border border-ink-700 text-fg placeholder:text-fg-subtle focus:outline-none focus:border-gold-500 focus:ring-2 focus:ring-gold-500/20"
                        />
                        <UserIcon size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-muted" />
                      </div>
                    </div>

                    {/* Input Password */}
                    <div>
                      <label className="block text-xs font-bold text-fg-muted mb-1.5">
                        Kata Sandi (Password)
                      </label>
                      <div className="relative">
                        <input
                          type={showLoginPassword ? 'text' : 'password'}
                          required
                          placeholder="Masukkan kata sandi akun Anda"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          className="w-full pl-10 pr-10 py-2.5 text-xs sm:text-sm rounded-2xl bg-ink-800 border border-ink-700 text-fg placeholder:text-fg-subtle focus:outline-none focus:border-gold-500 focus:ring-2 focus:ring-gold-500/20"
                        />
                        <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-muted" />
                        <button
                          type="button"
                          onClick={() => setShowLoginPassword(!showLoginPassword)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-fg-muted hover:text-fg cursor-pointer"
                        >
                          {showLoginPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>

                    {/* Submit Login Button */}
                    <button
                      type="submit"
                      disabled={memberBusy}
                      className="w-full py-3 px-4 rounded-2xl font-black text-xs sm:text-sm bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0F17] transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
                    >
                      <LogIn size={16} />
                      <span>Masuk ke Akun Member</span>
                    </button>

                    {/* Login dengan Google OAuth */}
                    {isOAuthConfigured && (
                      <div className="relative my-3">
                        <div className="absolute inset-0 flex items-center">
                          <div className="w-full border-t border-gray-300 dark:border-ink-700" />
                        </div>
                        <div className="relative flex justify-center text-[10px] font-medium text-gray-500 dark:text-fg-muted">
                          <span className="bg-white dark:bg-ink-900 text-gray-700 dark:text-fg-muted px-3 py-1 rounded-full border border-gray-300 dark:border-ink-700">atau</span>
                        </div>
                      </div>
                    )}
                    {isOAuthConfigured ? (
                      <button
                        type="button"
                        onClick={handleGoogleLogin}
                        disabled={memberBusy || !!googleLoginError}
                        className="w-full py-3 px-6 rounded-full font-medium text-sm flex items-center justify-center gap-3 cursor-pointer active:scale-[0.99] transition-all border border-[#DADCE0] bg-white hover:bg-[#F8F9FA] focus:outline-none focus:ring-2 focus:ring-[#DADCE0]"
                        style={{ color: '#3C4043' }}
                      >
                        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                          <path d="M19.64 10.15c0-.73-.09-1.45-.26-2.12l9.14-4.9c.18-.09.27-.29.27-.47 0-.23-.15-.43-.36-.53l-9.9-5.34c-.2-.1-.44-.13-.67-.04-.23.09-.43.29-.53.53l-4.12 9.96c-.12.29-.03.62.22.85l8.46 4.54c.19.1.29.3.29.5 0 .2-.1.38-.28.47L19.64 10.15zM12.58 7.96l-5.94 3.2c-.18.1-.33.28-.38.48l-2.28 7.02c-.07.22-.03.45.1.64l3.9 7.8c.14.28.37.5.67.61l7.44 2.42c.27.09.54.09.8-.02l7.98-3.94c.23-.11.4-.3.48-.52l2.04-7.68c.08-.28.06-.56-.06-.82l-1.74-6.98c-.13-.48-.45-.87-.85-.97l-7.98-1.32z" fill="#4285F4"/>
                          <path d="M10 15.5c-2.48 0-4.5-2.02-4.5-4.5s2.02-4.5 4.5-4.5 4.5 2.02 4.5 4.5-2.02 4.5-4.5 4.5z" fill="#34A853"/>
                        </svg>
                        {googleLoginError ? (
                          <span style={{ color: '#EA4335' }}>{googleLoginError}</span>
                        ) : (
                          'Masuk dengan Google'
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleGoogleLogin}
                        disabled={memberBusy}
                        className="w-full py-3 px-6 rounded-full font-medium text-sm flex items-center justify-center gap-3 cursor-pointer active:scale-[0.99] transition-all border border-[#DADCE0] bg-white opacity-50 cursor-not-allowed"
                        style={{ color: '#3C4043' }}
                      >
                        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                          <path d="M19.64 10.15c0-.73-.09-1.45-.26-2.12l9.14-4.9c.18-.09.27-.29.27-.47 0-.23-.15-.43-.36-.53l-9.9-5.34c-.2-.1-.44-.13-.67-.04-.23.09-.43.29-.53.53l-4.12 9.96c-.12.29-.03.62.22.85l8.46 4.54c.19.1.29.3.29.5 0 .2-.1.38-.28.47L19.64 10.15zM12.58 7.96l-5.94 3.2c-.18.1-.33.28-.38.48l-2.28 7.02c-.07.22-.03.45.1.64l3.9 7.8c.14.28.37.5.67.61l7.44 2.42c.27.09.54.09.8-.02l7.98-3.94c.23-.11.4-.3.48-.52l2.04-7.68c.08-.28.06-.56-.06-.82l-1.74-6.98c-.13-.48-.45-.87-.85-.97l-7.98-1.32z" fill="#9CA3AF"/>
                          <path d="M10 15.5c-2.48 0-4.5-2.02-4.5-4.5s2.02-4.5 4.5-4.5 4.5 2.02 4.5 4.5-2.02 4.5-4.5 4.5z" fill="#9CA3AF"/>
                        </svg>
                        Setup Google OAuth
                      </button>
                    )}
                  </form>
                )}



                {/* Footer Switcher */}
                <div className="text-center pt-2 text-xs text-fg-muted">
                  {authRole === 'REGISTER' ? (
                    <p>
                      Sudah punya akun member?{' '}
                      <button
                        type="button"
                        onClick={() => setAuthRole('LOGIN')}
                        className="text-gold-500 font-bold hover:underline cursor-pointer ml-1"
                      >
                        Masuk di sini
                      </button>
                    </p>
                  ) : (
                    <p>
                      Belum punya akun member?{' '}
                      <button
                        type="button"
                        onClick={() => setAuthRole('REGISTER')}
                        className="text-gold-500 font-bold hover:underline cursor-pointer ml-1"
                      >
                        Daftar Akun Baru
                      </button>
                    </p>
                  )}
                </div>
              </div>
          </div>
        </div>
      ) : (
        /* 2. JIKA PENGGUNA SUDAH LOGIN: DASHBOARD MEMBER YANG SANGAT BAGUS */
        <div className="space-y-6">
          {/* A. HEADER PROFIL MEMBER UTAMA (CARD SQUIRCLE MEWAH) */}
          <div className="relative bg-gradient-to-r from-ink-900 via-ink-950 to-ink-950 border-2 border-gold-500/70 rounded-3xl p-6 sm:p-8 shadow-2xl overflow-hidden">
            {/* Background Glows */}
            <div className="absolute top-0 right-0 w-72 h-72 bg-gold-500/10 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 left-1/3 w-60 h-60 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

            <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
              {/* Avatar & User Details */}
              <div className="flex items-center gap-4 sm:gap-5">
                {/* Squircle Avatar */}
                <div className="relative shrink-0">
                  <div className="w-18 h-18 sm:w-20 sm:h-20 rounded-[var(--radius-card)] bg-ink-950 border-2 border-gold-400 p-1 shadow-[var(--shadow-gold)] overflow-hidden flex items-center justify-center">
                    {currentUser.avatar ? (
                      <img
                        src={currentUser.avatar}
                        alt={currentUser.name}
                        className="w-full h-full object-cover rounded-[14px]"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-tr from-gold-500 to-gold-300 text-ink-950 font-display font-bold text-2xl flex items-center justify-center rounded-[14px]">
                        {currentUser.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-success border-2 border-ink-950 flex items-center justify-center shadow-xs" title="Online">
                    <Check size={11} className="text-ink-950 stroke-[3]" />
                  </span>
                </div>

                {/* Name & Badges */}
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-fg">
                      {currentUser.name}
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-gold-500/15 text-gold-300 border border-gold-500/40 flex items-center gap-1">
                      <Crown size={11} />
                      <span>{currentUser.memberTier || 'MEMBER'}</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-fg-muted flex-wrap">
                    <span className="flex items-center gap-1">
                      <Mail size={13} className="text-gold-400" />
                      <span>{currentUser.email}</span>
                    </span>
                    {currentUser.isGmailVerified && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-success bg-success/15 px-2 py-0.5 rounded-full border border-success/30">
                        <CheckCircle2 size={11} />
                        <span>Gmail Terverifikasi</span>
                      </span>
                    )}
                    <span className="flex items-center gap-1">
                      <Phone size={13} className="text-gold-400" />
                      <span>{currentUser.phone}</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Saldo Dompet Member & Quick Action */}
              <div className="flex items-center gap-3 flex-wrap sm:flex-nowrap glass p-3.5 sm:p-4 rounded-[var(--radius-card)] border border-gold-500/30 md:self-stretch justify-between">
                <div>
                  <div className="text-[10px] font-bold text-fg-muted uppercase tracking-wider flex items-center gap-1">
                    <Wallet size={12} className="text-gold-400" />
                    <span>Saldo Dompet Member</span>
                  </div>
                  <div className="font-display text-lg sm:text-xl font-bold text-gold-300 tabular-nums mt-0.5">
                    {formatRupiah(currentUser.balance ?? 0)}
                  </div>
                  <div className="text-[10px] text-success font-semibold flex items-center gap-1 mt-0.5">
                    <Star size={10} />
                    <span>{currentUser.rewardPoints ?? 0} Poin Reward</span>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowTopUpModal(true)}
                    className="px-3.5 py-2 rounded-[12px] bg-gradient-to-r from-gold-400 to-gold-500 hover:brightness-105 text-ink-950 font-display font-bold text-xs transition-all shadow-[var(--shadow-gold)] cursor-pointer flex items-center justify-center gap-1"
                  >
                    <span>+ Top Up Saldo</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="px-3 py-1 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[10px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1"
                  >
                    <LogOut size={10} />
                    <span>Keluar</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* B. MEMBER INSIGHTS, LEVEL, STATS, FAVORITES & TELEGRAM LINK */}
          <MemberInsightsPanel currentUser={currentUser} orders={userOrders} onShowToast={onShowToast} />

          {/* B. 4 METRIK STATISTIK CEPAT MEMBER */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-ink-800 p-4 rounded-2xl border border-ink-700 space-y-1 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-fg-muted">Total Pesanan</span>
                <div className="w-7 h-7 rounded-lg bg-sky-500/15 text-sky-400 flex items-center justify-center">
                  <ReceiptText size={14} />
                </div>
              </div>
              <div className="text-xl font-black text-fg">{userOrders.length}</div>
              <p className="text-[10px] text-emerald-500">Transaksi tersimpan</p>
            </div>

            <div className="bg-ink-800 p-4 rounded-2xl border border-ink-700 space-y-1 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-fg-muted">Voucher Aktif</span>
                <div className="w-7 h-7 rounded-lg bg-gold-500/15 text-gold-500 flex items-center justify-center">
                  <Ticket size={14} />
                </div>
              </div>
              <div className="text-xl font-black text-fg">{userVouchers.length}</div>
              <p className="text-[10px] text-gold-500">Siap digunakan</p>
            </div>

            <div className="bg-ink-800 p-4 rounded-2xl border border-ink-700 space-y-1 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-fg-muted">Kupon Promo</span>
                <div className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-400 flex items-center justify-center">
                  <Tag size={14} />
                </div>
              </div>
              <div className="text-xl font-black text-fg">2 Kupon</div>
              <p className="text-[10px] text-emerald-500">Hemat s.d Rp 10.000</p>
            </div>

            <div className="bg-ink-800 p-4 rounded-2xl border border-ink-700 space-y-1 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-fg-muted">Keamanan Akun</span>
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                  <ShieldCheck size={14} />
                </div>
              </div>
              <div className="text-xl font-black text-emerald-500">100% Aman</div>
              <p className="text-[10px] text-fg-muted">Data tersimpan di server</p>
            </div>
          </div>

          {/* C. SUB-TAB NAVIGASI DASHBOARD */}
          <div className="flex items-center gap-2 border-b border-ink-700 pb-2 overflow-x-auto scrollbar-none">
            <button
              type="button"
              onClick={() => setMemberTab('SUMMARY')}
              className={`px-4 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                memberTab === 'SUMMARY'
                  ? 'bg-gold-500 text-ink-950 shadow-md font-black'
                  : 'bg-ink-950 text-fg-muted hover:text-fg border border-ink-700'
              }`}
            >
              <Zap size={14} />
              <span>Ringkasan & Promo</span>
            </button>

            <button
              type="button"
              onClick={() => setMemberTab('VOUCHERS')}
              className={`px-4 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                memberTab === 'VOUCHERS'
                  ? 'bg-gold-500 text-ink-950 shadow-md font-black'
                  : 'bg-ink-950 text-fg-muted hover:text-fg border border-ink-700'
              }`}
            >
              <Ticket size={14} />
              <span>Brankas Voucher ({userVouchers.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setMemberTab('PROMOS')}
              className={`px-4 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                memberTab === 'PROMOS'
                  ? 'bg-gold-500 text-ink-950 shadow-md font-black'
                  : 'bg-ink-950 text-fg-muted hover:text-fg border border-ink-700'
              }`}
            >
              <Gift size={14} />
              <span>Kupon Diskon Member</span>
            </button>

            <button
              type="button"
              onClick={() => setMemberTab('SETTINGS')}
              className={`px-4 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                memberTab === 'SETTINGS'
                  ? 'bg-gold-500 text-ink-950 shadow-md font-black'
                  : 'bg-ink-950 text-fg-muted hover:text-fg border border-ink-700'
              }`}
            >
              <Shield size={14} />
              <span>Profil & Keamanan</span>
            </button>
          </div>

          {/* D. ISI KONTEN SUB-TAB */}
          {/* TAB 1: RINGKASAN & RIWAYAT PESANAN */}
          {memberTab === 'SUMMARY' && (
            <div className="space-y-6">
              {/* Banner Promo Spesial Member Baru */}
              <div className="p-5 rounded-3xl bg-gradient-to-r from-ink-900 via-ink-950 to-ink-950 border border-gold-500/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-lg">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-gold-500/20 text-gold-500 flex items-center justify-center shrink-0 border border-gold-500/40">
                    <Gift size={24} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gold-500 text-ink-950 uppercase font-mono">
                        MEMBERBARU
                      </span>
                      <span className="text-xs font-bold text-emerald-500">Hemat Rp 5.000</span>
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-fg mt-0.5">
                      Kupon Diskon Sambutan Member Baru Anda Siap Dipakai!
                    </h3>
                    <p className="text-[11px] text-fg-muted">
                      Gunakan kode kupon di atas saat checkout untuk mendapatkan potongan langsung Rp 5.000.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onCopyText('MEMBERBARU', 'Kode Promo MEMBERBARU')}
                  className="px-4 py-2 rounded-xl bg-gold-500 hover:bg-gold-600 text-ink-950 font-black text-xs transition-all shadow-md shrink-0 cursor-pointer flex items-center gap-1.5"
                >
                  <Copy size={13} />
                  <span>Salin Kupon</span>
                </button>
              </div>

              {/* Riwayat Transaksi Member */}
              <div className="bg-ink-950 p-5 sm:p-6 rounded-3xl border border-ink-700 space-y-4">
                <div className="flex items-center justify-between border-b border-ink-700/80 pb-3">
                  <div>
                    <h3 className="font-bold text-base text-fg">Riwayat Transaksi Terbaru</h3>
                    <p className="text-xs text-fg-muted">Daftar pembelian produk dan voucher digital Anda</p>
                  </div>
                  <span className="text-xs font-bold text-gold-500">
                    {userOrders.length} Transaksi
                  </span>
                </div>

                {userOrders.length === 0 ? (
                  <div className="text-center py-10 space-y-2">
                    <ReceiptText size={36} className="mx-auto text-fg-muted/50" />
                    <p className="text-sm font-bold text-fg-muted">Belum ada transaksi di akun Anda</p>
                    <p className="text-xs text-fg-muted">Mulai belanja pulsa, kuota, voucher WiFi atau akun streaming sekarang.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {userOrders.map((ord) => (
                      <div
                        key={ord.id}
                        className="p-4 rounded-2xl bg-ink-900 border border-ink-700/70 hover:border-gold-500/50 transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <ProductLogo
                            provider={ord.items[0]?.provider || 'Wayahe'}
                            category={ord.category}
                            size="sm"
                          />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-gold-500">
                                {ord.invoiceNumber}
                              </span>
                              <span className="text-[10px] text-fg-muted">
                                {formatDateWIB(ord.createdAt)}
                              </span>
                            </div>
                            <div className="font-bold text-xs sm:text-sm text-fg">
                              {ord.items[0]?.productName || 'Produk Digital'}
                            </div>
                            <div className="text-[10px] text-fg-muted">
                              Tujuan: {ord.targetDestination} • Via {ord.paymentMethod || 'QRIS'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 self-end sm:self-center">
                          <div className="text-right">
                            <div className="font-black text-sm text-fg">
                              {formatRupiah(ord.totalAmount)}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5 justify-end">
                              <PaymentStatusBadge status={ord.paymentStatus} />
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => onOpenInvoice(ord)}
                            className="px-3 py-1.5 rounded-xl bg-ink-900 hover:bg-gold-500 text-fg-muted hover:text-ink-950 border border-ink-700 font-bold text-xs transition-colors cursor-pointer"
                          >
                            Invoice
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: BRANKAS VOUCHER SAYA */}
          {memberTab === 'VOUCHERS' && (
            <div className="bg-ink-950 p-5 sm:p-7 rounded-3xl border border-ink-700 space-y-5">
              <div className="border-b border-ink-700/80 pb-3">
                <h3 className="font-bold text-base text-fg flex items-center gap-2">
                  <Ticket size={18} className="text-gold-500" />
                  <span>Koleksi Voucher Digital Anda</span>
                </h3>
                <p className="text-xs text-fg-muted">
                  Kode voucher WiFi dan lisensi akun premium Anda tersimpan aman dan dapat disalin kapan saja.
                </p>
              </div>

              {userVouchers.length === 0 ? (
                <div className="text-center py-12 space-y-2">
                  <Ticket size={40} className="mx-auto text-fg-muted/50" />
                  <h4 className="font-bold text-sm text-fg">Belum Ada Voucher yang Dibeli</h4>
                  <p className="text-xs text-fg-muted max-w-sm mx-auto">
                    Beli voucher WiFi Hotspot RT/RW Net atau akun premium streaming untuk melihat kode aksesnya di sini.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {userVouchers.map((ord) => {
                    const code = ord.fulfillmentResult?.voucherCode;
                    if (!code) return null;
                    const isCopied = copiedCode === code;

                    return (
                      <div
                        key={ord.id}
                        className="p-4.5 rounded-3xl bg-gradient-to-br from-ink-950 to-ink-900 border-2 border-dashed border-gold-500/60 space-y-3 relative shadow-md"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <ProductLogo
                              provider={ord.items[0]?.provider || 'WiFi'}
                              category={ord.category}
                              size="sm"
                            />
                            <div>
                              <span className="text-[10px] font-extrabold uppercase text-gold-500 block">
                                {ord.category === 'wifi' ? 'HOTSPOT RT/RW NET' : 'AKUN PREMIUM'}
                              </span>
                              <span className="font-bold text-xs text-fg block">
                                {ord.items[0]?.productName}
                              </span>
                            </div>
                          </div>

                          <span className="text-[9px] font-black uppercase bg-emerald-500/20 text-emerald-500 border border-emerald-500/40 px-2 py-0.5 rounded-full">
                            AKTIF
                          </span>
                        </div>

                        {/* Voucher Code Box */}
                        <div className="p-3 rounded-2xl bg-ink-900 border border-ink-700 flex items-center justify-between">
                          <div>
                            <div className="text-[9px] font-semibold text-fg-muted uppercase">Kode Voucher:</div>
                            <div className="font-mono font-black text-sm sm:text-base text-gold-500 tracking-wider">
                              {code}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              onCopyText(code, 'Kode Voucher');
                              setCopiedCode(code);
                              setTimeout(() => setCopiedCode(null), 2000);
                            }}
                            className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1 cursor-pointer ${
                              isCopied
                                ? 'bg-emerald-500 text-ink-900'
                                : 'bg-gold-500 hover:bg-gold-600 text-ink-950'
                            }`}
                          >
                            {isCopied ? <Check size={12} /> : <Copy size={12} />}
                            <span>{isCopied ? 'Tersalin' : 'Salin'}</span>
                          </button>
                        </div>

                        <div className="text-[10px] text-fg-muted flex items-center justify-between pt-1">
                          <span>Lokasi: {ord.targetDestination || 'Hotspot Desa'}</span>
                          <span>{formatDateWIB(ord.createdAt)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: KUPON DISKON MEMBER */}
          {memberTab === 'PROMOS' && (
            <div className="bg-ink-950 p-5 sm:p-7 rounded-3xl border border-ink-700 space-y-5">
              <div className="border-b border-ink-700/80 pb-3">
                <h3 className="font-bold text-base text-fg flex items-center gap-2">
                  <Gift size={18} className="text-gold-500" />
                  <span>Kupon & Voucher Diskon Eksklusif</span>
                </h3>
                <p className="text-xs text-fg-muted">
                  Kupon spesial untuk member terdaftar. Gunakan saat checkout untuk menikmati potongan langsung.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activePromos.map((promo, idx) => (
                  <div
                    key={idx}
                    className="p-5 rounded-3xl bg-gradient-to-br from-ink-900 to-ink-950 border border-gold-500/60 space-y-3 relative shadow-md"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase text-gold-500 bg-gold-500/15 border border-gold-500/30 px-2 py-0.5 rounded-full">
                        {promo.tag}
                      </span>
                      <span className="text-xs font-black text-emerald-500">
                        Diskon {promo.discount}
                      </span>
                    </div>

                    <div>
                      <h4 className="text-sm font-bold text-fg">{promo.title}</h4>
                      <p className="text-xs text-fg-muted mt-1">{promo.desc}</p>
                    </div>

                    <div className="p-2.5 rounded-xl bg-ink-900 border border-dashed border-gold-500/50 flex items-center justify-between">
                      <div>
                        <div className="text-[9px] uppercase font-semibold text-fg-muted">Kode Kupon:</div>
                        <div className="font-mono font-black text-xs sm:text-sm text-gold-500 tracking-wider">
                          {promo.code}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onCopyText(promo.code, `Kupon ${promo.code}`)}
                        className="px-3 py-1.5 rounded-lg bg-gold-500 hover:bg-gold-600 text-ink-950 font-bold text-xs transition-colors cursor-pointer flex items-center gap-1"
                      >
                        <Copy size={12} />
                        <span>Salin</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: PENGATURAN PROFIL & KEAMANAN */}
          {memberTab === 'SETTINGS' && (
            <div className="bg-ink-950 p-5 sm:p-7 rounded-3xl border border-ink-700 space-y-5">
              <div className="border-b border-ink-700/80 pb-3">
                <h3 className="font-bold text-base text-fg flex items-center gap-2">
                  <Shield size={18} className="text-gold-500" />
                  <span>Profil & Keamanan Akun Member</span>
                </h3>
                <p className="text-xs text-fg-muted">
                  Kelola data kontak WhatsApp, nama pengguna, dan status autentikasi akun Anda.
                </p>
              </div>

              <form onSubmit={handleUpdateProfile} className="space-y-4 max-w-lg">
                <div>
                  <label className="block text-xs font-bold text-fg-muted mb-1">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-2xl bg-ink-800 border border-ink-700 text-fg text-xs sm:text-sm focus:outline-none focus:border-gold-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-fg-muted mb-1">
                    Alamat Email Akun
                  </label>
                  <div className="relative">
                    <input
                      type="email"
                      readOnly
                      value={currentUser.email}
                      className="w-full pl-4 pr-24 py-2.5 rounded-2xl bg-ink-800/60 border border-ink-700 text-fg-muted text-xs sm:text-sm cursor-not-allowed font-mono"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-emerald-500 flex items-center gap-1">
                      <CheckCircle2 size={12} />
                      <span>Verified</span>
                    </span>
                  </div>
                  <p className="text-[10px] text-fg-muted mt-1">Email identitas login tersimpan di server. Perubahan email atau nomor HP memerlukan bantuan admin.</p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-fg-muted mb-1">
                    Nomor WhatsApp / HP
                  </label>
                  <input
                    type="tel"
                    required
                    disabled
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-2xl bg-ink-800 border border-ink-700 text-fg text-xs sm:text-sm focus:outline-none focus:border-gold-500"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={memberBusy}
                    className="px-5 py-2.5 rounded-2xl bg-gold-500 hover:bg-gold-600 text-ink-950 font-bold text-xs transition-all shadow-md cursor-pointer flex items-center gap-1.5"
                  >
                    <Check size={14} />
                    <span>Simpan Perubahan Profil</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* E. SIMULASI MODAL TOP UP SALDO */}
          {showTopUpModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
              <div className="bg-ink-950 border border-ink-700 rounded-3xl p-6 max-w-sm w-full space-y-5 shadow-2xl text-fg">
                <div className="flex items-center justify-between border-b border-ink-700/80 pb-3">
                  <div className="flex items-center gap-2">
                    <Wallet size={18} className="text-gold-500" />
                    <h3 className="font-bold text-sm text-fg">Top Up Saldo Member</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTopUpModal(false)}
                    className="text-fg-muted hover:text-fg cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <div className="space-y-3">
                  <label className="block text-xs font-semibold text-fg-muted">
                    Pilih Nominal Top Up Saldo:
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[20000, 50000, 100000, 200000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setTopUpAmount(amt)}
                        className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                          topUpAmount === amt
                            ? 'bg-gold-500 text-ink-950 border-gold-500'
                            : 'bg-ink-900 border-ink-700 text-fg'
                        }`}
                      >
                        {formatRupiah(amt)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTopUpModal(false)}
                    className="px-3 py-2 rounded-xl text-xs font-semibold text-fg-muted hover:text-fg cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmTopUp}
                    className="px-4 py-2 rounded-xl bg-gold-500 hover:bg-gold-600 text-ink-950 text-xs font-black transition-all cursor-pointer"
                  >
                    Konfirmasi Top Up
                  </button>
                </div>
              </div>
            </div>
          )}

        </div>
      )}
    </div>
  );
}
