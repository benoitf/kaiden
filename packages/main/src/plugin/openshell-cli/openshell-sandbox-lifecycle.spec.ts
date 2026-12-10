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

import { beforeEach, expect, test, vi } from 'vitest';

import type { IPCHandle } from '/@/plugin/api.js';
import { OpenshellWorkspaceDefaults } from '/@/plugin/openshell-cli/openshell-workspace-defaults.js';
import type { ApiSenderType } from '/@api/api-sender/api-sender-type.js';

import { OpenshellSandboxLifecycle } from './openshell-sandbox-lifecycle.js';
import { OpenshellSdkClientManager } from './openshell-sdk-client-manager.js';

vi.mock(import('./openshell-sdk-client-manager.js'));

const sdkClientManager = new OpenshellSdkClientManager({} as never, {} as never);
const apiSender: ApiSenderType = { send: vi.fn(), receive: vi.fn() };
const ipcHandle: IPCHandle = vi.fn();
const stopSandbox = vi.fn();
const startSandbox = vi.fn();
const exec = vi.fn();
const scope = { name: 'my-sandbox', workspaceScope: OpenshellWorkspaceDefaults.WORKSPACE_SCOPE };

let lifecycle: OpenshellSandboxLifecycle;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(sdkClientManager.getClient).mockResolvedValue({
    sandbox: { exec },
    raw: { stopSandbox, startSandbox },
  } as never);
  lifecycle = new OpenshellSandboxLifecycle(sdkClientManager, apiSender, ipcHandle);
});

test('init registers the IPC handlers', () => {
  lifecycle.init();

  expect(vi.mocked(ipcHandle).mock.calls.map(c => c[0])).toEqual([
    'openshell-sandbox-lifecycle:stop',
    'openshell-sandbox-lifecycle:start',
    'openshell-sandbox-lifecycle:restart',
    'openshell-sandbox-lifecycle:getChanges',
  ]);
});

test('stop stops the sandbox on its gateway and refreshes the list', async () => {
  await lifecycle.stop('my-sandbox', 'remote');

  expect(sdkClientManager.getClient).toHaveBeenCalledWith('remote');
  expect(stopSandbox).toHaveBeenCalledWith(scope);
  expect(apiSender.send).toHaveBeenCalledWith('agent-workspace-update');
});

test('start starts the sandbox and refreshes the list', async () => {
  await lifecycle.start('my-sandbox', 'remote');

  expect(startSandbox).toHaveBeenCalledWith(scope);
  expect(apiSender.send).toHaveBeenCalledWith('agent-workspace-update');
});

test('a failed stop is reported and the list is still refreshed', async () => {
  stopSandbox.mockRejectedValue(new Error('gateway down'));

  await expect(lifecycle.stop('my-sandbox', 'remote')).rejects.toThrow('gateway down');
  expect(apiSender.send).toHaveBeenCalledWith('agent-workspace-update');
});

test('restart stops then starts', async () => {
  await lifecycle.restart('my-sandbox', 'remote');

  expect(stopSandbox.mock.invocationCallOrder[0]).toBeLessThan(startSandbox.mock.invocationCallOrder[0] ?? 0);
});

test('restart does not start a sandbox that could not be stopped', async () => {
  stopSandbox.mockRejectedValue(new Error('gateway down'));

  await expect(lifecycle.restart('my-sandbox', 'remote')).rejects.toThrow('gateway down');
  expect(startSandbox).not.toHaveBeenCalled();
});

test('getChanges runs git in the project folder and merges status with line counts', async () => {
  exec.mockResolvedValue({
    exitCode: 0,
    stdout: Buffer.from(
      [
        '## kaiden/dev-1...origin/kaiden/dev-1 [ahead 2]',
        ' M src/api.ts',
        'R  old name.ts -> src/new name.ts',
        '?? notes.md',
        '---numstat---',
        '12\t3\tsrc/api.ts',
        '-\t-\tlogo.png',
        '',
      ].join('\n'),
    ),
    stderr: Buffer.from(''),
  });

  const changes = await lifecycle.getChanges('my-sandbox', 'remote', '/home/me/payments-api');

  expect(exec).toHaveBeenCalledWith('my-sandbox', ['sh', '-c', expect.any(String), 'sh', 'payments-api'], {
    timeoutSecs: 20,
    noLoginShell: true,
  });
  expect(changes).toEqual({
    git: true,
    branch: 'kaiden/dev-1',
    files: [
      { path: 'src/api.ts', untracked: undefined, added: 12, removed: 3 },
      { path: 'src/new name.ts', untracked: undefined },
      { path: 'notes.md', untracked: true },
      { path: 'logo.png', added: undefined, removed: undefined },
    ],
  });
});

test('getChanges on a repository without commits reads the branch name', async () => {
  exec.mockResolvedValue({ exitCode: 0, stdout: Buffer.from('## No commits yet on main\n'), stderr: Buffer.from('') });

  expect(await lifecycle.getChanges('my-sandbox', 'remote')).toEqual({ git: true, branch: 'main', files: [] });
  expect(exec).toHaveBeenCalledWith('my-sandbox', ['sh', '-c', expect.any(String), 'sh', ''], expect.anything());
});

test('getChanges reports a folder that is not a git repository', async () => {
  exec.mockResolvedValue({
    exitCode: 128,
    stdout: Buffer.from(''),
    stderr: Buffer.from('fatal: not a git repository'),
  });

  expect(await lifecycle.getChanges('my-sandbox', 'remote', '/home/me/notes')).toEqual({ git: false, files: [] });
});
