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

import { parseDocument, stringify } from 'yaml';

import type {
  SandboxTemplateContent,
  SandboxTemplateInfo,
  SandboxTemplateSaveOptions,
  SandboxTemplateSection,
} from '/@api/sandbox-template-info';
import type { SandboxTemplateResolver } from '/@api/sandbox-template-resolver';

export type EditorSection = 'basics' | 'files' | 'net' | 'creds' | 'tools' | 'env' | 'agent' | 'params';

export interface TemplateProblem {
  severity: 'error' | 'warning' | 'info';
  text: string;
  section: EditorSection;
}

/** A line the template gets from a template it extends. */
export interface InheritedLine {
  key: string;
  section: SandboxTemplateSection;
  label: string;
  /** Name of the template that provides it. */
  from: string;
  /** Left out by this template. */
  excluded: boolean;
  /** Replaced by a line of this template with the same key. */
  overridden: boolean;
}

// the fields a template file can have, in the order they are written
const KNOWN_KEYS: (keyof SandboxTemplateContent)[] = [
  'name',
  'description',
  'extends',
  'exclude',
  'agent',
  'model',
  'image',
  'resources',
  'network',
  'mounts',
  'secrets',
  'skills',
  'mcpServers',
  'environment',
  'ports',
  'addonImages',
  'parameters',
];

const HOST = /^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d{1,5})?$/i;
const FILE_NAME = /^[a-z0-9][a-z0-9-]*$/;
const PLACEHOLDER = /\$\{(\w+)\}/g;

export function emptyTemplate(name = ''): SandboxTemplateContent {
  return { name, network: { mode: 'deny' }, mounts: [], secrets: [], skills: [], mcpServers: [] };
}

/** The editable content of a template: what is written in its file. */
export function contentOf(template: SandboxTemplateInfo): SandboxTemplateContent {
  const content = emptyTemplate(template.name);
  for (const key of KNOWN_KEYS) {
    if (template[key] !== undefined) Object.assign(content, { [key]: structuredClone(template[key]) });
  }
  return content;
}

export function slug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Where the template is saved, as shown to the user. */
export function filePath(name: string, scope: SandboxTemplateSaveOptions['scope'], folder?: string): string {
  const file = `${name.trim().replace(/[^a-zA-Z0-9._-]+/g, '-') || '<name>'}.yaml`;
  return scope === 'repo' ? `${folder ?? '<project>'}/.kaiden/templates/${file}` : `your templates/${file}`;
}

export function isValidHost(host: string): boolean {
  return HOST.test(host.replace(PLACEHOLDER, 'x'));
}

/** The file content: fields in a stable order, empty ones left out. */
export function toYaml(template: SandboxTemplateContent): string {
  const out: Record<string, unknown> = {};
  for (const key of KNOWN_KEYS) {
    const value = template[key];
    const empty = value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
    // the four lists every template has are always written, so the file shows what is empty
    const always = key === 'mounts' || key === 'secrets' || key === 'skills' || key === 'mcpServers';
    if (!empty || always) out[key] = value;
  }
  return stringify(out);
}

/** A syntax problem in YAML text, or a key a template cannot have. */
export function checkYaml(text: string): { line?: number; message: string } | undefined {
  const doc = parseDocument(text);
  const error = doc.errors[0];
  if (error) return { line: error.linePos?.[0].line, message: error.message.split('\n')[0] ?? error.message };
  const value: unknown = doc.toJS();
  if (typeof value !== 'object' || !value || Array.isArray(value)) {
    return { message: 'A template is a list of "key: value" lines.' };
  }
  const known: string[] = KNOWN_KEYS;
  const unknown = Object.keys(value).find(key => !known.includes(key));
  return unknown ? { message: `Unknown key "${unknown}". Known keys: ${KNOWN_KEYS.join(', ')}.` } : undefined;
}

function duplicates(values: string[]): string[] {
  return [...new Set(values.filter((v, i) => values.indexOf(v) !== i))];
}

