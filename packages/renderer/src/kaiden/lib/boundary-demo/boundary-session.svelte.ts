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

import { fromStore } from 'svelte/store';
import { router } from 'tinro';

import { agentWorkspaceValidator } from '/@/kaiden/lib/agent-workspaces/agent-workspace-validator';
import { getCompatibleModels } from '/@/kaiden/lib/models/compatible-connections';
import { getModelId } from '/@/kaiden/lib/models/models-utils';
import { wizard } from '/@/kaiden/stores/agent-workspace-create-draft.svelte';
import { agentInfos } from '/@/kaiden/stores/agents';
import { mcpRemoteServerInfos } from '/@/kaiden/stores/mcp-remote-servers';
import { disabledModels, isModelEnabled, modelSelectionKey } from '/@/kaiden/stores/model-catalog';
import { catalogModels } from '/@/kaiden/stores/models';
import { openshellGateways } from '/@/kaiden/stores/openshell-gateways';
import { allOpenshellSandboxes } from '/@/kaiden/stores/openshell-sandboxes';
import { secretVaultInfos } from '/@/kaiden/stores/secret-vault';
import { skillInfos } from '/@/kaiden/stores/skills';
import { workspaceProjectInfos } from '/@/kaiden/stores/workspace-projects';
import type { AgentInfo } from '/@api/agent-info';
import type {
  AgentWorkspaceCreateOptions,
  AgentWorkspaceMount,
  AgentWorkspaceResources,
} from '/@api/agent-workspace-info';
import { SANDBOX_NAME_MAX_LENGTH } from '/@api/agent-workspace-info';
import type { CatalogModelInfo } from '/@api/model-registry-info';
import type { DefaultWorkspaceSettings } from '/@api/onboarding-settings-info';
import type { GatewayInfo, OpenshellProfile } from '/@api/openshell-gateway-info';
import { isUsableGateway } from '/@api/openshell-gateway-info';
import type {
  ResolvedSandboxTemplate,
  SandboxTemplateContent,
  SandboxTemplateInfo,
  SandboxTemplateSaveOptions,
} from '/@api/sandbox-template-info';
import { SandboxTemplateResolver } from '/@api/sandbox-template-resolver';
import type {
  ProjectStackInfo,
  WorkspaceProjectInfo,
  WorkspaceProjectStartShortcut,
} from '/@api/workspace-project-info';

import type { Boundary, BoundaryEquipment, BoundaryRow, BoundaryTweaks, Layer } from './boundary-model';
import {
  emptyTweaks,
  folderName,
  isLive,
  resolve,
  toCreateOptions,
  toggleKey,
  toTemplateContent,
} from './boundary-model';

const NO_TEMPLATE: SandboxTemplateInfo = {
  id: '',
  scope: 'builtin',
  name: '',
  network: { mode: 'deny' },
  mounts: [],
  secrets: [],
  skills: [],
  mcpServers: [],
};

/**
 * What the user is about to start, shared by the three boundary views so that switching
 * between them keeps the same folder, template and changes.
 */
export class BoundarySession {
  folder = $state('');
  repository = $state<string>();
  branch = $state<string>();
  templates = $state.raw<SandboxTemplateInfo[]>([]);
  templateId = $state('');
  useMe = $state(true);
  tweaks = $state<BoundaryTweaks>(emptyTweaks());
  /** Answers to the parameters of the selected template. */
  parameters = $state<Record<string, string>>({});
  /** What the files of the folder say about the project in it. */
  stack = $state.raw<ProjectStackInfo>();
  /** Keep this start on the project's Start button. */
  saveShortcut = $state(false);
  notice = $state('');
  error = $state('');

  #gatewayChoice = $state('');
  #agentChoice = $state<string>();
  #modelChoice = $state<string>();
  #projectChoice = $state<string>();
  #resourcesChoice = $state.raw<AgentWorkspaceResources>();
  #defaults = $state.raw<DefaultWorkspaceSettings>();
  #profiles = $state.raw<OpenshellProfile[]>([]);

  readonly #agents = fromStore(agentInfos);
  readonly #models = fromStore(catalogModels);
  readonly #disabledModels = fromStore(disabledModels);
  readonly #skills = fromStore(skillInfos);
  readonly #mcpServers = fromStore(mcpRemoteServerInfos);
  readonly #gateways = fromStore(openshellGateways);
  readonly #sandboxes = fromStore(allOpenshellSandboxes);
  readonly #secrets = fromStore(secretVaultInfos);
  readonly #projects = fromStore(workspaceProjectInfos);
  readonly #resolver = new SandboxTemplateResolver();

