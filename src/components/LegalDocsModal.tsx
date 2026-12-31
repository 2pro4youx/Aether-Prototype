import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { X, Shield, FileText, ExternalLink, Download } from 'lucide-react';
import { ColorPalette } from '../types';

export type LegalDocTab = 'privacy' | 'terms';

interface LegalDocsModalProps {
  isOpen: boolean;
  initialTab?: LegalDocTab;
  onClose: () => void;
  darkMode: boolean;
  activePalette: ColorPalette;
}

export const LegalDocsModal: React.FC<LegalDocsModalProps> = ({
  isOpen,
  initialTab = 'privacy',
  onClose,
  darkMode,
  activePalette,
}) => {
  const [tab, setTab] = useState<LegalDocTab>(initialTab);

  useEffect(() => {
    if (isOpen) setTab(initialTab);
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-[260] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-3xl max-h-[86dvh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${
              darkMode
                ? 'bg-slate-950/92 border-white/15 text-slate-100'
                : 'bg-white/96 border-slate-200 text-slate-900'
            }`}
          >
            {/* Header */}
            <div
              className={`px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0 ${
                darkMode ? 'border-white/10 bg-white/[0.02]' : 'border-slate-200 bg-slate-50/80'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <img
                  src="/aether-logo.svg"
                  alt="Aether"
                  className="w-7 h-7 rounded-lg shrink-0"
                />
                <div>
                  <h3 className="text-sm font-bold leading-tight">Aether Legal &amp; Policies</h3>
                  <p className={`text-[11px] font-mono ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Effective December 31, 2026 · Rights Holder: 2pro4youx
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div
                  className={`p-0.5 rounded-xl border flex items-center gap-0.5 ${
                    darkMode ? 'bg-white/5 border-white/10' : 'bg-slate-100 border-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setTab('privacy')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                      tab === 'privacy'
                        ? 'text-slate-950 shadow-xs'
                        : darkMode
                        ? 'text-slate-300 hover:text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                    style={
                      tab === 'privacy'
                        ? { background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})` }
                        : undefined
                    }
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>Privacy Policy</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('terms')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                      tab === 'terms'
                        ? 'text-slate-950 shadow-xs'
                        : darkMode
                        ? 'text-slate-300 hover:text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                    style={
                      tab === 'terms'
                        ? { background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})` }
                        : undefined
                    }
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Terms &amp; Conditions</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close legal modal"
                  className={`p-1.5 rounded-xl border transition cursor-pointer ${
                    darkMode
                      ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/10'
                      : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4 text-xs sm:text-sm leading-relaxed">
              {tab === 'privacy' ? (
                <>
                  <section className="space-y-1.5">
                    <h4 className="font-bold text-sm">1. Overview &amp; Local-First Architecture</h4>
                    <p className={darkMode ? 'text-slate-300' : 'text-slate-700'}>
                      Aether is designed as a local-first workspace for Aether-Note, Aether Studio, Gemini Studio, Eclipse, and study tracking. We collect no third-party advertising telemetry and never sell user data.
                    </p>
                  </section>
                  <section className="space-y-1.5">
                    <h4 className="font-bold text-sm">2. Guest Mode vs. Optional Cloud Sync</h4>
                    <ul className={`list-disc pl-5 space-y-1 ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                      <li>
                        <strong>Guest Mode:</strong> Notebooks, documents, schedules, tasks, reminders, and chat logs stay solely inside your browser&apos;s IndexedDB and localStorage.
                      </li>
                      <li>
                        <strong>Google Sign-In (Firebase):</strong> Stores your email, display name, UID, and workspace state in Cloud Firestore strictly to synchronize your sessions across devices.
                      </li>
                    </ul>
                  </section>
                  <section className="space-y-1.5">
                    <h4 className="font-bold text-sm">3. Personal Gemini API Keys (BYOK)</h4>
                    <p className={darkMode ? 'text-slate-300' : 'text-slate-700'}>
                      Your Gemini API key is stored locally (and synced privately under your account if Cloud Sync is active) and transmitted only to Google Gemini / Vertex AI or Aether&apos;s stateless <code>/api/gemini/*</code> relay to answer your prompts. Your documents and API keys are never used by Aether to train models.
                    </p>
                  </section>
                  <section className="space-y-1.5">
                    <h4 className="font-bold text-sm">4. Deletion, Backups &amp; Contact</h4>
                    <p className={darkMode ? 'text-slate-300' : 'text-slate-700'}>
                      Clear local data anytime via <strong>Settings → Reset Account</strong> or browser storage controls. Encrypted <code>.aet</code> backup passphrases stay strictly on your device. For cloud record deletion inquiries, email{' '}
                      <a href="mailto:2pro4youx@gmail.com" className="underline font-semibold" style={{ color: activePalette.primary }}>
                        2pro4youx@gmail.com
                      </a>.
                    </p>
                  </section>
                </>
              ) : (
                <>
                  <section className="space-y-1.5">
                    <h4 className="font-bold text-sm">1. Proprietary Educational License</h4>
                    <p className={darkMode ? 'text-slate-300' : 'text-slate-700'}>
                      <strong>All Rights Reserved &copy; 2pro4youx.</strong> No open-source license applies to Aether. Inspecting the repository and executing it locally for personal, non-commercial educational study is permitted. Modifying, redistributing, re-uploading, sublicensing, or hosting public/commercial instances without explicit written authorization is strictly prohibited.
                    </p>
                  </section>
                  <section className="space-y-1.5">
                    <h4 className="font-bold text-sm">2. API Keys &amp; Backups</h4>
                    <p className={darkMode ? 'text-slate-300' : 'text-slate-700'}>
                      You are responsible for managing your own Google Gemini API credentials, API quotas/billing, and safeguarding personal exports (<code>.aet</code> archives, PDFs, or Markdown files).
                    </p>
                  </section>
                  <section className="space-y-1.5">
                    <h4 className="font-bold text-sm">3. AI Outputs &amp; Code Execution</h4>
                    <p className={darkMode ? 'text-slate-300' : 'text-slate-700'}>
                      AI syntheses, study guides, and FAQs are generated probabilistically and should be cross-checked against authoritative primary sources. Code execution and terminal sandboxes must not be abused for unauthorized probing or resource exhaustion.
                    </p>
                  </section>
                  <section className="space-y-1.5">
                    <h4 className="font-bold text-sm">4. Brand Assets, Warranty &amp; Liability</h4>
                    <p className={darkMode ? 'text-slate-300' : 'text-slate-700'}>
                      Aether, the Eclipse emblem, and downloadable SVG/PNG marks remain the intellectual property of <code>2pro4youx</code>. The software is provided &ldquo;AS IS&rdquo; without warranties; <code>2pro4youx</code> is not liable for indirect/consequential damages or third-party outages. Contact:{' '}
                      <a href="mailto:2pro4youx@gmail.com" className="underline font-semibold" style={{ color: activePalette.primary }}>
                        2pro4youx@gmail.com
                      </a>.
                    </p>
                  </section>
                </>
              )}
            </div>

            {/* Footer */}
            <div
              className={`px-5 py-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs shrink-0 ${
                darkMode ? 'border-white/10 bg-white/[0.02]' : 'border-slate-200 bg-slate-50/80'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={tab === 'privacy' ? '/privacy.html' : '/terms.html'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`px-2.5 py-1.5 rounded-lg border font-medium flex items-center gap-1.5 transition ${
                    darkMode
                      ? 'border-white/15 bg-white/5 hover:bg-white/10 text-slate-200'
                      : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Standalone Page</span>
                </a>
                <a
                  href="/aether-logo.svg"
                  download="aether-logo.svg"
                  className={`px-2.5 py-1.5 rounded-lg border font-medium flex items-center gap-1.5 transition ${
                    darkMode
                      ? 'border-white/15 bg-white/5 hover:bg-white/10 text-slate-200'
                      : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Logo (.SVG)</span>
                </a>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-lg font-bold text-slate-950 transition cursor-pointer hover:opacity-90"
                style={{ background: `linear-gradient(135deg, ${activePalette.primary}, ${activePalette.accent})` }}
              >
                Done
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
