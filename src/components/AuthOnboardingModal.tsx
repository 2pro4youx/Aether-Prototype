import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Key,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink,
  ArrowRight,
  ArrowLeft,
  X,
  Eye,
  EyeOff,
  Clipboard,
  ShieldCheck,
  Check,
  User as UserIcon,
} from 'lucide-react';
import { GoogleAuthProvider, signInWithPopup, User } from 'firebase/auth';
import { auth, ensureAuthPersistence, googleProvider } from '../firebase';
import { ColorPalette } from '../types';
import {
  getRememberedGoogleApiKey,
  setActiveGeminiApiKey,
  setRememberedGoogleApiKey,
  verifyGeminiApiKey,
} from '../utils/geminiClient';
import { setGoogleCalendarAccessToken } from '../utils/googleCalendarSync';
import { extractFirstName } from '../utils/personalization';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { LegalDocsModal, LegalDocTab } from './LegalDocsModal';

interface AuthOnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete: (authData?: { email: string; apiKey: string; uid?: string; displayName?: string; photoURL?: string; isGuest?: boolean }) => void;
  onGoogleAuthenticated?: (user: User) => Promise<{ syncedGeminiKey?: string; error?: string } | void>;
  activePalette: ColorPalette;
  darkMode: boolean;
}

// Official Google G Brand Logo SVG
const GoogleGLogo: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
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
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
    />
  </svg>
);

