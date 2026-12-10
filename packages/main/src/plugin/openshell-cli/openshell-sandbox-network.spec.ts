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

import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import { beforeEach, expect, test, vi } from 'vitest';

import type { IPCHandle } from '/@/plugin/api.js';
import { OpenshellWorkspaceDefaults } from '/@/plugin/openshell-cli/openshell-workspace-defaults.js';

import { OpenshellNetworkPolicy } from './openshell-network-policy.js';
import { OpenshellPolicyManager } from './openshell-policy-manager.js';
import { OpenshellSandboxNetwork } from './openshell-sandbox-network.js';
import { OpenshellSdkClientManager } from './openshell-sdk-client-manager.js';

vi.mock(import('./openshell-sdk-client-manager.js'));
vi.mock(import('./openshell-policy-manager.js'));

const sdkClientManager = new OpenshellSdkClientManager({} as never, {} as never);
const policyManager = new OpenshellPolicyManager(sdkClientManager);
const networkPolicy = new OpenshellNetworkPolicy();
const ipcHandle: IPCHandle = vi.fn();
const getConfig = vi.fn();
const getDraftPolicy = vi.fn();
const approveDraftChunk = vi.fn();
const rejectDraftChunk = vi.fn();

let network: OpenshellSandboxNetwork;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(sdkClientManager.getClient).mockResolvedValue({
    sandbox: { getConfig },
    raw: { getDraftPolicy, approveDraftChunk, rejectDraftChunk },
  } as never);
  network = new OpenshellSandboxNetwork(sdkClientManager, policyManager, networkPolicy, ipcHandle);
});

test('init registers the IPC handlers', () => {
  network.init();

  expect(vi.mocked(ipcHandle).mock.calls.map(c => c[0])).toEqual([
    'openshell-sandbox-network:getHosts',
    'openshell-sandbox-network:setHosts',
    'openshell-sandbox-network:listPending',
    'openshell-sandbox-network:approve',
    'openshell-sandbox-network:reject',
  ]);
});

test('getHosts reports the live hosts with who allowed them', async () => {
  getConfig.mockResolvedValue({
    policy: {
      networkPolicies: {
        'kdn-network': {
          endpoints: [
            { host: 'github.com', port: 443, ports: [] },
            { host: 'github.com', port: 80, ports: [] },
          ],
        },
        'kdn-model': { endpoints: [{ host: 'inference.example.com', port: 0, ports: [8443] }] },
        _provider_github: { endpoints: [{ host: 'api.github.com', port: 443, ports: [] }] },
        proposed: { endpoints: [{ host: 'sentry.io', port: 443, ports: [] }] },
      },
    },
  });

  const hosts = await network.getHosts('my-sandbox', 'remote');

  expect(sdkClientManager.getClient).toHaveBeenCalledWith('remote');
  expect(getConfig).toHaveBeenCalledWith('my-sandbox');
  expect(hosts).toEqual([
    { host: 'github.com', ports: [443, 80], source: 'user', rule: 'kdn-network' },
    { host: 'inference.example.com', ports: [8443], source: 'model', rule: 'kdn-model' },
    { host: 'api.github.com', ports: [443], source: 'credential', rule: '_provider_github' },
    { host: 'sentry.io', ports: [443], source: 'other', rule: 'proposed' },
  ]);
});

test('getHosts returns nothing for a sandbox without policy', async () => {
  getConfig.mockResolvedValue({});

  expect(await network.getHosts('my-sandbox', 'remote')).toEqual([]);
});

test('setHosts applies the hosts to the running sandbox', async () => {
  await network.setHosts('my-sandbox', 'remote', ['github.com', 'sentry.io:8443']);

  expect(policyManager.updatePolicy).toHaveBeenCalledWith(
    'my-sandbox',
    networkPolicy.buildPolicyObject({ mode: 'deny', hosts: ['github.com', 'sentry.io:8443'] }),
    'remote',
    { removeRules: [] },
  );
});

test('setHosts without hosts drops the user rule', async () => {
  await network.setHosts('my-sandbox', 'remote', []);

  expect(policyManager.updatePolicy).toHaveBeenCalledWith('my-sandbox', { version: 1 }, 'remote', {
    removeRules: ['kdn-network'],
  });
});

test('setHosts refuses an invalid host and changes nothing', async () => {
  await expect(network.setHosts('my-sandbox', 'remote', ['github.com', 'http://bad/path'])).rejects.toThrow(
    '"http://bad/path" is not a valid host',
  );
  expect(policyManager.updatePolicy).not.toHaveBeenCalled();
});

test('listPending maps the pending draft chunks of the sandbox', async () => {
  const lastSeenTime = timestampFromDate(new Date('2026-12-10T10:00:00.000Z'));
  getDraftPolicy.mockResolvedValue({
    chunks: [
      {
        id: 'chunk-1',
        reviewToken: 'token-1',
        proposedRule: {
          endpoints: [
            { host: 'sentry.io', port: 443, ports: [] },
            { host: 'sentry.io', port: 0, ports: [8443] },
          ],
        },
        binary: '/usr/bin/node',
        hitCount: 3,
        lastSeenTime,
        applicationError: '',
      },
      { id: 'chunk-2', reviewToken: 'token-2', binary: '', hitCount: 1, applicationError: 'conflict' },
    ],
  });

  const pending = await network.listPending('my-sandbox', 'remote');

  expect(getDraftPolicy).toHaveBeenCalledWith({
    sandbox: 'my-sandbox',
    statusFilter: 'pending',
    workspaceScope: OpenshellWorkspaceDefaults.WORKSPACE_SCOPE,
  });
  expect(pending).toEqual([
    {
      id: 'chunk-1',
      reviewToken: 'token-1',
      hosts: ['sentry.io', 'sentry.io:8443'],
      binary: '/usr/bin/node',
      hitCount: 3,
      lastSeen: '2026-12-10T10:00:00.000Z',
      error: undefined,
    },
    {
      id: 'chunk-2',
      reviewToken: 'token-2',
      hosts: [],
      binary: undefined,
      hitCount: 1,
      lastSeen: undefined,
      error: 'conflict',
    },
  ]);
});

test('approve sends the review token of the request', async () => {
  await network.approve('my-sandbox', 'remote', 'chunk-1', 'token-1');

  expect(approveDraftChunk).toHaveBeenCalledWith({
    sandbox: 'my-sandbox',
    chunkId: 'chunk-1',
    reviewToken: 'token-1',
    workspaceScope: OpenshellWorkspaceDefaults.WORKSPACE_SCOPE,
  });
});

test('reject keeps the request blocked', async () => {
  await network.reject('my-sandbox', 'remote', 'chunk-1');

  expect(rejectDraftChunk).toHaveBeenCalledWith({
    sandbox: 'my-sandbox',
    chunkId: 'chunk-1',
    workspaceScope: OpenshellWorkspaceDefaults.WORKSPACE_SCOPE,
  });
});
