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
import { join } from 'node:path';

import { inject, injectable } from 'inversify';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

import { HostPresetRegistry } from '/@/plugin/agent-workspace/host-preset-registry.js';
import { IPCHandle } from '/@/plugin/api.js';
import { Directories } from '/@/plugin/directories.js';
import { resolveHomePath } from '/@/plugin/util/resolve-home-path.js';
import type { AgentWorkspaceMount, AgentWorkspaceResources } from '/@api/agent-workspace-info.js';
import { ApiSenderType } from '/@api/api-sender/api-sender-type.js';
import type {
  SandboxTemplateContent,
  SandboxTemplateInfo,
  SandboxTemplateModel,
  SandboxTemplateParameter,
  SandboxTemplateSaveOptions,
  SandboxTemplateScope,
  SandboxTemplateVariable,
} from '/@api/sandbox-template-info.js';

const TEMPLATE_EXTENSIONS = ['.yaml', '.yml', '.json'];

// registries each language starter needs to install dependencies
const LANGUAGE_STARTERS: { id: string; name: string; description: string; hosts: string[] }[] = [
  {
    id: 'node',
    name: 'Node.js',
    description: 'Node toolchain with the npm registry.',
    hosts: ['registry.npmjs.org', 'github.com'],
  },
  {
    id: 'python',
    name: 'Python',
    description: 'Python toolchain with PyPI.',
    hosts: ['pypi.org', 'files.pythonhosted.org', 'github.com'],
  },
  {
    id: 'go',
    name: 'Go',
    description: 'Go toolchain with the module proxy.',
    hosts: ['proxy.golang.org', 'sum.golang.org', 'github.com'],
  },
  {
    id: 'java',
    name: 'Java',
    description: 'JDK with Maven Central.',
    hosts: ['repo.maven.apache.org', 'repo1.maven.org', 'github.com'],
  },
  {
    id: 'rust',
    name: 'Rust',
    description: 'Rust toolchain with crates.io.',
    hosts: ['crates.io', 'static.crates.io', 'index.crates.io', 'github.com'],
  },
];

/**
 * Sandbox templates from three places: the project folder (`.kaiden/templates`, shared through git),
 * the user's templates directory, and built-in starters.
 */
@injectable()
export class SandboxTemplateManager {
  constructor(
    @inject(ApiSenderType) private readonly apiSender: ApiSenderType,
    @inject(IPCHandle) private readonly ipcHandle: IPCHandle,
    @inject(Directories) private readonly directories: Directories,
    @inject(HostPresetRegistry) private readonly hostPresetRegistry: HostPresetRegistry,
  ) {}

  init(): void {
    this.ipcHandle(
      'sandbox-template-manager:list',
      async (_listener: unknown, folder?: string): Promise<SandboxTemplateInfo[]> => {
        return this.list(folder);
      },
    );

    this.ipcHandle(
      'sandbox-template-manager:save',
      async (_listener: unknown, options: SandboxTemplateSaveOptions): Promise<SandboxTemplateInfo> => {
        return this.save(options);
      },
    );

    this.ipcHandle(
      'sandbox-template-manager:parse',
      async (_listener: unknown, text: string): Promise<SandboxTemplateContent> => {
        return this.parse(text);
      },
    );

    this.ipcHandle(
      'sandbox-template-manager:remove',
      async (_listener: unknown, id: string, folder?: string): Promise<void> => {
        return this.remove(id, folder);
      },
    );
  }

  async list(folder?: string): Promise<SandboxTemplateInfo[]> {
    const repo = folder ? await this.readDirectory(this.getRepositoryDirectory(folder), 'repo') : [];
    const user = await this.readDirectory(this.directories.getSandboxTemplatesDirectory(), 'user');
    return [...repo, ...user, ...this.getBuiltins()];
  }

  /**
   * Reads a template written as YAML (or JSON), keeping only the fields a template can have.
   * @throws when the text is not valid YAML or does not describe a template
   */
  parse(text: string): SandboxTemplateContent {
    return this.parseContent(parseYaml(text), '');
  }

  async save(options: SandboxTemplateSaveOptions): Promise<SandboxTemplateInfo> {
    const template = this.parseContent(options.template, '');
    const fileName = this.getSafeFileName(template.name);
    const dir = this.getWritableDirectory(options.scope, options.folder);
    await mkdir(dir, { recursive: true });
    // a template saved again replaces its file, whatever format it was written in
    await this.removeFiles(dir, fileName);
    await writeFile(join(dir, `${fileName}.yaml`), stringifyYaml(template), 'utf-8');
    this.apiSender.send('sandbox-template-update');
    return { ...template, id: `${options.scope}:${fileName}`, scope: options.scope };
  }

