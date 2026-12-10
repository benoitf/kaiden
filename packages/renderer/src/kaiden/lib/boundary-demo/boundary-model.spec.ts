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

import type { MCPRemoteServerInfo } from '/@api/mcp/mcp-server-info';
import type { SandboxTemplateInfo } from '/@api/sandbox-template-info';

import type { BoundaryInput, CreateContext } from './boundary-model';
import {
  emptyTweaks,
  folderName,
  hostDestinations,
  resolve,
  sentence,
  toCreateOptions,
  toggleKey,
  toTemplateContent,
} from './boundary-model';

const TEMPLATE: SandboxTemplateInfo = {
  id: 'repo:dev',
  scope: 'repo',
  name: 'dev',
  description: 'Feature work',
  network: { mode: 'deny', hosts: ['github.com'] },
  mounts: [{ host: '~/datasets', target: 'data', ro: true }],
  secrets: ['github'],
  skills: ['review'],
  mcpServers: ['mcp-1'],
};

function input(overrides: Partial<BoundaryInput> = {}): BoundaryInput {
  return {
    folder: '/home/me/payments-api',
    template: TEMPLATE,
    useMe: true,
    me: {
      mounts: [{ host: '~/.gitconfig', target: '', ro: true }],
      secrets: [],
      skills: ['commit-style'],
      mcpServers: [],
    },
    tweaks: emptyTweaks(),
    agent: { label: 'OpenCode', layer: 'me' },
    model: { label: 'gemini-pro', layer: 'me' },
    known: {
      secrets: { github: ['github.com'] },
      skills: ['review', 'commit-style'],
      mcpServers: { 'mcp-1': 'GitHub' },
    },
    ...overrides,
  };
}

const MCP: MCPRemoteServerInfo[] = [
  { id: 'mcp-1', name: 'GitHub', url: 'https://mcp.github.dev', setupType: 'remote', tools: {} } as MCPRemoteServerInfo,
];

const CTX: CreateContext = {
  folder: '/home/me/payments-api',
  gateway: 'kaiden-local',
  agent: 'opencode',
  model: 'gemini::gemini-pro::',
  name: 'payments-api',
  skillPaths: { review: '/skills/review', 'commit-style': '/skills/commit-style' },
  mcpServers: MCP,
};

test('merges the project folder, the template and my defaults', () => {
  const b = resolve(input());

  expect(b.files.map(f => [f.label, f.mode, f.layer])).toEqual([
    ['payments-api/', 'rw', 'template'],
    ['~/datasets', 'ro', 'template'],
    ['~/.gitconfig', 'ro', 'me'],
  ]);
  expect(b.net.map(n => n.label)).toEqual(['github.com']);
  expect(b.creds[0]).toMatchObject({ label: 'github', where: 'github.com', src: 'repo' });
  expect(b.equip.map(e => `${e.kind}:${e.label}`)).toEqual([
    'Agent:OpenCode',
    'Model:gemini-pro',
    'Skill:review',
    'MCP:GitHub',
    'Skill:commit-style',
  ]);
  expect(sentence(b)).toBe('Can change 1 folder, read 2 more, reach 1 host, use 1 credential.');
});

test('removed items are flagged and not counted, the project folder cannot be removed', () => {
  const b = resolve(input({ tweaks: { ...emptyTweaks(), removed: ['net:github.com', 'files:$project'] } }));

  expect(b.net[0]?.removed).toBe(true);
  expect(b.files[0]?.removed).toBeUndefined();
  expect(b.count.hosts).toBe(0);
});

test('switching off my defaults drops the me layer', () => {
  const b = resolve(input({ useMe: false }));

  expect([...b.files, ...b.equip].some(x => x.layer === 'me' && !x.locked)).toBe(false);
});

test('changes for this sandbox are their own layer', () => {
  const b = resolve(
    input({
      tweaks: {
        ...emptyTweaks(),
        hosts: ['sentry.io'],
        readOnly: [],
        mounts: [{ host: '/tmp/x', target: '', ro: false }],
      },
    }),
  );

  expect(b.net.find(n => n.label === 'sentry.io')).toMatchObject({ layer: 'sandbox', src: 'sandbox' });
  expect(b.count).toMatchObject({ hosts: 2, write: 2 });
});

test('a mount can be made read only for this sandbox', () => {
  const b = resolve(
    input({
      template: { ...TEMPLATE, mounts: [{ host: '/data', target: '', ro: false }] },
      tweaks: { ...emptyTweaks(), readOnly: ['files:/data'] },
    }),
  );

  expect(b.files.find(f => f.label === '/data')).toMatchObject({ mode: 'ro', mount: { ro: true } });
});

