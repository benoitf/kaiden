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
import { join } from 'node:path';

import { inject, injectable } from 'inversify';

import { IPCHandle } from '/@/plugin/api.js';
import { resolveHomePath } from '/@/plugin/util/resolve-home-path.js';
import type { ProjectStackInfo } from '/@api/workspace-project-info.js';

interface StackRule {
  stack: string;
  starterId: string;
  // any of these files identifies the stack
  markers: string[];
  language: (files: Set<string>) => string;
  packageManager: (files: Set<string>) => string;
}

// first match wins: the most specific build files come first, package.json last because
// projects in other languages often carry one for tooling
const RULES: StackRule[] = [
  {
    stack: 'Rust',
    starterId: 'builtin:rust',
    markers: ['Cargo.toml'],
    language: (): string => 'Rust',
    packageManager: (): string => 'cargo',
  },
  {
    stack: 'Go',
    starterId: 'builtin:go',
    markers: ['go.mod'],
    language: (): string => 'Go',
    packageManager: (): string => 'go modules',
  },
  {
    stack: 'Java',
    starterId: 'builtin:java',
    markers: ['pom.xml', 'build.gradle', 'build.gradle.kts'],
    language: (files): string => (files.has('build.gradle.kts') ? 'Kotlin / Java' : 'Java'),
    packageManager: (files): string => (files.has('pom.xml') ? 'maven' : 'gradle'),
  },
  {
    stack: 'Python',
    starterId: 'builtin:python',
    markers: ['pyproject.toml', 'requirements.txt', 'setup.py', 'Pipfile'],
    language: (): string => 'Python',
    packageManager: (files): string => {
      if (files.has('uv.lock')) return 'uv';
      if (files.has('poetry.lock')) return 'poetry';
      return files.has('Pipfile') ? 'pipenv' : 'pip';
    },
  },
  {
    stack: 'Node.js',
    starterId: 'builtin:node',
    markers: ['package.json'],
    language: (files): string => (files.has('tsconfig.json') ? 'TypeScript' : 'JavaScript'),
    packageManager: (files): string => {
      if (files.has('pnpm-lock.yaml')) return 'pnpm';
      if (files.has('yarn.lock')) return 'yarn';
      return files.has('bun.lockb') || files.has('bun.lock') ? 'bun' : 'npm';
    },
  },
];

const DEVCONTAINER_FILES = [join('.devcontainer', 'devcontainer.json'), '.devcontainer.json'];

/** Reads the top-level files of a project folder to tell which stack it uses. Nothing is executed. */
@injectable()
export class ProjectStackDetector {
  constructor(@inject(IPCHandle) private readonly ipcHandle: IPCHandle) {}

  init(): void {
    this.ipcHandle(
      'project-stack-detector:detect',
      async (_listener: unknown, folder: string): Promise<ProjectStackInfo> => {
        return this.detect(folder);
      },
    );
  }

  async detect(folder: string): Promise<ProjectStackInfo> {
    const root = resolveHomePath(folder);
    const files = new Set(await this.list(root));
    const rule = RULES.find(r => r.markers.some(m => files.has(m)));
    const lockFiles = ['pnpm-lock.yaml', 'yarn.lock', 'uv.lock', 'poetry.lock', 'tsconfig.json'];
    const found = [...(rule?.markers ?? []), ...lockFiles, 'Dockerfile'].filter(f => files.has(f));
    const image = await this.devcontainerImage(root);
    if (image.file) found.push(image.file);
    return {
      stack: rule?.stack,
      language: rule?.language(files),
      packageManager: rule?.packageManager(files),
      files: found,
      starterId: rule?.starterId,
      image: image.image,
      templates: (await this.list(join(root, '.kaiden', 'templates'))).filter(f => /\.(ya?ml|json)$/.test(f)).length,
    };
  }

  private async list(dir: string): Promise<string[]> {
    try {
      return await readdir(dir);
    } catch (err: unknown) {
      // a folder that does not exist simply has nothing to detect
      if (!(err instanceof Error && 'code' in err && err.code === 'ENOENT')) {
        console.warn(`Could not read ${dir} to detect the project stack`, err);
      }
      return [];
    }
  }

  private async devcontainerImage(root: string): Promise<{ file?: string; image?: string }> {
    for (const file of DEVCONTAINER_FILES) {
      let content: string;
      try {
        content = await readFile(join(root, file), 'utf-8');
      } catch (err: unknown) {
        if (!(err instanceof Error && 'code' in err && err.code === 'ENOENT')) {
          console.warn(`Could not read ${join(root, file)}`, err);
        }
        continue;
      }
      // devcontainer.json allows comments, so read the field without parsing the whole file
      const image = /"image"\s*:\s*"([^"]+)"/.exec(content)?.[1];
      return { file, image };
    }
    return {};
  }
}