  async remove(id: string, folder?: string): Promise<void> {
    const separator = id.indexOf(':');
    const scope = id.slice(0, separator);
    if (scope !== 'repo' && scope !== 'user') {
      throw new Error(`Sandbox template "${id}" cannot be removed`);
    }
    const fileName = this.getSafeFileName(id.slice(separator + 1));
    const removed = await this.removeFiles(this.getWritableDirectory(scope, folder), fileName);
    if (!removed) {
      throw new Error(`Sandbox template "${id}" not found`);
    }
    this.apiSender.send('sandbox-template-update');
  }

  private async removeFiles(dir: string, fileName: string): Promise<boolean> {
    const files = (await this.listFiles(dir)).filter(f => this.stripExtension(f) === fileName);
    await Promise.all(files.map(f => rm(join(dir, f))));
    return files.length > 0;
  }

  private stripExtension(file: string): string {
    const extension = TEMPLATE_EXTENSIONS.find(e => file.endsWith(e)) ?? '';
    return file.slice(0, file.length - extension.length);
  }

  private async listFiles(dir: string): Promise<string[]> {
    try {
      // by name, and for a same name the preferred format first
      const priority = (f: string): number => TEMPLATE_EXTENSIONS.findIndex(e => f.endsWith(e));
      return (await readdir(dir))
        .filter(f => priority(f) >= 0)
        .toSorted((a, b) => this.stripExtension(a).localeCompare(this.stripExtension(b)) || priority(a) - priority(b));
    } catch (err: unknown) {
      // no templates directory yet is the normal case
      if (!(err instanceof Error && 'code' in err && err.code === 'ENOENT')) {
        console.warn(`Could not read sandbox templates from ${dir}`, err);
      }
      return [];
    }
  }

  protected getBuiltins(): SandboxTemplateInfo[] {
    const empty = { mounts: [], secrets: [], skills: [], mcpServers: [] };
    const presets = this.hostPresetRegistry.getHostPresets().map(
      (preset): SandboxTemplateInfo => ({
        ...empty,
        id: `builtin:preset-${preset.id}`,
        scope: 'builtin',
        name: preset.name,
        description: preset.description,
        network: { mode: 'deny', hosts: preset.hosts.map(h => h.hostname) },
      }),
    );
    return [
      {
        ...empty,
        id: 'builtin:locked-down',
        scope: 'builtin',
        name: 'Locked down',
        description: 'Work on the project folder with the network closed.',
        network: { mode: 'deny' },
      },
      {
        ...empty,
        id: 'builtin:registries',
        scope: 'builtin',
        name: 'Developer registries',
        description: 'Project folder plus the npm and PyPI registries.',
        network: { mode: 'deny', hosts: ['registry.npmjs.org', 'pypi.python.org'] },
      },
      ...LANGUAGE_STARTERS.map(
        (starter): SandboxTemplateInfo => ({
          ...empty,
          id: `builtin:${starter.id}`,
          scope: 'builtin',
          name: starter.name,
          description: starter.description,
          network: { mode: 'deny', hosts: starter.hosts },
        }),
      ),
      ...presets,
    ];
  }

  private getRepositoryDirectory(folder: string): string {
    return join(resolveHomePath(folder), '.kaiden', 'templates');
  }

  private getWritableDirectory(scope: Exclude<SandboxTemplateScope, 'builtin'>, folder?: string): string {
    if (scope === 'user') {
      return this.directories.getSandboxTemplatesDirectory();
    }
    if (!folder) {
      throw new Error('A project folder is required for a repository template');
    }
    return this.getRepositoryDirectory(folder);
  }

