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
import { beforeEach, expect, test, vi } from 'vitest';

import { acpSessions } from '/@/kaiden/stores/acp-sessions.svelte';
import { agentInfos } from '/@/kaiden/stores/agents';
import { openshellSandboxes } from '/@/kaiden/stores/openshell-sandboxes';
import { secretVaultInfos } from '/@/kaiden/stores/secret-vault';
import { workspaceProjectInfos } from '/@/kaiden/stores/workspace-projects';
import type { AgentInfo } from '/@api/agent-info';
import type { GatewayInfo, SandboxInfo } from '/@api/openshell-gateway-info';
import { AGENT_LABEL } from '/@api/openshell-gateway-info';
import type { SandboxTemplateContent, SandboxTemplateInfo } from '/@api/sandbox-template-info';
import type { WorkspaceProjectInfo } from '/@api/workspace-project-info';

import { templateCatalog } from './template-catalog.svelte';
import TemplateEditorPage from './TemplateEditorPage.svelte';
import TemplatesPage from './TemplatesPage.svelte';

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

const NODE = template('builtin:node', {
  name: 'Node.js',
  description: 'Node toolchain with the npm registry.',
  network: { mode: 'deny', hosts: ['registry.npmjs.org', 'github.com'] },
});
const MINE = template('user:mine', { description: 'How I usually work.', secrets: ['github'] });
const DEV = template('repo:dev', {
  description: 'Day-to-day feature work.',
  extends: 'builtin:node',
  network: { mode: 'deny', hosts: ['api.acme.dev'] },
});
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
  defaultTemplateId: 'repo:dev',
};
const SANDBOX = {
  id: 'sb-1',
  name: 'payments-api-dev',
  phase: 'Ready',
  project: 'payments-api',
  template: 'repo:dev',
  labels: { [AGENT_LABEL]: 'opencode' },
} as unknown as SandboxInfo;

function saved(): SandboxTemplateContent {
  const options = vi.mocked(window.saveSandboxTemplate).mock.calls[0]?.[0];
  if (!options) throw new Error('nothing was saved');
  return options.template;
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  agentInfos.set([{ id: 'opencode', name: 'OpenCode' } as AgentInfo]);
  acpSessions.set([]);
  secretVaultInfos.set([{ id: 'kaiden-local/github', name: 'github', type: 'github', gateway: 'kaiden-local' }]);
  workspaceProjectInfos.set([PROJECT]);
  openshellSandboxes.set([{ gateway: { name: 'kaiden-local' } as GatewayInfo, sandboxes: [SANDBOX] }]);
  templateCatalog.entries = [];
  vi.mocked(window.listSandboxTemplates).mockImplementation(async folder =>
    folder ? [DEV, MINE, NODE] : [MINE, NODE],
  );
  vi.mocked(window.saveSandboxTemplate).mockImplementation(async options => ({
    ...options.template,
    id: `${options.scope}:${options.template.name}`,
    scope: options.scope,
  }));
  vi.mocked(window.parseSandboxTemplate).mockResolvedValue({ ...MINE, name: 'from-yaml' });
  vi.mocked(window.removeSandboxTemplate).mockResolvedValue(undefined);
  vi.mocked(window.showMessageBox).mockResolvedValue({ response: 0 });
});

async function openList(): Promise<void> {
  render(TemplatesPage);
  await waitFor(() => expect(templateCatalog.entries).toHaveLength(3));
}

async function openEditor(props: { id?: string; query?: Record<string, string> } = {}): Promise<void> {
  render(TemplateEditorPage, props);
  await waitFor(() => expect(window.listSandboxTemplates).toHaveBeenCalled());
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Builds on' })).toBeInTheDocument());
}

test('the list shows project templates, yours and the starters, with how many sandboxes use each', async () => {
  await openList();

  const rows = screen.getAllByRole('row').slice(1);
  expect(rows.map(r => within(r).getAllByRole('cell')[0]?.textContent?.trim().split(/\s+/)[0])).toEqual([
    'dev',
    'mine',
    'Node.js',
  ]);
  expect(within(rows[0] as HTMLElement).getByText('default')).toBeInTheDocument();
  expect(within(rows[0] as HTMLElement).getAllByRole('cell')[2]).toHaveTextContent('1');
  expect(screen.getByRole('button', { name: 'Project templates 1' })).toBeInTheDocument();
});

test('the preview shows what a sandbox gets, parents included', async () => {
  await openList();

  const preview = screen.getByRole('complementary', { name: 'Template preview' });
  expect(within(preview).getByRole('heading', { name: 'dev' })).toBeInTheDocument();
  expect(within(preview).getByText('Node.js')).toBeInTheDocument();
  expect(within(preview).getByText('registry.npmjs.org')).toBeInTheDocument();
  expect(within(preview).getByText('api.acme.dev')).toBeInTheDocument();
});

