import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppPage, UserProfile } from '../types';
import { APPLE_EASE, MagneticButton } from '../components/MotionPrimitives';
import { ThemeToggle } from '../components/ThemeToggle';

interface AuthPagesProps {
  mode: 'login' | 'register';
  onNavigate: (page: AppPage) => void;
}

function evaluatePassword(password: string) {
  const checks = [
    { label: '8+ characters', ok: password.length >= 8 },
    { label: 'Uppercase', ok: /[A-Z]/.test(password) },
    { label: 'Lowercase', ok: /[a-z]/.test(password) },
    { label: 'Number', ok: /[0-9]/.test(password) },
  ];
  const score = checks.filter((c) => c.ok).length;
  return { checks, score, valid: score === 4 };
}

export function AuthPages({ mode, onNavigate }: AuthPagesProps) {
  const { signInWithGoogle, registerWithEmail, loginWithEmail } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [campusRole, setCampusRole] = useState<UserProfile['campusRole']>('student');
  const [organization, setOrganization] = useState('State University Campus');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const pw = evaluatePassword(password);

  const handleGoogleAuth = async () => {
    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      await signInWithGoogle();
      onNavigate('dashboard');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setError(
        msg.includes('popup-closed-by-user')
          ? 'Sign-in window was closed before completing.'
          : msg
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    const cleanEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'register') {
      if (name.trim().length < 2) {
        setError('Please enter your full name.');
        return;
      }
      if (!pw.valid) {
        setError('Please satisfy all password requirements below.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (password.length < 6) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await registerWithEmail(name, cleanEmail, password, campusRole, organization);
        if (res.needsVerification) {
          setInfoMessage(
            'Account created. Check your inbox to verify your email, or continue with Google for instant verification.'
          );
        }
        onNavigate('dashboard');
      } else {
        await loginWithEmail(cleanEmail, password);
        onNavigate('dashboard');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('auth/operation-not-allowed')) {
        setError(
          'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password). Continue with Google below for instant access.'
        );
      } else if (msg.includes('auth/email-already-in-use')) {
        setError('An account with this email already exists. Try signing in instead.');
      } else if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
        setError('Incorrect email or password. Please check your details and try again.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F7] dark:bg-[#0B0B0D] flex flex-col">
      {/* Minimal Top Bar */}
      <header className="h-14 px-6 max-w-[1160px] w-full mx-auto flex items-center justify-between">
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="apple-nav-link apple-link inline-flex items-center gap-2 text-sm font-medium text-[#86868B] dark:text-[#98989D] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 btn-arrow-left" />
          Retrace
        </button>
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-[#86868B] dark:text-[#98989D]">
            <Lock className="w-3.5 h-3.5" />
            Private &amp; encrypted
          </span>
          <ThemeToggle />
        </div>
      </header>

      {/* Centered iCloud-Inspired Auth Card */}
      <div className="flex-1 flex items-center justify-center px-5 py-10">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: APPLE_EASE }}
          className="w-full max-w-[440px] apple-card rounded-[28px] shadow-[0_18px_50px_rgba(0,0,0,0.06)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.5)] p-8 sm:p-10"
        >
          <div className="text-center mb-7">
            <h1 className="text-[26px] font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7]">
              {mode === 'login' ? 'Sign in to Retrace' : 'Create your Retrace ID'}
            </h1>
            <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] mt-1.5">
              {mode === 'login'
                ? 'Manage reports, AI matches, and verified returns.'
                : 'One private account for lost reports and verified claims.'}
            </p>
          </div>

          {/* Segmented Mode Switcher */}
          <div className="grid grid-cols-2 p-1 bg-[#F5F5F7] dark:bg-[#252528] rounded-xl mb-6">
            <button
              type="button"
              onClick={() => {
                setError('');
                onNavigate('login');
              }}
              className={`py-2 text-xs font-semibold rounded-[10px] transition-all cursor-pointer ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#161618] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm'
                  : 'text-[#86868B] dark:text-[#98989D] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                onNavigate('register');
              }}
              className={`py-2 text-xs font-semibold rounded-[10px] transition-all cursor-pointer ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#161618] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm'
                  : 'text-[#86868B] dark:text-[#98989D] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
              }`}
            >
              Create Account
            </button>
          </div>

          {/* Google Primary Sign-In */}
          <MagneticButton
            disabled={loading}
            onClick={handleGoogleAuth}
            className="apple-btn-secondary w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-white dark:bg-[#1C1C1F] border border-[#D2D2D7] dark:border-white/[0.14] hover:bg-[#F5F5F7] dark:hover:bg-[#252528] rounded-xl disabled:opacity-60 cursor-pointer"
          >
            <svg className="w-4 h-4 btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            Continue with Google
          </MagneticButton>

          <div className="my-6 flex items-center gap-3 text-xs text-[#86868B] dark:text-[#98989D]">
            <div className="flex-1 h-px bg-black/[0.08] dark:bg-white/[0.1]" />
            <span>or with email</span>
            <div className="flex-1 h-px bg-black/[0.08] dark:bg-white/[0.1]" />
          </div>

          <AnimatePresence mode="wait">
            {error && (
              <motion.div
                key="auth-err"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mb-4 p-3.5 rounded-xl bg-[#FFF2F2] dark:bg-[#FF453A]/15 text-xs text-[#B91C1C] dark:text-[#FF6961] leading-relaxed"
              >
                {error}
              </motion.div>
            )}
            {infoMessage && (
              <motion.div
                key="auth-info"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mb-4 p-3.5 rounded-xl bg-[#EBF8EE] dark:bg-[#30D158]/15 text-xs text-[#1D7A38] dark:text-[#30D158] leading-relaxed flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{infoMessage}</span>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence mode="wait">
            <motion.form
              key={mode}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: APPLE_EASE }}
              onSubmit={handleSubmit}
              className="space-y-4"
            >
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="apple-input px-3.5 py-2.5 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@university.edu"
                  className="apple-input px-3.5 py-2.5 text-sm"
                />
              </div>

              {mode === 'register' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
                      Role
                    </label>
                    <select
                      value={campusRole}
                      onChange={(e) =>
                        setCampusRole(e.target.value as UserProfile['campusRole'])
                      }
                      className="apple-input px-3 py-2.5 text-sm"
                    >
                      <option value="student">Student</option>
                      <option value="faculty">Faculty</option>
                      <option value="staff">Staff</option>
                      <option value="visitor">Event Visitor</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
                      Campus / Venue
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      placeholder="University Campus"
                      className="apple-input px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'register' ? 'Create a strong password' : 'Enter your password'
                    }
                    className="apple-input px-3.5 py-2.5 pr-10 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#86868B] dark:text-[#98989D] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {mode === 'register' && password.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`h-1 rounded-full transition-colors ${
                            pw.score >= step
                              ? pw.valid
                                ? 'bg-[#34C759] dark:bg-[#30D158]'
                                : 'bg-[#0071E3] dark:bg-[#0A84FF]'
                              : 'bg-[#E5E5EA] dark:bg-white/[0.12]'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="text-[11px] text-[#86868B] dark:text-[#98989D]">
                      {pw.checks.map((c) => `${c.ok ? '✓' : '·'} ${c.label}`).join('   ')}
                    </p>
                  </div>
                )}
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
                    Confirm Password
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="apple-input px-3.5 py-2.5 text-sm"
                  />
                </div>
              )}

              <MagneticButton
                type="submit"
                disabled={loading}
                className="apple-btn-primary w-full py-3 px-4 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full disabled:opacity-60 cursor-pointer mt-2"
              >
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
              </MagneticButton>
            </motion.form>
          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  );
}
