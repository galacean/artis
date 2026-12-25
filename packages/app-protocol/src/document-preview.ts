/** Create a record associating the package path with the specific content of the file when previewing. */
export type DocumentPreviewFile = { path: string; hash: string };
/** Create a request to preview the temporary file based on the entry file and file hash list. */
export type CreateDocumentPreviewRequest = {
  entry: string;
  files: DocumentPreviewFile[];
  /** The root address of the service accessible via the browser, which must include a reverse proxy or a path prefix for pairing. */
  baseURL: string;
};
/** Temporary preview entry address, snapshot identifier, and expiration time. */
export type DocumentPreviewResponse = {
  protocolVersion: 1;
  snapshotId: string;
  entryURL: string;
  expiresAt: number;
};
