import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { subscribeToAuth } from './auth';

export type UiMode = 'sales' | 'admin';

interface AdminPinConfig {
  salt: string;
  hash: string;
  iterations: number;
  updatedAt?: number;
}

const STORAGE_KEY = 'mahally_ui_mode';
const PIN_CACHE_KEY = 'mahally_admin_pin_config';
const PIN_DOC_PATH = ['meta', 'ui_security'] as const;
const DEFAULT_ITERATIONS = 100000;

const LEGACY_PIN_CONFIG: AdminPinConfig = {
  salt: 'mahally-ui-mode-legacy-v1',
  hash: 'a17c3d047dced0416d7699c92aa3343759b5b126f19846bd44323f80b440521a',
  iterations: DEFAULT_ITERATIONS,
};

function readStoredMode(): UiMode {
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (val === 'sales' || val === 'admin') {
      return val;
    }
  } catch {
    // Ignore storage errors
  }
  return 'sales';
}

function writeStoredMode(mode: UiMode): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

function isValidPinConfig(val: any): val is AdminPinConfig {
  return (
    Boolean(val) &&
    typeof val.salt === 'string' &&
    val.salt.length >= 8 &&
    typeof val.hash === 'string' &&
    /^[0-9a-f]{64}$/i.test(val.hash) &&
    typeof val.iterations === 'number' &&
    Number.isFinite(val.iterations) &&
    val.iterations >= 10000
  );
}

function readCachedPinConfig(): AdminPinConfig | null {
  try {
    const raw = window.localStorage.getItem(PIN_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isValidPinConfig(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedPinConfig(config: AdminPinConfig): void {
  try {
    window.localStorage.setItem(PIN_CACHE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage errors
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) {
    diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePinHash(pin: string, salt: string, iterations: number): Promise<string> {
  if (!window.crypto?.subtle) {
    throw new Error('المتصفح الحالي لا يدعم التشفير الآمن (استخدم HTTPS أو localhost)');
  }
  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(salt),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

function generateSaltHex(): string {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function isPathAllowedInSales(pathname: string): boolean {
  if (pathname === '/cashier' || pathname === '/invoices' || pathname === '/items') {
    return true;
  }
  if (pathname.startsWith('/invoices/')) {
    return true;
  }
  return false;
}

interface UiModeContextValue {
  mode: UiMode;
  switchToSales: () => void;
  tryUnlockAdmin: (password: string) => Promise<boolean>;
  resetAdminPin: (newPin: string) => Promise<void>;
}

const UiModeContext = createContext<UiModeContextValue | null>(null);

export const UiModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<UiMode>(() => readStoredMode());
  const [pinConfig, setPinConfig] = useState<AdminPinConfig | null>(() => readCachedPinConfig());

  // مزامنة إعداد رمز وضع الإدارة المشفّر من Firestore بعد التحقق من تسجيل الدخول
  useEffect(() => {
    let unsubDoc: (() => void) | null = null;
    const unsubAuth = subscribeToAuth((user) => {
      if (unsubDoc) {
        unsubDoc();
        unsubDoc = null;
      }
      if (!user) return;
      unsubDoc = onSnapshot(
        doc(db, PIN_DOC_PATH[0], PIN_DOC_PATH[1]),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            if (isValidPinConfig(data)) {
              const clean: AdminPinConfig = {
                salt: data.salt,
                hash: data.hash,
                iterations: data.iterations,
                updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
              };
              setPinConfig(clean);
              writeCachedPinConfig(clean);
            }
          }
        },
        (err) => {
          console.warn('ui_security listener error:', err);
        }
      );
    });

    return () => {
      if (unsubDoc) unsubDoc();
      unsubAuth();
    };
  }, []);

  const switchToSales = useCallback(() => {
    setMode('sales');
    writeStoredMode('sales');
  }, []);

  const tryUnlockAdmin = useCallback(
    async (password: string): Promise<boolean> => {
      const candidate = password.trim();
      if (!candidate) return false;
      const activeConfig = pinConfig || LEGACY_PIN_CONFIG;
      const computed = await derivePinHash(candidate, activeConfig.salt, activeConfig.iterations);
      if (timingSafeEqualHex(computed, activeConfig.hash)) {
        setMode('admin');
        writeStoredMode('admin');
        return true;
      }
      return false;
    },
    [pinConfig]
  );

  const resetAdminPin = useCallback(async (newPin: string): Promise<void> => {
    const cleanPin = newPin.trim();
    if (cleanPin.length < 4) {
      throw new Error('يجب أن يكون الرمز الجديد 4 أحرف أو أرقام على الأقل');
    }
    const salt = generateSaltHex();
    const hash = await derivePinHash(cleanPin, salt, DEFAULT_ITERATIONS);
    const nextConfig: AdminPinConfig = {
      salt,
      hash,
      iterations: DEFAULT_ITERATIONS,
      updatedAt: Date.now(),
    };
    await setDoc(doc(db, PIN_DOC_PATH[0], PIN_DOC_PATH[1]), nextConfig, { merge: true });
    setPinConfig(nextConfig);
    writeCachedPinConfig(nextConfig);
    setMode('admin');
    writeStoredMode('admin');
  }, []);

  return (
    <UiModeContext.Provider value={{ mode, switchToSales, tryUnlockAdmin, resetAdminPin }}>
      {children}
    </UiModeContext.Provider>
  );
};

export function useUiMode(): UiModeContextValue {
  const ctx = useContext(UiModeContext);
  if (!ctx) {
    throw new Error('useUiMode must be used within a UiModeProvider');
  }
  return ctx;
}
