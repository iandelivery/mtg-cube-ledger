import { createSignal } from 'solid-js';
import './App.css';

export default function App() {
  const [count, setCount] = createSignal(0);

  return (
    <main class="flex min-h-screen flex-col items-center justify-center bg-background text-foreground">
      <h1 class="text-4xl font-bold tracking-tight">MTG Cube Ledger</h1>
      <p class="mt-2 text-muted-foreground">Scaffold placeholder — the cube grid lands here.</p>
      <button
        type="button"
        class="mt-6 rounded-lg bg-primary px-6 py-3 font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
        onClick={() => setCount(count() + 1)}
      >
        Clicks: {count()}
      </button>
    </main>
  );
}
