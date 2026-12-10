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

import { expect, test } from 'vitest';

import type { SandboxInfoWithGateway } from '/@/kaiden/stores/openshell-sandboxes';
import type { AcpSessionInfo } from '/@api/acp-session-info';
import type { AgentInfo } from '/@api/agent-info';
import { AGENT_LABEL } from '/@api/openshell-gateway-info';
import type { WorkspaceProjectInfo } from '/@api/workspace-project-info';

import { buildRows, countByFilter, filterRows, groupRows, projectTree, statusOf } from './sandbox-view-model';

function sandbox(name: string, phase: string, extra: Partial<SandboxInfoWithGateway> = {}): SandboxInfoWithGateway {
  return {
    id: `id-${name}`,
    name,
    phase,
    gatewayName: 'kaiden-local',
    labels: { [AGENT_LABEL]: 'opencode' },
    ...extra,
  } as SandboxInfoWithGateway;
}

function project(id: string, extra: Partial<WorkspaceProjectInfo> = {}): WorkspaceProjectInfo {
  return {
    id,
    name: id,
    folder: `/home/me/${id}`,
    skills: [],
    mcpServers: [],
    knowledges: [],
    secrets: [],
    filesystem: { mode: 'project', mounts: [] },
    network: { mode: 'deny' },
    ...extra,
  };
}

const AGENTS = [{ id: 'opencode', name: 'OpenCode' }] as AgentInfo[];
const PAYMENTS = project('payments-api');
const BILLING = project('billing-ui');
const SANDBOXES = [
  sandbox('payments-api-dev', 'Ready', { project: 'payments-api' }),
  sandbox('payments-api-docs', 'Stopped', { project: 'payments-api' }),
  sandbox('billing', 'Provisioning', { sourcePath: '/home/me/billing-ui' }),
  sandbox('scratch', 'Ready'),
  sandbox('broken', 'Error', { actionError: 'image pull failed' }),
];
const SESSIONS = [{ id: 's1', sandboxName: 'scratch', status: 'waiting_input' }] as AcpSessionInfo[];
const ROWS = buildRows(SANDBOXES, SESSIONS, AGENTS, [PAYMENTS, BILLING]);

test.each([
  ['Ready', false, 'running'],
  ['Ready', true, 'waiting'],
  ['Provisioning', false, 'starting'],
  ['Starting', true, 'starting'],
  ['Stopped', false, 'stopped'],
  ['Suspended', false, 'stopped'],
  ['Deleting', false, 'stopped'],
  ['Error', false, 'error'],
  ['Unknown', false, 'error'],
] as const)('phase %s (waiting: %s) is %s', (phase, waiting, status) => {
  expect(statusOf(phase, waiting)).toBe(status);
});

test('rows carry status, agent, project and a name without the project prefix', () => {
  expect(ROWS.map(r => [r.sandbox.name, r.status, r.project?.id, r.displayName, r.agentName])).toEqual([
    ['payments-api-dev', 'running', 'payments-api', 'dev', 'OpenCode'],
    ['payments-api-docs', 'stopped', 'payments-api', 'docs', 'OpenCode'],
    ['billing', 'starting', 'billing-ui', 'billing', 'OpenCode'],
    ['scratch', 'waiting', undefined, 'scratch', 'OpenCode'],
    ['broken', 'error', undefined, 'broken', 'OpenCode'],
  ]);
});

test('a sandbox waits only when one of its ACP sessions waits for input', () => {
  expect(ROWS.find(r => r.sandbox.name === 'scratch')).toMatchObject({
    waitingSession: { id: 's1' },
    activity: 'Waiting for your input',
  });
  expect(ROWS.find(r => r.sandbox.name === 'payments-api-dev')?.waitingSession).toBeUndefined();
});

test('the activity of a failed sandbox is its error', () => {
  expect(ROWS.find(r => r.sandbox.name === 'broken')?.activity).toBe('image pull failed');
});

test('counts per filter', () => {
  expect(countByFilter(ROWS)).toEqual({ all: 5, running: 3, stopped: 2, waiting: 1 });
});

test.each([
  [{ filter: 'waiting' }, ['scratch']],
  [{ filter: 'stopped' }, ['payments-api-docs', 'broken']],
  [{ projectId: 'payments-api' }, ['payments-api-dev', 'payments-api-docs']],
  [{ projectId: 'none' }, ['scratch', 'broken']],
  [{ search: 'BILLING' }, ['billing']],
  [{ search: 'opencode', filter: 'running' }, ['payments-api-dev', 'billing', 'scratch']],
] as const)('filter %j keeps %j', (options, names) => {
  expect(filterRows(ROWS, options).map(r => r.sandbox.name)).toEqual(names);
});

test('grouped by status: waiting first, empty groups dropped', () => {
  const groups = groupRows(ROWS, 'status');

  expect(groups.map(g => [g.label, g.rows.map(r => r.sandbox.name)])).toEqual([
    ['Running', ['scratch', 'payments-api-dev', 'billing']],
    ['Stopped', ['broken', 'payments-api-docs']],
  ]);
  expect(groupRows(filterRows(ROWS, { filter: 'waiting' }), 'status').map(g => g.label)).toEqual(['Running']);
});

test('grouped by project', () => {
  expect(groupRows(ROWS, 'project').map(g => [g.label, g.rows.length])).toEqual([
    ['payments-api', 2],
    ['billing-ui', 1],
    ['No project', 2],
  ]);
});

test('the tree lists every project, pinned first, then sandboxes without project', () => {
  const tree = projectTree([PAYMENTS, { ...BILLING, pinned: true }, project('empty')], ROWS);

  expect(tree.map(g => [g.label, g.rows.map(r => r.displayName)])).toEqual([
    ['billing-ui', ['billing']],
    ['empty', []],
    ['payments-api', ['dev', 'docs']],
    ['No project', ['scratch', 'broken']],
  ]);
});

test('pinned sandboxes come first in their project', () => {
  const tree = projectTree([PAYMENTS], ROWS, ['kaiden-local/payments-api-docs']);

  expect(tree[0]?.rows.map(r => r.displayName)).toEqual(['docs', 'dev']);
});

test('without orphan sandboxes there is no "No project" node', () => {
  const rows = ROWS.filter(r => r.project);

  expect(projectTree([PAYMENTS, BILLING], rows).map(g => g.label)).toEqual(['billing-ui', 'payments-api']);
});