test('searching by host and filtering by scope narrow the list', async () => {
  await openList();

  await fireEvent.input(screen.getByRole('textbox', { name: 'Search sandbox templates' }), {
    target: { value: 'npmjs' },
  });
  expect(screen.getAllByRole('row').slice(1)).toHaveLength(1);

  await fireEvent.input(screen.getByRole('textbox', { name: 'Search sandbox templates' }), { target: { value: '' } });
  await fireEvent.click(screen.getByRole('button', { name: 'Yours 1' }));
  expect(screen.getAllByRole('row').slice(1)).toHaveLength(1);
  expect(screen.getByRole('heading', { name: 'mine' })).toBeInTheDocument();
});

test('Start, Edit and Delete act on the selected template', async () => {
  await openList();

  await fireEvent.click(screen.getByRole('button', { name: 'Start sandbox' }));
  expect(router.goto).toHaveBeenCalledWith('/agent-workspaces/new?project=payments-api&template=repo%3Adev');
  await fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  expect(router.goto).toHaveBeenCalledWith('/sandbox-templates/edit/repo%3Adev?project=payments-api');

  await fireEvent.click(screen.getByRole('button', { name: 'Delete template' }));
  await waitFor(() => expect(window.removeSandboxTemplate).toHaveBeenCalledWith('repo:dev', '/home/me/payments-api'));
});

test('a starter cannot be edited or deleted, only extended', async () => {
  await openList();
  await fireEvent.click(within(screen.getByRole('table', { name: 'Sandbox templates' })).getByText('Node.js'));

  expect(screen.queryByRole('button', { name: 'Delete template' })).not.toBeInTheDocument();
  await fireEvent.click(screen.getByRole('button', { name: 'Extend' }));
  expect(router.goto).toHaveBeenCalledWith('/sandbox-templates/new?extends=builtin%3Anode');
});

test('a new template is saved with what was entered', async () => {
  await openEditor();
  expect(screen.getByRole('button', { name: 'Save template' })).toBeDisabled();
  expect(screen.getByText('The template needs a name.')).toBeInTheDocument();

  await fireEvent.input(screen.getByRole('textbox', { name: 'Template name' }), { target: { value: 'review' } });
  await fireEvent.input(screen.getByRole('textbox', { name: 'Add host' }), { target: { value: 'github.com' } });
  await fireEvent.click(screen.getByRole('button', { name: 'Add host' }));
  await fireEvent.change(screen.getByRole('combobox', { name: 'Add credential' }), { target: { value: 'github' } });
  await fireEvent.click(screen.getByRole('button', { name: 'Add credential' }));
  await fireEvent.change(screen.getByRole('combobox', { name: 'CPU' }), { target: { value: '2' } });
  await fireEvent.click(screen.getByRole('button', { name: 'Save template' }));

  await waitFor(() => expect(window.saveSandboxTemplate).toHaveBeenCalled());
  expect(vi.mocked(window.saveSandboxTemplate).mock.calls[0]?.[0]).toMatchObject({ scope: 'user', folder: undefined });
  expect(saved()).toMatchObject({
    name: 'review',
    network: { mode: 'deny', hosts: ['github.com'] },
    secrets: ['github'],
    resources: { cpu: 2 },
  });
  expect(screen.getByRole('button', { name: 'Saved' })).toBeInTheDocument();
});

test('an invalid host blocks saving and is explained', async () => {
  await openEditor({ id: 'user:mine' });
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Template name' })).toHaveValue('mine'));

  await fireEvent.input(screen.getByRole('textbox', { name: 'Add host' }), { target: { value: 'http://bad/path' } });
  await fireEvent.click(screen.getByRole('button', { name: 'Add host' }));

  expect(screen.getByText(/"http:\/\/bad\/path" is not a host name/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save template' })).toBeDisabled();
});

test('extending a starter lists its lines; an excluded one is saved as excluded', async () => {
  await openEditor({ query: { extends: 'builtin:node' } });
  await waitFor(() => expect(screen.getByText('registry.npmjs.org')).toBeInTheDocument());
  expect(screen.getAllByText('from Node.js').length).toBeGreaterThan(0);

  await fireEvent.input(screen.getByRole('textbox', { name: 'Template name' }), { target: { value: 'my-node' } });
  await fireEvent.click(screen.getByRole('button', { name: 'Exclude github.com' }));
  await fireEvent.click(screen.getByRole('button', { name: 'Save template' }));

  await waitFor(() => expect(window.saveSandboxTemplate).toHaveBeenCalled());
  expect(saved()).toMatchObject({ name: 'my-node', extends: 'builtin:node', exclude: ['net:github.com'] });
  expect(saved().network.hosts).toBeUndefined();
});

test('a project template is saved in the project folder', async () => {
  await openEditor({ id: 'repo:dev', query: { project: 'payments-api' } });
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Template name' })).toHaveValue('dev'));

  await fireEvent.click(screen.getByRole('button', { name: 'Save template' }));

  await waitFor(() =>
    expect(window.saveSandboxTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'repo', folder: '/home/me/payments-api' }),
    ),
  );
  // same name: the file is replaced, nothing else is removed
  expect(window.removeSandboxTemplate).not.toHaveBeenCalled();
});