  // keeps the name usable as a file name and prevents escaping the templates directory
  private getSafeFileName(name: string): string {
    const safe = name
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^[.-]+/, '');
    if (!safe) {
      throw new Error(`"${name}" is not a valid sandbox template name`);
    }
    return safe;
  }

  private async readDirectory(dir: string, scope: SandboxTemplateScope): Promise<SandboxTemplateInfo[]> {
    const templates: SandboxTemplateInfo[] = [];
    for (const file of await this.listFiles(dir)) {
      const fileName = this.stripExtension(file);
      if (templates.some(t => t.id === `${scope}:${fileName}`)) continue;
      try {
        // YAML is a superset of JSON, so one parser reads both formats
        const raw: unknown = parseYaml(await readFile(join(dir, file), 'utf-8'));
        templates.push({ ...this.parseContent(raw, fileName), id: `${scope}:${fileName}`, scope });
      } catch (err: unknown) {
        // template files come from a git repository or are hand-written: skip the broken ones
        console.warn(`Ignoring invalid sandbox template ${join(dir, file)}`, err);
      }
    }
    return templates;
  }

  /** Builds a template from untrusted JSON, keeping only the known fields. */
  private parseContent(raw: unknown, fallbackName: string): SandboxTemplateContent {
    if (typeof raw !== 'object' || !raw) {
      throw new Error('a template must be a JSON object');
    }
    const name = 'name' in raw && typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : fallbackName;
    if (!name) {
      throw new Error('a template needs a name');
    }
    const network = 'network' in raw && typeof raw.network === 'object' && raw.network ? raw.network : {};
    const hosts = this.parseStrings(network, 'hosts');
    return {
      name,
      description: this.parseString(raw, 'description'),
      extends: this.parseString(raw, 'extends'),
      exclude: this.optional(this.parseStrings(raw, 'exclude')),
      agent: this.parseString(raw, 'agent'),
      model: this.parseModel(raw),
      image: this.parseString(raw, 'image'),
      resources: this.parseResources(raw),
      network: {
        mode: 'mode' in network && network.mode === 'allow' ? 'allow' : 'deny',
        hosts: hosts.length > 0 ? hosts : undefined,
      },
      mounts: 'mounts' in raw && Array.isArray(raw.mounts) ? raw.mounts.map(m => this.parseMount(m)) : [],
      secrets: this.parseStrings(raw, 'secrets'),
      skills: this.parseStrings(raw, 'skills'),
      mcpServers: this.parseStrings(raw, 'mcpServers'),
      environment: this.optional(this.parseObjects(raw, 'environment').flatMap(v => this.parseVariable(v))),
      ports: this.optional(
        this.parseList(raw, 'ports').filter((p): p is number => typeof p === 'number' && Number.isInteger(p) && p > 0),
      ),
      addonImages: this.optional(this.parseStrings(raw, 'addonImages')),
      parameters: this.optional(this.parseObjects(raw, 'parameters').flatMap(p => this.parseParameter(p))),
    };
  }

  private optional<T>(list: T[]): T[] | undefined {
    return list.length > 0 ? list : undefined;
  }

  private parseList(raw: object, key: string): unknown[] {
    const value: unknown = Object.entries(raw).find(([k]) => k === key)?.[1];
    return Array.isArray(value) ? value : [];
  }

  private parseObjects(raw: object, key: string): object[] {
    return this.parseList(raw, key).filter((v): v is object => typeof v === 'object' && !!v);
  }

  private parseModel(raw: object): SandboxTemplateModel | undefined {
    const model = 'model' in raw && typeof raw.model === 'object' && raw.model ? raw.model : {};
    const providerId = this.parseString(model, 'providerId');
    const label = this.parseString(model, 'label');
    return providerId && label ? { providerId, label } : undefined;
  }

  private parseResources(raw: object): AgentWorkspaceResources | undefined {
    const resources = 'resources' in raw && typeof raw.resources === 'object' && raw.resources ? raw.resources : {};
    const cpu =
      'cpu' in resources && typeof resources.cpu === 'number' && resources.cpu > 0 ? resources.cpu : undefined;
    const memoryGiB =
      'memoryGiB' in resources && typeof resources.memoryGiB === 'number' && resources.memoryGiB > 0
        ? resources.memoryGiB
        : undefined;
    return cpu || memoryGiB ? { cpu, memoryGiB } : undefined;
  }

  private parseVariable(raw: object): SandboxTemplateVariable[] {
    const name = this.parseString(raw, 'name');
    const value = 'value' in raw && typeof raw.value === 'string' ? raw.value : undefined;
    return name && value !== undefined ? [{ name, value }] : [];
  }

  private parseParameter(raw: object): SandboxTemplateParameter[] {
    const name = this.parseString(raw, 'name');
    if (!name) return [];
    const choices = this.parseStrings(raw, 'choices');
    return [
      {
        name,
        label: this.parseString(raw, 'label') ?? name,
        kind: 'kind' in raw && raw.kind === 'text' ? 'text' : 'choice',
        choices: choices.length > 0 ? choices : undefined,
        default: this.parseString(raw, 'default'),
      },
    ];
  }

  private parseMount(raw: unknown): AgentWorkspaceMount {
    if (typeof raw !== 'object' || !raw || !('host' in raw) || typeof raw.host !== 'string' || !raw.host) {
      throw new Error('a mount needs a host path');
    }
    const target = 'target' in raw && typeof raw.target === 'string' ? raw.target : '';
    return { host: raw.host, target, ro: 'ro' in raw && raw.ro === true };
  }

  private parseString(raw: object, key: string): string | undefined {
    const value = Object.entries(raw).find(([k]) => k === key)?.[1];
    return typeof value === 'string' && value ? value : undefined;
  }

  private parseStrings(raw: object, key: string): string[] {
    const value: unknown = Object.entries(raw).find(([k]) => k === key)?.[1];
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v !== '') : [];
  }
}
