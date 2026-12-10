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

import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { beforeEach, expect, test, vi } from 'vitest';

import type { IPCHandle } from '/@/plugin/api.js';

import { ProjectStackDetector } from './project-stack-detector.js';

vi.mock(import('node:fs/promises'));

const ROOT = resolve('/home/me/project');
const ipcHandle: IPCHandle = vi.fn();

let detector: ProjectStackDetector;
let dirs: Record<string, string[]>;
let contents: Record<string, string>;

function missing(): Error {
  return Object.assign(new Error('missing'), { code: 'ENOENT' });
}

beforeEach(() => {
  vi.resetAllMocks();
  dirs = {};
  contents = {};
  vi.mocked(readdir).mockImplementation((async (dir: string) => {
    if (!dirs[dir]) throw missing();
    return dirs[dir];
  }) as unknown as typeof readdir);
  vi.mocked(readFile).mockImplementation((async (path: string) => {
    if (contents[path] === undefined) throw missing();
    return contents[path];
  }) as unknown as typeof readFile);
  detector = new ProjectStackDetector(ipcHandle);
});

test('init registers the IPC handler', () => {
  detector.init();

  expect(ipcHandle).toHaveBeenCalledWith('project-stack-detector:detect', expect.any(Function));
});

test.each([
  [['package.json', 'tsconfig.json', 'pnpm-lock.yaml'], 'Node.js', 'TypeScript', 'pnpm', 'builtin:node'],
  [['package.json'], 'Node.js', 'JavaScript', 'npm', 'builtin:node'],
  [['pyproject.toml', 'uv.lock', 'package.json'], 'Python', 'Python', 'uv', 'builtin:python'],
  [['requirements.txt'], 'Python', 'Python', 'pip', 'builtin:python'],
  [['go.mod'], 'Go', 'Go', 'go modules', 'builtin:go'],
  [['build.gradle.kts'], 'Java', 'Kotlin / Java', 'gradle', 'builtin:java'],
  [['pom.xml'], 'Java', 'Java', 'maven', 'builtin:java'],
  [['Cargo.toml'], 'Rust', 'Rust', 'cargo', 'builtin:rust'],
])('files %j are detected as %s', async (files, stack, language, packageManager, starterId) => {
  dirs[ROOT] = files;

  expect(await detector.detect(ROOT)).toMatchObject({ stack, language, packageManager, starterId });
});

test('reports the files the detection is based on', async () => {
  dirs[ROOT] = ['package.json', 'pnpm-lock.yaml', 'Dockerfile', 'README.md'];

  expect((await detector.detect(ROOT)).files).toEqual(['package.json', 'pnpm-lock.yaml', 'Dockerfile']);
});

test('a folder with nothing recognisable has no stack', async () => {
  dirs[ROOT] = ['README.md'];

  expect(await detector.detect(ROOT)).toEqual({
    stack: undefined,
    language: undefined,
    packageManager: undefined,
    files: [],
    starterId: undefined,
    image: undefined,
    templates: 0,
  });
});

test('a folder that does not exist has nothing to detect', async () => {
  expect((await detector.detect(ROOT)).stack).toBeUndefined();
});

test('reads the image of a devcontainer.json that has comments', async () => {
  dirs[ROOT] = ['package.json'];
  const file = join('.devcontainer', 'devcontainer.json');
  contents[join(ROOT, file)] = '{\n  // base image\n  "image": "mcr.microsoft.com/devcontainers/node:22"\n}';

  const info = await detector.detect(ROOT);

  expect(info.image).toBe('mcr.microsoft.com/devcontainers/node:22');
  expect(info.files).toContain(file);
});

test('counts the sandbox templates of the folder', async () => {
  dirs[ROOT] = ['go.mod'];
  dirs[join(ROOT, '.kaiden', 'templates')] = ['dev.yaml', 'docs.yml', 'old.json', 'README.md'];

  expect((await detector.detect(ROOT)).templates).toBe(3);
});
