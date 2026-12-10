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

/** Why a host is reachable from a running sandbox. */
export type SandboxHostSource = 'user' | 'model' | 'credential' | 'other';

/** A host a running sandbox is currently allowed to reach, as reported by its gateway. */
export interface SandboxHostInfo {
  host: string;
  ports: number[];
  source: SandboxHostSource;
  /** Name of the network policy rule that allows it. */
  rule: string;
}

/** A connection the gateway denied and now proposes to allow, waiting for a decision. */
export interface SandboxPendingRequest {
  id: string;
  /** Binds the decision to what was reviewed; pass it back when approving. */
  reviewToken: string;
  /** `host` or `host:port` destinations the request covers. */
  hosts: string[];
  /** Program inside the sandbox that tried to connect. */
  binary?: string;
  /** How many times it was attempted. */
  hitCount: number;
  /** ISO date of the last attempt. */
  lastSeen?: string;
  /** Why the gateway cannot apply it as is, when it cannot. */
  error?: string;
}
