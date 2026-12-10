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

import type { SandboxInfoWithGateway } from '/@/kaiden/stores/openshell-sandboxes';
import type { AcpSessionInfo } from '/@api/acp-session-info';
import type { AgentInfo } from '/@api/agent-info';
import { AGENT_LABEL } from '/@api/openshell-gateway-info';
import type { WorkspaceProjectInfo } from '/@api/workspace-project-info';

export type SandboxStatus = 'waiting' | 'running' | 'starting' | 'error' | 'stopped';
export type SandboxFilter = 'all' | 'running' | 'stopped' | 'waiting';
export type SandboxGrouping = 'status' | 'project';

/** Value of the project filter for sandboxes that belong to no project. */
export const NO_PROJECT = 'none';

export interface SandboxRow {
  sandbox: SandboxInfoWithGateway;
  /** Unique across gateways. */
  key: string;
  status: SandboxStatus;
  agentName?: string;
  project?: WorkspaceProjectInfo;
  /** ACP session of this sandbox whose agent is waiting for the user. */
  waitingSession?: AcpSessionInfo;
  activity: string;
  /** Name without the project prefix, for display under its project. */
  displayName: string;
}

export interface SandboxGroup {
  key: string;
  label: string;
  project?: WorkspaceProjectInfo;
  rows: SandboxRow[];
}

// full static class names so Tailwind picks them up
export const STATUS_INFO: Record<SandboxStatus, { label: string; dot: string; text: string; rank: number }> = {
  waiting: {
    label: 'Waiting',
    dot: 'bg-[var(--pd-state-warning)]',
    text: 'text-[var(--pd-state-warning)]',
    rank: 0,
  },
  running: {
    label: 'Running',
    dot: 'bg-[var(--pd-status-running)]',
    text: 'text-[var(--pd-status-running)]',
    rank: 1,
  },
  starting: {
    label: 'Starting',
    dot: 'bg-[var(--pd-status-starting)]',
    text: 'text-[var(--pd-status-starting)]',
    rank: 2,
  },
  error: { label: 'Error', dot: 'bg-[var(--pd-state-error)]', text: 'text-[var(--pd-state-error)]', rank: 3 },
  stopped: {
    label: 'Stopped',
    dot: 'bg-[var(--pd-status-stopped)]',
    text: 'text-[var(--pd-status-stopped)]',
    rank: 4,
  },
};

const STARTING_PHASES = ['Provisioning', 'Starting'];
const ERROR_PHASES = ['Error', 'Unknown', 'Unspecified'];

export function statusOf(phase: string, waiting: boolean): SandboxStatus {
  if (phase === 'Ready') return waiting ? 'waiting' : 'running';
  if (STARTING_PHASES.includes(phase)) return 'starting';
  return ERROR_PHASES.includes(phase) ? 'error' : 'stopped';
}

/** A sandbox that is doing something: it can be stopped, and has a terminal. */
export function isLiveStatus(status: SandboxStatus): boolean {
  return status === 'waiting' || status === 'running' || status === 'starting';
}

export function sandboxKey(sandbox: { name: string; gatewayName: string }): string {
  return `${sandbox.gatewayName}/${sandbox.name}`;
}

function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function activityOf(status: SandboxStatus, sandbox: SandboxInfoWithGateway): string {
  if (sandbox.actionError) return sandbox.actionError;
  if (status === 'waiting') return 'Waiting for your input';
  if (status === 'running') return 'Running';
  return sandbox.phase;
}

