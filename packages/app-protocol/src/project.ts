import type { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { TitleInput, TitleSource } from './title';

/** Project identifier, title, and time information. */
export type ProjectRecord = {
  id: string;
  title: string;
  titleSource: TitleSource;
  canvasVersion: number;
  canvasContentHash?: string;
  canvasSavedAt?: string;
  createdAt: string;
  updatedAt: string;
  conversationCount?: number;
}

/** Retrieve the records of the projects returned when querying the list of projects. */
export type ProjectListResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  projects: ProjectRecord[];
  examplesPending?: boolean;
}

/** List available examples to provide information. */
export type ExampleListResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  examples: Array<{
    id: string;
    title: string;
    description: string;
    tags: string[];
    plugins: string[];
    initial: boolean;
    cover: string;
    size: number;
  }>;
}

/** Initial information submitted when creating the project. */
export type CreateProjectRequest = TitleInput & {
  protocolVersion: typeof PROTOCOL_VERSION;
}

/** Retrieve or update records returned after reading or updating a project. */
export type ProjectResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  project: ProjectRecord;
}

/** Modify fields submitted when modifying an existing project. */
export type UpdateProjectRequest = {
  protocolVersion: typeof PROTOCOL_VERSION;
  title: string;
}
