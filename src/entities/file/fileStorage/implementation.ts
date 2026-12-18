import { createFileAccess as localCreate, sha256Hex as localHash } from '@tfc/core/fileAccess';
import { createFileAccess as releaseCreate, sha256Hex as releaseHash } from 'tfc-file-cloud/fileAccess';

import { scopedFileUiEnabled } from './scopedUi';

// Keep the current Hosting leaf by default. Select the proven npm leaf in the same explicitly scoped build.
const useReleasedLeaf = scopedFileUiEnabled;

export const createFileAccess: typeof localCreate = useReleasedLeaf ? releaseCreate : localCreate;
export const sha256Hex: typeof localHash = useReleasedLeaf ? releaseHash : localHash;
