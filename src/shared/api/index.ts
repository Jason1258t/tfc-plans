/** Общий слой API: Firebase, подписки Firestore, состояние синхронизации и аналитика. Снаружи — `@/shared/api`. */
export { app, appCheck, auth, authReady, db, firebaseEnabled } from './firebase';
export { createCollectionStore, createLocalStore, type CollectionStore } from './store';
export {
  closeKeyRequest,
  isPlayer,
  KeyRequiredError,
  loginWithKey,
  logout,
  PACK_SERVER_URL,
  playerOnly,
  requestKey,
  requirePlayer,
  subscribeAccess,
  useAccess,
  useKeyName,
  useKeyRequest,
  type AccessStatus,
} from './access';
export { createLiveList } from './liveList';
export type {
  AskParams,
  BlockRow,
  CandidateRow,
  ChatTurn,
  DevDraftAnswer,
  DevDraftFile,
  DevDraftInput,
  DevLinkSuggestion,
  ExtractedResource,
  GeneratedHint,
  PatchNotesInput,
  ReplacementAnswer,
} from './gemini';
export {
  askGemini,
  draftDevTask,
  extractResources,
  geminiEnabled,
  geminiErrorText,
  generatePatchNotes,
  generateRecipeHint,
  searchDevLinks,
  suggestReplacements,
} from './gemini';
export { clearSyncError, useCollectionFresh, usePendingIds, useSyncStatus, type SyncStatus } from './sync';
export {
  analyticsOff,
  flush,
  purgeExpired,
  setAnalyticsOff,
  track,
  trackView,
  useSearchTrack,
  type Visit,
  type VisitDay,
  type VisitEvent,
} from './analytics';

export { recoverableSubscription } from './recoverableSubscription';
export { subscribeEvents, type EventStreamOptions, type ServerEvent } from './eventStream';
