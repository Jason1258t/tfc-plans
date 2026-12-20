import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check';
import { connectAuthEmulator, initializeAuth, inMemoryPersistence, getAuth, signInAnonymously } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  memoryLocalCache,
  initializeFirestore,
  persistentLocalCache,
  persistentSingleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { acceptance, acceptanceFirebase } from './acceptance';
import { installSessionRecovery } from './sessionRecovery';

const config = acceptance
  ? acceptanceFirebase
  : {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
    };

/** Без конфига приложение работает в локальном режиме (localStorage) — удобно для разработки */
export const firebaseEnabled = Boolean(config.apiKey && config.projectId);

export const app: FirebaseApp | null = firebaseEnabled ? initializeApp(config) : null;

/**
 * App Check: Firestore и Gemini принимают запросы только от этого сайта (reCAPTCHA Enterprise,
 * невидимая проверка). Для отладки с чужого домена: VITE_APPCHECK_DEBUG=true и токен из консоли
 * браузера зарегистрировать в Firebase Console → App Check → Manage debug tokens.
 */
const recaptchaKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
function setupAppCheck(app: FirebaseApp, siteKey: string): AppCheck {
  // Локальная разработка: заранее зарегистрированный debug-токен (только в dev-сборке, в прод не попадает)
  const debugToken = import.meta.env.DEV ? import.meta.env.VITE_APPCHECK_DEBUG_TOKEN : undefined;
  if (debugToken || import.meta.env.VITE_APPCHECK_DEBUG === 'true') {
    (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN =
      debugToken || true;
  }
  return initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true,
  });
}
/** Нужен и серверу файлов: он проверяет токен App Check так же, как Firestore */
export const appCheck: AppCheck | null = app && !acceptance && recaptchaKey ? setupAppCheck(app, recaptchaKey) : null;
export const db: Firestore | null = app
  ? initializeFirestore(app, {
      ignoreUndefinedProperties: true,
      // Каждая вкладка использует свои актуальные токены. Общая ведущая вкладка может быть
      // заморожена браузером и продолжать слать устаревший App Check (dev #137).
      // Первая вкладка сохраняет кэш на диске, остальные SDK переводит на кэш в памяти.
      localCache: acceptance
        ? memoryLocalCache()
        : persistentLocalCache({ tabManager: persistentSingleTabManager({}) }),
    })
  : null;

/**
 * Ник хранится в куке; анонимная сессия получает права игрока через claims после обмена ключа.
 * В режиме приёмки автовход отключён: синтетические аккаунты входят через локальный Auth Emulator.
 */
export const auth = app
  ? acceptance
    ? initializeAuth(app, { persistence: inMemoryPersistence })
    : getAuth(app)
  : null;
if (acceptance) {
  if (!auth || !db) throw new Error('Не удалось создать локальные Firebase SDK');
  connectAuthEmulator(auth, 'http://127.0.0.1:19099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 18080);
}

export const authReady: Promise<void> =
  auth && !acceptance
    ? signInAnonymously(auth).then(
        () => undefined,
        (e) => console.warn('Анонимный вход не удался (включите Anonymous в Firebase Auth):', e),
      )
    : Promise.resolve();

if (auth) {
  installSessionRecovery(async () => {
    await authReady;
    await Promise.all([auth.currentUser?.getIdToken(true), appCheck ? getToken(appCheck, true) : undefined]);
  });
}

// Диагностика только по явной ссылке; значения токенов в журнал не попадают.
if (new URLSearchParams(location.search).get('firebaseDebug') === '1') {
  void import('./firebaseDebug').then(({ diagnoseFirebase }) =>
    diagnoseFirebase({ app, appCheck, auth, authReady, db }),
  );
}
