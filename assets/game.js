const SAVE_KEY = 'loreloop.ludo.match.v1';
const TRACK = [
  [6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],
  [1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],[8,14],
  [8,13],[8,12],[8,11],[8,10],[8,9],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],[14,7],[14,6],
  [13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],[7,0]
];
const SAFE = new Set([0,8,13,21,26,34,39,47]);
const PLAYER_TEMPLATES = [
  { id:'red',label:'Ruby',start:0,home:[[7,1],[7,2],[7,3],[7,4],[7,5]],yard:[[1,1],[4,1],[1,4],[4,4]] },
  { id:'green',label:'Mint',start:13,home:[[1,7],[2,7],[3,7],[4,7],[5,7]],yard:[[1,10],[4,10],[1,13],[4,13]] },
  { id:'yellow',label:'Solar',start:26,home:[[7,13],[7,12],[7,11],[7,10],[7,9]],yard:[[10,10],[13,10],[10,13],[13,13]] },
  { id:'blue',label:'Sky',start:39,home:[[13,7],[12,7],[11,7],[10,7],[9,7]],yard:[[10,1],[13,1],[10,4],[13,4]] }
];
const CELL_MAP = new Map();
const BASE_CELLS = new Map();
let playerCount = 4;
let match = readSavedMatch();
let toastTimer = null;

const $ = id => document.getElementById(id);
const board = $('board');

function readSavedMatch() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (saved?.players?.length >= 2 && saved.players.every(p => p.tokens?.length === 4)) {
      saved.die = null;
      saved.pendingMoves = [];
      saved.sixesInRow = 0;
      return saved;
    }
  } catch { /* Start fresh if the local save is unreadable. */ }
  return null;
}

function saveMatch() {
  if (!match) return;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(match)); } catch { /* Keep the current match playable. */ }
}

function showToast(message) {
  const node = $('toast');
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), 2200);
}

function baseForCell(x, y) {
  if (x < 6 && y < 6) return 'red';
  if (x < 6 && y > 8) return 'green';
  if (x > 8 && y > 8) return 'yellow';
  if (x > 8 && y < 6) return 'blue';
  return null;
}

function addCell(x, y) {
  const cell = document.createElement('div');
  cell.className = 'cell';
  cell.style.gridColumn = String(x + 1);
  cell.style.gridRow = String(y + 1);
  const base = baseForCell(x, y);
  if (base) cell.classList.add('base', base);
  if (x >= 6 && x <= 8 && y >= 6 && y <= 8) cell.classList.add('blank');
  board.append(cell);
  CELL_MAP.set(`${x},${y}`, cell);
}

function buildBoard() {
  board.replaceChildren();
  CELL_MAP.clear();
  for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) addCell(x, y);

  const trackLookup = new Map();
  TRACK.forEach(([x,y], index) => {
    const cell = CELL_MAP.get(`${x},${y}`);
    if (!cell) return;
    cell.classList.add('path');
    if (SAFE.has(index)) cell.classList.add('safe');
    if ([0,13,26,39].includes(index)) {
      cell.classList.add('start', PLAYER_TEMPLATES[index / 13].id);
      cell.dataset.start = PLAYER_TEMPLATES[index / 13].id;
    }
    trackLookup.set(`${x},${y}`, index);
  });

  PLAYER_TEMPLATES.forEach(player => {
    player.home.forEach(([x,y]) => CELL_MAP.get(`${x},${y}`)?.classList.add('home-lane', player.id));
    player.yard.forEach(([x,y]) => {
      const ring = document.createElement('div');
      ring.className = 'yard-ring';
      CELL_MAP.get(`${x},${y}`)?.append(ring);
      BASE_CELLS.set(`${player.id}:${x},${y}`, true);
    });
  });

  const goal = CELL_MAP.get('7,7');
  goal?.classList.add('center-home');
  if (goal) goal.innerHTML = '<span class="goal-flag" aria-label="Finish">★</span>';
  board.addEventListener('click', onBoardClick);
  renderBoardTokens();
}

