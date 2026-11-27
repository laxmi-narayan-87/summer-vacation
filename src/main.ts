import { GameApp } from './engine/GameApp';

const canvas = document.getElementById('webgl-canvas') as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error('Missing #webgl-canvas mount element');
}

const app = new GameApp(canvas);
void app.start();

window.addEventListener('beforeunload', () => {
  app.dispose();
});
