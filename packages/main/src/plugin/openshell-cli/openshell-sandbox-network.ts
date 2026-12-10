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

import { timestampDate } from '@bufbuild/protobuf/wkt';
import { inject, injectable } from 'inversify';

import { IPCHandle } from '/@/plugin/api.js';
import { OpenshellWorkspaceDefaults } from '/@/plugin/openshell-cli/openshell-workspace-defaults.js';
import type { SandboxHostInfo, SandboxPendingRequest } from '/@api/sandbox-network-info.js';

import { OpenshellNetworkPolicy } from './openshell-network-policy.js';
import { OpenshellPolicyManager } from './openshell-policy-manager.js';
import { OpenshellSdkClientManager } from './openshell-sdk-client-manager.js';

/**
 * Live network boundary of a running sandbox: what it can reach right now, what the gateway
 * denied and proposes to allow, and changes applied without restarting the sandbox.
 */
@injectable()
export class OpenshellSandboxNetwork {
  constructor(
    @inject(OpenshellSdkClientManager) private readonly sdkClientManager: OpenshellSdkClientManager,
    @inject(OpenshellPolicyManager) private readonly policyManager: OpenshellPolicyManager,
    @inject(OpenshellNetworkPolicy) private readonly networkPolicy: OpenshellNetworkPolicy,
    @inject(IPCHandle) private readonly ipcHandle: IPCHandle,
  ) {}

  init(): void {
    this.ipcHandle(
      'openshell-sandbox-network:getHosts',
      async (_listener: unknown, sandbox: string, gateway: string): Promise<SandboxHostInfo[]> => {
        return this.getHosts(sandbox, gateway);
      },
    );
    this.ipcHandle(
      'openshell-sandbox-network:setHosts',
      async (_listener: unknown, sandbox: string, gateway: string, hosts: string[]): Promise<void> => {
        return this.setHosts(sandbox, gateway, hosts);
      },
    );
    this.ipcHandle(
      'openshell-sandbox-network:listPending',
      async (_listener: unknown, sandbox: string, gateway: string): Promise<SandboxPendingRequest[]> => {
        return this.listPending(sandbox, gateway);
      },
    );
    this.ipcHandle(
      'openshell-sandbox-network:approve',
      async (_listener: unknown, sandbox: string, gateway: string, id: string, reviewToken: string): Promise<void> => {
        return this.approve(sandbox, gateway, id, reviewToken);
      },
    );
    this.ipcHandle(
      'openshell-sandbox-network:reject',
      async (_listener: unknown, sandbox: string, gateway: string, id: string): Promise<void> => {
        return this.reject(sandbox, gateway, id);
      },
    );
  }

  async getHosts(sandbox: string, gateway: string): Promise<SandboxHostInfo[]> {
    const client = await this.sdkClientManager.getClient(gateway);
    const config = await client.sandbox.getConfig(sandbox);
    const hosts = new Map<string, SandboxHostInfo>();
    for (const [rule, policy] of Object.entries(config.policy?.networkPolicies ?? {})) {
      const source = this.networkPolicy.getRuleSource(rule);
      for (const endpoint of policy.endpoints) {
        const key = `${source}:${endpoint.host}`;
        const info = hosts.get(key) ?? { host: endpoint.host, ports: [], source, rule };
        const ports = endpoint.ports.length > 0 ? endpoint.ports : [endpoint.port];
        info.ports = [...new Set([...info.ports, ...ports.filter(p => p > 0)])];
        hosts.set(key, info);
      }
    }
    return Array.from(hosts.values());
  }

  /** Replaces the hosts the user allowed for this sandbox; takes effect without a restart. */
  async setHosts(sandbox: string, gateway: string, hosts: string[]): Promise<void> {
    const invalid = hosts.find(host => !this.networkPolicy.parseNetworkDestination(host));
    if (invalid !== undefined) {
      throw new Error(`"${invalid}" is not a valid host`);
    }
    const policy = this.networkPolicy.buildPolicyObject({ mode: 'deny', hosts }) ?? { version: 1 };
    // without hosts there is no rule to merge: the previous one has to be dropped
    const removeRules = hosts.length === 0 ? [this.networkPolicy.userRuleName] : [];
    await this.policyManager.updatePolicy(sandbox, policy, gateway, { removeRules });
  }

  async listPending(sandbox: string, gateway: string): Promise<SandboxPendingRequest[]> {
    const client = await this.sdkClientManager.getClient(gateway);
    const draft = await client.raw.getDraftPolicy({
      sandbox,
      statusFilter: 'pending',
      workspaceScope: OpenshellWorkspaceDefaults.WORKSPACE_SCOPE,
    });
    return draft.chunks.map(chunk => ({
      id: chunk.id,
      reviewToken: chunk.reviewToken,
      hosts: [
        ...new Set(
          (chunk.proposedRule?.endpoints ?? []).flatMap(endpoint => {
            const ports = endpoint.ports.length > 0 ? endpoint.ports : [endpoint.port];
            return ports.map(port => (port > 0 && port !== 443 ? `${endpoint.host}:${port}` : endpoint.host));
          }),
        ),
      ],
      binary: chunk.binary || undefined,
      hitCount: chunk.hitCount,
      lastSeen: chunk.lastSeenTime ? timestampDate(chunk.lastSeenTime).toISOString() : undefined,
      error: chunk.applicationError || undefined,
    }));
  }

  async approve(sandbox: string, gateway: string, id: string, reviewToken: string): Promise<void> {
    const client = await this.sdkClientManager.getClient(gateway);
    await client.raw.approveDraftChunk({
      sandbox,
      chunkId: id,
      reviewToken,
      workspaceScope: OpenshellWorkspaceDefaults.WORKSPACE_SCOPE,
    });
  }

  async reject(sandbox: string, gateway: string, id: string): Promise<void> {
    const client = await this.sdkClientManager.getClient(gateway);
    await client.raw.rejectDraftChunk({
      sandbox,
      chunkId: id,
      workspaceScope: OpenshellWorkspaceDefaults.WORKSPACE_SCOPE,
    });
  }
}