function setupNames() {
  const container = $('nameGrid');
  container.replaceChildren();
  PLAYER_TEMPLATES.forEach((p, i) => {
    const field = document.createElement('div');
    field.className = `name-field${i >= playerCount ? ' inactive hidden' : ''}`;
    field.dataset.player = String(i);
    field.innerHTML = `<label for="name-${p.id}"><span style="color:var(--${p.id})">●</span> ${p.label} seat</label><input id="name-${p.id}" maxlength="16" value="${p.label}" autocomplete="off" aria-label="${p.label} player name">`;
    container.append(field);
  });
}

function chooseCount(count) {
  playerCount = count;
  document.querySelectorAll('.count-btn').forEach(button => button.classList.toggle('selected', Number(button.dataset.count) === count));
  document.querySelectorAll('.name-field').forEach(field => {
    const active = Number(field.dataset.player) < count;
    field.classList.toggle('hidden', !active);
  });
}

function startMatch() {
  const seatOrder = playerCount === 2 ? [0,2] : playerCount === 3 ? [0,1,2] : [0,1,2,3];
  const players = seatOrder.map(index => {
    const template = PLAYER_TEMPLATES[index];
    const name = $(`name-${template.id}`).value.trim().slice(0,16) || template.label;
    return { ...template, name, tokens:Array.from({length:4},() => ({progress:-1})) };
  });
  match = { players, turn:0, turnNumber:1, die:null, pendingMoves:[], sixesInRow:0, winner:null, lastMessage:'Tap the dice when you\'re ready.' };
  $('setupScreen').classList.add('hidden');
  $('gameScreen').classList.remove('hidden');
  saveMatch();
  renderGame();
}

function showSetup() {
  match = null;
  localStorage.removeItem(SAVE_KEY);
  $('gameScreen').classList.add('hidden');
  $('setupScreen').classList.remove('hidden');
  $('diceBtn').textContent = '–';
}

function tokenTrackIndex(player, token) {
  if (token.progress < 0 || token.progress > 51) return null;
  return (player.start + token.progress) % TRACK.length;
}

function tokenCoord(player, token, tokenIndex) {
  if (token.progress === -1) return player.yard[tokenIndex];
  if (token.progress <= 51) return TRACK[(player.start + token.progress) % TRACK.length];
  if (token.progress <= 56) return player.home[token.progress - 52];
  return [7,7];
}

function cellForToken(player, token, tokenIndex) {
  const [x,y] = tokenCoord(player, token, tokenIndex);
  return CELL_MAP.get(`${x},${y}`);
}

function currentPlayer() { return match?.players[match.turn]; }

function moveDestination(player, token, die) {
  if (token.progress === -1) return die === 6 ? 0 : null;
  const next = token.progress + die;
  return next <= 57 ? next : null;
}

function canMoveToken(player, token, die) {
  const next = moveDestination(player, token, die);
  if (next === null) return false;
  if (next <= 51) {
    const destination = (player.start + next) % TRACK.length;
    const opponents = match.players.filter(other => other.id !== player.id)
      .flatMap(other => other.tokens)
      .filter(otherToken => tokenTrackIndex(match.players.find(p => p.tokens.includes(otherToken)), otherToken) === destination);
    if (opponents.length >= 2) return false;
  }
  return true;
}

function validTokenIndexes(player, die) {
  return player.tokens.map((token,index) => canMoveToken(player,token,die) ? index : -1).filter(index => index >= 0);
}