test('template items that do not exist on this machine are flagged and not applied', () => {
  const b = resolve(input({ known: { secrets: {}, skills: [], mcpServers: {} } }));

  expect(b.creds[0]?.missing).toBe('Not in the Secret Vault of this gateway');
  expect(b.count.creds).toBe(0);
  expect(toCreateOptions(b, CTX)).toMatchObject({ secrets: undefined, skills: undefined, mcp: undefined });
});

test('an open network template reaches any host', () => {
  const b = resolve(input({ template: { ...TEMPLATE, network: { mode: 'allow' } } }));

  expect(sentence(b)).toContain('reach any host');
  expect(toCreateOptions(b, CTX).network).toEqual({ mode: 'allow' });
});

test('create options carry exactly the live boundary', () => {
  const b = resolve(input({ tweaks: { ...emptyTweaks(), removed: ['equip:Skillcommit-style'] } }));

  expect(toCreateOptions(b, CTX)).toEqual({
    sourcePath: '/home/me/payments-api',
    agent: 'opencode',
    image: undefined,
    model: 'gemini::gemini-pro::',
    gateway: 'kaiden-local',
    name: 'payments-api',
    description: 'Feature work',
    skills: ['/skills/review'],
    network: { mode: 'deny', hosts: ['github.com'] },
    secrets: ['github'],
    mounts: [
      { host: '~/datasets', target: 'data', ro: true },
      { host: '~/.gitconfig', target: '', ro: true },
    ],
    mcp: { servers: [{ name: 'GitHub', url: 'https://mcp.github.dev' }] },
    template: 'repo:dev',
  });
});

test('create options carry the project, size, environment, ports and add-ons when set', () => {
  const b = resolve(
    input({
      template: {
        ...TEMPLATE,
        environment: [{ name: 'API_ENV', value: 'staging' }],
        ports: [8080],
        addonImages: ['quay.io/acme/redis:7'],
      },
      size: { label: '2 CPU · 4 GiB', layer: 'template' },
    }),
  );

  expect(b.equip.find(e => e.kind === 'Size')).toMatchObject({ label: '2 CPU · 4 GiB', locked: true });
  expect(toCreateOptions(b, { ...CTX, project: 'payments-api', resources: { cpu: 2, memoryGiB: 4 } })).toMatchObject({
    project: 'payments-api',
    template: 'repo:dev',
    resources: { cpu: 2, memoryGiB: 4 },
    addonImages: ['quay.io/acme/redis:7'],
    workspaceConfiguration: { environment: [{ name: 'API_ENV', value: 'staging' }], ports: [8080] },
  });
});

test('a closed network sends deny without hosts', () => {
  const b = resolve(input({ template: { ...TEMPLATE, network: { mode: 'deny' } } }));

  expect(toCreateOptions(b, CTX).network).toEqual({ mode: 'deny', hosts: undefined });
});

test('the effective boundary can be saved as a template', () => {
  const b = resolve(input({ tweaks: { ...emptyTweaks(), hosts: ['sentry.io'] } }));

  expect(toTemplateContent(b, { name: 'mine', agent: 'opencode' })).toEqual({
    name: 'mine',
    description: 'Feature work',
    agent: 'opencode',
    image: undefined,
    network: { mode: 'deny', hosts: ['github.com', 'sentry.io'] },
    mounts: [
      { host: '~/datasets', target: 'data', ro: true },
      { host: '~/.gitconfig', target: '', ro: true },
    ],
    secrets: ['github'],
    skills: ['review', 'commit-style'],
    mcpServers: ['mcp-1'],
  });
});

test.each([
  ['/home/me/payments-api', 'payments-api'],
  ['C:\\dev\\api\\', 'api'],
  ['', ''],
])('folderName(%s) is %s', (folder, name) => {
  expect(folderName(folder)).toBe(name);
});

test.each([
  [[443, 80], ['github.com']],
  [[8443], ['github.com:8443']],
  [
    [443, 80, 8443],
    ['github.com', 'github.com:8443'],
  ],
  [[443], ['github.com:443']],
])('ports %j of a live host map back to %j', (ports, expected) => {
  expect(hostDestinations('github.com', ports)).toEqual(expected);
});

test('toggleKey adds then removes', () => {
  expect(toggleKey([], 'a')).toEqual(['a']);
  expect(toggleKey(['a', 'b'], 'a')).toEqual(['b']);
});