export function buildRows(
  sandboxes: readonly SandboxInfoWithGateway[],
  sessions: readonly AcpSessionInfo[],
  agents: readonly AgentInfo[],
  projects: readonly WorkspaceProjectInfo[],
): SandboxRow[] {
  return sandboxes.map(sandbox => {
    const waitingSession = sessions.find(
      s => s.status === 'waiting_input' && (s.sandboxId === sandbox.id || s.sandboxName === sandbox.name),
    );
    const status = statusOf(sandbox.phase, waitingSession !== undefined);
    const project =
      projects.find(p => p.id === sandbox.project) ??
      projects.find(p => sandbox.sourcePath !== undefined && p.folder === sandbox.sourcePath);
    const prefix = project ? `${slug(project.name)}-` : '';
    const agentId = sandbox.labels?.[AGENT_LABEL];
    return {
      sandbox,
      key: sandboxKey(sandbox),
      status,
      agentName: agents.find(a => a.id === agentId)?.name ?? agentId,
      project,
      waitingSession,
      activity: activityOf(status, sandbox),
      displayName: prefix && sandbox.name.startsWith(prefix) ? sandbox.name.slice(prefix.length) : sandbox.name,
    };
  });
}

function byRank(a: SandboxRow, b: SandboxRow): number {
  return STATUS_INFO[a.status].rank - STATUS_INFO[b.status].rank;
}

export function filterRows(
  rows: readonly SandboxRow[],
  options: { filter?: SandboxFilter; search?: string; projectId?: string },
): SandboxRow[] {
  const search = options.search?.trim().toLowerCase() ?? '';
  return rows.filter(row => {
    if (options.projectId === NO_PROJECT && row.project) return false;
    if (options.projectId && options.projectId !== NO_PROJECT && row.project?.id !== options.projectId) return false;
    if (options.filter === 'waiting' && row.status !== 'waiting') return false;
    if (options.filter === 'running' && !isLiveStatus(row.status)) return false;
    if (options.filter === 'stopped' && isLiveStatus(row.status)) return false;
    const text = [row.sandbox.name, row.project?.name, row.agentName, row.sandbox.template, row.sandbox.gatewayName]
      .join(' ')
      .toLowerCase();
    return text.includes(search);
  });
}

export function countByFilter(rows: readonly SandboxRow[]): Record<SandboxFilter, number> {
  return {
    all: rows.length,
    running: rows.filter(r => isLiveStatus(r.status)).length,
    stopped: rows.filter(r => !isLiveStatus(r.status)).length,
    waiting: rows.filter(r => r.status === 'waiting').length,
  };
}

export function groupRows(rows: readonly SandboxRow[], grouping: SandboxGrouping): SandboxGroup[] {
  if (grouping === 'status') {
    const live = rows.filter(r => isLiveStatus(r.status)).toSorted(byRank);
    const rest = rows.filter(r => !isLiveStatus(r.status)).toSorted(byRank);
    return [
      { key: 'running', label: 'Running', rows: live },
      { key: 'stopped', label: 'Stopped', rows: rest },
    ].filter(group => group.rows.length > 0);
  }
  const groups = new Map<string, SandboxGroup>();
  for (const row of rows) {
    const key = row.project?.id ?? NO_PROJECT;
    const group = groups.get(key) ?? { key, label: row.project?.name ?? 'No project', project: row.project, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].map(group => ({ ...group, rows: group.rows.toSorted(byRank) }));
}

/**
 * The sidebar tree: every project with its sandboxes, pinned ones first, then "No project" when
 * some sandboxes belong to none.
 */
export function projectTree(
  projects: readonly WorkspaceProjectInfo[],
  rows: readonly SandboxRow[],
  pinnedSandboxes: readonly string[] = [],
): SandboxGroup[] {
  const sorted = (list: SandboxRow[]): SandboxRow[] =>
    list.toSorted(
      (a, b) => Number(pinnedSandboxes.includes(b.key)) - Number(pinnedSandboxes.includes(a.key)) || byRank(a, b),
    );
  const tree: SandboxGroup[] = projects
    .toSorted((a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false) || a.name.localeCompare(b.name))
    .map(project => ({
      key: project.id,
      label: project.name,
      project,
      rows: sorted(rows.filter(r => r.project?.id === project.id)),
    }));
  const orphans = rows.filter(r => !r.project);
  if (orphans.length > 0) tree.push({ key: NO_PROJECT, label: 'No project', rows: sorted(orphans) });
  return tree;
}