test('renaming a template removes the file it came from', async () => {
  await openEditor({ id: 'user:mine' });
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Template name' })).toHaveValue('mine'));

  await fireEvent.input(screen.getByRole('textbox', { name: 'Template name' }), { target: { value: 'better' } });
  await fireEvent.click(screen.getByRole('button', { name: 'Save template' }));

  await waitFor(() => expect(window.removeSandboxTemplate).toHaveBeenCalledWith('user:mine', undefined));
});

test('the YAML view shows the file, refuses broken YAML and feeds the form', async () => {
  await openEditor({ id: 'user:mine' });
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Template name' })).toHaveValue('mine'));

  await fireEvent.click(screen.getByRole('button', { name: 'YAML' }));
  const yaml = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Template YAML' });
  expect(yaml.value).toContain('name: mine');

  await fireEvent.input(yaml, { target: { value: 'name: [unclosed' } });
  expect(screen.getByRole('status')).toHaveTextContent(/^Line 1:/);
  expect(screen.getByRole('button', { name: 'Save template' })).toBeDisabled();
  // a broken file keeps you on the YAML view
  await fireEvent.click(screen.getByRole('button', { name: 'Form' }));
  expect(screen.getByRole('textbox', { name: 'Template YAML' })).toBeInTheDocument();

  await fireEvent.input(yaml, { target: { value: 'name: from-yaml\n' } });
  await fireEvent.click(screen.getByRole('button', { name: 'Form' }));
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Template name' })).toHaveValue('from-yaml'));
  expect(window.parseSandboxTemplate).toHaveBeenCalledWith('name: from-yaml\n');
});

test('a template can start from the setup of a running sandbox', async () => {
  vi.mocked(window.getAgentWorkspaceConfiguration).mockResolvedValue({
    mounts: [{ host: '~/datasets', target: '', ro: true }],
    secrets: ['github'],
  });
  vi.mocked(window.getSandboxHosts).mockResolvedValue([
    { host: 'github.com', ports: [443, 80], source: 'user', rule: 'kdn-network' },
    { host: 'sentry.io', ports: [443], source: 'other', rule: 'approved' },
    { host: 'inference.example.com', ports: [443], source: 'model', rule: 'kdn-model' },
  ]);
  await openEditor({ query: { sandbox: 'kaiden-local/payments-api-dev' } });
  await waitFor(() => expect(screen.getByText('sentry.io')).toBeInTheDocument());

  await fireEvent.click(screen.getByRole('button', { name: 'Save template' }));

  await waitFor(() => expect(window.saveSandboxTemplate).toHaveBeenCalled());
  expect(saved()).toMatchObject({
    name: 'dev',
    agent: 'opencode',
    network: { mode: 'deny', hosts: ['github.com', 'sentry.io'] },
    mounts: [{ host: '~/datasets', target: '', ro: true }],
    secrets: ['github'],
  });
});

test('"Save and try in a sandbox" opens New sandbox with the saved template', async () => {
  await openEditor({ id: 'user:mine' });
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Template name' })).toHaveValue('mine'));

  await fireEvent.click(screen.getByRole('button', { name: 'Save and try in a sandbox' }));

  await waitFor(() =>
    expect(router.goto).toHaveBeenCalledWith('/agent-workspaces/new?project=none&template=user%3Amine'),
  );
});

test('the Visual view maps what a sandbox gets, in groups that can be searched and listed', async () => {
  await openEditor({ id: 'repo:dev', query: { project: 'payments-api' } });
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Template name' })).toHaveValue('dev'));

  await fireEvent.click(screen.getByRole('button', { name: 'Visual' }));

  // few hosts: shown flat, inherited ones included
  expect(await screen.findByText('registry.npmjs.org')).toBeInTheDocument();
  expect(screen.getByText('api.acme.dev')).toBeInTheDocument();
  expect(screen.getByText(/1 writable and 0 read-only folders · 3 hosts in 3 groups/)).toBeInTheDocument();

  await fireEvent.input(screen.getByRole('textbox', { name: 'Find in the boundary' }), { target: { value: 'acme' } });
  expect(screen.queryByText('registry.npmjs.org')).not.toBeInTheDocument();

  await fireEvent.click(screen.getByRole('button', { name: 'List' }));
  const table = screen.getByRole('table', { name: 'Boundary items' });
  expect(within(table).getAllByRole('row').slice(1)).toHaveLength(1);
  expect(within(table).getByText('live')).toBeInTheDocument();
});