export const AuthOnboardingModal: React.FC<AuthOnboardingModalProps> = ({
  isOpen,
  onClose,
  onComplete,
  onGoogleAuthenticated,
  activePalette,
  darkMode,
}) => {
  const isOnline = useOnlineStatus();
  const [step, setStep] = useState<'google-auth' | 'guest-name' | 'gemini-key'>('google-auth');
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);
  const [signedInUser, setSignedInUser] = useState<{
    uid: string;
    email: string;
    displayName: string;
    photoURL?: string;
  } | null>(null);
  const [guestNameInput, setGuestNameInput] = useState('');
  const [guestNameError, setGuestNameError] = useState<string | null>(null);
  const [cloudRestoredKey, setCloudRestoredKey] = useState<string | null>(null);
  const [cloudSyncNotice, setCloudSyncNotice] = useState<string | null>(null);

  // Gemini API Key state
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [isTestingKey, setIsTestingKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<{
    tested: boolean;
    success: boolean;
    message: string;
  } | null>(null);
  const [isCopiedSuccess, setIsCopiedSuccess] = useState(false);
  const [legalDocTab, setLegalDocTab] = useState<LegalDocTab | null>(null);

  // Initialize key ONLY from active Firebase user or user manual storage
  useEffect(() => {
    if (isOpen) {
      setStep('google-auth');
      setGoogleAuthError(null);
      setGuestNameError(null);
      const currentFbUser = auth.currentUser;
      if (currentFbUser && currentFbUser.email) {
        setSignedInUser({
          uid: currentFbUser.uid,
          email: currentFbUser.email,
          displayName: currentFbUser.displayName || currentFbUser.email.split('@')[0],
          photoURL: currentFbUser.photoURL || undefined,
        });
      } else {
        setSignedInUser(null);
      }

      try {
        const rawSavedUser = localStorage.getItem('aether_auth_user');
        if (rawSavedUser) {
          const parsedUser = JSON.parse(rawSavedUser);
          if (
            parsedUser?.isGuest &&
            typeof parsedUser?.name === 'string' &&
            parsedUser.name.trim() &&
            parsedUser.name !== 'Guest Learner'
          ) {
            setGuestNameInput(parsedUser.name.trim());
          }
        }
      } catch {
        // Ignore invalid saved user payload
      }

      const stored = typeof window !== 'undefined' ? localStorage.getItem('aether_gemini_api_key') : null;
      if (stored && stored.trim()) {
        setApiKeyInput(stored.trim());
        setKeyStatus({
          tested: true,
          success: true,
          message: 'Saved Gemini API key ready for use',
        });
      } else {
        setApiKeyInput('');
        setKeyStatus(null);
      }
      setCloudRestoredKey(null);
      setCloudSyncNotice(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Handle Real Firebase Google Sign-In flow
  const handleGoogleSignIn = async () => {
    if (!isOnline) {
      setGoogleAuthError('You are currently offline. Continue as Guest to access and edit local notes & workspaces offline.');
      return;
    }
    setIsGoogleSigningIn(true);
    setGoogleAuthError(null);
    try {
      await ensureAuthPersistence();
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        setGoogleCalendarAccessToken(credential.accessToken);
      }
      const user = result.user;
      const email = user.email || `${user.uid}@gmail.com`;
      const displayName = user.displayName || email.split('@')[0] || 'Aether Learner';

      setSignedInUser({
        uid: user.uid,
        email,
        displayName,
        photoURL: user.photoURL || undefined,
      });

      localStorage.setItem(
        'aether_auth_user',
        JSON.stringify({
          uid: user.uid,
          email,
          name: displayName,
          photoURL: user.photoURL || undefined,
          isGuest: false,
        })
      );

      let syncedKey = '';
      setCloudSyncNotice(null);
      if (onGoogleAuthenticated) {
        const hydration = await onGoogleAuthenticated(user);
        syncedKey = hydration?.syncedGeminiKey?.trim() || '';
        if (hydration?.error) {
          setCloudSyncNotice(hydration.error);
        }
      }
      if (!syncedKey) {
        syncedKey = getRememberedGoogleApiKey(user.uid);
      }

      if (syncedKey) {
        setActiveGeminiApiKey(syncedKey);
        setRememberedGoogleApiKey(user.uid, syncedKey);
        localStorage.setItem('aether_gemini_api_key', syncedKey);
        setApiKeyInput(syncedKey);
        setCloudRestoredKey(syncedKey);
        setKeyStatus({
          tested: true,
          success: true,
          message: 'Cloud account & saved Gemini API key restored',
        });
        onComplete({
          email,
          apiKey: syncedKey,
          uid: user.uid,
          displayName,
          photoURL: user.photoURL || undefined,
          isGuest: false,
        });
        return;
      }

      setStep('gemini-key');
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setGoogleAuthError('Google sign-in popup was closed before completing.');
      } else if (code === 'auth/popup-blocked') {
        setGoogleAuthError('Pop-up was blocked by your browser. Please allow pop-ups and try again.');
      } else if (code === 'auth/unauthorized-domain') {
        setGoogleAuthError(
          'This domain is not yet authorized in Firebase Console (Authentication → Settings → Authorized domains).'
        );
      } else if (code === 'auth/operation-not-allowed') {
        setGoogleAuthError(
          'Google Sign-In provider is disabled in Firebase Console (Authentication → Sign-in method).'
        );
      } else {
        setGoogleAuthError(
          error instanceof Error ? error.message : 'Unable to sign in with Google. Please try again.'
        );
      }
    } finally {
      setIsGoogleSigningIn(false);
    }
  };

  // Paste from clipboard
  const handlePasteKey = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setApiKeyInput(text.trim());
        setIsCopiedSuccess(true);
        setTimeout(() => setIsCopiedSuccess(false), 1500);
      }
    } catch {
      // Clipboard permissions denied, fallback to manual entry
    }
  };

  // Test and save the key (fast verification < 500ms, works on both Firebase Hosting and Express)
  const handleSaveAndTestKey = async () => {
    const keyToTest = apiKeyInput.trim();
    if (!keyToTest) {
      setKeyStatus({
        tested: true,
        success: false,
        message: 'Please paste your Gemini API key before testing.',
      });
      return;
    }

    // If this exact key was already restored from the user's Firestore account, launch immediately
    if (cloudRestoredKey && keyToTest === cloudRestoredKey && signedInUser) {
      setActiveGeminiApiKey(keyToTest);
      setRememberedGoogleApiKey(signedInUser.uid, keyToTest);
      localStorage.setItem('aether_gemini_api_key', keyToTest);
      onComplete({
        email: signedInUser.email,
        apiKey: keyToTest,
        uid: signedInUser.uid,
        displayName: signedInUser.displayName,
        photoURL: signedInUser.photoURL,
        isGuest: false,
      });
      return;
    }

    if (!isOnline) {
      setKeyStatus({
        tested: true,
        success: false,
        message: 'Offline — connect to the internet to verify your Gemini API key, or choose Continue without API Key for offline use.',
      });
      return;
    }

    setIsTestingKey(true);
    setKeyStatus(null);
    setActiveGeminiApiKey(keyToTest);

    try {
      const res = await verifyGeminiApiKey(keyToTest);

      if (res.valid) {
        setKeyStatus({
          tested: true,
          success: true,
          message: `Live Connection Confirmed · ${res.model || 'gemini-3.5-flash-lite'} ready`,
        });
        setTimeout(() => {
          localStorage.setItem('aether_gemini_api_key', keyToTest);
          if (signedInUser?.uid) {
            setRememberedGoogleApiKey(signedInUser.uid, keyToTest);
          }
          const email = signedInUser?.email || 'guest@local.aether';
          const displayName = signedInUser?.displayName || guestNameInput.trim() || 'Guest';
          localStorage.setItem(
            'aether_auth_user',
            JSON.stringify({
              uid: signedInUser?.uid,
              email,
              name: displayName,
              photoURL: signedInUser?.photoURL,
              isGuest: !signedInUser,
            })
          );
          onComplete({
            email,
            apiKey: keyToTest,
            uid: signedInUser?.uid,
            displayName,
            photoURL: signedInUser?.photoURL,
            isGuest: !signedInUser,
          });
        }, 450);
      } else {
        setKeyStatus({
          tested: true,
          success: false,
          message: res.error || 'Failed to verify key. Please verify key format.',
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Connection test failed';
      setKeyStatus({
        tested: true,
        success: false,
        message: msg,
      });
    } finally {
      setIsTestingKey(false);
    }
  };

  // Allow entering Aether Studio without a Gemini API key (works for both Google Sign-In and Guest mode; AI features stay disabled)
  const handleContinueWithoutKey = () => {
    setActiveGeminiApiKey('');
    try {
      localStorage.removeItem('aether_gemini_api_key');
    } catch {
      // ignore storage errors
    }
    const email = signedInUser?.email || 'guest@local.aether';
    const displayName = signedInUser?.displayName || guestNameInput.trim() || 'Guest';
    try {
      localStorage.setItem(
        'aether_auth_user',
        JSON.stringify({
          uid: signedInUser?.uid,
          email,
          name: displayName,
          photoURL: signedInUser?.photoURL,
          isGuest: !signedInUser,
        })
      );
    } catch {
      // ignore storage errors
    }
    onComplete({
      email,
      apiKey: '',
      uid: signedInUser?.uid,
      displayName,
      photoURL: signedInUser?.photoURL,
      isGuest: !signedInUser,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      {/* Dark frosted background backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/80 backdrop-blur-xl transition-opacity animate-in fade-in duration-200"
      />

      {/* Main Liquid Glass Modal Container */}
      <div
        className={`relative w-full max-w-xl rounded-3xl border shadow-2xl p-4 md:p-8 max-h-[90dvh] overflow-y-auto md:max-h-none md:overflow-visible backdrop-blur-md transition-all duration-300 liquid-glass no-lift my-auto ${
          darkMode
            ? 'bg-slate-900/90 border-white/20 text-slate-100 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.85)]'
            : 'bg-white/95 border-slate-300 text-slate-900 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.18)]'
        }`}
        style={{
          borderColor: `${activePalette.primary}60`,
        }}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className={`absolute right-4 top-4 p-2 rounded-full border transition cursor-pointer ${
            darkMode
              ? 'border-white/10 hover:bg-white/10 text-slate-400 hover:text-white'
              : 'border-slate-200 hover:bg-slate-100 text-slate-500 hover:text-slate-900'
          }`}
          title="Close modal"
        >
          <X className="w-4 h-4" />
        </button>

        {/* STEP 1: Google Authentication */}
        {step === 'google-auth' ? (
          <div className="space-y-6 animate-in fade-in zoom-in-95 duration-200">
            {/* Top Badge & Header */}
            <div className="space-y-2 text-center">
              <div
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-mono font-bold mx-auto"
                style={{
                  backgroundColor: `${activePalette.primary}20`,
                  borderColor: `${activePalette.primary}50`,
                  color: darkMode ? '#ffffff' : activePalette.primary,
                }}
              >
                <ShieldCheck className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                <span>Google Account Authentication</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                Welcome to Aether Studio
              </h2>
              <p className={`text-xs sm:text-sm max-w-md mx-auto leading-relaxed ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                Sign in with your Google account to synchronize your research notebooks, Aether-Note canvas, Google Calendar events & tasks, and neural synthesis history.
              </p>
            </div>

            {/* Google Continue Button */}
            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isGoogleSigningIn || !isOnline}
                title={
                  !isOnline
                    ? 'Offline — Google Sign-In requires an internet connection. Continue as Guest below for offline access.'
                    : 'Sign in with your Google account'
                }
                className={`w-full py-3.5 px-4 rounded-2xl border font-semibold text-sm flex items-center justify-center gap-3 transition-all duration-200 shadow-md cursor-pointer hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed ${
                  darkMode
                    ? 'bg-white text-slate-900 border-white/20 hover:bg-slate-100'
                    : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {!isOnline ? (
                  <>
                    <GoogleGLogo className="w-5 h-5 opacity-60" />
                    <span>Offline — Google Sign-In Unavailable</span>
                  </>
                ) : isGoogleSigningIn ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin text-slate-600" />
                    <span>Signing in with Google...</span>
                  </>
                ) : (
                  <>
                    <GoogleGLogo className="w-5 h-5" />
                    <span>Continue with Google</span>
                  </>
                )}
              </button>

              {googleAuthError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs font-mono text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{googleAuthError}</span>
                </div>
              )}

              {/* Offline First-Load Notice Banner */}
              {!isOnline && (
                <div
                  className={`px-3.5 py-2.5 rounded-2xl border text-xs flex items-center gap-2.5 ${
                    darkMode
                      ? 'bg-amber-500/10 border-amber-400/30 text-amber-200'
                      : 'bg-amber-50 border-amber-300 text-amber-900'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    You&apos;re offline. Initialize your local workspace right now and sync to Google anytime later.
                  </span>
                </div>
              )}

              <div className="flex items-center gap-3 my-2">
                <div className={`flex-1 border-t ${darkMode ? 'border-white/10' : 'border-slate-200'}`} />
                <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">or</span>
                <div className={`flex-1 border-t ${darkMode ? 'border-white/10' : 'border-slate-200'}`} />
              </div>

              {/* Guest / Direct Entry Button */}
              <button
                type="button"
                onClick={() => {
                  setSignedInUser(null);
                  setCloudRestoredKey(null);
                  setGuestNameError(null);
                  setStep('guest-name');
                }}
                className={`w-full py-2.5 px-4 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
                  !isOnline
                    ? 'shadow-lg'
                    : darkMode
                    ? 'border-white/15 bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white'
                    : 'border-slate-300 bg-slate-100/80 hover:bg-slate-200/80 text-slate-700 hover:text-slate-900'
                }`}
                style={
                  !isOnline
                    ? {
                        background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                        borderColor: `${activePalette.primary}90`,
                        color: '#0f172a',
                      }
                    : undefined
                }
              >
                <span>{!isOnline ? 'Start Offline as Guest' : 'Continue as Guest'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Privacy footnote & Legal Links */}
            <div className="space-y-1.5 pt-1 text-center">
              <p className="text-[11px] text-slate-500 font-mono">
                Google Sign-In securely syncs your notes, workspaces &amp; chats across devices. Guest mode stays local on this browser.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setLegalDocTab('privacy')}
                  className="underline hover:opacity-80 cursor-pointer"
                  style={{ color: activePalette.primary }}
                >
                  Privacy Policy
                </button>
                <span className="text-slate-500">·</span>
                <button
                  type="button"
                  onClick={() => setLegalDocTab('terms')}
                  className="underline hover:opacity-80 cursor-pointer"
                  style={{ color: activePalette.primary }}
                >
                  Terms &amp; Conditions
                </button>
              </div>
            </div>
          </div>
        ) : step === 'guest-name' ? (
          /* STEP 1.5: Guest Name Capture */
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cleaned = guestNameInput.trim();
              if (!cleaned) {
                setGuestNameError('Please enter your name so we can personalize your session.');
                return;
              }
              setGuestNameInput(cleaned);
              setGuestNameError(null);
              if (!isOnline) {
                let storedKey = '';
                try {
                  storedKey = localStorage.getItem('aether_gemini_api_key')?.trim() || '';
                  localStorage.setItem(
                    'aether_auth_user',
                    JSON.stringify({
                      email: 'guest@local.aether',
                      name: cleaned,
                      isGuest: true,
                    })
                  );
                } catch {
                  // Ignore storage errors
                }
                if (storedKey) {
                  setActiveGeminiApiKey(storedKey);
                }
                onComplete({
                  email: 'guest@local.aether',
                  apiKey: storedKey,
                  displayName: cleaned,
                  isGuest: true,
                });
                return;
              }
              setStep('gemini-key');
            }}
            className="space-y-5 animate-in fade-in zoom-in-95 duration-200"
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: `${activePalette.primary}30` }}>
              <button
                type="button"
                onClick={() => setStep('google-auth')}
                className={`flex items-center gap-1.5 text-xs transition cursor-pointer ${
                  darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>

              <div
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono font-semibold"
                style={{
                  backgroundColor: `${activePalette.primary}18`,
                  borderColor: `${activePalette.primary}45`,
                  color: darkMode ? '#ffffff' : activePalette.primary,
                }}
              >
                <UserIcon className="w-3 h-3 shrink-0" style={{ color: activePalette.primary }} />
                <span>{isOnline ? 'Guest Profile' : 'Offline Guest Profile'}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
                <UserIcon className="w-5 h-5 shrink-0" style={{ color: activePalette.primary }} />
                <span>What should we call you?</span>
              </h3>
              <p className={`text-xs leading-relaxed ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                {isOnline
                  ? 'Enter your name to personalize your dashboard, neural synthesis greetings, and workspace session on this browser.'
                  : 'Enter your name to launch straight into your offline local workspace — notes, tasks, and backups work right away without internet.'}
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="guest-display-name"
                className={`block text-[11px] font-mono uppercase tracking-wider font-semibold ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Your Name
              </label>
              <input
                id="guest-display-name"
                type="text"
                autoFocus
                maxLength={48}
                value={guestNameInput}
                onChange={(e) => {
                  setGuestNameInput(e.target.value);
                  if (guestNameError) setGuestNameError(null);
                }}
                placeholder="Enter your name..."
                className={`w-full px-4 py-3 rounded-xl border text-sm font-medium focus:outline-none transition ${
                  darkMode
                    ? 'bg-slate-950/80 border-white/20 text-slate-100 placeholder-slate-500 focus:border-white/40'
                    : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-slate-500'
                }`}
                style={{
                  borderColor: guestNameInput.trim() ? `${activePalette.primary}80` : undefined,
                }}
              />
              {guestNameError && (
                <p className="text-xs font-mono text-rose-400 flex items-center gap-1.5 pt-0.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{guestNameError}</span>
                </p>
              )}
            </div>

            <div className={`flex items-center justify-end gap-3 pt-2 border-t ${darkMode ? 'border-white/10' : 'border-slate-200'}`}>
              <button
                type="submit"
                disabled={!guestNameInput.trim()}
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-lg cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  color: '#0f172a',
                }}
              >
                <span>{isOnline ? 'Continue' : 'Enter Offline Workspace'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        ) : (
          /* STEP 2: Gemini API Key Setup */
          <div className="space-y-5 animate-in fade-in zoom-in-95 duration-200">
            {/* Header with Back Button */}
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: `${activePalette.primary}30` }}>
              <button
                type="button"
                onClick={() => setStep(signedInUser ? 'google-auth' : 'guest-name')}
                className={`flex items-center gap-1.5 text-xs transition cursor-pointer ${
                  darkMode ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>

              {signedInUser ? (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-mono text-emerald-300 max-w-[70%] truncate">
                  <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span className="truncate">{signedInUser.displayName} · {signedInUser.email}</span>
                </div>
              ) : guestNameInput.trim() ? (
                <div
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono font-semibold max-w-[70%] truncate"
                  style={{
                    backgroundColor: `${activePalette.primary}18`,
                    borderColor: `${activePalette.primary}45`,
                    color: darkMode ? '#ffffff' : activePalette.primary,
                  }}
                >
                  <UserIcon className="w-3 h-3 shrink-0" style={{ color: activePalette.primary }} />
                  <span className="truncate">{guestNameInput.trim()} · Guest</span>
                </div>
              ) : null}
            </div>

            {cloudSyncNotice && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs font-mono text-amber-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>Cloud sync warning: {cloudSyncNotice}</span>
              </div>
            )}

            <div className="space-y-1">
              <h3 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
                <Key className="w-5 h-5" style={{ color: activePalette.primary }} />
                <span>Connect Your Gemini API Key</span>
                <span
                  className={`text-[10px] font-mono font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                    darkMode
                      ? 'bg-white/5 border-white/15 text-slate-400'
                      : 'bg-slate-100 border-slate-300 text-slate-500'
                  }`}
                >
                  Optional
                </span>
              </h3>
              <p className={`text-xs leading-relaxed ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                {(() => {
                  const firstName = extractFirstName(signedInUser?.displayName || guestNameInput.trim());
                  return firstName
                    ? `Hi ${firstName}, add your Google Gemini API key to activate Eclipse, Gemini Workspace, and Aether Studio AI. You can also continue without a key — AI features will stay disabled until you add one in Settings.`
                    : 'Add your Google Gemini API key to activate Eclipse, Gemini Workspace, and Aether Studio AI. You can also continue without a key — AI features will stay disabled until you add one in Settings.';
                })()}
              </p>
            </div>

            {/* Input Box with Password Toggle & Paste */}
            <div className="space-y-1.5">
              <div className="relative flex items-center">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={apiKeyInput}
                  onChange={(e) => {
                    setApiKeyInput(e.target.value);
                    if (keyStatus) setKeyStatus(null);
                  }}
                  placeholder="Paste your Gemini API key (AIzaSy... or AQ....)"
                  className={`w-full pl-3.5 pr-20 py-2.5 rounded-xl border text-xs font-mono focus:outline-none transition ${
                    darkMode
                      ? 'bg-slate-950/80 border-white/20 text-slate-100 placeholder-slate-500 focus:border-cyan-400'
                      : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-cyan-600'
                  }`}
                  style={{
                    borderColor: keyStatus?.success ? '#10b981' : undefined,
                  }}
                />

                <div className="absolute right-2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowKey(!showKey)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white transition cursor-pointer"
                    title={showKey ? 'Hide key' : 'Show key'}
                  >
                    {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={handlePasteKey}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white transition cursor-pointer"
                    title="Paste from clipboard"
                  >
                    {isCopiedSuccess ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Clipboard className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Exact Helper text link directly underneath the input box from Reference Image 1 */}
              <p className="text-xs text-slate-400 pt-0.5 flex items-center gap-1.5 flex-wrap">
                <span>Don&apos;t have a key?</span>
                <a
                  href="https://aistudio.google.com/app/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline hover:brightness-125 transition inline-flex items-center gap-1"
                  style={{ color: activePalette.primary }}
                >
                  <span>Get your free Gemini API key from Google AI Studio</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </p>
              <p className={`text-[11px] pt-0.5 flex items-start gap-1.5 leading-snug ${darkMode ? 'text-emerald-300/90' : 'text-emerald-700'}`}>
                <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  API keys are stored locally on your device and stay safe with you. On sync, API keys are backed up by Google&apos;s security architecture of sync.
                </span>
              </p>
            </div>

            {/* Exact 4-Step Instructions For Your Users Card from Reference Image 2 */}
            <div
              className={`p-3.5 rounded-2xl border text-xs leading-relaxed space-y-2.5 ${
                darkMode
                  ? 'bg-slate-950/50 border-white/10 text-slate-300'
                  : 'bg-slate-100/90 border-slate-200 text-slate-800'
              }`}
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" style={{ color: activePalette.primary }} />
                  <span>The 4-Step Instructions For Your Users</span>
                </h4>
                <span className="text-[10px] font-mono text-slate-400">Google AI Studio</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-tight">
                Follow this quick checklist to generate your free Gemini API key:
              </p>

              <ol className="space-y-1.5 text-[11px] list-none pl-0">
                <li className="flex items-start gap-2">
                  <span className="font-bold text-white shrink-0">1. Sign In:</span>
                  <span>
                    Go to{' '}
                    <a
                      href="https://aistudio.google.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline font-semibold hover:text-white"
                      style={{ color: activePalette.primary }}
                    >
                      Google AI Studio
                    </a>{' '}
                    and log in using any standard Google account (<code className="font-mono text-cyan-300">@gmail.com</code>).
                  </span>
                </li>

                <li className="flex items-start gap-2">
                  <span className="font-bold text-white shrink-0">2. Accept Terms:</span>
                  <span>If it is your first time visiting, accept the Google Generative AI terms of service.</span>
                </li>

                <li className="flex items-start gap-2">
                  <span className="font-bold text-white shrink-0">3. Generate Key:</span>
                  <span>
                    Click the <strong className="text-white font-semibold">&quot;Create API key&quot;</strong> button at the top or sidebar.
                  </span>
                </li>

                <li className="flex items-start gap-2">
                  <span className="font-bold text-white shrink-0">4. Copy &amp; Paste:</span>
                  <span>
                    Copy the generated string of characters (begins with{' '}
                    <code className="px-1 py-0.2 rounded font-mono bg-white/10 text-cyan-300">AIzaSy...</code> or{' '}
                    <code className="px-1 py-0.2 rounded font-mono bg-white/10 text-cyan-300">AQ.Ab8...</code>) and paste it into the field above to use your own Gemini credits.
                  </span>
                </li>
              </ol>
            </div>

            {/* Status Feedback Message */}
            {keyStatus && (
              <p
                className={`text-xs font-mono flex items-center gap-2 ${
                  keyStatus.success ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {keyStatus.success ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{keyStatus.message}</span>
              </p>
            )}

            {/* Bottom Actions - Optional API Key (Skip Allowed with AI Disabled) */}
            <div
              className={`flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-3 border-t ${
                darkMode ? 'border-white/10' : 'border-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={handleContinueWithoutKey}
                disabled={isTestingKey}
                className={`w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold border transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  darkMode
                    ? 'border-white/15 bg-white/[0.04] hover:bg-white/10 text-slate-300 hover:text-white'
                    : 'border-slate-300 bg-slate-100/80 hover:bg-slate-200/80 text-slate-700 hover:text-slate-900'
                }`}
                title="Enter Aether Studio without an API key (AI features will be disabled until you add a key in Settings)"
              >
                <span>Continue without API Key</span>
                <span className={`text-[10px] font-mono ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  (AI off)
                </span>
              </button>

              <button
                type="button"
                onClick={handleSaveAndTestKey}
                disabled={
                  isTestingKey ||
                  !apiKeyInput.trim() ||
                  (!isOnline && !(cloudRestoredKey && apiKeyInput.trim() === cloudRestoredKey && signedInUser))
                }
                title={
                  !isOnline
                    ? 'Offline — verifying an API key requires an internet connection. Continue without API Key to work offline.'
                    : 'Verify Gemini API key and launch Aether Studio'
                }
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-lg cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})`,
                  color: '#0f172a',
                }}
              >
                {!isOnline && !(cloudRestoredKey && apiKeyInput.trim() === cloudRestoredKey && signedInUser) ? (
                  <span>Offline — Verification Unavailable</span>
                ) : isTestingKey ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying Gemini API Key...</span>
                  </>
                ) : (
                  <>
                    <span>
                      {cloudRestoredKey && apiKeyInput.trim() === cloudRestoredKey && signedInUser
                        ? 'Launch Aether Studio'
                        : 'Verify & Launch Aether Studio'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      <LegalDocsModal
        isOpen={Boolean(legalDocTab)}
        initialTab={legalDocTab || 'privacy'}
        onClose={() => setLegalDocTab(null)}
        darkMode={darkMode}
        activePalette={activePalette}
      />
    </div>
  );
};
