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

import { fromStore } from 'svelte/store';
import { router } from 'tinro';

import { acpSessions } from '/@/kaiden/stores/acp-sessions.svelte';
import { agentInfos } from '/@/kaiden/stores/agents';
import {
  allOpenshellSandboxes,
  clearSandboxActionError,
  setSandboxActionError,
} from '/@/kaiden/stores/openshell-sandboxes';
import { workspaceProjectInfos } from '/@/kaiden/stores/workspace-projects';
import type { WorkspaceProjectInfo } from '/@api/workspace-project-info';

import type { SandboxGroup, SandboxGrouping, SandboxRow } from './sandbox-view-model';
import { buildRows, countByFilter, isLiveStatus, projectTree } from './sandbox-view-model';

const STORAGE_KEY = 'kaiden.sandboxes.ui';

interface UiState {
  pinned: string[];
  collapsed: string[];
  mini: boolean;
  grouping: SandboxGrouping;
  panel: boolean;
}

const DEFAULT_UI: UiState = { pinned: [], collapsed: [], mini: false, grouping: 'status', panel: true };

/**
 * Sandboxes and projects as the sidebar, lists and details show them, with the actions on them.
 * What the user pinned or collapsed is UI state of this window and stays in local storage.
 */
export class SandboxWorkspace {
  ui = $state<UiState>(this.#load());
  /** Keys of the sandboxes an action is running on. */
  busy = $state<string[]>([]);

  readonly #sandboxes = fromStore(allOpenshellSandboxes);
  readonly #sessions = fromStore(acpSessions);
  readonly #agents = fromStore(agentInfos);
  readonly #projects = fromStore(workspaceProjectInfos);

  readonly projects: readonly WorkspaceProjectInfo[] = $derived(this.#projects.current);
  readonly rows: SandboxRow[] = $derived(
    buildRows(this.#sandboxes.current, this.#sessions.current, this.#agents.current, this.#projects.current),
  );
  readonly tree: SandboxGroup[] = $derived(projectTree(this.projects, this.rows, this.ui.pinned));
  readonly counts = $derived(countByFilter(this.rows));

  #load(): UiState {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
      return { ...DEFAULT_UI, ...(typeof stored === 'object' && stored ? stored : {}) };
    } catch (err: unknown) {
      console.warn('Could not read the saved sandbox view state, using defaults', err);
      return { ...DEFAULT_UI };
    }
  }

  #save(): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.ui));
  }

  #toggle(list: string[], key: string): string[] {
    return list.includes(key) ? list.filter(k => k !== key) : [...list, key];
  }

  togglePin(row: SandboxRow): void {
    this.ui.pinned = this.#toggle(this.ui.pinned, row.key);
    this.#save();
  }

  toggleCollapsed(key: string): void {
    this.ui.collapsed = this.#toggle(this.ui.collapsed, key);
    this.#save();
  }

  toggleMini(): void {
    this.ui.mini = !this.ui.mini;
    this.#save();
  }

  togglePanel(): void {
    this.ui.panel = !this.ui.panel;
    this.#save();
  }

  setGrouping(grouping: SandboxGrouping): void {
    this.ui.grouping = grouping;
    this.#save();
  }

  open(row: SandboxRow): void {
    router.goto(`/agent-workspaces/${encodeURIComponent(row.sandbox.id)}/terminal-agent`);
  }

  /** Runs an action on a sandbox; a failure is shown on its row. */
  async #run(row: SandboxRow, action: () => Promise<unknown>): Promise<void> {
    clearSandboxActionError(row.sandbox.id);
    this.busy = [...this.busy, row.key];
    try {
      await action();
    } catch (err: unknown) {
      console.error(`Action on sandbox ${row.sandbox.name} failed`, err);
      setSandboxActionError(row.sandbox.id, err instanceof Error ? err.message : String(err));
    } finally {
      this.busy = this.busy.filter(k => k !== row.key);
    }
  }

  async stop(row: SandboxRow): Promise<void> {
    await this.#run(row, () => window.stopSandbox(row.sandbox.name, row.sandbox.gatewayName));
  }

  async start(row: SandboxRow): Promise<void> {
    await this.#run(row, () => window.startSandbox(row.sandbox.name, row.sandbox.gatewayName));
  }

  async restart(row: SandboxRow): Promise<void> {
    await this.#run(row, () => window.restartSandbox(row.sandbox.name, row.sandbox.gatewayName));
  }

  async remove(row: SandboxRow): Promise<void> {
    await this.#run(row, () => window.deleteOpenshellSandbox(row.sandbox.name, row.sandbox.gatewayName));
  }

  async stopAll(project: WorkspaceProjectInfo): Promise<void> {
    const live = this.rows.filter(r => r.project?.id === project.id && isLiveStatus(r.status));
    await Promise.all(live.map(row => this.stop(row)));
  }

  async togglePinProject(project: WorkspaceProjectInfo): Promise<void> {
    await window.updateWorkspaceProject(project.id, { pinned: !project.pinned });
  }
}

export const sandboxWorkspace = new SandboxWorkspace();
