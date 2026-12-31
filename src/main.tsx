import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { applyDesktopOsAttribute } from './utils/deviceOs';

if (typeof document !== 'undefined') {
  applyDesktopOsAttribute();
}

async function clearDevServiceWorkers(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(
      regs.map(async (reg) => {
        const scriptUrl =
          reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
        if (import.meta.env.DEV || scriptUrl.includes('dev-sw')) {
          await reg.unregister();
        }
      })
    );
  } catch {
    // Ignore registration cleanup failures
  }
  if (import.meta.env.DEV && 'caches' in window) {
    try {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.includes('workbox') || k.includes('vite-pwa'))
          .map((k) => caches.delete(k))
      );
    } catch {
      // Ignore cache storage failures
    }
  }
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    registerSW({
      immediate: true,
      onOfflineReady() {
        window.dispatchEvent(new CustomEvent('aether-pwa-offline-ready'));
      },
      onNeedRefresh() {
        window.dispatchEvent(new CustomEvent('aether-pwa-need-refresh'));
      },
    });
  } else {
    void clearDevServiceWorkers();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    try {
      const now = Date.now();
      const lastRaw = Number(sessionStorage.getItem('aether_preload_reload_at') || '0');
      if (!Number.isFinite(lastRaw) || now - lastRaw > 12000) {
        sessionStorage.setItem('aether_preload_reload_at', String(now));
        event.preventDefault();
        window.location.reload();
      }
    } catch {
      // Ignore sessionStorage restrictions
    }
  });
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Unexpected startup error',
    };
  }

  componentDidCatch(error: unknown) {
    console.error('Aether root render boundary caught an error:', error);
  }

  private handleReload = async (clearCaches: boolean) => {
    if (clearCaches) {
      try {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister()));
        }
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
      } catch {
        // Ignore cleanup errors
      }
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100dvh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            background: '#090d16',
            color: '#f8fafc',
            fontFamily: "var(--font-sans, 'Plus Jakarta Sans', 'Ubuntu', 'Cantarell', 'Noto Sans', system-ui, sans-serif)",
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '380px',
              borderRadius: '20px',
              border: '1px solid rgba(255,255,255,0.14)',
              background: 'rgba(15, 23, 42, 0.85)',
              padding: '22px',
              textAlign: 'center',
              boxShadow: '0 24px 60px rgba(0,0,0,0.5)',
            }}
          >
            <h2 style={{ margin: '0 0 8px', fontSize: '16px', fontWeight: 700 }}>
              Aether needs a quick reload
            </h2>
            <p style={{ margin: '0 0 16px', fontSize: '12px', color: '#94a3b8', lineHeight: 1.5 }}>
              {this.state.message || 'The workspace could not finish loading after refreshing.'}
            </p>
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => void this.handleReload(false)}
                style={{
                  padding: '9px 16px',
                  borderRadius: '12px',
                  border: 'none',
                  background: '#e2e8f0',
                  color: '#090d16',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Reload
              </button>
              <button
                type="button"
                onClick={() => void this.handleReload(true)}
                style={{
                  padding: '9px 14px',
                  borderRadius: '12px',
                  border: '1px solid rgba(255,255,255,0.16)',
                  background: 'rgba(255,255,255,0.06)',
                  color: '#e2e8f0',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Clear Cache & Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

try {
  sessionStorage.removeItem('aether_boot_autoreload_v1');
  sessionStorage.removeItem('aether_dev_sw_cleared_v1');
} catch {
  // Ignore sessionStorage restrictions
}
document.documentElement.setAttribute('data-aether-mounted', 'true');
if (typeof window !== 'undefined') {
  window.dispatchEvent(new CustomEvent('aether-mounted'));
}
createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>
);
