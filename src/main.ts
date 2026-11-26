import './styles.css';

const root = document.querySelector<HTMLDivElement>('#app');

if (!root) {
  throw new Error('Missing #app root element');
}

// Phase 1 scaffold: the playfield, panels and audio are wired up in later phases.
root.dataset.state = 'scaffold';
