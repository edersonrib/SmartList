import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type PWAPlatform = 'android' | 'ios' | 'desktop';

interface PWAContextValue {
  /** True when the browser provided a native beforeinstallprompt event. */
  isInstallable: boolean;
  /** True when running as an installed standalone PWA or after appinstalled fires. */
  isInstalled: boolean;
  /** True immediately after a successful install action in the current session. */
  justInstalled: boolean;
  platform: PWAPlatform;
  isIOS: boolean;
  isAndroid: boolean;
  isDesktop: boolean;
  /** Whether the user dismissed the in-app installation invitation banner. */
  isInviteDismissed: boolean;
  showIOSGuide: boolean;
  openIOSGuide: () => void;
  closeIOSGuide: () => void;
  install: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  dismissInvite: () => void;
  /** Service Worker update availability (registerType: 'prompt'). */
  needRefresh: boolean;
  offlineReady: boolean;
  applyUpdate: () => Promise<void>;
  dismissUpdate: () => void;
  dismissOfflineReady: () => void;
  /** Whether the current document is running in a secure context suitable for PWA install. */
  isSecureContext: boolean;
  swStatus: 'idle' | 'registered' | 'unsupported' | 'error';
}

const DISMISS_STORAGE_KEY = 'smart_list_pwa_invite_dismissed_v1';
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

const PWAContext = createContext<PWAContextValue | null>(null);

function detectPlatform(): PWAPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent.toLowerCase();
  const isIPadOS = ua.includes('macintosh') && (navigator.maxTouchPoints ?? 0) > 1;
  if (/iphone|ipad|ipod/.test(ua) || isIPadOS) return 'ios';
  if (/android/.test(ua)) return 'android';
  return 'desktop';
}

function detectStandaloneInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaMatch =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return Boolean(mediaMatch || iosStandalone);
}

function readDismissedFlag(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export const PWAProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandaloneInstalled());
  const [justInstalled, setJustInstalled] = useState(false);
  const [platform] = useState<PWAPlatform>(() => detectPlatform());
  const [isInviteDismissed, setIsInviteDismissed] = useState<boolean>(() => readDismissedFlag());
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [swStatus, setSwStatus] = useState<PWAContextValue['swStatus']>('idle');
  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  const isSecureContext =
    typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true;

  // Register Service Worker with controlled prompt updates (never silently interrupts active shopping)
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      setSwStatus('unsupported');
      return;
    }

    let checkTimer: number | undefined;
    let registrationRef: ServiceWorkerRegistration | undefined;

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        setNeedRefresh(true);
      },
      onOfflineReady() {
        setOfflineReady(true);
      },
      onRegisteredSW(_swUrl, registration) {
        setSwStatus('registered');
        registrationRef = registration;
        if (registration) {
          checkTimer = window.setInterval(() => {
            if (navigator.onLine && !registration.installing) {
              void registration.update().catch(() => undefined);
            }
          }, UPDATE_CHECK_INTERVAL_MS);
        }
      },
      onRegisterError() {
        // Non-fatal inside restricted sandboxed iframe previews
        setSwStatus('error');
      },
    });

    updateSWRef.current = updateSW;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && navigator.onLine && registrationRef) {
        void registrationRef.update().catch(() => undefined);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (checkTimer !== undefined) window.clearInterval(checkTimer);
    };
  }, []);

  // Capture beforeinstallprompt, appinstalled, and display-mode changes globally once
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;

    const syncInstalled = () => {
      if (detectStandaloneInstalled()) {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setJustInstalled(true);
      setDeferredPrompt(null);
      setShowIOSGuide(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mediaQuery?.addEventListener?.('change', syncInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery?.removeEventListener?.('change', syncInstalled);
    };
  }, []);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      // beforeinstallprompt events can only be used once
      setDeferredPrompt(null);
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setJustInstalled(true);
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      setDeferredPrompt(null);
      return 'dismissed';
    }
  }, [deferredPrompt]);

  const dismissInvite = useCallback(() => {
    setIsInviteDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, 'true');
    } catch {
      // ignore storage restrictions
    }
  }, []);

  const openIOSGuide = useCallback(() => setShowIOSGuide(true), []);
  const closeIOSGuide = useCallback(() => setShowIOSGuide(false), []);

  const applyUpdate = useCallback(async () => {
    setNeedRefresh(false);
    if (updateSWRef.current) {
      await updateSWRef.current(true);
    } else {
      window.location.reload();
    }
  }, []);

  const dismissUpdate = useCallback(() => setNeedRefresh(false), []);
  const dismissOfflineReady = useCallback(() => setOfflineReady(false), []);

  const value = useMemo<PWAContextValue>(
    () => ({
      isInstallable: Boolean(deferredPrompt),
      isInstalled,
      justInstalled,
      platform,
      isIOS: platform === 'ios',
      isAndroid: platform === 'android',
      isDesktop: platform === 'desktop',
      isInviteDismissed,
      showIOSGuide,
      openIOSGuide,
      closeIOSGuide,
      install,
      dismissInvite,
      needRefresh,
      offlineReady,
      applyUpdate,
      dismissUpdate,
      dismissOfflineReady,
      isSecureContext,
      swStatus,
    }),
    [
      deferredPrompt,
      isInstalled,
      justInstalled,
      platform,
      isInviteDismissed,
      showIOSGuide,
      openIOSGuide,
      closeIOSGuide,
      install,
      dismissInvite,
      needRefresh,
      offlineReady,
      applyUpdate,
      dismissUpdate,
      dismissOfflineReady,
      isSecureContext,
      swStatus,
    ],
  );

  return <PWAContext.Provider value={value}>{children}</PWAContext.Provider>;
};

export function usePWA(): PWAContextValue {
  const ctx = useContext(PWAContext);
  if (!ctx) {
    throw new Error('usePWA deve ser utilizado dentro de <PWAProvider>.');
  }
  return ctx;
}
