import { createFileAccess as localCreate, sha256Hex as localHash } from '@tfc/core/fileAccess';
import { createFileAccess as releaseCreate, sha256Hex as releaseHash } from 'tfc-file-cloud/fileAccess';

/**
 * Explicit staging build only. A regular dev or production build is always local,
 * even if VITE_FILE_CLOUD_CLIENT leaks into its environment. This is not a storage selector.
 */
const useReleasedLeaf =
  import.meta.env.MODE === 'file-cloud-canary' && import.meta.env.VITE_FILE_CLOUD_CLIENT === 'registry';

export const createFileAccess: typeof localCreate = useReleasedLeaf ? releaseCreate : localCreate;
export const sha256Hex: typeof localHash = useReleasedLeaf ? releaseHash : localHash;