export function validate(
  template: SandboxTemplateContent,
  context: { templates: readonly SandboxTemplateInfo[]; selfId?: string; resolver: SandboxTemplateResolver },
): TemplateProblem[] {
  const problems: TemplateProblem[] = [];
  const add = (severity: TemplateProblem['severity'], section: EditorSection, text: string): void => {
    problems.push({ severity, section, text });
  };
  const name = template.name.trim();
  if (!name) add('error', 'basics', 'The template needs a name.');
  else if (!FILE_NAME.test(name)) {
    add('warning', 'basics', 'Use lowercase letters, digits and dashes in the name: it is also the file name.');
  }
  if (template.extends) {
    if (template.extends === context.selfId) add('error', 'basics', 'A template cannot extend itself.');
    else if (!context.templates.some(t => t.id === template.extends)) {
      add('error', 'basics', `No template named "${template.extends}" to extend.`);
    }
  }

  if (template.mounts.some(m => !m.host.trim())) add('error', 'files', 'Files: an entry has no path.');
  const hosts = template.network.hosts ?? [];
  for (const host of hosts.filter(h => !isValidHost(h))) {
    add('error', 'net', `"${host}" is not a host name. Use a name like api.example.com or *.example.com.`);
  }
  if (template.network.mode === 'allow') {
    add('warning', 'net', 'The network is fully open: the agent can reach any host.');
    if (hosts.length > 0) {
      add(
        'info',
        'net',
        `Network is open: the ${hosts.length} allowed host${hosts.length === 1 ? ' is' : 's are'} ignored.`,
      );
    }
  }
  const lists: [EditorSection, string, string[]][] = [
    ['files', 'Files', template.mounts.map(m => m.host)],
    ['net', 'Network', hosts],
    ['creds', 'Credentials', template.secrets],
    ['tools', 'Tools', [...template.skills, ...template.mcpServers]],
    ['env', 'Environment variables', (template.environment ?? []).map(v => v.name)],
    ['params', 'Parameters', (template.parameters ?? []).map(p => p.name)],
  ];
  for (const [section, title, values] of lists) {
    for (const value of duplicates(values)) add('warning', section, `${title}: "${value}" is listed twice.`);
  }

  for (const port of template.ports ?? []) {
    if (!Number.isInteger(port) || port < 1 || port > 65535) add('error', 'env', `Port ${port} is not valid.`);
  }
  if ((template.environment ?? []).some(v => !v.name.trim())) {
    add('error', 'env', 'Environment variables: an entry has no name.');
  }

  // parameters can come from the templates it extends
  const self: SandboxTemplateInfo = { ...template, id: context.selfId ?? '', scope: 'user' };
  const parameters = context.resolver.resolve(self, context.templates).parameters ?? [];
  const uses: [EditorSection, string, string][] = [
    ...hosts.map((h): [EditorSection, string, string] => ['net', h, h]),
    ...(template.environment ?? []).map((v): [EditorSection, string, string] => ['env', v.name, v.value]),
  ];
  for (const [section, label, value] of uses) {
    for (const match of value.matchAll(PLACEHOLDER)) {
      if (!parameters.some(p => p.name === match[1])) {
        add('error', section, `${label} takes its value from the parameter "${match[1]}", which does not exist.`);
      }
    }
  }
  for (const p of template.parameters ?? []) {
    if (p.kind === 'choice' && (p.choices?.length ?? 0) === 0) {
      add('error', 'params', `Parameter "${p.name}" has no choices.`);
    } else if (p.kind === 'choice' && p.default && !p.choices?.includes(p.default)) {
      add('warning', 'params', `Parameter "${p.name}": the default "${p.default}" is not one of the choices.`);
    }
  }
  return problems;
}

function labelOf(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (typeof value === 'object' && value) {
    if ('host' in value && typeof value.host === 'string') return value.host;
    if ('name' in value && typeof value.name === 'string') return value.name;
  }
  return '';
}

/** The lines the draft gets from the templates it extends, with what it does to each. */
export function inheritedLines(
  template: SandboxTemplateContent,
  templates: readonly SandboxTemplateInfo[],
  resolver: SandboxTemplateResolver,
): InheritedLine[] {
  const parent = templates.find(t => t.id === template.extends);
  if (!parent) return [];
  const resolvedParent = resolver.resolve(parent, templates);
  const own = new Set(resolver.lines(template).map(([key]) => key));
  return resolver.lines(resolvedParent).map(([key, value]) => {
    const section = key.slice(0, key.indexOf(':')) as SandboxTemplateSection;
    const origin = templates.find(t => t.id === resolvedParent.origins[key]);
    return {
      key,
      section,
      // the parent is resolved without answers, so hosts keep their ${parameter} form
      label: labelOf(value),
      from: origin?.name ?? parent.name,
      excluded: template.exclude?.includes(key) ?? false,
      overridden: own.has(key),
    };
  });
}

export function toggleExclude(template: SandboxTemplateContent, key: string): SandboxTemplateContent {
  const exclude = template.exclude ?? [];
  const next = exclude.includes(key) ? exclude.filter(k => k !== key) : [...exclude, key];
  return { ...template, exclude: next.length > 0 ? next : undefined };
}
