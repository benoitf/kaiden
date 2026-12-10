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

// effective boundary = template ⊕ my defaults ⊕ changes made for this sandbox

import type {
  AgentWorkspaceCreateOptions,
  AgentWorkspaceMount,
  AgentWorkspaceResources,
  NetworkConfiguration,
} from '/@api/agent-workspace-info';
import type { MCPRemoteServerInfo } from '/@api/mcp/mcp-server-info';
import type { SandboxTemplateContent, SandboxTemplateInfo } from '/@api/sandbox-template-info';

/** Who decided an item: a template scope, or the changes made for this sandbox. */
export type Scope = SandboxTemplateInfo['scope'] | 'sandbox';
export type Layer = 'template' | 'me' | 'sandbox';
export type Section = 'files' | 'net' | 'creds' | 'equip';

export const ANY_HOST = '*';
const PROJECT_KEY = 'files:$project';

export interface BoundaryRow {
  key: string;
  layer: Layer;
  src: Scope;
  label: string;
  /** Identifier used when creating the sandbox: host, secret name, skill name, MCP server id. */
  id?: string;
  note?: string;
  /** Equipment kind: Agent, Model, Image, Skill, MCP. */
  kind?: string;
  mode?: 'rw' | 'ro';
  /** Hosts a credential is injected for. */
  where?: string;
  mount?: AgentWorkspaceMount;
  removed?: boolean;
  /** Part of every sandbox started from here; cannot be removed. */
  locked?: boolean;
  /** Why the item cannot be applied on this machine. */
  missing?: string;
}

export interface BoundaryTweaks {
  removed: string[];
  readOnly: string[];
  mounts: AgentWorkspaceMount[];
  hosts: string[];
  secrets: string[];
  skills: string[];
}

export interface BoundaryDefaults {
  mounts: AgentWorkspaceMount[];
  secrets: string[];
  skills: string[];
  mcpServers: string[];
}

export interface BoundaryEquipment {
  label: string;
  layer: Layer;
}

export interface BoundaryInput {
  folder: string;
  template: SandboxTemplateInfo;
  useMe: boolean;
  me: BoundaryDefaults;
  tweaks: BoundaryTweaks;
  agent?: BoundaryEquipment;
  model?: BoundaryEquipment;
  image?: BoundaryEquipment;
  size?: BoundaryEquipment;
  /** What exists on this machine, to flag template items that cannot be applied. */
  known: {
    /** secret name → hosts it is injected for */
    secrets: Record<string, string[]>;
    skills: string[];
    /** MCP server id → display name */
    mcpServers: Record<string, string>;
  };
}

export interface Boundary {
  template: SandboxTemplateInfo;
  files: BoundaryRow[];
  net: BoundaryRow[];
  creds: BoundaryRow[];
  equip: BoundaryRow[];
  count: { read: number; write: number; hosts: number; creds: number };
}

export interface CreateContext {
  folder: string;
  gateway: string;
  agent: string;
  model: string;
  name: string;
  image?: string;
  /** skill name → folder path */
  skillPaths: Record<string, string>;
  mcpServers: readonly MCPRemoteServerInfo[];
  /** Project the sandbox belongs to. */
  project?: string;
  resources?: AgentWorkspaceResources;
}

export function emptyTweaks(): BoundaryTweaks {
  return { removed: [], readOnly: [], mounts: [], hosts: [], secrets: [], skills: [] };
}

export function toggleKey(list: string[], key: string): string[] {
  return list.includes(key) ? list.filter(k => k !== key) : [...list, key];
}

export function folderName(folder: string): string {
  return (
    folder
      .split(/[\\/]/)
      .filter(part => part !== '')
      .pop() ?? ''
  );
}

/** The `host` / `host:port` entries that allow what a running sandbox reports for a host. */
export function hostDestinations(host: string, ports: number[]): string[] {
  const web = ports.includes(443) && ports.includes(80);
  const others = ports.filter(p => !web || (p !== 443 && p !== 80)).map(p => `${host}:${p}`);
  return web ? [host, ...others] : others;
}

