/** When the target project is unavailable, an error is thrown by the host to allow the user to exit the project interface. */
export class ProjectGoneError extends Error {
  constructor (readonly projectId: string, message = 'Project not found.') {
    super(message);
    this.name = 'ProjectGoneError';
  }
}
