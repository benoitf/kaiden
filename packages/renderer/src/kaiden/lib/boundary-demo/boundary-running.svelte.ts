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

import { fromStore } from 'svelte/store';

import type { SandboxInfoWithGateway } from '/@/kaiden/stores/openshell-sandboxes';
import { allOpenshellSandboxes } from '/@/kaiden/stores/openshell-sandboxes';
import type { AgentWorkspaceConfiguration } from '/@api/agent-workspace-info';
import type { SandboxHostInfo, SandboxPendingRequest } from '/@api/sandbox-network-info';

import type { BoundaryRow, Scope } from './boundary-model';
import { folderName, hostDestinations } from './boundary-model';

const HOST_NOTES: Record<SandboxHostInfo['source'], { note: string; src: Scope }> = {
  user: { note: 'Allowed by you', src: 'user' },
  model: { note: 'Model endpoint', src: 'builtin' },
  credential: { note: 'Needed by a credential', src: 'builtin' },
  other: { note: 'Allowed while running', src: 'sandbox' },
};

/** The live boundary of a sandbox that already exists, read from its gateway. */
export class BoundaryRunning {
  name = $state('');
  gateway = $state('');
  hosts = $state.raw<SandboxHostInfo[]>([]);
  pending = $state.raw<SandboxPendingRequest[]>([]);
  error = $state('');
  busy = $state(false);

  #config = $state.raw<AgentWorkspaceConfiguration>({});
  readonly #sandboxes = fromStore(allOpenshellSandboxes);

  readonly sandboxes: SandboxInfoWithGateway[] = $derived(this.#sandboxes.current);
  readonly sandbox: SandboxInfoWithGateway | undefined = $derived(
    this.sandboxes.find(s => s.name === this.name && s.gatewayName === this.gateway),
  );
  readonly ready: boolean = $derived(this.sandbox?.phase === 'Ready');

  readonly files: BoundaryRow[] = $derived.by(() => {
    const rows: BoundaryRow[] = [];
    if (this.sandbox?.sourcePath) {
      rows.push({
        key: 'files:$project',
        layer: 'template',
        src: 'repo',
        label: `${folderName(this.sandbox.sourcePath)}/`,
        note: 'Project folder',
        mode: 'rw',
        locked: true,
      });
    }
    for (const m of this.#config.mounts ?? []) {
      rows.push({
        key: `files:${m.host}`,
        layer: 'template',
        src: 'user',
        label: m.host,
        note: m.target ? `at ${m.target}` : undefined,
        mode: m.ro ? 'ro' : 'rw',
        locked: true,
      });
    }
    return rows;
  });

  readonly net: BoundaryRow[] = $derived(
    this.hosts.map(h => ({
      key: `net:${h.source}:${h.host}`,
      layer: 'sandbox',
      src: HOST_NOTES[h.source].src,
      id: h.host,
      label: h.host,
      note: HOST_NOTES[h.source].note,
      locked: h.source !== 'user',
    })),
  );

  readonly secrets: string[] = $derived(this.#config.secrets ?? []);

  /** Hosts the user allowed, in the form the sandbox configuration stores them. */
  readonly userHosts: string[] = $derived(
    this.hosts.filter(h => h.source === 'user').flatMap(h => hostDestinations(h.host, h.ports)),
  );

  select(name: string, gateway: string): void {
    this.name = name;
    this.gateway = gateway;
    this.hosts = [];
    this.pending = [];
    this.#config = {};
    this.error = '';
  }

  /** Reads the live hosts and the requests waiting for a decision. */
  async refresh(): Promise<void> {
    const sandbox = this.sandbox;
    if (!sandbox || !this.ready) return;
    try {
      const [hosts, pending, config] = await Promise.all([
        window.getSandboxHosts(sandbox.name, sandbox.gatewayName),
        window.listSandboxPendingRequests(sandbox.name, sandbox.gatewayName),
        window.getAgentWorkspaceConfiguration(sandbox.id),
      ]);
      // ignore the answer when another sandbox was selected meanwhile
      if (this.sandbox?.id !== sandbox.id) return;
      this.hosts = hosts;
      this.pending = pending;
      this.#config = config;
      this.error = '';
    } catch (err: unknown) {
      console.error(`Failed to read the boundary of sandbox ${sandbox.name}`, err);
      this.error = `Could not read the sandbox boundary: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  async setUserHosts(hosts: string[]): Promise<void> {
    const sandbox = this.sandbox;
    if (!sandbox) return;
    await this.#change(async () => {
      await window.setSandboxHosts(sandbox.name, sandbox.gatewayName, hosts);
      // keep the stored configuration in line with what is enforced
      await window.updateAgentWorkspaceConfiguration(sandbox.id, {
        network: { mode: 'deny', hosts: hosts.length > 0 ? hosts : undefined },
      });
    });
  }

  async allowHost(host: string): Promise<void> {
    const value = host.trim();
    if (value && !this.userHosts.includes(value)) await this.setUserHosts([...this.userHosts, value]);
  }

  async removeHost(host: string): Promise<void> {
    await this.setUserHosts(this.userHosts.filter(h => h !== host && !h.startsWith(`${host}:`)));
  }

  async approve(request: SandboxPendingRequest): Promise<void> {
    const sandbox = this.sandbox;
    if (!sandbox) return;
    await this.#change(() =>
      window.approveSandboxPendingRequest(sandbox.name, sandbox.gatewayName, request.id, request.reviewToken),
    );
  }

  async reject(request: SandboxPendingRequest): Promise<void> {
    const sandbox = this.sandbox;
    if (!sandbox) return;
    await this.#change(() => window.rejectSandboxPendingRequest(sandbox.name, sandbox.gatewayName, request.id));
  }

  async #change(action: () => Promise<void>): Promise<void> {
    this.busy = true;
    try {
      await action();
      this.error = '';
    } catch (err: unknown) {
      console.error(`Failed to change the boundary of sandbox ${this.name}`, err);
      this.error = err instanceof Error ? err.message : String(err);
    } finally {
      this.busy = false;
    }
    await this.refresh();
  }
}

export const boundaryRunning = new BoundaryRunning();
