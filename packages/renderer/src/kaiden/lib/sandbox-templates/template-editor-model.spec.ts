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

import { expect, test } from 'vitest';

import type { SandboxTemplateContent, SandboxTemplateInfo } from '/@api/sandbox-template-info';
import { SandboxTemplateResolver } from '/@api/sandbox-template-resolver';

import {
  checkYaml,
  contentOf,
  emptyTemplate,
  filePath,
  inheritedLines,
  isValidHost,
  slug,
  toggleExclude,
  toYaml,
  validate,
} from './template-editor-model';

const resolver = new SandboxTemplateResolver();
const NODE: SandboxTemplateInfo = {
  ...emptyTemplate('Node.js'),
  id: 'builtin:node',
  scope: 'builtin',
  network: { mode: 'deny', hosts: ['registry.npmjs.org', 'github.com'] },
  secrets: ['github'],
  parameters: [{ name: 'env', label: 'Environment', kind: 'choice', choices: ['staging', 'sandbox'] }],
};

function problems(template: Partial<SandboxTemplateContent>, selfId?: string): string[] {
  return validate({ ...emptyTemplate('dev'), ...template }, { templates: [NODE], selfId, resolver }).map(
    p => `${p.severity}: ${p.text}`,
  );
}

test('a plain template has no problem', () => {
  expect(problems({ network: { mode: 'deny', hosts: ['github.com', '*.acme.dev', 'api.acme.dev:8443'] } })).toEqual([]);
});

test.each([
  [{ name: ' ' }, 'error: The template needs a name.'],
  [{ name: 'My Template' }, 'warning: Use lowercase letters, digits and dashes in the name: it is also the file name.'],
  [{ extends: 'user:gone' }, 'error: No template named "user:gone" to extend.'],
  [{ mounts: [{ host: ' ', target: '', ro: false }] }, 'error: Files: an entry has no path.'],
  [
    { network: { mode: 'deny' as const, hosts: ['https://x.dev/path'] } },
    'error: "https://x.dev/path" is not a host name. Use a name like api.example.com or *.example.com.',
  ],
  [{ secrets: ['github', 'github'] }, 'warning: Credentials: "github" is listed twice.'],
  [{ ports: [0] }, 'error: Port 0 is not valid.'],
  [{ environment: [{ name: '', value: 'x' }] }, 'error: Environment variables: an entry has no name.'],
  [
    { environment: [{ name: 'API_ENV', value: '${region}' }] },
    'error: API_ENV takes its value from the parameter "region", which does not exist.',
  ],
  [
    { parameters: [{ name: 'env', label: 'Env', kind: 'choice' as const, choices: ['a'], default: 'b' }] },
    'warning: Parameter "env": the default "b" is not one of the choices.',
  ],
  [{ parameters: [{ name: 'env', label: 'Env', kind: 'choice' as const }] }, 'error: Parameter "env" has no choices.'],
])('%j is reported', (template, problem) => {
  expect(problems(template)).toContain(problem);
});

test('an open network is a warning, and its hosts are said to be ignored', () => {
  expect(problems({ network: { mode: 'allow', hosts: ['github.com'] } })).toEqual([
    'warning: The network is fully open: the agent can reach any host.',
    'info: Network is open: the 1 allowed host is ignored.',
  ]);
});

test('a template cannot extend itself', () => {
  expect(problems({ extends: 'user:dev' }, 'user:dev')).toContain('error: A template cannot extend itself.');
});

test('a parameter of the extended template can be used', () => {
  expect(problems({ extends: 'builtin:node', network: { mode: 'deny', hosts: ['api.${env}.acme.dev'] } })).toEqual([]);
});

test.each([
  ['github.com', true],
  ['*.acme.dev', true],
  ['api.${env}.acme.dev', true],
  ['localhost:5432', true],
  ['http://github.com', false],
  ['github.com/path', false],
  ['', false],
])('host %s valid: %s', (host, valid) => {
  expect(isValidHost(host)).toBe(valid);
});

test('YAML is written in a stable order, without empty optional fields', () => {
  expect(toYaml({ ...emptyTemplate('dev'), description: '', image: 'node:22', exclude: [] })).toBe(
    'name: dev\nimage: node:22\nnetwork:\n  mode: deny\nmounts: []\nsecrets: []\nskills: []\nmcpServers: []\n',
  );
});

test.each([
  ['name: dev\nnetwork:\n  mode: deny\n', undefined],
  ['name: [unclosed', { line: 1 }],
  ['- a\n- b\n', { message: 'A template is a list of "key: value" lines.' }],
  ['name: dev\nsurprise: 1\n', { message: expect.stringContaining('Unknown key "surprise"') }],
])('checkYaml(%j)', (text, expected) => {
  const result = checkYaml(text);
  if (expected === undefined) expect(result).toBeUndefined();
  else expect(result).toMatchObject(expected);
});

test('contentOf keeps what is written in the file and drops the rest', () => {
  const resolved = { ...NODE, parents: [], origins: {} };

  expect(contentOf(resolved)).toEqual({
    name: 'Node.js',
    network: { mode: 'deny', hosts: ['registry.npmjs.org', 'github.com'] },
    mounts: [],
    secrets: ['github'],
    skills: [],
    mcpServers: [],
    parameters: NODE.parameters,
  });
});

test('inherited lines say where they come from and what the draft does to them', () => {
  const draft = {
    ...emptyTemplate('mine'),
    extends: 'builtin:node',
    exclude: ['creds:github'],
    network: { mode: 'deny' as const, hosts: ['github.com'] },
  };

  expect(inheritedLines(draft, [NODE], resolver)).toEqual([
    {
      key: 'net:registry.npmjs.org',
      section: 'net',
      label: 'registry.npmjs.org',
      from: 'Node.js',
      excluded: false,
      overridden: false,
    },
    { key: 'net:github.com', section: 'net', label: 'github.com', from: 'Node.js', excluded: false, overridden: true },
    { key: 'creds:github', section: 'creds', label: 'github', from: 'Node.js', excluded: true, overridden: false },
    { key: 'params:env', section: 'params', label: 'env', from: 'Node.js', excluded: false, overridden: false },
  ]);
  expect(inheritedLines(emptyTemplate('alone'), [NODE], resolver)).toEqual([]);
});

test('toggleExclude excludes then restores a line', () => {
  const excluded = toggleExclude(emptyTemplate('mine'), 'creds:github');

  expect(excluded.exclude).toEqual(['creds:github']);
  expect(toggleExclude(excluded, 'creds:github').exclude).toBeUndefined();
});

test.each([
  ['My Node setup', 'my-node-setup'],
  ['  dev ', 'dev'],
])('slug(%s) is %s', (name, expected) => {
  expect(slug(name)).toBe(expected);
});

test('the file path follows where the template is saved', () => {
  expect(filePath('dev', 'repo', '/home/me/api')).toBe('/home/me/api/.kaiden/templates/dev.yaml');
  expect(filePath('My setup', 'user')).toBe('your templates/My-setup.yaml');
});
