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

import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { faBox, faCodeBranch, faSliders, faUser } from '@fortawesome/free-solid-svg-icons';

import type { Scope } from './boundary-model';

interface ScopeInfo {
  label: string;
  long: string;
  icon: IconDefinition;
  // full static class names so Tailwind picks them up
  text: string;
  bg: string;
  border: string;
  borderLeft: string;
  borderTop: string;
  stroke: string;
}

export const SCOPES: Record<Scope, ScopeInfo> = {
  user: {
    label: 'You',
    long: 'Your defaults',
    icon: faUser,
    text: 'text-[var(--pd-badge-purple)]',
    bg: 'bg-[var(--pd-badge-purple)]',
    border: 'border-[var(--pd-badge-purple)]',
    borderLeft: 'border-l-[var(--pd-badge-purple)]',
    borderTop: 'border-t-[var(--pd-badge-purple)]',
    stroke: 'stroke-[var(--pd-badge-purple)]',
  },
  repo: {
    label: 'Repository',
    long: 'Repository template',
    icon: faCodeBranch,
    text: 'text-[var(--pd-state-success)]',
    bg: 'bg-[var(--pd-state-success)]',
    border: 'border-[var(--pd-state-success)]',
    borderLeft: 'border-l-[var(--pd-state-success)]',
    borderTop: 'border-t-[var(--pd-state-success)]',
    stroke: 'stroke-[var(--pd-state-success)]',
  },
  builtin: {
    label: 'Starter',
    long: 'Starter template',
    icon: faBox,
    text: 'text-[var(--pd-badge-gray)]',
    bg: 'bg-[var(--pd-badge-gray)]',
    border: 'border-[var(--pd-badge-gray)]',
    borderLeft: 'border-l-[var(--pd-badge-gray)]',
    borderTop: 'border-t-[var(--pd-badge-gray)]',
    stroke: 'stroke-[var(--pd-badge-gray)]',
  },
  sandbox: {
    label: 'This sandbox',
    long: 'Changed for this sandbox',
    icon: faSliders,
    text: 'text-[var(--pd-badge-sky)]',
    bg: 'bg-[var(--pd-badge-sky)]',
    border: 'border-[var(--pd-badge-sky)]',
    borderLeft: 'border-l-[var(--pd-badge-sky)]',
    borderTop: 'border-t-[var(--pd-badge-sky)]',
    stroke: 'stroke-[var(--pd-badge-sky)]',
  },
};
