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

import type { SandboxTemplateInfo } from './sandbox-template-info.js';
import { SandboxTemplateResolver } from './sandbox-template-resolver.js';

const resolver = new SandboxTemplateResolver();

function template(id: string, content: Partial<SandboxTemplateInfo> = {}): SandboxTemplateInfo {
  return {
    id,
    scope: 'user',
    name: id,
    network: { mode: 'deny' },
    mounts: [],
    secrets: [],
    skills: [],
    mcpServers: [],
    ...content,
  };
}

const NODE = template('builtin:node', {
  scope: 'builtin',
  image: 'node:22',
  network: { mode: 'deny', hosts: ['registry.npmjs.org', 'github.com'] },
  mounts: [{ host: '~/.gitconfig', target: '', ro: true }],
  secrets: ['github'],
  skills: ['commit-style'],
});

test('a template without parent resolves to itself', () => {
  const resolved = resolver.resolve(NODE, [NODE]);

  expect(resolved.network.hosts).toEqual(['registry.npmjs.org', 'github.com']);
  expect(resolved.parents).toEqual([]);
  expect(resolved.origins['net:github.com']).toBe('builtin:node');
  expect(resolved.missingParent).toBeUndefined();
});

test('an extending template includes the lines of its parent and says where each comes from', () => {
  const mine = template('user:mine', {
    extends: 'builtin:node',
    network: { mode: 'deny', hosts: ['api.stripe.com'] },
    secrets: ['stripe'],
  });

  const resolved = resolver.resolve(mine, [NODE, mine]);

  expect(resolved.network.hosts).toEqual(['registry.npmjs.org', 'github.com', 'api.stripe.com']);
  expect(resolved.secrets).toEqual(['github', 'stripe']);
  expect(resolved.image).toBe('node:22');
  expect(resolved.parents.map(p => p.id)).toEqual(['builtin:node']);
  expect(resolved.origins).toMatchObject({
    'net:github.com': 'builtin:node',
    'net:api.stripe.com': 'user:mine',
    'creds:stripe': 'user:mine',
  });
});

test('a line with the same key overrides the inherited one, and own values win', () => {
  const mine = template('user:mine', {
    extends: 'builtin:node',
    image: 'node:20',
    mounts: [{ host: '~/.gitconfig', target: 'git', ro: false }],
  });

  const resolved = resolver.resolve(mine, [NODE, mine]);

  expect(resolved.image).toBe('node:20');
  expect(resolved.mounts).toEqual([{ host: '~/.gitconfig', target: 'git', ro: false }]);
  expect(resolved.origins['files:~/.gitconfig']).toBe('user:mine');
});

test('excluded inherited lines are dropped', () => {
  const mine = template('user:mine', { extends: 'builtin:node', exclude: ['skills:commit-style', 'net:github.com'] });

  const resolved = resolver.resolve(mine, [NODE, mine]);

  expect(resolved.skills).toEqual([]);
  expect(resolved.network.hosts).toEqual(['registry.npmjs.org']);
  expect(resolved.origins['skills:commit-style']).toBeUndefined();
});

test('inheritance goes through several levels', () => {
  const base = template('user:base', { extends: 'builtin:node', secrets: ['jira'] });
  const top = template('repo:dev', { scope: 'repo', extends: 'user:base', skills: ['review'] });

  const resolved = resolver.resolve(top, [NODE, base, top]);

  expect(resolved.parents.map(p => p.id)).toEqual(['user:base', 'builtin:node']);
  expect(resolved.secrets).toEqual(['github', 'jira']);
  expect(resolved.skills).toEqual(['commit-style', 'review']);
});

test('a missing parent is reported and the template still resolves', () => {
  const mine = template('user:mine', { extends: 'user:gone', secrets: ['stripe'] });

  const resolved = resolver.resolve(mine, [mine]);

  expect(resolved.missingParent).toBe('user:gone');
  expect(resolved.secrets).toEqual(['stripe']);
});

test('templates extending each other do not loop', () => {
  const a = template('user:a', { extends: 'user:b', secrets: ['a'] });
  const b = template('user:b', { extends: 'user:a', secrets: ['b'] });

  const resolved = resolver.resolve(a, [a, b]);

  expect(resolved.secrets).toEqual(['b', 'a']);
  expect(resolved.parents.map(p => p.id)).toEqual(['user:b']);
});

test('parameters are substituted in hosts and environment values, defaults first', () => {
  const dev = template('repo:dev', {
    network: { mode: 'deny', hosts: ['api.${env}.acme.dev', '${unknown}.acme.dev'] },
    environment: [{ name: 'API_ENV', value: '${env}' }],
    parameters: [
      { name: 'env', label: 'API environment', kind: 'choice', choices: ['staging', 'sandbox'], default: 'staging' },
    ],
  });

  expect(resolver.resolve(dev, [dev]).network.hosts).toEqual(['api.staging.acme.dev', '${unknown}.acme.dev']);
  const answered = resolver.resolve(dev, [dev], { env: 'sandbox' });
  expect(answered.network.hosts?.[0]).toBe('api.sandbox.acme.dev');
  expect(answered.environment).toEqual([{ name: 'API_ENV', value: 'sandbox' }]);
});

test('a parameter without answer nor default is left unresolved', () => {
  expect(resolver.answers([{ name: 'region', label: 'Region', kind: 'text' }], {})).toEqual({});
  expect(resolver.substitute('${region}.acme.dev', {})).toBe('${region}.acme.dev');
});
