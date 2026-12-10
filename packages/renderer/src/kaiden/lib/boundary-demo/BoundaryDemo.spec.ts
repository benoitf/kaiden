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

import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { router } from 'tinro';
import { beforeEach, expect, test, vi } from 'vitest';

import { wizard } from '/@/kaiden/stores/agent-workspace-create-draft.svelte';
import { agentInfos } from '/@/kaiden/stores/agents';
import { catalogModelsData } from '/@/kaiden/stores/models';
import { openshellGateways } from '/@/kaiden/stores/openshell-gateways';
import { openshellSandboxes } from '/@/kaiden/stores/openshell-sandboxes';
import { secretVaultInfos } from '/@/kaiden/stores/secret-vault';
import type { AgentInfo } from '/@api/agent-info';
import type { CatalogModelInfo } from '/@api/model-registry-info';
import type { GatewayInfo, SandboxInfo } from '/@api/openshell-gateway-info';
import type { SandboxTemplateInfo } from '/@api/sandbox-template-info';

import { emptyTweaks } from './boundary-model';
import { boundaryRunning } from './boundary-running.svelte';
import { boundarySession } from './boundary-session.svelte';
import BoundaryDemo from './BoundaryDemo.svelte';

vi.mock(import('tinro'));

const DEV: SandboxTemplateInfo = {
  id: 'repo:dev',
  scope: 'repo',
  name: 'payments-api dev',
  description: 'Day-to-day feature work',
  network: { mode: 'deny', hosts: ['github.com', 'api.staging.acme.dev'] },
  mounts: [{ host: '~/datasets', target: '', ro: true }],
  secrets: ['github'],
  skills: [],
  mcpServers: [],
};
const LOCKED: SandboxTemplateInfo = {
  id: 'builtin:locked-down',
  scope: 'builtin',
  name: 'Locked down',
  network: { mode: 'deny' },
  mounts: [],
  secrets: [],
  skills: [],
  mcpServers: [],
};
const GATEWAY = {
  name: 'kaiden-local',
  endpoint: 'http://localhost:8080',
  active: true,
  gatewayState: { reachable: true, compatible: true },
} as GatewayInfo;
const AGENT = { id: 'opencode', name: 'OpenCode', description: '', command: 'opencode' } as AgentInfo;
const MODEL = {
  providerId: 'gemini',
  connectionId: 'c1',
  connectionName: 'Gemini',
  label: 'gemini-pro',
  type: 'cloud',
  llmMetadata: { name: 'gemini' },
} as CatalogModelInfo;
const SANDBOX = { id: 'sb-1', name: 'payments-api', phase: 'Ready', labels: {} } as unknown as SandboxInfo;

beforeEach(() => {
  vi.resetAllMocks();
  agentInfos.set([AGENT]);
  catalogModelsData.set([MODEL]);
  openshellGateways.set([GATEWAY]);
  openshellSandboxes.set([]);
  secretVaultInfos.set([{ id: 'kaiden-local/github', name: 'github', type: 'github', gateway: 'kaiden-local' }]);
  vi.mocked(window.listSandboxTemplates).mockResolvedValue([DEV, LOCKED]);
  vi.mocked(window.getConfigurationValue).mockResolvedValue({});
  vi.mocked(window.listSecretServices).mockResolvedValue([
    { id: 'github', display_name: 'GitHub', hosts: ['github.com'] },
  ]);
  vi.mocked(window.createAgentWorkspace).mockResolvedValue({ id: 'payments-api' });
  vi.mocked(window.getSandboxHosts).mockResolvedValue([]);
  vi.mocked(window.listSandboxPendingRequests).mockResolvedValue([]);
  vi.mocked(window.getAgentWorkspaceConfiguration).mockResolvedValue({});
  boundarySession.folder = '/home/me/payments-api';
  boundarySession.templates = [];
  boundarySession.templateId = '';
  boundarySession.useMe = true;
  boundarySession.tweaks = emptyTweaks();
  boundarySession.notice = '';
  boundarySession.error = '';
  boundaryRunning.select('', '');
});

async function renderOption(option: string): Promise<void> {
  render(BoundaryDemo, { option });
  await waitFor(() => expect(boundarySession.templates).toHaveLength(2));
}

test.each([
  ['a', 'Boundary · before you start'],
  ['b', 'Allow a host'],
  ['c', 'How this boundary is put together'],
])('option %s shows the templates of the folder', async (option, text) => {
  await renderOption(option);

  expect(window.listSandboxTemplates).toHaveBeenCalledWith('/home/me/payments-api');
  expect(screen.getByText(text)).toBeInTheDocument();
  expect(screen.getAllByText('payments-api dev').length).toBeGreaterThan(0);
});

