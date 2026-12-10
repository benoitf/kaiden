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

import type { SandboxTemplateInfo } from '/@api/sandbox-template-info';
import type { WorkspaceProjectInfo } from '/@api/workspace-project-info';

export interface CatalogEntry {
  /** Unique in the catalog: repository templates of two projects can share an id. */
  key: string;
  template: SandboxTemplateInfo;
  /** The project a repository template belongs to. */
  project?: WorkspaceProjectInfo;
}

/** Every sandbox template the user can reach: theirs, the starters, and those of each project. */
export class TemplateCatalog {
  entries = $state.raw<CatalogEntry[]>([]);
  error = $state('');

  async load(projects: readonly WorkspaceProjectInfo[]): Promise<void> {
    try {
      const [shared, ...perProject] = await Promise.all([
        window.listSandboxTemplates(),
        ...projects.map(p => window.listSandboxTemplates(p.folder)),
      ]);
      const repo = perProject.flatMap((list, i) =>
        list
          .filter(t => t.scope === 'repo')
          .map(
            (template): CatalogEntry => ({ key: `${projects[i]?.id}|${template.id}`, template, project: projects[i] }),
          ),
      );
      this.entries = [...repo, ...shared.map((template): CatalogEntry => ({ key: template.id, template }))];
      this.error = '';
    } catch (err: unknown) {
      console.error('Failed to load the sandbox templates', err);
      this.error = err instanceof Error ? err.message : String(err);
    }
  }

  /** The templates that can be seen from a project: its own, the user's and the starters. */
  visibleFrom(project?: WorkspaceProjectInfo): SandboxTemplateInfo[] {
    return this.entries.filter(e => !e.project || e.project.id === project?.id).map(e => e.template);
  }
}

export const templateCatalog = new TemplateCatalog();
