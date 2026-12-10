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

import { boundarySession as session } from '/@/kaiden/lib/boundary-demo/boundary-session.svelte';
import { acpSessions } from '/@/kaiden/stores/acp-sessions.svelte';
import { agentInfos } from '/@/kaiden/stores/agents';
import { catalogModelsData } from '/@/kaiden/stores/models';
import { openshellGateways } from '/@/kaiden/stores/openshell-gateways';
import { openshellSandboxes } from '/@/kaiden/stores/openshell-sandboxes';
import { secretVaultInfos } from '/@/kaiden/stores/secret-vault';
import { workspaceProjectInfos } from '/@/kaiden/stores/workspace-projects';
import type { AgentInfo } from '/@api/agent-info';
import type { CatalogModelInfo } from '/@api/model-registry-info';
import type { GatewayInfo, SandboxInfo } from '/@api/openshell-gateway-info';
import type { SandboxTemplateInfo } from '/@api/sandbox-template-info';
import type { WorkspaceProjectInfo } from '/@api/workspace-project-info';

import NewSandboxPage from './NewSandboxPage.svelte';

vi.mock(import('tinro'));

function template(id: string, extra: Partial<SandboxTemplateInfo> = {}): SandboxTemplateInfo {
  const [scope, name] = id.split(':');
  return {
    id,
    scope: scope as SandboxTemplateInfo['scope'],
    name: name ?? id,
    network: { mode: 'deny' },
    mounts: [],
    secrets: [],
    skills: [],
    mcpServers: [],
    ...extra,
  };
}

const NODE = template('builtin:node', { name: 'Node.js', network: { mode: 'deny', hosts: ['registry.npmjs.org'] } });
const LOCKED = template('builtin:locked-down', { name: 'Locked down' });
const DEV = template('repo:dev', {
  extends: 'builtin:node',
  network: { mode: 'deny', hosts: ['api.${env}.acme.dev'] },
  resources: { cpu: 2, memoryGiB: 4 },
  parameters: [
    { name: 'env', label: 'API environment', kind: 'choice', choices: ['staging', 'sandbox'], default: 'staging' },
  ],
});
const GATEWAY = {
  name: 'kaiden-local',
  active: true,
  gatewayState: { reachable: true, compatible: true },
} as GatewayInfo;
const MODEL = {
  providerId: 'gemini',
  connectionId: 'c1',
  label: 'gemini-pro',
  llmMetadata: { name: 'gemini' },
} as CatalogModelInfo;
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

function created(): Parameters<typeof window.createAgentWorkspace>[0] {
  const options = vi.mocked(window.createAgentWorkspace).mock.calls[0]?.[0];
  if (!options) throw new Error('no sandbox was created');
  return options;
}

beforeEach(async () => {
  vi.resetAllMocks();
  agentInfos.set([{ id: 'opencode', name: 'OpenCode' } as AgentInfo]);
  catalogModelsData.set([MODEL]);
  openshellGateways.set([GATEWAY]);
  openshellSandboxes.set([]);
  secretVaultInfos.set([]);
  acpSessions.set([]);
  workspaceProjectInfos.set([]);
  vi.mocked(window.listSandboxTemplates).mockResolvedValue([LOCKED, NODE]);
  vi.mocked(window.getConfigurationValue).mockResolvedValue({});
  vi.mocked(window.listSecretServices).mockResolvedValue([]);
  vi.mocked(window.createAgentWorkspace).mockResolvedValue({ id: 'x' });
  vi.mocked(window.analyzeWorkspaceProject).mockImplementation(async folder => ({ name: 'P', folder }));
  vi.mocked(window.detectProjectStack).mockResolvedValue({ files: [], templates: 0 });
  vi.mocked(window.updateWorkspaceProject).mockResolvedValue(PROJECT);
  await session.chooseProject();
  session.templates = [];
  session.selectTemplate('');
  session.chooseAgent('');
  session.chooseModel('');
  session.chooseResources();
  session.saveShortcut = false;
  session.error = '';
});

async function open(query: Record<string, string> = {}): Promise<void> {
  render(NewSandboxPage, { query });
  await waitFor(() => expect(session.templates.length).toBeGreaterThan(0));
}

test('first run: a folder becomes a project, with the starter its code calls for', async () => {
  vi.mocked(window.openDialog).mockResolvedValue(['/home/me/invoices']);
  vi.mocked(window.detectProjectStack).mockResolvedValue({
    stack: 'Node.js',
    language: 'TypeScript',
    packageManager: 'pnpm',
    files: ['package.json'],
    starterId: 'builtin:node',
    templates: 0,
  });
  vi.mocked(window.createWorkspaceProject).mockResolvedValue({ ...PROJECT, id: 'invoices', name: 'invoices' });
  await open();
  expect(screen.getByRole('heading', { name: 'Start your first sandbox' })).toBeInTheDocument();

  await fireEvent.click(screen.getByRole('button', { name: 'Add folder…' }));
  await waitFor(() => expect(screen.getByText('Suggested')).toBeInTheDocument());
  expect(screen.getByText(/Node.js · TypeScript · pnpm/)).toBeInTheDocument();
  await fireEvent.click(screen.getByRole('button', { name: 'Start sandbox' }));

  await waitFor(() => expect(window.createAgentWorkspace).toHaveBeenCalled());
  expect(window.createWorkspaceProject).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'invoices', folder: '/home/me/invoices', defaultTemplateId: 'builtin:node' }),
  );
  expect(created()).toMatchObject({
    sourcePath: '/home/me/invoices',
    project: 'invoices',
    template: 'builtin:node',
    network: { mode: 'deny', hosts: ['registry.npmjs.org'] },
    name: 'invoices',
  });
});

