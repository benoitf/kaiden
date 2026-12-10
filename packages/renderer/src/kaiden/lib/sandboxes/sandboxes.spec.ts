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

import '@testing-library/jest-dom/vitest';

import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { router } from 'tinro';
import { assert, beforeEach, expect, test, vi } from 'vitest';

import { acpSessions } from '/@/kaiden/stores/acp-sessions.svelte';
import { agentInfos } from '/@/kaiden/stores/agents';
import { openshellSandboxes } from '/@/kaiden/stores/openshell-sandboxes';
import { workspaceProjectInfos } from '/@/kaiden/stores/workspace-projects';
import type { AcpSessionInfo } from '/@api/acp-session-info';
import type { AgentInfo } from '/@api/agent-info';
import type { GatewayInfo, SandboxInfo } from '/@api/openshell-gateway-info';
import { AGENT_LABEL } from '/@api/openshell-gateway-info';
import type { WorkspaceProjectInfo } from '/@api/workspace-project-info';

import ProjectPage from './ProjectPage.svelte';
import { sandboxWorkspace } from './sandbox-workspace.svelte';
import SandboxInfoPanel from './SandboxInfoPanel.svelte';
import SandboxListPage from './SandboxListPage.svelte';
import SandboxShell from './SandboxShell.svelte';

vi.mock(import('tinro'));

const GATEWAY = { name: 'kaiden-local' } as GatewayInfo;
const PROJECT: WorkspaceProjectInfo = {
  id: 'payments-api',
  name: 'payments-api',
  folder: '/home/me/payments-api',
  skills: [],
  mcpServers: [],
  knowledges: [],
  secrets: [],
  filesystem: { mode: 'project', mounts: [] },
  network: { mode: 'deny' },
};

function sandbox(name: string, phase: string, extra: Partial<SandboxInfo> = {}): SandboxInfo {
  return { id: `id-${name}`, name, phase, labels: { [AGENT_LABEL]: 'opencode' }, ...extra } as SandboxInfo;
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  agentInfos.set([{ id: 'opencode', name: 'OpenCode' } as AgentInfo]);
  workspaceProjectInfos.set([PROJECT]);
  acpSessions.set([{ id: 's1', sandboxName: 'scratch', status: 'waiting_input' } as AcpSessionInfo]);
  openshellSandboxes.set([
    {
      gateway: GATEWAY,
      sandboxes: [
        sandbox('payments-api-dev', 'Ready', { project: 'payments-api', template: 'repo:dev' }),
        sandbox('payments-api-docs', 'Stopped', { project: 'payments-api' }),
        sandbox('scratch', 'Ready'),
      ],
    },
  ]);
  vi.mocked(window.getSandboxHosts).mockResolvedValue([]);
  vi.mocked(window.listSandboxPendingRequests).mockResolvedValue([]);
  vi.mocked(window.getAgentWorkspaceConfiguration).mockResolvedValue({});
  vi.mocked(window.listSandboxTemplates).mockResolvedValue([]);
  vi.mocked(window.analyzeWorkspaceProject).mockResolvedValue({ name: 'Payments-api', folder: PROJECT.folder });
  vi.mocked(window.stopSandbox).mockResolvedValue(undefined);
  vi.mocked(window.startSandbox).mockResolvedValue(undefined);
  // the sidebar highlights the current page from the router store
  vi.mocked(router.subscribe).mockImplementation(run => {
    run({ path: '/agent-workspaces' } as Parameters<typeof run>[0]);
    return (): void => {};
  });
});

test('the sidebar shows the waiting count and each project with its sandboxes', () => {
  render(SandboxShell);

  const nav = screen.getByRole('navigation', { name: 'Sandboxes navigation' });
  expect(within(nav).getByRole('link', { name: /Waiting/ })).toHaveTextContent('1');
  expect(within(nav).getByTitle('/home/me/payments-api')).toHaveAttribute('href', '/projects/payments-api');
  // sandboxes are listed under their project, without its name as prefix
  expect(within(nav).getByRole('link', { name: 'dev' })).toHaveAttribute(
    'href',
    '/agent-workspaces/id-payments-api-dev/terminal-agent',
  );
  expect(within(nav).getByRole('link', { name: /No project/ })).toBeInTheDocument();
  expect(within(nav).getByRole('link', { name: 'scratch' })).toBeInTheDocument();
});

test('collapsing a project hides its sandboxes and is remembered', async () => {
  const { unmount } = render(SandboxShell);

  await fireEvent.click(screen.getByRole('button', { name: 'Collapse payments-api' }));

  expect(screen.queryByRole('link', { name: 'dev' })).not.toBeInTheDocument();
  unmount();
  render(SandboxShell);
  expect(screen.getByRole('button', { name: 'Expand payments-api' })).toBeInTheDocument();
});

