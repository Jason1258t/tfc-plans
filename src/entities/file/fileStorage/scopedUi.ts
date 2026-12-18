/** The registry byte leaf and scoped UI both require explicit activation on the Hosting baseline. */
export function shouldEnableScopedFileUi(mode: string, client?: string, activation?: string) {
  return client === 'registry' && (mode === 'file-cloud-canary' || (mode === 'production' && activation === '1'));
}
export const scopedFileUiEnabled = shouldEnableScopedFileUi(
  import.meta.env.MODE,
  import.meta.env.VITE_FILE_CLOUD_CLIENT,
  import.meta.env.VITE_FILE_CLOUD_SCOPED_UI,
);
