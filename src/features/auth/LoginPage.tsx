import React, { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Coffee,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../providers/AuthProvider';
import { isUserRole, resolvePostLoginPath } from '../../lib/roles';
import { Button, Input } from '../../components/ui/primitives';

function friendlyAuthError(message?: string): string {
  const raw = (message || '').trim();
  const lower = raw.toLowerCase();
  if (!raw) return 'Sign-in failed. Please try again.';
  if (lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please check your details and try again.';
  }
  if (lower.includes('email not confirmed')) {
    return 'This email address has not been confirmed yet. Ask an administrator to confirm it.';
  }
  if (lower.includes('too many requests') || lower.includes('rate limit')) {
    return 'Too many sign-in attempts. Please wait a moment before trying again.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Could not reach the sign-in service. Check your connection and try again.';
  }
  return raw;
}

export function LoginPage() {
  const { user, profile, loading, error, isConfigured, signIn, logout } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const next = searchParams.get('next');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!email.trim() || !password) {
      setFormError('Please enter your email address and password.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await signIn(email, password);
      if (!res.ok) {
        setFormError(friendlyAuthError(res.error));
        return;
      }
      if (!res.profile || !isUserRole(res.profile.role)) {
        // The session is active but the profile has not resolved yet. The
        // render guards above will route once it does, or show the
        // verification error screen if the lookup genuinely failed.
        return;
      }
      navigate(resolvePostLoginPath(res.profile.role, next), { replace: true });
    } catch (err: any) {
      setFormError(friendlyAuthError(err?.message));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[#FAF6F0] flex items-center justify-center p-6">
        <p className="inline-flex items-center gap-2 text-sm text-[#82776D]">
          <Loader2 className="w-4 h-4 animate-spin" />
          Checking your session…
        </p>
      </div>
    );
  }

  if (!isConfigured) {
    return (
      <div className="min-h-[100dvh] bg-[#FAF6F0] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-[#E8DDD0] rounded-2xl p-6 sm:p-8 text-center space-y-4">
          <Coffee className="w-10 h-10 text-[#C98A3E] mx-auto" />
          <h1 className="font-serif text-2xl font-semibold text-[#3D2817]">Sign-In Unavailable</h1>
          <p className="text-sm text-[#82776D] leading-relaxed">
            Supabase authentication is not configured for this deployment yet. Add the required
            environment variables, then reload this page.
          </p>
          <Link to="/" className="inline-block">
            <Button variant="outline">Return to Storefront</Button>
          </Link>
        </div>
      </div>
    );
  }

  // Already signed in: send the user straight to their own dashboard.
  if (user && profile && isUserRole(profile.role)) {
    return <Navigate to={resolvePostLoginPath(profile.role, next)} replace />;
  }

  // Signed in but the profile could not be loaded: avoid a redirect loop.
  if (user && !profile) {
    return (
      <div className="min-h-[100dvh] bg-[#FAF6F0] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-[#E8DDD0] rounded-2xl p-6 sm:p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-[#A63A2B] mx-auto" />
          <h1 className="font-serif text-2xl font-semibold text-[#3D2817]">
            Account Could Not Be Verified
          </h1>
          <p className="text-sm text-[#82776D] leading-relaxed">
            You are signed in as{' '}
            <strong className="text-[#30251D] break-all">{user.email}</strong>, but your VALCO
            profile could not be loaded. Please try again, or contact an administrator.
          </p>
          {error && (
            <p className="text-xs text-[#A63A2B] bg-[#A63A2B]/10 rounded-lg p-2.5 break-words">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Button onClick={() => window.location.reload()}>Retry</Button>
            <Button variant="outline" onClick={() => void logout()}>
              Sign Out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#FAF6F0] text-[#30251D] flex flex-col">
      <div className="flex-1 grid lg:grid-cols-2">
        {/* Brand panel */}
        <aside className="hidden lg:flex flex-col justify-between bg-[#3D2817] text-[#FAF6F0] p-10 xl:p-14 relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-[#C98A3E]/20 blur-3xl"
          />
          <Link to="/" className="relative inline-flex items-center gap-3 w-fit">
            <span className="w-11 h-11 rounded-xl bg-[#FAF6F0]/10 border border-[#FAF6F0]/15 flex items-center justify-center">
              <Coffee className="w-5 h-5 text-[#C98A3E]" />
            </span>
            <span className="font-serif text-2xl font-bold tracking-tight">VALCO</span>
          </Link>

          <div className="relative space-y-5 max-w-md">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#C98A3E]">
              Valencia City Coffee
            </p>
            <h2 className="font-serif text-3xl xl:text-4xl font-semibold leading-tight">
              One sign-in for the whole VALCO team.
            </h2>
            <p className="text-sm text-[#E8DDD0]/85 leading-relaxed">
              Admins, staff, and delivery riders use the same secure login. VALCO reads your role
              from your profile and takes you straight to the right workspace.
            </p>
            <ul className="space-y-2.5 text-sm text-[#E8DDD0]/90">
              <li className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#C98A3E] shrink-0" />
                Admin &amp; Staff — operations console
              </li>
              <li className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#C98A3E] shrink-0" />
                Riders — delivery dispatch portal
              </li>
              <li className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#C98A3E] shrink-0" />
                Customers — storefront &amp; order tracking
              </li>
            </ul>
          </div>

          <p className="relative text-xs text-[#E8DDD0]/60">
            Good food. Great coffee. Better moments.
          </p>
        </aside>

        {/* Form panel */}
        <main className="flex items-center justify-center p-4 sm:p-8">
          <div className="w-full max-w-md">
            <div className="lg:hidden flex items-center gap-2.5 mb-6">
              <span className="w-10 h-10 rounded-xl bg-[#3D2817] flex items-center justify-center">
                <Coffee className="w-5 h-5 text-[#C98A3E]" />
              </span>
              <span className="font-serif text-xl font-bold text-[#3D2817]">VALCO</span>
            </div>

            <div className="bg-white border border-[#E8DDD0] rounded-2xl p-5 sm:p-8 space-y-6 shadow-[0_20px_50px_-30px_rgba(61,40,23,0.35)]">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 rounded-full bg-[#FAF6F0] border border-[#E8DDD0] px-3 py-1 text-[11px] font-medium text-[#82776D]">
                  <LockKeyhole className="w-3.5 h-3.5 text-[#C98A3E]" />
                  Secure team access
                </div>
                <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#3D2817]">
                  Sign in to VALCO
                </h1>
                <p className="text-sm text-[#82776D] leading-relaxed">
                  Enter your VALCO email and password. We&apos;ll take you to the right dashboard
                  automatically.
                </p>
              </div>

              {(formError || error) && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-[#A63A2B]/10 text-[#A63A2B] text-xs leading-relaxed break-words"
                >
                  {formError || friendlyAuthError(error || undefined)}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-xs font-medium text-[#3D2817] mb-1.5"
                  >
                    Email address
                  </label>
                  <Input
                    id="login-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    placeholder="you@valcocafe.ph"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={submitting}
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-[#3D2817] mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={submitting}
                      className="pr-12"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      className="absolute inset-y-0 right-0 inline-flex items-center justify-center w-11 rounded-r-lg text-[#82776D] hover:text-[#3D2817] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C98A3E] touch-manipulation"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={submitting}
                  aria-busy={submitting}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Signing in…
                    </>
                  ) : (
                    'Sign In'
                  )}
                </Button>
              </form>

              <div className="pt-4 border-t border-[#E8DDD0] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#82776D]">
                <Link
                  to="/"
                  className="inline-flex items-center gap-1.5 hover:text-[#3D2817]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to storefront
                </Link>
                <span className="text-[#82776D]/80">Need access? Ask an administrator.</span>
              </div>
            </div>

            <p className="mt-5 text-center text-[11px] leading-relaxed text-[#82776D]">
              Your role is verified securely from your VALCO profile after sign-in.
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
