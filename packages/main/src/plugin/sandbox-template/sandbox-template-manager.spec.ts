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

import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { beforeEach, expect, test, vi } from 'vitest';

import { HostPresetRegistry } from '/@/plugin/agent-workspace/host-preset-registry.js';
import type { IPCHandle } from '/@/plugin/api.js';
import type { Directories } from '/@/plugin/directories.js';
import type { ApiSenderType } from '/@api/api-sender/api-sender-type.js';
import type { SandboxTemplateContent } from '/@api/sandbox-template-info.js';

import { SandboxTemplateManager } from './sandbox-template-manager.js';

vi.mock(import('node:fs/promises'));
vi.mock(import('/@/plugin/agent-workspace/host-preset-registry.js'));

const USER_DIR = resolve('/test/sandbox-templates');
const PROJECT = resolve('/test/project');
const REPO_DIR = join(PROJECT, '.kaiden', 'templates');

const apiSender: ApiSenderType = { send: vi.fn(), receive: vi.fn() };
const ipcHandle: IPCHandle = vi.fn();
const directories = { getSandboxTemplatesDirectory: vi.fn() } as unknown as Directories;

const TEMPLATE: SandboxTemplateContent = {
  name: 'dev',
  description: 'Feature work',
  network: { mode: 'deny', hosts: ['github.com'] },
  mounts: [{ host: '~/.gitconfig', target: '', ro: true }],
  secrets: ['github'],
  skills: ['review'],
  mcpServers: [],
};

let manager: SandboxTemplateManager;
let files: Record<string, Record<string, string>>;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(directories.getSandboxTemplatesDirectory).mockReturnValue(USER_DIR);
  vi.mocked(HostPresetRegistry.prototype.getHostPresets).mockReturnValue([]);
  files = {};
  vi.mocked(readdir).mockImplementation((async (dir: string) => {
    if (!files[dir]) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
    return Object.keys(files[dir]);
  }) as unknown as typeof readdir);
  vi.mocked(readFile).mockImplementation((async (path: string) => {
    const dir = Object.keys(files).find(d => path.startsWith(d)) ?? '';
    return files[dir]?.[path.slice(dir.length + 1)] ?? '';
  }) as unknown as typeof readFile);
  manager = new SandboxTemplateManager(apiSender, ipcHandle, directories, new HostPresetRegistry(apiSender, ipcHandle));
});

test('init registers the IPC handlers', () => {
  manager.init();

  expect(vi.mocked(ipcHandle).mock.calls.map(c => c[0])).toEqual([
    'sandbox-template-manager:list',
    'sandbox-template-manager:save',
    'sandbox-template-manager:remove',
  ]);
});

test('lists repository templates first, then user ones, then starters', async () => {
  files[REPO_DIR] = { 'dev.json': JSON.stringify(TEMPLATE) };
  files[USER_DIR] = { 'mine.json': JSON.stringify({ ...TEMPLATE, name: 'Mine' }) };

  const templates = await manager.list(PROJECT);

  expect(templates.map(t => t.id)).toEqual(['repo:dev', 'user:mine', 'builtin:locked-down', 'builtin:registries']);
  expect(templates[0]).toEqual({ ...TEMPLATE, id: 'repo:dev', scope: 'repo' });
});

test('without a folder only user templates and starters are listed', async () => {
  files[REPO_DIR] = { 'dev.json': JSON.stringify(TEMPLATE) };

  const templates = await manager.list();

  expect(templates.map(t => t.scope)).toEqual(['builtin', 'builtin']);
});

test('host presets registered by extensions become starters', async () => {
  vi.mocked(HostPresetRegistry.prototype.getHostPresets).mockReturnValue([
    { id: 'go', name: 'Go modules', hosts: [{ hostname: 'proxy.golang.org' }] },
  ]);

  const templates = await manager.list();

  expect(templates.find(t => t.id === 'builtin:preset-go')?.network).toEqual({
    mode: 'deny',
    hosts: ['proxy.golang.org'],
  });
});

test('invalid template files are skipped and unknown fields dropped', async () => {
  files[REPO_DIR] = {
    'broken.json': '{ not json',
    'bad-mount.json': JSON.stringify({ mounts: [{ target: 'x' }] }),
    'loose.json': JSON.stringify({ network: { mode: 'weird', hosts: ['a.dev', 3] }, extra: true, skills: 'nope' }),
  };

  const repo = (await manager.list(PROJECT)).filter(t => t.scope === 'repo');

  expect(repo).toEqual([
    {
      id: 'repo:loose',
      scope: 'repo',
      name: 'loose',
      description: undefined,
      agent: undefined,
      image: undefined,
      network: { mode: 'deny', hosts: ['a.dev'] },
      mounts: [],
      secrets: [],
      skills: [],
      mcpServers: [],
    },
  ]);
});

test('save writes a user template file and notifies', async () => {
  const saved = await manager.save({ template: { ...TEMPLATE, name: 'My Node setup' }, scope: 'user' });

  expect(mkdir).toHaveBeenCalledWith(USER_DIR, { recursive: true });
  expect(writeFile).toHaveBeenCalledWith(
    join(USER_DIR, 'My-Node-setup.json'),
    JSON.stringify({ ...TEMPLATE, name: 'My Node setup' }, undefined, 2),
    'utf-8',
  );
  expect(saved.id).toBe('user:My-Node-setup');
  expect(apiSender.send).toHaveBeenCalledWith('sandbox-template-update');
});

test('save to the repository writes under .kaiden/templates', async () => {
  await manager.save({ template: TEMPLATE, scope: 'repo', folder: PROJECT });

  expect(writeFile).toHaveBeenCalledWith(join(REPO_DIR, 'dev.json'), expect.any(String), 'utf-8');
});

test('save to the repository without a folder is refused', async () => {
  await expect(manager.save({ template: TEMPLATE, scope: 'repo' })).rejects.toThrow('A project folder is required');
  expect(writeFile).not.toHaveBeenCalled();
});

test('a template name cannot escape the templates directory', async () => {
  await manager.save({ template: { ...TEMPLATE, name: '../../etc/passwd' }, scope: 'user' });

  expect(writeFile).toHaveBeenCalledWith(join(USER_DIR, 'etc-passwd.json'), expect.any(String), 'utf-8');
});

test('remove deletes the file of a user template', async () => {
  await manager.remove('user:mine');

  expect(rm).toHaveBeenCalledWith(join(USER_DIR, 'mine.json'));
  expect(apiSender.send).toHaveBeenCalledWith('sandbox-template-update');
});

test('starters cannot be removed', async () => {
  await expect(manager.remove('builtin:locked-down')).rejects.toThrow('cannot be removed');
  expect(rm).not.toHaveBeenCalled();
});
