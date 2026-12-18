import { createFileAccess as localCreate, sha256Hex as localHash } from '@tfc/core/fileAccess';
import { createFileAccess as releaseCreate, sha256Hex as releaseHash } from 'tfc-file-cloud/fileAccess';

// Implementation selector only: neither storage nor access policy changes.
const useReleasedLeaf =
  import.meta.env.PROD && import.meta.env.MODE === 'production'
    ? import.meta.env.VITE_FILE_CLOUD_CLIENT !== 'local'
    : import.meta.env.MODE === 'file-cloud-canary' && import.meta.env.VITE_FILE_CLOUD_CLIENT === 'registry';

export const createFileAccess: typeof localCreate = useReleasedLeaf ? releaseCreate : localCreate;
export const sha256Hex: typeof localHash = useReleasedLeaf ? releaseHash : localHash;
