/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_GEMINI_MODEL?: string;
  readonly VITE_GEMINI_FAST_MODEL?: string;
  readonly VITE_RECAPTCHA_SITE_KEY?: string;
  readonly VITE_APPCHECK_DEBUG?: string;
  readonly VITE_APPCHECK_DEBUG_TOKEN?: string;
  /** Реализация медиа: сервер сборки по умолчанию, firestore — совместимость */
  readonly VITE_FILES_STORAGE?: 'server' | 'firestore';
  /** Production uses published fileAccess by default; local is an operator rollback, not a storage selector. */
  readonly VITE_FILE_CLOUD_CLIENT?: 'local' | 'registry';
  /** Сервер задач разработки (по умолчанию — сервер сборки) */
  readonly VITE_DEV_API?: string;
}
