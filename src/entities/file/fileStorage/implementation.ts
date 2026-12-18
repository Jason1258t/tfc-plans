/** One shared byte-access client; HTTP and Firestore still supply their existing transports. */
import { createFileAccess, sha256Hex } from 'tfc-file-cloud/fileAccess';

export { createFileAccess, sha256Hex };