test('the list groups sandboxes by status, waiting ones first', () => {
  render(SandboxListPage);

  const names = screen
    .getAllByRole('row')
    .slice(1)
    .map(row => within(row).getAllByRole('cell')[0]?.textContent?.trim().split(/\s+/)[0]);
  expect(names).toEqual(['scratch', 'payments-api-dev', 'payments-api-docs']);
  expect(screen.getByText('Running · 2')).toBeInTheDocument();
  expect(screen.getByText('Waiting for your input')).toBeInTheDocument();
});

test('the Stopped tab keeps only stopped sandboxes', async () => {
  render(SandboxListPage);

  await fireEvent.click(screen.getByRole('button', { name: 'Stopped 1' }));

  expect(screen.getAllByRole('row').slice(1)).toHaveLength(1);
  expect(screen.getByText('payments-api-docs')).toBeInTheDocument();
});

test('the Waiting view lists only sandboxes whose agent waits', () => {
  render(SandboxListPage, { filter: 'waiting' });

  expect(screen.getAllByRole('row').slice(1)).toHaveLength(1);
  expect(screen.getByRole('heading', { name: 'Waiting' })).toBeInTheDocument();
});

test('Stop and Start act on the sandbox of the row', async () => {
  render(SandboxListPage);

  await fireEvent.click(screen.getByRole('button', { name: 'Stop payments-api-dev' }));
  await fireEvent.click(screen.getByRole('button', { name: 'Start payments-api-docs' }));

  expect(window.stopSandbox).toHaveBeenCalledWith('payments-api-dev', 'kaiden-local');
  expect(window.startSandbox).toHaveBeenCalledWith('payments-api-docs', 'kaiden-local');
});

test('a failed action is shown on the row', async () => {
  vi.mocked(window.stopSandbox).mockRejectedValue(new Error('gateway unreachable'));
  render(SandboxListPage);

  await fireEvent.click(screen.getByRole('button', { name: 'Stop payments-api-dev' }));

  await waitFor(() => expect(screen.getByText('gateway unreachable')).toBeInTheDocument());
});

test('selecting a row shows its details and live boundary in the panel', async () => {
  vi.mocked(window.getSandboxHosts).mockResolvedValue([
    { host: 'github.com', ports: [443, 80], source: 'user', rule: 'kdn-network' },
  ]);
  render(SandboxListPage);

  await fireEvent.click(screen.getByText('payments-api-dev'));

  const panel = screen.getByRole('complementary', { name: 'Sandbox preview' });
  expect(within(panel).getByRole('heading', { name: 'payments-api-dev' })).toBeInTheDocument();
  expect(within(panel).getByText('repo:dev')).toBeInTheDocument();
  await waitFor(() => expect(within(panel).getByText('github.com')).toBeInTheDocument());
  expect(window.getSandboxHosts).toHaveBeenCalledWith('payments-api-dev', 'kaiden-local');
});

test('double-clicking a row opens the sandbox', async () => {
  render(SandboxListPage);

  await fireEvent.dblClick(screen.getByText('payments-api-docs'));

  expect(router.goto).toHaveBeenCalledWith('/agent-workspaces/id-payments-api-docs/terminal-agent');
});

test('the project page lists only the sandboxes of the project', async () => {
  render(ProjectPage, { projectId: 'payments-api' });

  await waitFor(() => expect(screen.getByRole('heading', { name: 'payments-api' })).toBeInTheDocument());
  expect(screen.getAllByRole('row').slice(1)).toHaveLength(2);
  expect(screen.queryByText('scratch')).not.toBeInTheDocument();
  expect(screen.getByText('/home/me/payments-api')).toBeInTheDocument();
});

test('the project Start button uses the last used shortcut', async () => {
  workspaceProjectInfos.set([
    {
      ...PROJECT,
      startShortcuts: [
        { id: 'a', templateId: 'repo:docs', agent: 'opencode', lastUsed: 1 },
        { id: 'b', templateId: 'repo:dev', agent: 'opencode', lastUsed: 2 },
      ],
    },
  ]);
  vi.mocked(window.listSandboxTemplates).mockResolvedValue([
    {
      id: 'repo:dev',
      scope: 'repo',
      name: 'dev',
      network: { mode: 'deny' },
      mounts: [],
      secrets: [],
      skills: [],
      mcpServers: [],
    },
  ]);
  render(ProjectPage, { projectId: 'payments-api' });

  await fireEvent.click(await screen.findByRole('button', { name: 'Start dev' }));

  expect(router.goto).toHaveBeenCalledWith('/agent-workspaces/new?project=payments-api&shortcut=b');
});

