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

/** Where a sandbox template comes from. */
export type SandboxTemplateScope = 'repo' | 'user' | 'builtin';

/**
 * A named, reusable sandbox boundary: what a sandbox started from it can see, reach and use.
 * This is the content of a template file (`<folder>/.kaiden/templates/<name>.json` or the user templates directory).
 */
export interface SandboxTemplateContent {
  name: string;
  description?: string;
  /** Agent id; the user's default agent is used when not set. */
  agent?: string;
  /** Container image; the agent's base image is used when not set. */
  image?: string;
  network: NetworkConfiguration;
  /** Extra folders from the host, in addition to the project folder. */
  mounts: AgentWorkspaceMount[];
  /** Secret Vault secret names. */
  secrets: string[];
  /** Skill names. */
  skills: string[];
  /** MCP server ids. */
  mcpServers: string[];
}

export interface SandboxTemplateInfo extends SandboxTemplateContent {
  /** `<scope>:<file name without extension>` */
  id: string;
  scope: SandboxTemplateScope;
}

export interface SandboxTemplateSaveOptions {
  template: SandboxTemplateContent;
  scope: Exclude<SandboxTemplateScope, 'builtin'>;
  /** Project folder; required for the `repo` scope. */
  folder?: string;
}
