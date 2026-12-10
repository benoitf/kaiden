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

import type {
  ResolvedSandboxTemplate,
  SandboxTemplateContent,
  SandboxTemplateInfo,
  SandboxTemplateParameter,
  SandboxTemplateSection,
} from './sandbox-template-info.js';

/**
 * Turns a sandbox template into what a sandbox really gets: parents merged in, excluded lines
 * dropped, parameters applied.
 * Stateless and decorator-free so both main and the renderer can use it.
 */
export class SandboxTemplateResolver {
  /** Identifies a line of a template, to override or exclude it in a template that extends it. */
  key(section: SandboxTemplateSection, id: string | number): string {
    return `${section}:${id}`;
  }

  /** The answers used for the parameters: the given ones, else each parameter's default. */
  answers(parameters: SandboxTemplateParameter[], given: Record<string, string> = {}): Record<string, string> {
    return Object.fromEntries(
      parameters.flatMap(p => {
        const value = given[p.name] || p.default;
        return value ? [[p.name, value]] : [];
      }),
    );
  }

  /** Replaces `${name}` by its answer; unknown names are left as they are. */
  substitute(value: string, answers: Record<string, string>): string {
    return value.replace(/\$\{(\w+)\}/g, (match, name: string) => answers[name] ?? match);
  }

  /** The template and the ones it extends, nearest first. Stops on a missing parent or a cycle. */
  chain(template: SandboxTemplateInfo, all: readonly SandboxTemplateInfo[]): SandboxTemplateInfo[] {
    const chain = [template];
    let current = template;
    while (current.extends) {
      const parent = all.find(t => t.id === current.extends);
      if (!parent || chain.includes(parent)) break;
      chain.push(parent);
      current = parent;
    }
    return chain;
  }

  resolve(
    template: SandboxTemplateInfo,
    all: readonly SandboxTemplateInfo[],
    given?: Record<string, string>,
  ): ResolvedSandboxTemplate {
    const chain = this.chain(template, all);
    const last = chain[chain.length - 1];
    const origins: Record<string, string> = {};
    const lines = new Map<string, unknown>();
    // parents first so that a child line with the same key replaces the inherited one
    for (const t of chain.toReversed()) {
      for (const key of t.exclude ?? []) {
        lines.delete(key);
        delete origins[key];
      }
      for (const [key, value] of this.lines(t)) {
        lines.set(key, value);
        origins[key] = t.id;
      }
    }
    const pick = <T>(section: SandboxTemplateSection): T[] =>
      [...lines].flatMap(([key, value]) => (key.startsWith(`${section}:`) ? [value as T] : []));
    const inherited = <K extends keyof SandboxTemplateContent>(field: K): SandboxTemplateContent[K] | undefined =>
      chain.find(t => t[field] !== undefined)?.[field];

    const parameters = pick<SandboxTemplateParameter>('params');
    const answers = this.answers(parameters, given);
    const hosts = pick<string>('net').map(h => this.substitute(h, answers));
    return {
      ...template,
      agent: inherited('agent'),
      model: inherited('model'),
      image: inherited('image'),
      resources: inherited('resources'),
      network: { mode: template.network.mode, hosts: hosts.length > 0 ? hosts : undefined },
      mounts: pick('files'),
      secrets: pick('creds'),
      skills: pick('skills'),
      mcpServers: pick('mcp'),
      environment: pick<{ name: string; value: string }>('env').map(v => ({
        name: v.name,
        value: this.substitute(v.value, answers),
      })),
      ports: pick('ports'),
      addonImages: pick('addons'),
      parameters,
      parents: chain.slice(1),
      origins,
      missingParent: last?.extends && !chain.some(t => t.id === last.extends) ? last.extends : undefined,
    };
  }

  /** Every line of one template (without its parents), keyed. */
  lines(t: SandboxTemplateContent): [string, unknown][] {
    return [
      ...t.mounts.map((m): [string, unknown] => [this.key('files', m.host), m]),
      ...(t.network.hosts ?? []).map((h): [string, unknown] => [this.key('net', h), h]),
      ...t.secrets.map((s): [string, unknown] => [this.key('creds', s), s]),
      ...t.skills.map((s): [string, unknown] => [this.key('skills', s), s]),
      ...t.mcpServers.map((m): [string, unknown] => [this.key('mcp', m), m]),
      ...(t.environment ?? []).map((v): [string, unknown] => [this.key('env', v.name), v]),
      ...(t.ports ?? []).map((p): [string, unknown] => [this.key('ports', p), p]),
      ...(t.addonImages ?? []).map((a): [string, unknown] => [this.key('addons', a), a]),
      ...(t.parameters ?? []).map((p): [string, unknown] => [this.key('params', p.name), p]),
    ];
  }
}