function rollDice() {
  if (!match || match.winner || match.die !== null) return;
  const button = $('diceBtn');
  button.classList.remove('rolling');
  void button.offsetWidth;
  button.classList.add('rolling');
  const die = Math.floor(Math.random() * 6) + 1;
  $('diceTitle').textContent = 'Dice rolled';
  $('diceBtn').textContent = String(die);
  $('diceHint').textContent = die === 6 ? 'A six! Bring a token out or move.' : 'Choose one glowing token.';

  if (die === 6 && match.sixesInRow === 2) {
    match.sixesInRow = 0;
    match.lastMessage = `${currentPlayer().name} rolled three sixes — turn passed.`;
    showToast('Three sixes in a row. Turn passed.');
    advanceTurn();
    return;
  }
  match.sixesInRow = die === 6 ? match.sixesInRow + 1 : 0;
  const valid = validTokenIndexes(currentPlayer(), die);
  if (!valid.length) {
    match.lastMessage = die === 6 ? 'No token can move. Roll again for the bonus six.' : 'No legal move. The next player is up.';
    showToast(die === 6 ? 'No move — six gives you another roll.' : 'No legal move.');
    if (die !== 6) advanceTurn();
    else { match.die = null; match.pendingMoves = []; renderGame(); }
    return;
  }
  match.die = die;
  match.pendingMoves = valid;
  match.lastMessage = valid.length === 1 ? 'Tap the glowing token to move it.' : `Choose one of your ${valid.length} glowing tokens.`;
  renderGame();
}

function onBoardClick(event) {
  const tokenButton = event.target.closest('[data-token-index]');
  if (!tokenButton || !match || match.die === null) return;
  const playerIndex = Number(tokenButton.dataset.playerIndex);
  const tokenIndex = Number(tokenButton.dataset.tokenIndex);
  if (playerIndex !== match.turn || !match.pendingMoves.includes(tokenIndex)) return;
  moveToken(tokenIndex);
}

function moveToken(tokenIndex) {
  const player = currentPlayer();
  const token = player.tokens[tokenIndex];
  const die = match.die;
  const started = token.progress === -1;
  token.progress = moveDestination(player, token, die);
  let captured = 0;
  if (token.progress <= 51) {
    const landing = (player.start + token.progress) % TRACK.length;
    if (!SAFE.has(landing)) {
      match.players.filter(other => other.id !== player.id).forEach(other => {
        other.tokens.forEach(opponentToken => {
          if (tokenTrackIndex(other, opponentToken) === landing) {
            opponentToken.progress = -1;
            captured++;
          }
        });
      });
    }
  }
  const finished = token.progress === 57;
  const allHome = player.tokens.every(item => item.progress === 57);
  match.die = null;
  match.pendingMoves = [];
  if (allHome) {
    match.winner = player.id;
    match.lastMessage = `${player.name} wins! All four tokens made it home.`;
    $('matchStatus').textContent = 'Match complete';
    showToast(`${player.name} wins the board!`);
  } else if (captured) {
    match.lastMessage = `${player.name} captured ${captured} rival token${captured === 1 ? '' : 's'} and earned another roll.`;
    showToast(`Captured ${captured} token${captured === 1 ? '' : 's'}! Bonus roll.`);
  } else if (die === 6) {
    match.lastMessage = finished ? `${player.name} reached home. Six — roll again!` : started ? `${player.name} brought a token into play. Roll again!` : 'Six! Take another roll.';
    showToast('Six! Roll again.');
  } else if (finished) {
    match.lastMessage = `${player.name} brought a token home.`;
    showToast('Token home!');
  } else {
    match.lastMessage = `${player.name} moved token ${tokenIndex + 1}.`;
    advanceTurn();
  }
  renderGame();
}

function advanceTurn() {
  match.turn = (match.turn + 1) % match.players.length;
  if (match.turn === 0) match.turnNumber++;
  match.die = null;
  match.pendingMoves = [];
  match.sixesInRow = 0;
  if (!match.winner) match.lastMessage = `${currentPlayer().name}'s turn. Tap the dice.`;
  renderGame();
}

