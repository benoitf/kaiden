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

import { basename } from 'node:path';

import { inject, injectable } from 'inversify';

import { IPCHandle } from '/@/plugin/api.js';
import { OpenshellWorkspaceDefaults } from '/@/plugin/openshell-cli/openshell-workspace-defaults.js';
import { ApiSenderType } from '/@api/api-sender/api-sender-type.js';
import type { SandboxChanges, SandboxFileChange } from '/@api/sandbox-changes-info.js';

import { OpenshellSdkClientManager } from './openshell-sdk-client-manager.js';

const NUMSTAT_MARKER = '---numstat---';
// project folder when it is mounted, the sandbox working directory when it was copied
const CHANGES_SCRIPT = `cd "/sandbox/$1" 2>/dev/null || cd /sandbox; git status --porcelain=v1 --branch && echo ${NUMSTAT_MARKER} && git diff --numstat HEAD`;
const CHANGES_TIMEOUT_SECONDS = 20;

/** Stops, starts and inspects sandboxes that already exist. */
@injectable()
export class OpenshellSandboxLifecycle {
  constructor(
    @inject(OpenshellSdkClientManager) private readonly sdkClientManager: OpenshellSdkClientManager,
    @inject(ApiSenderType) private readonly apiSender: ApiSenderType,
    @inject(IPCHandle) private readonly ipcHandle: IPCHandle,
  ) {}

  init(): void {
    this.ipcHandle(
      'openshell-sandbox-lifecycle:stop',
      async (_listener: unknown, sandbox: string, gateway: string): Promise<void> => {
        return this.stop(sandbox, gateway);
      },
    );
    this.ipcHandle(
      'openshell-sandbox-lifecycle:start',
      async (_listener: unknown, sandbox: string, gateway: string): Promise<void> => {
        return this.start(sandbox, gateway);
      },
    );
    this.ipcHandle(
      'openshell-sandbox-lifecycle:restart',
      async (_listener: unknown, sandbox: string, gateway: string): Promise<void> => {
        return this.restart(sandbox, gateway);
      },
    );
    this.ipcHandle(
      'openshell-sandbox-lifecycle:getChanges',
      async (_listener: unknown, sandbox: string, gateway: string, sourcePath?: string): Promise<SandboxChanges> => {
        return this.getChanges(sandbox, gateway, sourcePath);
      },
    );
  }

  /** Stops the sandbox; its files and settings are kept. */
  async stop(sandbox: string, gateway: string): Promise<void> {
    const client = await this.sdkClientManager.getClient(gateway);
    try {
      await client.raw.stopSandbox({ name: sandbox, workspaceScope: OpenshellWorkspaceDefaults.WORKSPACE_SCOPE });
    } finally {
      this.apiSender.send('agent-workspace-update');
    }
  }

  async start(sandbox: string, gateway: string): Promise<void> {
    const client = await this.sdkClientManager.getClient(gateway);
    try {
      await client.raw.startSandbox({ name: sandbox, workspaceScope: OpenshellWorkspaceDefaults.WORKSPACE_SCOPE });
    } finally {
      this.apiSender.send('agent-workspace-update');
    }
  }

  async restart(sandbox: string, gateway: string): Promise<void> {
    await this.stop(sandbox, gateway);
    await this.start(sandbox, gateway);
  }

  /** Reads what changed in the project folder by running git inside the sandbox. */
  async getChanges(sandbox: string, gateway: string, sourcePath?: string): Promise<SandboxChanges> {
    const client = await this.sdkClientManager.getClient(gateway);
    const folder = sourcePath ? basename(sourcePath) : '';
    const result = await client.sandbox.exec(sandbox, ['sh', '-c', CHANGES_SCRIPT, 'sh', folder], {
      timeoutSecs: CHANGES_TIMEOUT_SECONDS,
      noLoginShell: true,
    });
    if (result.exitCode !== 0) {
      // not a git repository, or no git in the image: there is nothing to compare with
      return { git: false, files: [] };
    }
    return this.parseChanges(result.stdout.toString('utf-8'));
  }

  protected parseChanges(output: string): SandboxChanges {
    const [status = '', numstat = ''] = output.split(`${NUMSTAT_MARKER}\n`);
    const files = new Map<string, SandboxFileChange>();
    let branch: string | undefined;
    for (const line of status.split('\n').filter(l => l !== '')) {
      if (line.startsWith('## ')) {
        // "## main...origin/main [ahead 1]" or "## No commits yet on main"
        branch = line
          .slice(3)
          .replace(/^No commits yet on /, '')
          .split('...')[0]
          ?.split(' ')[0];
        continue;
      }
      // "XY path" or "XY old -> new"
      const path = line.slice(3).split(' -> ').pop() ?? '';
      if (path) files.set(path, { path, untracked: line.startsWith('??') ? true : undefined });
    }
    for (const line of numstat.split('\n').filter(l => l !== '')) {
      const [added = '', removed = '', ...rest] = line.split('\t');
      const path = rest.join('\t');
      const change = files.get(path) ?? { path };
      // binary files are reported as "-"
      change.added = added === '-' ? undefined : Number(added);
      change.removed = removed === '-' ? undefined : Number(removed);
      files.set(path, change);
    }
    return { git: true, branch, files: Array.from(files.values()) };
  }
}
