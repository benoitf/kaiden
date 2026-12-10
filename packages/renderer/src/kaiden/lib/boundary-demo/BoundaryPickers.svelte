<script lang="ts">
import { faLayerGroup, faMicrochip, faRobot } from '@fortawesome/free-solid-svg-icons';
import { Icon } from '@podman-desktop/ui-svelte/icons';

import { boundarySession as session } from './boundary-session.svelte';

const BOX =
  'flex flex-1 min-w-0 items-center gap-2 h-8 px-2 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]';
const SELECT = 'flex-1 min-w-0 bg-transparent text-xs cursor-pointer outline-none';
</script>

<div class="flex gap-2 text-xs">
  <label class={BOX}>
    <Icon icon={faRobot} size="xs" />
    <select
      class={SELECT}
      aria-label="Agent"
      value={session.agent?.id}
      onchange={(e): void => session.chooseAgent(e.currentTarget.value)}>
      {#each session.agents as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
    </select>
  </label>
  <label class={BOX}>
    <Icon icon={faLayerGroup} size="xs" />
    <select
      class={SELECT}
      aria-label="Model"
      value={session.model ? session.modelKey(session.model) : ''}
      onchange={(e): void => session.chooseModel(e.currentTarget.value)}>
      {#each session.models as m (session.modelKey(m))}
        <option value={session.modelKey(m)}>{m.label}</option>
      {:else}
        <option value="">No compatible model</option>
      {/each}
    </select>
  </label>
  {#if session.gateways.length > 1}
    <label class={BOX}>
      <Icon icon={faMicrochip} size="xs" />
      <select
        class={SELECT}
        aria-label="Gateway"
        value={session.gateway}
        onchange={(e): void => session.chooseGateway(e.currentTarget.value)}>
        <option value="" disabled>Choose a gateway</option>
        {#each session.gateways as g (g.name)}<option value={g.name}>{g.name}</option>{/each}
      </select>
    </label>
  {/if}
</div>