test('the templates tab can set the default template of the project', async () => {
  vi.mocked(window.listSandboxTemplates).mockResolvedValue([
    {
      id: 'repo:dev',
      scope: 'repo',
      name: 'dev',
      network: { mode: 'deny' },
      mounts: [],
      secrets: [],
      skills: [],
      mcpServers: [],
    },
  ]);
  vi.mocked(window.updateWorkspaceProject).mockResolvedValue(PROJECT);
  render(ProjectPage, { projectId: 'payments-api' });

  await fireEvent.click(await screen.findByRole('tab', { name: /Sandbox templates 1/ }));
  expect(screen.getByText('1 in use')).toBeInTheDocument();
  await fireEvent.click(screen.getByRole('button', { name: 'More actions for dev' }));
  await fireEvent.click(await screen.findByTitle('Set as default for this project'));

  expect(window.updateWorkspaceProject).toHaveBeenCalledWith('payments-api', { defaultTemplateId: 'repo:dev' });
});

function panelRow(name: string): (typeof sandboxWorkspace.rows)[number] {
  const row = sandboxWorkspace.rows.find(r => r.sandbox.name === name);
  assert(row);
  return row;
}

test('the details panel shows what changed in the sandbox', async () => {
  vi.mocked(window.getSandboxChanges).mockResolvedValue({
    git: true,
    branch: 'kaiden/dev-1',
    files: [
      { path: 'src/api.ts', added: 12, removed: 3 },
      { path: 'notes.md', untracked: true },
    ],
  });
  render(SandboxInfoPanel, { row: panelRow('payments-api-dev') });

  await waitFor(() => expect(screen.getByText('2 files changed on kaiden/dev-1')).toBeInTheDocument());
  expect(window.getSandboxChanges).toHaveBeenCalledWith('payments-api-dev', 'kaiden-local', undefined);
  expect(screen.getByText('+12')).toBeInTheDocument();
  expect(screen.getByText('−3')).toBeInTheDocument();
  expect(screen.getByText('new')).toBeInTheDocument();
});

test('the details panel says when the folder is not a git repository', async () => {
  vi.mocked(window.getSandboxChanges).mockResolvedValue({ git: false, files: [] });
  render(SandboxInfoPanel, { row: panelRow('payments-api-dev') });

  await waitFor(() => expect(screen.getByText(/not a git repository/)).toBeInTheDocument());
});

test('a stopped sandbox is not queried and can be started from the panel', async () => {
  render(SandboxInfoPanel, { row: panelRow('payments-api-docs') });

  expect(screen.getByText('Changes are read while the sandbox is running.')).toBeInTheDocument();
  expect(window.getSandboxChanges).not.toHaveBeenCalled();
  expect(window.getSandboxHosts).not.toHaveBeenCalled();
  await fireEvent.click(screen.getByRole('button', { name: 'Start' }));
  expect(window.startSandbox).toHaveBeenCalledWith('payments-api-docs', 'kaiden-local');
});

test('the waiting banner links to the ACP session', () => {
  vi.mocked(window.getSandboxChanges).mockResolvedValue({ git: false, files: [] });
  render(SandboxInfoPanel, { row: panelRow('scratch') });

  expect(screen.getByRole('link', { name: 'Answer in the session' })).toHaveAttribute('href', '/acp-sessions/s1');
});

test('the Network tab allows a denied request and removes a host live', async () => {
  vi.mocked(window.getSandboxChanges).mockResolvedValue({ git: false, files: [] });
  vi.mocked(window.getSandboxHosts).mockResolvedValue([
    { host: 'github.com', ports: [443, 80], source: 'user', rule: 'kdn-network' },
    { host: 'inference.example.com', ports: [443], source: 'model', rule: 'kdn-model' },
  ]);
  vi.mocked(window.listSandboxPendingRequests).mockResolvedValue([
    { id: 'chunk-1', reviewToken: 'token-1', hosts: ['sentry.io'], binary: '/usr/bin/node', hitCount: 2 },
  ]);
  render(SandboxInfoPanel, { row: panelRow('payments-api-dev') });

  await fireEvent.click(await screen.findByRole('tab', { name: /Network\s*1/ }));
  expect(screen.getByText('sentry.io')).toBeInTheDocument();
  // the model endpoint is not removable
  expect(screen.queryByRole('button', { name: 'Remove inference.example.com' })).not.toBeInTheDocument();

  await fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
  await waitFor(() =>
    expect(window.approveSandboxPendingRequest).toHaveBeenCalledWith(
      'payments-api-dev',
      'kaiden-local',
      'chunk-1',
      'token-1',
    ),
  );

  await fireEvent.click(screen.getByRole('button', { name: 'Remove github.com' }));
  await waitFor(() => expect(window.setSandboxHosts).toHaveBeenCalledWith('payments-api-dev', 'kaiden-local', []));
});