function renderBoardTokens() {
  board.querySelectorAll('.token-stack').forEach(stack => stack.remove());
  if (!match) return;
  match.players.forEach((player, playerIndex) => player.tokens.forEach((token, tokenIndex) => {
    const cell = cellForToken(player, token, tokenIndex);
    if (!cell) return;
    let stack = cell.querySelector('.token-stack');
    if (!stack) { stack = document.createElement('div'); stack.className = 'token-stack'; cell.append(stack); }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `token ${player.id}`;
    button.textContent = String(tokenIndex + 1);
    button.dataset.playerIndex = String(playerIndex);
    button.dataset.tokenIndex = String(tokenIndex);
    button.setAttribute('aria-label', `${player.name}, token ${tokenIndex + 1}${token.progress === 57 ? ', home' : ''}`);
    const isValid = playerIndex === match.turn && match.pendingMoves.includes(tokenIndex);
    button.classList.toggle('valid', isValid);
    button.disabled = !isValid;
    stack.append(button);
  }));
}

function renderPlayerList() {
  const list = $('playerList');
  list.replaceChildren();
  match.players.forEach((player,index) => {
    const homeCount = player.tokens.filter(token => token.progress === 57).length;
    const item = document.createElement('div');
    item.className = `player-card${index === match.turn ? ' active' : ''}`;
    item.style.setProperty('--player', `var(--${player.id})`);
    item.innerHTML = `<span class="player-dot"></span><strong>${escapeText(player.name)}</strong><small>${homeCount}/4 HOME</small>`;
    list.append(item);
  });
}

function renderGame() {
  if (!match) return;
  const player = currentPlayer();
  $('turnName').textContent = match.winner ? `${match.players.find(p => p.id === match.winner).name} wins` : player.name;
  $('turnSwatch').style.background = `var(--${player.id})`;
  $('turnSwatch').style.color = `var(--${player.id})`;
  $('turnBanner').style.borderColor = `color-mix(in srgb,var(--${player.id}) 55%,var(--line))`;
  $('turnLabel').textContent = match.winner ? 'MATCH WINNER' : 'CURRENT TURN';
  $('turnMessage').textContent = match.lastMessage || 'Tap the dice when you\'re ready.';
  $('turnCounter').textContent = `Turn ${match.turnNumber}`;
  $('matchStatus').textContent = match.winner ? 'Match complete' : 'Match in progress';
  $('diceBtn').disabled = Boolean(match.winner || match.die !== null);
  $('diceBtn').textContent = match.die === null ? (match.winner ? '★' : '–') : String(match.die);
  $('diceTitle').textContent = match.winner ? 'Board champion' : match.die === null ? 'Roll the dice' : 'Choose your token';
  $('diceHint').textContent = match.winner ? 'Start a new match to play again.' : match.die === null ? 'A six brings a token out.' : 'Tap a glowing token on the board.';
  renderBoardTokens();
  renderPlayerList();
  saveMatch();
}

function escapeText(text) {
  return String(text).replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
}

function openRules() { $('rulesModal').classList.add('open'); }
function closeRules() { $('rulesModal').classList.remove('open'); }

document.querySelectorAll('.count-btn').forEach(button => button.addEventListener('click', () => chooseCount(Number(button.dataset.count))));
document.getElementById('startBtn').addEventListener('click', startMatch);
document.getElementById('diceBtn').addEventListener('click', rollDice);
document.getElementById('rulesBtn').addEventListener('click', openRules);
document.getElementById('rulesInGame').addEventListener('click', openRules);
document.getElementById('closeRules').addEventListener('click', closeRules);
document.getElementById('newGameBtn').addEventListener('click', () => {
  if (!match || confirm('Start a new match? The current local match will be cleared.')) showSetup();
});
$('rulesModal').addEventListener('click', event => { if (event.target === $('rulesModal')) closeRules(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeRules(); });

buildBoard();
setupNames();
chooseCount(4);
if (match) {
  $('setupScreen').classList.add('hidden');
  $('gameScreen').classList.remove('hidden');
  match.lastMessage = match.winner ? match.lastMessage : 'Match restored. Roll to continue.';
  renderGame();
} else {
  $('setupScreen').classList.remove('hidden');
  $('gameScreen').classList.add('hidden');
}

