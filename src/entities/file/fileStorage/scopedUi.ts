/** Keep the standalone renderer scoped to the existing explicit canary on main. */
export const scopedFileUiEnabled =
  import.meta.env.MODE === 'file-cloud-canary' && import.meta.env.VITE_FILE_CLOUD_CLIENT === 'registry';