test('option A: Start creates the sandbox with the boundary of the template', async () => {
  await renderOption('a');

  await fireEvent.click(screen.getByRole('button', { name: 'Start sandbox' }));

  expect(window.createAgentWorkspace).toHaveBeenCalledWith({
    sourcePath: '/home/me/payments-api',
    agent: 'opencode',
    image: undefined,
    model: 'gemini::gemini-pro::',
    gateway: 'kaiden-local',
    name: 'payments-api',
    description: 'Day-to-day feature work',
    skills: undefined,
    network: { mode: 'deny', hosts: ['github.com', 'api.staging.acme.dev'] },
    secrets: ['github'],
    mounts: [{ host: '~/datasets', target: '', ro: true }],
    mcp: undefined,
    template: 'repo:dev',
  });
  expect(router.goto).toHaveBeenCalledWith('/agent-workspaces');
});

test('option A: a removed host is not part of the created sandbox', async () => {
  await renderOption('a');

  await fireEvent.click(screen.getByRole('button', { name: 'Remove github.com' }));
  await fireEvent.click(screen.getByRole('button', { name: 'Start sandbox' }));

  expect(screen.getByText('1 change for this sandbox')).toBeInTheDocument();
  expect(vi.mocked(window.createAgentWorkspace).mock.calls[0]?.[0].network).toEqual({
    mode: 'deny',
    hosts: ['api.staging.acme.dev'],
  });
});

test('option A: the credential shows the host it is limited to', async () => {
  await renderOption('a');

  await waitFor(() => expect(screen.getByText('only at github.com')).toBeInTheDocument());
});

test('option A: picking another template changes the boundary', async () => {
  await renderOption('a');

  await fireEvent.click(screen.getByRole('button', { name: /Locked down/ }));

  expect(screen.getByText('Nowhere. The network is closed.')).toBeInTheDocument();
});

test('option A: nothing can be started without a running gateway', async () => {
  openshellGateways.set([]);
  await renderOption('a');

  expect(screen.getByRole('button', { name: 'Start sandbox' })).toBeDisabled();
  expect(screen.getByText('No running OpenShell gateway')).toBeInTheDocument();
});

test('option A: a sandbox name already used on the gateway gets a suffix', async () => {
  openshellSandboxes.set([{ gateway: GATEWAY, sandboxes: [SANDBOX] }]);
  await renderOption('a');

  await fireEvent.click(screen.getByRole('button', { name: 'Start sandbox' }));

  expect(vi.mocked(window.createAgentWorkspace).mock.calls[0]?.[0].name).toBe('payments-api-2');
});

test('option A: Customize opens the wizard pre-filled with the boundary', async () => {
  await renderOption('a');

  await fireEvent.click(screen.getByRole('button', { name: 'Customize' }));

  expect(wizard.draft).toMatchObject({
    sourcePath: '/home/me/payments-api',
    selectedAgent: 'opencode',
    selectedNetwork: 'blocked',
    hostsByMode: { blocked: ['github.com', 'api.staging.acme.dev'] },
    selectedFileAccess: 'custom',
    selectedSecretIds: ['github'],
  });
  expect(router.goto).toHaveBeenCalledWith('/agent-workspaces/create');
});

test('option A: Browse analyses the chosen folder', async () => {
  vi.mocked(window.openDialog).mockResolvedValue(['/home/me/billing-ui']);
  vi.mocked(window.analyzeWorkspaceProject).mockResolvedValue({
    name: 'Billing-ui',
    folder: '/home/me/billing-ui',
    gitRepository: 'github.com/acme/billing-ui',
    gitBranch: 'main',
  });
  await renderOption('a');

  await fireEvent.click(screen.getByRole('button', { name: 'Browse' }));

  await waitFor(() => expect(screen.getByText('github.com/acme/billing-ui · main')).toBeInTheDocument());
  expect(window.listSandboxTemplates).toHaveBeenLastCalledWith('/home/me/billing-ui');
});

test('option B: Save as template writes the effective boundary', async () => {
  vi.mocked(window.saveSandboxTemplate).mockResolvedValue({ ...DEV, id: 'user:mine', scope: 'user', name: 'mine' });
  await renderOption('b');

  await fireEvent.click(screen.getByRole('button', { name: 'Save as template' }));
  await fireEvent.input(screen.getByRole('textbox', { name: 'Template name' }), { target: { value: 'mine' } });
  await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() =>
    expect(window.saveSandboxTemplate).toHaveBeenCalledWith({
      template: expect.objectContaining({
        name: 'mine',
        agent: 'opencode',
        network: { mode: 'deny', hosts: ['github.com', 'api.staging.acme.dev'] },
        secrets: ['github'],
      }),
      scope: 'user',
      folder: '/home/me/payments-api',
    }),
  );
});

