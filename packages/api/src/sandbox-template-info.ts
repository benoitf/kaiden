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

import type { AgentWorkspaceMount, AgentWorkspaceResources, NetworkConfiguration } from './agent-workspace-info.js';

/** Where a sandbox template comes from. */
export type SandboxTemplateScope = 'repo' | 'user' | 'builtin';

/** A question asked when a sandbox is started from the template. */
export interface SandboxTemplateParameter {
  /** Referenced as `${name}` in hosts and environment values. */
  name: string;
  /** The question shown to the user. */
  label: string;
  kind: 'choice' | 'text';
  /** Allowed answers for a `choice` parameter. */
  choices?: string[];
  /** Answer used when none is given. */
  default?: string;
}

export interface SandboxTemplateModel {
  providerId: string;
  label: string;
}

export interface SandboxTemplateVariable {
  name: string;
  /** May reference parameters as `${name}`. */
  value: string;
}

/**
 * A named, reusable sandbox boundary: what a sandbox started from it can see, reach and use.
 * This is the content of a template file (`<folder>/.kaiden/templates/<name>.yaml` or the user templates directory).
 */
export interface SandboxTemplateContent {
  name: string;
  description?: string;
  /** Id of the template this one builds on. Its lines are included and stay linked. Defaults to none. */
  extends?: string;
  /** Keys of inherited lines left out, as given by `SandboxTemplateResolver.key`. Defaults to none. */
  exclude?: string[];
  /** Agent id; the user's default agent is used when not set. */
  agent?: string;
  /** Preferred model; the user's default model for the agent is used when not set. */
  model?: SandboxTemplateModel;
  /** Container image; the agent's base image is used when not set. */
  image?: string;
  /** Compute resources; the gateway default is used when not set. */
  resources?: AgentWorkspaceResources;
  network: NetworkConfiguration;
  /** Extra folders from the host, in addition to the project folder. */
  mounts: AgentWorkspaceMount[];
  /** Secret Vault secret names. */
  secrets: string[];
  /** Skill names. */
  skills: string[];
  /** MCP server ids. */
  mcpServers: string[];
  /** Environment variables set inside the sandbox. Defaults to none. */
  environment?: SandboxTemplateVariable[];
  /** Ports opened from the sandbox to the host. Defaults to none. */
  ports?: number[];
  /** OCI images of add-ons. Defaults to none. */
  addonImages?: string[];
  /** Questions asked when a sandbox starts. Defaults to none. */
  parameters?: SandboxTemplateParameter[];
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

/** Sections a template line belongs to. */
export type SandboxTemplateSection =
  | 'files'
  | 'net'
  | 'creds'
  | 'skills'
  | 'mcp'
  | 'env'
  | 'ports'
  | 'addons'
  | 'params';

/** A template with its parents merged in and its parameters applied. */
export interface ResolvedSandboxTemplate extends SandboxTemplateInfo {
  /** Templates it builds on, nearest first. */
  parents: SandboxTemplateInfo[];
  /** For each line key, the id of the template that provides it. */
  origins: Record<string, string>;
  /** Id of an `extends` target that does not exist, if any. */
  missingParent?: string;
}
