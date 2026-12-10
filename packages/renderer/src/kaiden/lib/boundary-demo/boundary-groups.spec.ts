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

import { buildGroups, countFilter, filterGroups, isFlat, summary } from './boundary-groups';
import type { BoundaryRow } from './boundary-model';

function row(key: string, extra: Partial<BoundaryRow> = {}): BoundaryRow {
  const label = key.slice(key.indexOf(':') + 1);
  return { key, layer: 'template', src: 'repo', label, id: label, ...extra };
}

const BOUNDARY = {
  files: [
    row('files:$project', { label: 'payments-api/', mode: 'rw', locked: true }),
    row('files:~/datasets', { mode: 'ro' }),
    row('files:~/.cache/pip', { mode: 'rw', src: 'user' }),
  ],
  net: [
    row('net:registry.npmjs.org'),
    row('net:pypi.org'),
    row('net:github.com'),
    row('net:api.github.com'),
    row('net:*.staging.acme.dev'),
    row('net:sentry.io', { src: 'sandbox', layer: 'sandbox' }),
    row('net:gone.dev', { removed: true }),
  ],
  creds: [
    row('creds:github', { where: 'github.com, api.github.com' }),
    row('creds:jira', { missing: 'Not in the vault' }),
  ],
  equip: [
    row('equip:AgentOpenCode', { kind: 'Agent', label: 'OpenCode', locked: true }),
    row('equip:Skillreview', { kind: 'Skill', label: 'review' }),
    row('equip:MCPgithub', { kind: 'MCP', label: 'GitHub' }),
  ],
};
const GROUPS = buildGroups(BOUNDARY);

test('items are grouped by purpose in three columns', () => {
  expect(GROUPS.map(g => [g.column, g.title, g.items.map(i => i.row.label)])).toEqual([
    ['machine', 'Project', ['payments-api/']],
    ['machine', 'Shared folders', ['~/datasets', '~/.cache/pip']],
    ['machine', 'Credentials (names only)', ['github', 'jira']],
    ['inside', 'Environment', ['OpenCode']],
    ['inside', 'Skills', ['review']],
    ['inside', 'MCP servers', ['GitHub']],
    ['outside', 'Packages', ['registry.npmjs.org', 'pypi.org']],
    ['outside', 'Source control', ['github.com', 'api.github.com']],
    ['outside', 'Other hosts', ['*.staging.acme.dev', 'gone.dev']],
    ['outside', 'Added here', ['sentry.io']],
  ]);
});

test('a host shows the credential injected for it', () => {
  const source = GROUPS.find(g => g.key === 'source');

  expect(source?.items.map(i => i.credential)).toEqual(['github', 'github']);
  expect(GROUPS.find(g => g.key === 'packages')?.items[0]?.credential).toBeUndefined();
});

test.each([
  ['write', 2],
  ['cred', 2],
  ['mine', 1],
  ['wild', 1],
] as const)('filter %s matches %i items', (filter, count) => {
  expect(countFilter(GROUPS, filter)).toBe(count);
});

test('filtering keeps every group with its total, and only the matching items', () => {
  const filtered = filterGroups(GROUPS, 'all', 'GITHUB');

  expect(filtered.filter(g => g.items.length > 0).map(g => [g.title, g.items.length, g.total])).toEqual([
    ['Credentials (names only)', 1, 2],
    ['MCP servers', 1, 1],
    ['Source control', 2, 2],
  ]);
  expect(filtered).toHaveLength(GROUPS.length);
});

test('a small column is shown flat, a large one in groups', () => {
  expect(isFlat(GROUPS, 'inside')).toBe(true);
  expect(isFlat(GROUPS, 'outside')).toBe(false);
});

test('the summary counts what is live', () => {
  expect(summary(GROUPS)).toBe(
    '2 writable and 1 read-only folder · 6 hosts in 4 groups · 1 credential · 2 tools inside',
  );
});