test('option B: Start switches the map to the sandbox being created', async () => {
  await renderOption('b');

  await fireEvent.click(screen.getByRole('button', { name: 'Start sandbox' }));

  expect(window.createAgentWorkspace).toHaveBeenCalled();
  expect(screen.getByText(/Sandbox · payments-api · creating/)).toBeInTheDocument();
});

test('option B Running: shows the live hosts and allows a pending request', async () => {
  openshellSandboxes.set([{ gateway: GATEWAY, sandboxes: [SANDBOX] }]);
  vi.mocked(window.getSandboxHosts).mockResolvedValue([
    { host: 'github.com', ports: [443, 80], source: 'user', rule: 'kdn-network' },
  ]);
  vi.mocked(window.listSandboxPendingRequests).mockResolvedValue([
    { id: 'chunk-1', reviewToken: 'token-1', hosts: ['sentry.io'], binary: '/usr/bin/node', hitCount: 3 },
  ]);
  await renderOption('b');

  await fireEvent.click(screen.getByRole('button', { name: 'Running' }));
  await waitFor(() => expect(screen.getByText('sentry.io')).toBeInTheDocument());
  expect(window.getSandboxHosts).toHaveBeenCalledWith('payments-api', 'kaiden-local');
  expect(screen.getByText('Allowed by you')).toBeInTheDocument();

  await fireEvent.click(screen.getByRole('button', { name: 'Allow…' }));
  await fireEvent.click(screen.getByRole('button', { name: /Just this sandbox/ }));

  await waitFor(() =>
    expect(window.approveSandboxPendingRequest).toHaveBeenCalledWith(
      'payments-api',
      'kaiden-local',
      'chunk-1',
      'token-1',
    ),
  );
});

test('option B Running: a host allowed by hand is applied live and stored', async () => {
  openshellSandboxes.set([{ gateway: GATEWAY, sandboxes: [SANDBOX] }]);
  vi.mocked(window.getSandboxHosts).mockResolvedValue([
    { host: 'github.com', ports: [443, 80], source: 'user', rule: 'kdn-network' },
  ]);
  await renderOption('b');
  await fireEvent.click(screen.getByRole('button', { name: 'Running' }));
  await waitFor(() => expect(screen.getByText('github.com')).toBeInTheDocument());

  await fireEvent.input(screen.getByRole('textbox', { name: 'Host to allow' }), { target: { value: 'sentry.io' } });
  await fireEvent.click(screen.getByRole('button', { name: 'Allow' }));

  await waitFor(() =>
    expect(window.setSandboxHosts).toHaveBeenCalledWith('payments-api', 'kaiden-local', ['github.com', 'sentry.io']),
  );
  await waitFor(() =>
    expect(window.updateAgentWorkspaceConfiguration).toHaveBeenCalledWith('sb-1', {
      network: { mode: 'deny', hosts: ['github.com', 'sentry.io'] },
    }),
  );
});

test('option B Running: Keep blocked rejects the request', async () => {
  openshellSandboxes.set([{ gateway: GATEWAY, sandboxes: [SANDBOX] }]);
  vi.mocked(window.listSandboxPendingRequests).mockResolvedValue([
    { id: 'chunk-1', reviewToken: 'token-1', hosts: ['sentry.io'], hitCount: 1 },
  ]);
  await renderOption('b');
  await fireEvent.click(screen.getByRole('button', { name: 'Running' }));
  await waitFor(() => expect(screen.getByText('sentry.io')).toBeInTheDocument());

  await fireEvent.click(screen.getByRole('button', { name: 'Keep blocked' }));

  await waitFor(() =>
    expect(window.rejectSandboxPendingRequest).toHaveBeenCalledWith('payments-api', 'kaiden-local', 'chunk-1'),
  );
});

test('option C: a host added for this sandbox is part of what gets created', async () => {
  await renderOption('c');

  await fireEvent.click(screen.getByRole('button', { name: '+ host' }));
  const input = screen.getByRole('textbox', { name: 'Host to allow' });
  await fireEvent.input(input, { target: { value: 'sentry.io' } });
  await fireEvent.submit(input);
  await fireEvent.click(screen.getByRole('button', { name: 'Start' }));

  expect(vi.mocked(window.createAgentWorkspace).mock.calls[0]?.[0].network?.hosts).toEqual([
    'github.com',
    'api.staging.acme.dev',
    'sentry.io',
  ]);
});

test('option C: clicking what the agent gets removes it for this sandbox', async () => {
  await renderOption('c');

  await fireEvent.click(screen.getByRole('button', { name: 'Remove github' }));

  expect(screen.getByText('1 removed by you')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Put back github' })).toBeInTheDocument();
});
