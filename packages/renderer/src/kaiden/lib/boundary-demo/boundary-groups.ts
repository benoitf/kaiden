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

import type { Boundary, BoundaryRow } from './boundary-model';
import { isLive } from './boundary-model';

export type MapColumn = 'machine' | 'inside' | 'outside';
export type MapFilter = 'all' | 'write' | 'cred' | 'mine' | 'wild';

export interface MapItem {
  row: BoundaryRow;
  /** Name of the credential injected for this host. */
  credential?: string;
}

export interface MapGroup {
  key: string;
  title: string;
  column: MapColumn;
  items: MapItem[];
  /** Items before filtering. */
  total: number;
}

/** A column with this many items or fewer is shown flat, without group headers. */
export const FLAT_LIMIT = 6;

export const FILTERS: { id: MapFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'write', label: 'Can write' },
  { id: 'cred', label: 'Uses a credential' },
  { id: 'mine', label: 'Added in this sandbox' },
  { id: 'wild', label: 'Wildcards' },
];

// hosts grouped by what they are for, so that many hosts stay readable
const PURPOSES: { key: string; title: string; hosts: RegExp }[] = [
  {
    key: 'packages',
    title: 'Packages',
    hosts:
      /(^|\.)(npmjs\.org|pypi\.org|pythonhosted\.org|golang\.org|maven\.apache\.org|maven\.org|crates\.io|rubygems\.org)$/,
  },
  {
    key: 'source',
    title: 'Source control',
    hosts: /(^|\.)(github\.com|gitlab\.com|bitbucket\.org|githubusercontent\.com)$/,
  },
];

function matches(item: MapItem, filter: MapFilter): boolean {
  if (filter === 'write') return item.row.mode === 'rw';
  if (filter === 'cred') return item.credential !== undefined;
  if (filter === 'mine') return item.row.src === 'sandbox';
  if (filter === 'wild') return item.row.label.includes('*');
  return true;
}

function hostGroup(row: BoundaryRow): { key: string; title: string } {
  if (row.src === 'sandbox') return { key: 'added', title: 'Added here' };
  const host = (row.id ?? row.label).split(':')[0] ?? '';
  return PURPOSES.find(p => p.hosts.test(host)) ?? { key: 'other', title: 'Other hosts' };
}

/** Every item of a boundary, in groups by purpose, for the three columns of the map. */
export function buildGroups(boundary: Pick<Boundary, 'files' | 'net' | 'creds' | 'equip'>): MapGroup[] {
  const groups: MapGroup[] = [];
  const add = (column: MapColumn, key: string, title: string, item: MapItem): void => {
    let group = groups.find(g => g.key === key);
    if (!group) {
      group = { key, title, column, items: [], total: 0 };
      groups.push(group);
    }
    group.items.push(item);
    group.total++;
  };
  const credentials = boundary.creds.filter(isLive);
  for (const row of boundary.files) {
    if (row.locked) add('machine', 'project', 'Project', { row });
    else add('machine', 'folders', 'Shared folders', { row });
  }
  for (const row of boundary.creds) add('machine', 'vault', 'Credentials (names only)', { row });
  for (const row of boundary.equip) {
    if (row.kind === 'Skill') add('inside', 'skills', 'Skills', { row });
    else if (row.kind === 'MCP') add('inside', 'mcp', 'MCP servers', { row });
    else add('inside', 'environment', 'Environment', { row });
  }
  for (const row of boundary.net) {
    const group = hostGroup(row);
    const credential = credentials.find(c => c.where?.split(', ').includes(row.id ?? ''))?.label;
    add('outside', group.key, group.title, { row, credential });
  }
  return groups;
}

/** Keeps the items matching the filter and the search; groups keep their total for "k of N". */
export function filterGroups(groups: MapGroup[], filter: MapFilter, search: string): MapGroup[] {
  const text = search.trim().toLowerCase();
  return groups.map(group => ({
    ...group,
    items: group.items.filter(
      item => matches(item, filter) && `${item.row.label} ${item.row.note ?? ''}`.toLowerCase().includes(text),
    ),
  }));
}

export function countFilter(groups: MapGroup[], filter: MapFilter): number {
  return groups.flatMap(g => g.items).filter(item => matches(item, filter)).length;
}

/** True when the column is small enough to be shown without group headers. */
export function isFlat(groups: MapGroup[], column: MapColumn): boolean {
  return groups.filter(g => g.column === column).reduce((n, g) => n + g.total, 0) <= FLAT_LIMIT;
}

export function summary(groups: MapGroup[]): string {
  const live = (key: string): BoundaryRow[] =>
    groups
      .filter(g => g.key === key)
      .flatMap(g => g.items.map(i => i.row))
      .filter(isLive);
  const files = [...live('project'), ...live('folders')];
  const outside = groups.filter(g => g.column === 'outside');
  const hosts = outside.flatMap(g => g.items.map(i => i.row)).filter(isLive);
  const writable = files.filter(f => f.mode === 'rw').length;
  const tools = live('skills').length + live('mcp').length;
  const s = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
  return `${writable} writable and ${s(files.length - writable, 'read-only folder')} · ${s(hosts.length, 'host')} in ${s(outside.length, 'group')} · ${s(live('vault').length, 'credential')} · ${s(tools, 'tool')} inside`;
}
