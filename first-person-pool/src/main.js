import { Game } from './game/game.js';

const canvas = document.getElementById('view');
async function start(saved) {
  try { await Promise.race([document.fonts.load('700 40px "Saira Semi Condensed"'), new Promise((r) => setTimeout(r, 1500))]); } catch { /* fallback font is fine */ }
  try {
    const game = new Game(canvas);
    game.boot(saved && saved.game);
    window.pool = game; // handy in the browser console, and used by the browser checks
    window.claude?.hot?.snapshot?.(() => ({ game: game.save() }));
  } catch (e) {
    console.error(e);
    document.getElementById('fail').hidden = false;
  }
}
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data);
