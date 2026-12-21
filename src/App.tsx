import { createSignal } from 'solid-js';
import './App.css';

export default function App() {
  const [count, setCount] = createSignal(0);

  return (
    <main class="app">
      <h1>mtg-cube-ledger</h1>
      <p>Scaffold placeholder — the cube grid lands here.</p>
      <button class="increment" onClick={() => setCount(count() + 1)}>
        Clicks: {count()}
      </button>
    </main>
  );
}