test('an empty workspace starts without creating a project', async () => {
  await open();

  await fireEvent.click(screen.getByRole('button', { name: 'Start sandbox' }));

  await waitFor(() => expect(window.createAgentWorkspace).toHaveBeenCalled());
  expect(window.createWorkspaceProject).not.toHaveBeenCalled();
  expect(created()).toMatchObject({ sourcePath: undefined, template: 'builtin:locked-down' });
  expect(created().project).toBeUndefined();
});

test('a project template that extends a starter brings its lines, its size and its question', async () => {
  workspaceProjectInfos.set([PROJECT]);
  vi.mocked(window.listSandboxTemplates).mockResolvedValue([DEV, LOCKED, NODE]);
  await open({ project: 'payments-api' });

  await waitFor(() => expect(screen.getByText('api.staging.acme.dev')).toBeInTheDocument());
  expect(screen.getByText('registry.npmjs.org')).toBeInTheDocument();
  expect(screen.getByText('← Node.js')).toBeInTheDocument();
  await fireEvent.change(screen.getByRole('combobox', { name: 'API environment' }), { target: { value: 'sandbox' } });
  await fireEvent.click(screen.getByRole('button', { name: 'Start sandbox' }));

  await waitFor(() => expect(window.createAgentWorkspace).toHaveBeenCalled());
  expect(created()).toMatchObject({
    project: 'payments-api',
    template: 'repo:dev',
    network: { mode: 'deny', hosts: ['registry.npmjs.org', 'api.sandbox.acme.dev'] },
    resources: { cpu: 2, memoryGiB: 4 },
  });
  expect(window.createWorkspaceProject).not.toHaveBeenCalled();
});

test('the size can be changed for this sandbox', async () => {
  await open();

  await fireEvent.change(screen.getByRole('combobox', { name: 'Size' }), { target: { value: '4/8' } });
  await fireEvent.click(screen.getByRole('button', { name: 'Start sandbox' }));

  await waitFor(() => expect(created().resources).toEqual({ cpu: 4, memoryGiB: 8 }));
});

test('"Add to the Start button" saves the start on the project', async () => {
  workspaceProjectInfos.set([PROJECT]);
  await open({ project: 'payments-api', template: 'builtin:node' });
  await waitFor(() => expect(screen.getByRole('checkbox')).toBeInTheDocument());

  await fireEvent.click(screen.getByRole('checkbox'));
  await fireEvent.click(screen.getByRole('button', { name: 'Start sandbox' }));

  await waitFor(() =>
    expect(window.updateWorkspaceProject).toHaveBeenCalledWith('payments-api', {
      startShortcuts: [
        {
          id: 'builtin:node',
          templateId: 'builtin:node',
          agent: 'opencode',
          model: { providerId: 'gemini', label: 'gemini-pro' },
          parameters: {},
          lastUsed: expect.any(Number),
        },
      ],
    }),
  );
});

test('opened from a saved start, the sandbox starts at once with its choices', async () => {
  workspaceProjectInfos.set([
    {
      ...PROJECT,
      startShortcuts: [{ id: 'repo:dev', templateId: 'repo:dev', agent: 'opencode', parameters: { env: 'sandbox' } }],
    },
  ]);
  vi.mocked(window.listSandboxTemplates).mockResolvedValue([DEV, LOCKED, NODE]);

  await open({ project: 'payments-api', shortcut: 'repo:dev' });

  await waitFor(() => expect(window.createAgentWorkspace).toHaveBeenCalled());
  expect(created().network?.hosts).toContain('api.sandbox.acme.dev');
  // its last use is recorded
  await waitFor(() => expect(window.updateWorkspaceProject).toHaveBeenCalled());
});

test('the new sandbox opens as soon as it is ready', async () => {
  await open();
  await fireEvent.click(screen.getByRole('button', { name: 'Start sandbox' }));
  await waitFor(() => expect(screen.getByText(/Starting locked-down…/)).toBeInTheDocument());

  openshellSandboxes.set([
    {
      gateway: GATEWAY,
      sandboxes: [{ id: 'sb-1', name: 'locked-down', phase: 'Ready', labels: {} } as unknown as SandboxInfo],
    },
  ]);

  await waitFor(() => expect(router.goto).toHaveBeenCalledWith('/agent-workspaces/sb-1/terminal-agent'));
});

test('a failed creation is reported and can be retried', async () => {
  vi.mocked(window.createAgentWorkspace).mockRejectedValue(new Error('image pull failed'));
  await open();

  await fireEvent.click(screen.getByRole('button', { name: 'Start sandbox' }));

  await waitFor(() => expect(screen.getByText("Couldn't start locked-down")).toBeInTheDocument());
  expect(screen.getByRole('alert')).toHaveTextContent('image pull failed');
  await fireEvent.click(screen.getByRole('button', { name: 'Change and start again' }));
  expect(screen.getByRole('button', { name: 'Start sandbox' })).toBeInTheDocument();
});

test('nothing can be started without a running gateway', async () => {
  openshellGateways.set([]);
  await open();

  expect(screen.getByRole('button', { name: 'Start sandbox' })).toBeDisabled();
  expect(screen.getByText('No running OpenShell gateway')).toBeInTheDocument();
});

test('a line can be removed for this sandbox only', async () => {
  await open({ template: 'builtin:node' });
  await waitFor(() => expect(screen.getByText('registry.npmjs.org')).toBeInTheDocument());

  await fireEvent.click(screen.getByRole('button', { name: 'Remove registry.npmjs.org' }));
  await fireEvent.click(screen.getByRole('button', { name: 'Start sandbox' }));

  await waitFor(() => expect(created().network).toEqual({ mode: 'deny', hosts: undefined }));
});