export function isLive(row: BoundaryRow): boolean {
  return !row.removed && !row.missing;
}

export function resolve(input: BoundaryInput): Boundary {
  const { template, tweaks, known } = input;
  const me: BoundaryDefaults = input.useMe ? input.me : { mounts: [], secrets: [], skills: [], mcpServers: [] };
  const out: Boundary = {
    template,
    files: [],
    net: [],
    creds: [],
    equip: [],
    count: { read: 0, write: 0, hosts: 0, creds: 0 },
  };
  const srcOf: Record<Layer, Scope> = { template: template.scope, me: 'user', sandbox: 'sandbox' };
  const push = (section: Section, layer: Layer, id: string, row: Omit<BoundaryRow, 'key' | 'layer' | 'src'>): void => {
    const key = `${section}:${row.kind ?? ''}${id}`;
    if (out[section].some(x => x.key === key)) return;
    out[section].push({
      ...row,
      key,
      layer,
      src: srcOf[layer],
      removed: !row.locked && tweaks.removed.includes(key) ? true : undefined,
    });
  };

  const mount = (layer: Layer, m: AgentWorkspaceMount): void => {
    const key = `files:${m.host}`;
    const ro = m.ro || tweaks.readOnly.includes(key);
    push('files', layer, m.host, {
      label: m.host,
      note: m.target ? `at ${m.target}` : undefined,
      mode: ro ? 'ro' : 'rw',
      mount: { ...m, ro },
    });
  };
  if (input.folder) {
    out.files.push({
      key: PROJECT_KEY,
      layer: 'template',
      src: template.scope,
      label: `${folderName(input.folder)}/`,
      note: 'Project folder',
      mode: 'rw',
      locked: true,
    });
  }
  template.mounts.forEach(m => mount('template', m));
  me.mounts.forEach(m => mount('me', m));
  tweaks.mounts.forEach(m => mount('sandbox', m));

  if (template.network.mode === 'allow') {
    push('net', 'template', ANY_HOST, { id: ANY_HOST, label: 'any host', note: 'The network is open' });
  }
  (template.network.hosts ?? []).forEach(h => push('net', 'template', h, { id: h, label: h }));
  tweaks.hosts.forEach(h => push('net', 'sandbox', h, { id: h, label: h }));

  const secret = (layer: Layer, name: string): void =>
    push('creds', layer, name, {
      id: name,
      label: name,
      where: known.secrets[name]?.join(', ') || undefined,
      missing: name in known.secrets ? undefined : 'Not in the Secret Vault of this gateway',
    });
  template.secrets.forEach(s => secret('template', s));
  me.secrets.forEach(s => secret('me', s));
  tweaks.secrets.forEach(s => secret('sandbox', s));

  const equipment = (kind: string, e?: BoundaryEquipment): void => {
    if (e) push('equip', e.layer, e.label, { kind, label: e.label, locked: true });
  };
  equipment('Agent', input.agent);
  equipment('Model', input.model);
  equipment('Image', input.image);
  equipment('Size', input.size);
  const skill = (layer: Layer, name: string): void =>
    push('equip', layer, name, {
      kind: 'Skill',
      id: name,
      label: name,
      missing: known.skills.includes(name) ? undefined : 'Skill not installed',
    });
  const mcp = (layer: Layer, id: string): void =>
    push('equip', layer, id, {
      kind: 'MCP',
      id,
      label: known.mcpServers[id] ?? id,
      missing: id in known.mcpServers ? undefined : 'MCP server not configured',
    });
  template.skills.forEach(s => skill('template', s));
  template.mcpServers.forEach(m => mcp('template', m));
  me.skills.forEach(s => skill('me', s));
  me.mcpServers.forEach(m => mcp('me', m));
  tweaks.skills.forEach(s => skill('sandbox', s));

  const files = out.files.filter(isLive);
  out.count = {
    read: files.length,
    write: files.filter(f => f.mode === 'rw').length,
    hosts: out.net.filter(isLive).length,
    creds: out.creds.filter(isLive).length,
  };
  return out;
}

