import './style.css';
import { startGame } from './game/play.ts';

const canvas = document.getElementById('view');
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('The desk canvas is missing.');
}

try {
  startGame();
} catch (error) {
  const live = document.getElementById('live');
  const message = error instanceof Error ? error.message : 'The desk could not be built.';
  if (live) live.textContent = message;
  const status = document.getElementById('status');
  if (status) status.textContent = 'This browser could not start the paper desk.';
  console.error(error);
}
