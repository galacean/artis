/** The maximum file size for a single project asset, independent of media generation restrictions. */
export const MAX_PROJECT_FILE_BYTES = 100 * 1024 * 1024;
/** The maximum number of files that can be attached per single request. */
export const MAX_ATTACHMENT_FILES = 8;

/** Check if the file name complies with the project file naming constraints. */
export function isProjectFileName(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 180 && value !== '.' && value !== '..' &&
    !/[\\/]/.test(value) && !Array.from(value).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127);
}