  readonly projects: readonly WorkspaceProjectInfo[] = $derived(this.#projects.current);
  /** The project the sandbox is started in: the chosen one, or the one that owns the folder. */
  readonly project: WorkspaceProjectInfo | undefined = $derived(
    this.projects.find(p => p.id === this.#projectChoice) ??
      (this.folder ? this.projects.find(p => p.folder === this.folder) : undefined),
  );
  /** Nothing exists yet: the first sandbox also creates the first project. */
  readonly firstRun: boolean = $derived(this.projects.length === 0 && this.#sandboxes.current.length === 0);

  readonly gateways: GatewayInfo[] = $derived(this.#gateways.current.filter(isUsableGateway));
  readonly gateway: string = $derived.by(() => {
    if (this.gateways.some(g => g.name === this.#gatewayChoice)) return this.#gatewayChoice;
    const active = this.gateways.find(g => g.active);
    return active?.name ?? (this.gateways.length === 1 ? (this.gateways[0]?.name ?? '') : '');
  });

  /** Template suggested for the folder: the project's default, its own templates, then what its code calls for. */
  readonly suggestedTemplateId: string | undefined = $derived(
    [this.project?.defaultTemplateId, this.templates.find(t => t.scope === 'repo')?.id, this.stack?.starterId].find(
      id => id !== undefined && this.templates.some(t => t.id === id),
    ),
  );
  /** The template as it is written, without its parents. */
  readonly selected: SandboxTemplateInfo = $derived(
    this.templates.find(t => t.id === this.templateId) ??
      this.templates.find(t => t.id === this.suggestedTemplateId) ??
      this.templates[0] ??
      NO_TEMPLATE,
  );
  /** The selected template with its parents merged in and its parameters answered. */
  readonly template: ResolvedSandboxTemplate = $derived(
    this.#resolver.resolve(this.selected, this.templates, this.parameters),
  );

  readonly agents: AgentInfo[] = $derived(this.#agents.current);
  readonly #agentPick: { agent?: AgentInfo; layer: Layer } = $derived.by(() => {
    const find = (id?: string): AgentInfo | undefined => this.agents.find(a => a.id === id);
    const chosen = find(this.#agentChoice);
    if (chosen) return { agent: chosen, layer: 'sandbox' };
    const fromTemplate = find(this.template.agent);
    if (fromTemplate) return { agent: fromTemplate, layer: 'template' };
    return { agent: find(this.#defaults?.defaultAgent) ?? this.agents[0], layer: 'me' };
  });
  readonly agent: AgentInfo | undefined = $derived(this.#agentPick.agent);

  readonly models: CatalogModelInfo[] = $derived(
    getCompatibleModels(
      this.#models.current.filter(m => isModelEnabled(this.#disabledModels.current, m.providerId, m.label)),
      this.agent?.supportedModelTypes,
    ),
  );
  readonly #modelPick: { model?: CatalogModelInfo; layer: Layer } = $derived.by(() => {
    const chosen = this.models.find(m => this.modelKey(m) === this.#modelChoice);
    if (chosen) return { model: chosen, layer: 'sandbox' };
    const fromTemplate = this.models.find(
      m => m.providerId === this.template.model?.providerId && m.label === this.template.model?.label,
    );
    if (fromTemplate) return { model: fromTemplate, layer: 'template' };
    const preferred = this.agent ? this.#defaults?.defaultAgentSettings?.[this.agent.id]?.defaultModel : undefined;
    const model =
      this.models.find(m => m.providerId === preferred?.providerId && m.label === preferred?.label) ?? this.models[0];
    return { model, layer: 'me' };
  });
  readonly model: CatalogModelInfo | undefined = $derived(this.#modelPick.model);

  readonly image: string | undefined = $derived(this.template.image);
  readonly resources: AgentWorkspaceResources | undefined = $derived(this.#resourcesChoice ?? this.template.resources);

  /** Secrets of the selected gateway, with the hosts their credentials are injected for. */
  readonly secrets: Record<string, string[]> = $derived(
    Object.fromEntries(
      this.#secrets.current
        .filter(s => s.gateway === this.gateway)
        .map(s => [s.name, this.#profiles.find(p => p.id === s.type)?.hosts ?? []]),
    ),
  );
  readonly skills: string[] = $derived(this.#skills.current.filter(s => s.enabled).map(s => s.name));

  readonly boundary: Boundary = $derived.by(() => {
    const agentDefaults = this.agent
      ? this.#defaults?.defaultAgentSettings?.[this.agent.id]?.workspaceConfiguration
      : undefined;
    const imageLabel = this.image ?? this.agent?.baseImage;
    const equipment = (label: string | undefined, layer: Layer): BoundaryEquipment | undefined =>
      label ? { label, layer } : undefined;
    return resolve({
      folder: this.folder,
      template: this.template,
      useMe: this.useMe,
      me: {
        mounts: agentDefaults?.mounts ?? [],
        secrets: agentDefaults?.secrets ?? [],
        skills: this.skills,
        mcpServers: this.#mcpServers.current.map(m => m.id),
      },
      tweaks: this.tweaks,
      agent: equipment(this.agent?.name, this.#agentPick.layer),
      model: equipment(this.model?.label, this.#modelPick.layer),
      image: equipment(imageLabel, this.image ? 'template' : this.#agentPick.layer),
      size: equipment(this.#sizeLabel(this.resources), this.#resourcesChoice ? 'sandbox' : 'template'),
      known: {
        secrets: this.secrets,
        skills: this.skills,
        mcpServers: Object.fromEntries(this.#mcpServers.current.map(m => [m.id, m.name])),
      },
    });
  });

  /** Sandbox name: the folder (or template) name, made unique on the gateway. */
  readonly sandboxName: string = $derived.by(() => {
    const base = agentWorkspaceValidator.sanitizeDns1123Label(folderName(this.folder) || this.template.name);
    const existing = this.#sandboxes.current.filter(s => s.gatewayName === this.gateway);
    let name = base;
    let index = 1;
    while (name && agentWorkspaceValidator.isSandboxNameTaken(name, existing)) {
      index++;
      const suffix = `-${index}`;
      name = base.slice(0, SANDBOX_NAME_MAX_LENGTH - suffix.length).replace(/-$/, '') + suffix;
    }
    return name;
  });

  /** Why a sandbox cannot be started right now, if anything. */
  readonly blocker: string | undefined = $derived.by(() => {
    if (!this.gateway) {
      return this.gateways.length > 1 ? 'Choose a gateway' : 'No running OpenShell gateway';
    }
    if (!this.agent) return 'No agent available';
    if (!this.model) return `No model available for ${this.agent.name}`;
    return agentWorkspaceValidator.getSandboxNameValidationError(this.sandboxName);
  });

  readonly createOptions: AgentWorkspaceCreateOptions | undefined = $derived.by(() => {
    if (this.blocker || !this.agent || !this.model) return undefined;
    return toCreateOptions(this.boundary, {
      folder: this.folder,
      gateway: this.gateway,
      agent: this.agent.id,
      model: getModelId(this.model),
      name: this.sandboxName,
      image: this.image,
      skillPaths: Object.fromEntries(this.#skills.current.map(s => [s.name, s.path])),
      mcpServers: this.#mcpServers.current,
      project: this.project?.id,
      resources: this.resources,
    });
  });

  #sizeLabel(resources?: AgentWorkspaceResources): string | undefined {
    const parts = [
      ...(resources?.cpu ? [`${resources.cpu} CPU`] : []),
      ...(resources?.memoryGiB ? [`${resources.memoryGiB} GiB`] : []),
    ];
    return parts.length > 0 ? parts.join(' · ') : undefined;
  }

  chooseResources(resources?: AgentWorkspaceResources): void {
    this.#resourcesChoice = resources;
  }

  /** Starts in an existing project: its folder becomes the working directory. */
  async chooseProject(id?: string): Promise<void> {
    this.#projectChoice = id;
    const project = this.projects.find(p => p.id === id);
    await this.setFolder(project?.folder ?? '');
  }

  /** Applies a saved start of a project: its template and every choice made once. */
  applyShortcut(shortcut: WorkspaceProjectStartShortcut): void {
    this.selectTemplate(shortcut.templateId);
    this.chooseAgent(shortcut.agent);
    const model = this.models.find(
      m => m.providerId === shortcut.model?.providerId && m.label === shortcut.model?.label,
    );
    if (model) this.chooseModel(this.modelKey(model));
    this.parameters = { ...shortcut.parameters };
  }

  modelKey(model: CatalogModelInfo): string {
    return modelSelectionKey(model.providerId, model.connectionId, model.label);
  }

  chooseGateway(name: string): void {
    this.#gatewayChoice = name;
  }

  chooseAgent(id: string): void {
    this.#agentChoice = id;
  }

  chooseModel(key: string): void {
    this.#modelChoice = key;
  }

  selectTemplate(id: string): void {
    this.templateId = id;
    this.tweaks = emptyTweaks();
    this.parameters = {};
    this.notice = '';
  }

  toggle(row: BoundaryRow): void {
    if (!row.locked) this.tweaks.removed = toggleKey(this.tweaks.removed, row.key);
  }

  toggleReadOnly(row: BoundaryRow): void {
    this.tweaks.readOnly = toggleKey(this.tweaks.readOnly, row.key);
  }

  addHost(host: string): void {
    const value = host.trim();
    if (value && !this.tweaks.hosts.includes(value)) this.tweaks.hosts.push(value);
  }

  addSecret(name: string): void {
    if (name && !this.tweaks.secrets.includes(name)) this.tweaks.secrets.push(name);
  }

  addSkill(name: string): void {
    if (name && !this.tweaks.skills.includes(name)) this.tweaks.skills.push(name);
  }

  addMount(mount: AgentWorkspaceMount): void {
    if (!this.tweaks.mounts.some(m => m.host === mount.host)) this.tweaks.mounts.push(mount);
  }

  async loadDefaults(): Promise<void> {
    this.#defaults = await window.getConfigurationValue<DefaultWorkspaceSettings>(
      'onboarding.defaultWorkspaceSettings',
    );
  }

  async loadTemplates(folder: string): Promise<void> {
    this.templates = await window.listSandboxTemplates(folder || undefined);
  }

  async loadProfiles(gateway: string): Promise<void> {
    this.#profiles = gateway ? await window.listSecretServices(gateway) : [];
  }

  async setFolder(folder: string): Promise<void> {
    this.folder = folder;
    this.repository = undefined;
    this.branch = undefined;
    this.stack = undefined;
    this.tweaks = emptyTweaks();
    if (!folder) return;
    const analysis = await window.analyzeWorkspaceProject(folder);
    this.folder = analysis.folder;
    this.repository = analysis.gitRepository;
    this.branch = analysis.gitBranch;
    this.stack = await window.detectProjectStack(analysis.folder);
  }

  async pickFolder(title: string): Promise<string | undefined> {
    const result = await window.openDialog({ title, selectors: ['openDirectory'] });
    return result?.[0];
  }

  async browse(): Promise<void> {
    const selected = await this.pickFolder('Select a working directory');
    if (selected) await this.setFolder(selected);
  }

  async browseMount(): Promise<void> {
    const selected = await this.pickFolder('Select a folder to share with the sandbox');
    if (selected) this.addMount({ host: selected, target: '', ro: false });
  }

  /**
   * Creates the sandbox. Like the wizard, it does not wait for provisioning: progress and
   * failures are reported by the task created in main.
   * @returns the sandbox name and gateway, or undefined when nothing was started
   */
  start(): { name: string; gateway: string } | undefined {
    const options = $state.snapshot(this.createOptions);
    if (!options) return undefined;
    this.error = '';
    window.createAgentWorkspace(options).catch((err: unknown) => {
      console.error('Failed to create agent workspace', err);
      this.error = `Error while creating sandbox: ${err instanceof Error ? err.message : String(err)}`;
    });
    return { name: options.name ?? '', gateway: options.gateway };
  }

  /**
   * Starts the sandbox the way the New sandbox page does: a folder that is not a project yet becomes
   * one, and the start is kept on the project's Start button when asked.
   * @returns the sandbox name and gateway, or undefined when nothing was started
   */
  async launch(): Promise<{ name: string; gateway: string } | undefined> {
    const options = $state.snapshot(this.createOptions);
    if (!options) return undefined;
    this.error = '';
    let project = this.project;
    if (!project && this.folder) {
      project = await window.createWorkspaceProject({
        name: this.#newProjectName(),
        folder: this.folder,
        skills: [],
        mcpServers: [],
        knowledges: [],
        secrets: [],
        filesystem: { mode: 'project', mounts: [] },
        network: { mode: 'deny' },
        defaultTemplateId: this.template.id || undefined,
      });
      this.#projectChoice = project.id;
    }
    window.createAgentWorkspace({ ...options, project: project?.id }).catch((err: unknown) => {
      console.error('Failed to create agent workspace', err);
      this.error = `Error while creating sandbox: ${err instanceof Error ? err.message : String(err)}`;
    });
    if (project) await this.#recordStart(project);
    return { name: options.name ?? '', gateway: options.gateway };
  }

  #newProjectName(): string {
    const base = folderName(this.folder);
    let name = base;
    let index = 1;
    while (this.projects.some(p => p.name === name)) {
      index++;
      name = `${base}-${index}`;
    }
    return name;
  }

  /** Remembers when a saved start was last used, and saves this one when asked. */
  async #recordStart(project: WorkspaceProjectInfo): Promise<void> {
    const existing = project.startShortcuts ?? [];
    const id = this.template.id;
    if (!this.agent || (!this.saveShortcut && !existing.some(s => s.id === id))) return;
    const shortcut: WorkspaceProjectStartShortcut = {
      id,
      templateId: id,
      agent: this.agent.id,
      model: this.model ? { providerId: this.model.providerId, label: this.model.label } : undefined,
      parameters: $state.snapshot(this.parameters),
      lastUsed: Date.now(),
    };
    await window.updateWorkspaceProject(project.id, {
      startShortcuts: [...existing.filter(s => s.id !== id), shortcut],
    });
  }

  /** Opens the existing wizard pre-filled with the effective boundary. */
  customize(): void {
    const live = (rows: BoundaryRow[], kind?: string): string[] =>
      rows.filter(r => isLive(r) && r.kind === kind).flatMap(r => (r.id ? [r.id] : []));
    const mounts = this.boundary.files.filter(isLive).flatMap(f => (f.mount ? [f.mount] : []));
    const hosts = live(this.boundary.net);
    const draft = wizard.draft;
    draft.currentStepIndex = 0;
    draft.selectedProjectId = undefined;
    draft.sourcePath = this.folder;
    draft.sessionName = this.sandboxName;
    draft.nameManuallyEdited = true;
    draft.selectedGateway = this.gateway;
    if (this.agent) draft.selectedAgent = this.agent.id;
    draft.selectedModel = $state.snapshot(this.model);
    draft.customImage = this.image ?? '';
    draft.selectedFileAccess = mounts.length > 0 ? 'custom' : 'workspace';
    draft.customMounts =
      mounts.length > 0
        ? mounts.map(m => ({ host: m.host, target: m.target, ro: m.ro ?? false }))
        : [{ host: '', target: '', ro: false }];
    draft.selectedNetwork = 'blocked';
    draft.hostsByMode = { ...draft.hostsByMode, blocked: hosts.length > 0 ? hosts : [''] };
    draft.selectedSkillIds = live(this.boundary.equip, 'Skill');
    draft.selectedMcpIds = live(this.boundary.equip, 'MCP');
    draft.selectedSecretIds = live(this.boundary.creds);
    draft.initialized = true;
    router.goto('/agent-workspaces/create');
  }

  /** Adds hosts to the selected template, saved for the user or in the project folder. */
  async rememberHosts(hosts: string[], scope: SandboxTemplateSaveOptions['scope']): Promise<void> {
    const current = $state.snapshot(this.selected);
    const known = current.network.hosts ?? [];
    const template: SandboxTemplateContent = {
      name: current.name || 'sandbox',
      description: current.description,
      agent: current.agent,
      image: current.image,
      network: { ...current.network, hosts: [...known, ...hosts.filter(h => !known.includes(h))] },
      mounts: current.mounts,
      secrets: current.secrets,
      skills: current.skills,
      mcpServers: current.mcpServers,
    };
    const saved = await window.saveSandboxTemplate({ template, scope, folder: this.folder || undefined });
    await this.loadTemplates(this.folder);
    this.templateId = saved.id;
  }

  async saveTemplate(name: string, scope: SandboxTemplateSaveOptions['scope']): Promise<void> {
    const template = toTemplateContent($state.snapshot(this.boundary), {
      name,
      agent: this.agent?.id,
      image: this.image,
    });
    const saved = await window.saveSandboxTemplate({ template, scope, folder: this.folder || undefined });
    await this.loadTemplates(this.folder);
    this.selectTemplate(saved.id);
    this.notice =
      scope === 'repo'
        ? `Saved to .kaiden/templates in the project folder — commit it to share it`
        : `Saved as a template in Yours`;
  }
}

export const boundarySession = new BoundarySession();

window.events?.receive('sandbox-template-update', () => {
  boundarySession.loadTemplates(boundarySession.folder).catch((err: unknown) => {
    console.error('Failed to reload sandbox templates', err);
  });
});
