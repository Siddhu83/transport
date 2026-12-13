import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  ShieldCheck,
  Lock,
  Mail,
  KeyRound,
  AlertTriangle,
  Eye,
  EyeOff,
  ArrowLeft,
  Loader2,
  Compass,
} from 'lucide-react';
import { AuthService } from '../../services/AuthService';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

interface LocationState {
  from?: string;
}

export const AdminLogin: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = (location.state as LocationState | null)?.from || '/admin';

  useDocumentTitle(
    'Admin Sign In',
    'Super Admin authentication portal for ANITS Transit Control Tower and Route Studio.'
  );

  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isCheckingExisting, setIsCheckingExisting] = useState<boolean>(() =>
    Boolean(AuthService.getToken())
  );

  useEffect(() => {
    let active = true;
    const checkSession = async () => {
      if (!AuthService.getToken()) {
        if (active) setIsCheckingExisting(false);
        return;
      }
      const user = await AuthService.verifySession(['SUPER_ADMIN']);
      if (!active) return;
      if (user) {
        navigate(redirectTarget, { replace: true });
      } else {
        setIsCheckingExisting(false);
      }
    };
    checkSession();
    return () => {
      active = false;
    };
  }, [navigate, redirectTarget]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      await AuthService.login(email, password, ['SUPER_ADMIN']);
      navigate(redirectTarget, { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isCheckingExisting) {
    return (
      <div className="min-h-screen w-screen bg-[#090d14] text-slate-100 flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-slate-400">
          <Loader2 className="w-6 h-6 text-blue-400 animate-spin" />
          <span className="text-xs font-medium">Verifying admin session...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-screen bg-[#090d14] text-slate-100 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md space-y-5">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-100 transition-colors duration-150 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to live map</span>
        </button>

        {/* Brand Identity Header */}
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#101622] border border-slate-800 flex items-center justify-center text-blue-400">
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold tracking-tight text-slate-50">Control Tower</h1>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-blue-500/12 text-blue-400 border border-blue-500/25">
                Admin
              </span>
            </div>
            <p className="text-xs text-slate-400">ANITS Campus Transit dispatch</p>
          </div>
        </div>

        {/* Sign-In Card */}
        <div className="rounded-2xl bg-[#101622] border border-slate-800 p-6 shadow-xl space-y-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3.5">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-blue-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                Sign in
              </h2>
            </div>
            <ShieldCheck className="w-4 h-4 text-slate-500" />
          </div>

          {error && (
            <div className="bg-rose-500/10 border border-rose-500/25 rounded-xl p-3 text-xs text-rose-300 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-email"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Admin email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@transport.college.edu"
                  className="w-full h-10 bg-[#090d14] border border-slate-800 rounded-xl pl-10 pr-4 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors duration-150"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full h-10 bg-[#090d14] border border-slate-800 rounded-xl pl-10 pr-10 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors duration-150"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors duration-150 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-10 px-4 rounded-xl font-semibold text-xs bg-blue-600 hover:bg-blue-500 text-white transition-colors duration-150 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <span>Sign in to Control Tower</span>
              )}
            </button>
          </form>
        </div>

        <p className="text-center text-[11px] text-slate-500">
          Restricted to authorized Super Admin operators. JWT-verified access.
        </p>
      </div>
    </div>
  );
};

export default AdminLogin;