export function sentence(b: Boundary): string {
  const c = b.count;
  const s = (n: number): string => (n === 1 ? '' : 's');
  const reach = b.net.some(n => n.id === ANY_HOST && isLive(n))
    ? 'reach any host'
    : `reach ${c.hosts} host${s(c.hosts)}`;
  return `Can change ${c.write} folder${s(c.write)}, read ${c.read - c.write} more, ${reach}, use ${c.creds} credential${s(c.creds)}.`;
}

function network(b: Boundary): NetworkConfiguration {
  const hosts = b.net.filter(isLive).flatMap(n => (n.id ? [n.id] : []));
  if (hosts.includes(ANY_HOST)) return { mode: 'allow' };
  return { mode: 'deny', hosts: hosts.length > 0 ? hosts : undefined };
}

function ids(rows: BoundaryRow[], kind?: string): string[] {
  return rows.filter(r => isLive(r) && r.kind === kind).flatMap(r => (r.id ? [r.id] : []));
}

function mounts(b: Boundary): AgentWorkspaceMount[] {
  return b.files.filter(isLive).flatMap(f => (f.mount ? [f.mount] : []));
}

function orUndefined<T>(list: T[]): T[] | undefined {
  return list.length > 0 ? list : undefined;
}

/** What the wizard sends for the same choices, built from the effective boundary. */
export function toCreateOptions(b: Boundary, ctx: CreateContext): AgentWorkspaceCreateOptions {
  const selectedMcp = ctx.mcpServers.filter(m => ids(b.equip, 'MCP').includes(m.id));
  const servers = selectedMcp
    .filter(m => m.setupType === 'remote' || (!m.setupType && m.url))
    .map(m => ({ name: m.name, url: m.url }));
  const commands = selectedMcp.flatMap(m =>
    m.setupType === 'package' && m.commandSpec
      ? [{ name: m.name, command: m.commandSpec.command, args: m.commandSpec.args, env: m.commandSpec.env }]
      : [],
  );
  const mcp = { ...(servers.length > 0 ? { servers } : {}), ...(commands.length > 0 ? { commands } : {}) };
  return {
    sourcePath: ctx.folder || undefined,
    agent: ctx.agent,
    image: ctx.image,
    model: ctx.model,
    gateway: ctx.gateway,
    name: ctx.name,
    description: b.template.description,
    skills: orUndefined(ids(b.equip, 'Skill').flatMap(name => (ctx.skillPaths[name] ? [ctx.skillPaths[name]] : []))),
    network: network(b),
    secrets: orUndefined(ids(b.creds)),
    mounts: orUndefined(mounts(b)),
    mcp: servers.length > 0 || commands.length > 0 ? mcp : undefined,
    ...extras(b, ctx),
  };
}

/** Options only set when the template or the context asks for them, so plain starts stay unchanged. */
function extras(b: Boundary, ctx: CreateContext): Partial<AgentWorkspaceCreateOptions> {
  const t = b.template;
  const environment = (t.environment ?? []).map(v => ({ name: v.name, value: v.value }));
  const hasConfiguration = environment.length > 0 || (t.ports?.length ?? 0) > 0;
  return {
    ...(ctx.project ? { project: ctx.project } : {}),
    ...(t.id ? { template: t.id } : {}),
    ...(ctx.resources ? { resources: ctx.resources } : {}),
    ...(t.addonImages?.length ? { addonImages: t.addonImages } : {}),
    ...(hasConfiguration
      ? {
          workspaceConfiguration: {
            ...(environment.length > 0 ? { environment } : {}),
            ...(t.ports?.length ? { ports: t.ports } : {}),
          },
        }
      : {}),
  };
}

/** The effective boundary as a reusable template. */
export function toTemplateContent(
  b: Boundary,
  options: { name: string; agent?: string; image?: string },
): SandboxTemplateContent {
  return {
    name: options.name,
    description: b.template.description,
    agent: options.agent,
    image: options.image,
    network: network(b),
    mounts: mounts(b),
    secrets: ids(b.creds),
    skills: ids(b.equip, 'Skill'),
    mcpServers: ids(b.equip, 'MCP'),
  };
}
