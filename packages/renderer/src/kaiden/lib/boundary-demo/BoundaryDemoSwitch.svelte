<script lang="ts">
import { router } from 'tinro';

const BASE = '/agent-workspaces/boundary-demo/';
const OPTIONS = [
  { id: 'a', title: 'Gallery + Passport' },
  { id: 'b', title: 'Boundary Map' },
  { id: 'c', title: 'Launch sentence + Layers' },
];
</script>

<div class="flex h-full items-center gap-x-0.5 px-1" role="group" aria-label="Boundary UX demo">
  <span class="mr-1">Boundary UX</span>
  {#each OPTIONS as option (option.id)}
    <button
      class="px-1.5 py-px uppercase font-semibold hover:bg-[var(--pd-statusbar-hover-bg)] {$router.path ===
      BASE + option.id
        ? 'bg-[var(--pd-statusbar-hover-bg)] underline'
        : ''}"
      title="Option {option.id.toUpperCase()} · {option.title}"
      aria-pressed={$router.path === BASE + option.id}
      onclick={(): void => router.goto(BASE + option.id)}>{option.id}</button>
  {/each}
</div>
