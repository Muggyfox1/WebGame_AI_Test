const player = document.getElementById('player');
const positionDisplay = document.getElementById('positionDisplay');
const gameArea = document.getElementById('gameArea');

const state = {
  x: 32,
  y: 32,
  speed: 4,
  width: 48,
  height: 48,
  keys: {
    ArrowUp: false,
    ArrowDown: false,
    ArrowLeft: false,
    ArrowRight: false,
    w: false,
    a: false,
    s: false,
    d: false,
  },
};

function updatePlayerPosition() {
  const sceneRect = gameArea.querySelector('.scene').getBoundingClientRect();
  const maxX = sceneRect.width - state.width;
  const maxY = sceneRect.height - state.height;

  if (state.keys.ArrowUp || state.keys.w) {
    state.y = Math.max(0, state.y - state.speed);
  }
  if (state.keys.ArrowDown || state.keys.s) {
    state.y = Math.min(maxY, state.y + state.speed);
  }
  if (state.keys.ArrowLeft || state.keys.a) {
    state.x = Math.max(0, state.x - state.speed);
  }
  if (state.keys.ArrowRight || state.keys.d) {
    state.x = Math.min(maxX, state.x + state.speed);
  }

  player.style.transform = `translate(${state.x}px, ${state.y}px)`;
  positionDisplay.textContent = `${Math.round(state.x)}, ${Math.round(state.y)}`;
}

function gameLoop() {
  updatePlayerPosition();
  requestAnimationFrame(gameLoop);
}

window.addEventListener('keydown', (event) => {
  const key = event.key;
  if (key in state.keys) {
    state.keys[key] = true;
    event.preventDefault();
  }
});

window.addEventListener('keyup', (event) => {
  const key = event.key;
  if (key in state.keys) {
    state.keys[key] = false;
    event.preventDefault();
  }
});

window.addEventListener('load', () => {
  const scene = gameArea.querySelector('.scene');
  const startX = (scene.clientWidth - state.width) / 2;
  const startY = (scene.clientHeight - state.height) / 2;
  state.x = startX;
  state.y = startY;
  updatePlayerPosition();
  requestAnimationFrame(gameLoop);
});
