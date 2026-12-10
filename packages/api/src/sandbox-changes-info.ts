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

/** A file changed inside a sandbox, compared with the last commit. */
export interface SandboxFileChange {
  path: string;
  /** Lines added; undefined for a binary or untracked file. */
  added?: number;
  /** Lines removed; undefined for a binary or untracked file. */
  removed?: number;
  /** True when git does not track the file yet. */
  untracked?: boolean;
}

/** State of the project folder of a sandbox, as git sees it from inside the sandbox. */
export interface SandboxChanges {
  /** False when the folder is not a git repository (or git is not available in the sandbox). */
  git: boolean;
  branch?: string;
  files: SandboxFileChange[];
}
