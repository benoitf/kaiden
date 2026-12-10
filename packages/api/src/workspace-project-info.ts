/**********************************************************************
 * Copyright (C) 2026 Red Hat, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 * SPDX-License-Identifier: Apache-2.0
 ***********************************************************************/

import type { AgentWorkspaceMount, NetworkConfiguration } from './agent-workspace-info.js';

export interface FilesystemConfiguration {
  mode: string;
  mounts: AgentWorkspaceMount[];
}

export interface WorkspaceProjectInfo {
  id: string;
  name: string;
  description?: string;
  folder: string;
  skills: string[];
  mcpServers: string[];
  knowledges: string[];
  secrets: string[];
  filesystem: FilesystemConfiguration;
  network: NetworkConfiguration;
  /** Id of the sandbox template suggested first for this project. Defaults to the one detected from its code. */
  defaultTemplateId?: string;
  /** Saved starts shown on the project's Start button. Defaults to none. */
  startShortcuts?: WorkspaceProjectStartShortcut[];
  /** Shown first in the project list. Defaults to false. */
  pinned?: boolean;
}

/** A sandbox template plus every choice made once, to start a sandbox in one click. */
export interface WorkspaceProjectStartShortcut {
  id: string;
  templateId: string;
  /** Agent id. */
  agent: string;
  /** Model used with the agent; the user's default model for the agent when not set. */
  model?: { providerId: string; label: string };
  /** Answers to the template parameters. Defaults to each parameter's default. */
  parameters?: Record<string, string>;
  /** Timestamp of the last start, in milliseconds. */
  lastUsed?: number;
}

/** What the files of a folder say about the project in it. */
export interface ProjectStackInfo {
  /** Detected technology, e.g. `Node.js`. Undefined when nothing was recognised. */
  stack?: string;
  language?: string;
  packageManager?: string;
  /** Files the detection is based on. */
  files: string[];
  /** Id of the built-in sandbox template that fits the stack. */
  starterId?: string;
  /** Image named by the project's devcontainer.json, if any. */
  image?: string;
  /** Number of sandbox templates in the folder's `.kaiden/templates`. */
  templates: number;
}

export type WorkspaceProjectCreateOptions = Omit<WorkspaceProjectInfo, 'id'>;

export type WorkspaceProjectUpdateOptions = Partial<Omit<WorkspaceProjectInfo, 'id'>>;

export interface WorkspaceProjectAnalysis {
  name: string;
  description?: string;
  folder: string;
  gitRepository?: string;
  gitBranch?: string;
}
