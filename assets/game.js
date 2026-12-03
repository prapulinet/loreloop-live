const KEY = 'loreloop.v1';
const base = { crewName: '', choices: [], logs: [], world: 'The First Signal', players: ['You'], mission: 0, room: null };
let state = load();
let supabaseClient = null;
let activeRoom = null;
let roomMembers = [];
let voteCount = 0;
let roomChannel = null;
let currentUserId = null;

const missions = [
  { title: 'The signal under the lake', desc: 'A pulse is rising from the old observatory. Your crew has one night to find its source.' },
  { title: 'The town that forgot the stars', desc: 'The signal has changed the sky above Brackenridge. Someone knows why the stars have gone dark.' },
  { title: 'A voice from tomorrow', desc: 'Your crew finds a message dated three years in the future - signed by one of you.' }
];
const outcomes = {
  descend: { label: 'You descended beneath the observatory.', text: 'Below the lake, your crew found a warm brass door with four handprints already pressed into it. The signal stopped. Something on the other side began knocking.', memory: 'Your crew opened the observatory below the lake. Something answered from behind a brass door.', state: 'Door opened', next: 'The door below the lake' },
  broadcast: { label: 'You sent the signal back.', text: 'The answer arrived before your transmission finished: a map of Brackenridge, drawn from above. One street glowed where none of your crew remembered a building.', memory: 'Your crew replied to the signal. It sent back a map of a place that should not exist.', state: 'Signal answered', next: 'The map with no street' },
  town: { label: 'You woke the town.', text: 'People filled the square carrying old radios. An elderly neighbour stepped forward, called your crew by name, and handed you a photograph dated 1974.', memory: 'Your crew woke Brackenridge. The town has been waiting for this signal before.', state: 'Town awakened', next: 'The photograph from 1974' }
};

function load() {
  try { return { ...base, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return { ...base, players: ['You'] }; }
}
function save() { localStorage.setItem(KEY, JSON.stringify(state)); render(); }
function toast(message) {
  const node = document.getElementById('toast');
  node.textContent = message;
  node.classList.add('show');
  setTimeout(() => node.classList.remove('show'), 2600);
}

function render() {
  const lastKey = activeRoom?.last_choice_key || state.choices[state.choices.length - 1];
  const outcome = outcomes[lastKey];
  const players = activeRoom ? roomMembers.map(member => member.display_name) : state.players;
  const mission = activeRoom ? activeRoom.current_mission : state.mission;
  const choiceTotal = activeRoom ? mission + voteCount : state.choices.length;
  document.getElementById('syncStatus').textContent = activeRoom ? 'CREW SYNCED' : 'LOCAL STORY';
  document.getElementById('crewCount').textContent = players.length || 1;
  document.getElementById('choicesCount').textContent = choiceTotal;
  document.getElementById('crewLabel').textContent = `${players.length || 1} / 4 CREW`;
  document.getElementById('worldState').textContent = outcome ? outcome.state : 'New';
  document.getElementById('memoryText').textContent = outcome ? outcome.memory : 'Every world starts with one decision. Yours is waiting.';
  document.getElementById('worldName').textContent = activeRoom?.room_name ? `${activeRoom.room_name}'s World` : (state.crewName ? `${state.crewName}'s World` : 'The First Signal');
  document.getElementById('missionCount').textContent = `MISSION ${String(Math.min(mission + 1, 3)).padStart(2, '0')} / 03`;
  const next = outcome && mission > 0 ? outcome.next : missions[Math.min(mission, 2)].title;
  document.getElementById('missionTitle').textContent = next;
  document.getElementById('missionDesc').textContent = outcome ? 'Your last choice changed the world. The next signal is already coming.' : missions[Math.min(mission, 2)].desc;
  document.getElementById('progressBar').style.width = `${Math.min(36 + choiceTotal * 22, 100)}%`;
  document.getElementById('avatars').replaceChildren(...players.slice(0, 4).map(name => {
    const avatar = document.createElement('span');
    avatar.className = 'avatar';
    avatar.textContent = (name || '?').trim().slice(0, 1).toUpperCase();
    return avatar;
  }));
  const entries = activeRoom ? (outcome ? [{ label: outcome.label, text: outcome.text }] : []) : state.logs;
  const log = document.getElementById('storyLog');
  log.replaceChildren(...entries.slice().reverse().map(entry => {
    const item = document.createElement('p');
    item.textContent = `${entry.label} ${entry.text}`;
    return item;
  }));
  log.classList.toggle('hidden', entries.length === 0);
  if (activeRoom) {
    document.getElementById('roomCodeText').textContent = `ONLINE ROOM ${activeRoom.code} � ${voteCount} vote(s) for this mission`;
  }
}

const missionModal = document.getElementById('missionModal');
const crewModal = document.getElementById('crewModal');
function openMission() {
  missionModal.classList.add('open');
  document.getElementById('result').classList.add('hidden');
  document.getElementById('choices').classList.remove('hidden');
}
function showResult(message) {
  document.getElementById('resultText').textContent = message;
  document.getElementById('choices').classList.add('hidden');
  document.getElementById('result').classList.remove('hidden');
}

async function getClient() {
  if (supabaseClient) return supabaseClient;
  const cfg = window.LORELOOP_SUPABASE;
  if (!cfg?.url || !cfg?.publishableKey || !window.supabase?.createClient) {
    throw new Error('Online rooms are not configured on this build yet.');
  }
  supabaseClient = window.supabase.createClient(cfg.url, cfg.publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
  return supabaseClient;
}

async function ensureGuestSession() {
  const client = await getClient();
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  if (sessionData.session?.user) {
    currentUserId = sessionData.session.user.id;
    return currentUserId;
  }
  const { data, error } = await client.auth.signInAnonymously();
  if (error) throw error;
  currentUserId = data.user.id;
  return currentUserId;
}

function makeRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('');
}

async function connectRoom(room) {
  if (roomChannel && supabaseClient) await supabaseClient.removeChannel(roomChannel);
  activeRoom = room;
  state.room = { id: room.id, code: room.code, room_name: room.room_name };
  state.crewName = room.room_name;
  save();
  await refreshRoom();
  roomChannel = supabaseClient.channel(`loreloop-room-${room.id}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'loreloop_rooms', filter: `id=eq.${room.id}` }, refreshRoom)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'loreloop_votes', filter: `room_id=eq.${room.id}` }, refreshRoom)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'loreloop_members', filter: `room_id=eq.${room.id}` }, refreshRoom)
    .subscribe();
  const params = new URLSearchParams(location.search);
  params.set('room', room.code);
  history.replaceState(null, '', `${location.pathname}?${params.toString()}${location.hash}`);
  render();
}

async function refreshRoom() {
  if (!activeRoom || !supabaseClient) return;
  const previousMission = activeRoom.current_mission;
  const { data: room, error: roomError } = await supabaseClient
    .from('loreloop_rooms').select('*').eq('id', activeRoom.id).single();
  if (roomError) { toast(`Room sync failed: ${roomError.message}`); return; }
  const { data: members, error: membersError } = await supabaseClient
    .rpc('list_loreloop_room_members', { p_room_id: activeRoom.id });
  if (membersError) { toast(`Crew sync failed: ${membersError.message}`); return; }
  const { count, error: voteError } = await supabaseClient
    .from('loreloop_votes').select('*', { count: 'exact', head: true })
    .eq('room_id', activeRoom.id).eq('mission_index', room.current_mission);
  if (voteError) { toast(`Vote sync failed: ${voteError.message}`); return; }
  activeRoom = room;
  roomMembers = members || [];
  voteCount = count || 0;
  state.mission = room.current_mission;
  state.players = roomMembers.map(member => member.display_name);
  state.choices = Array.from({ length: room.current_mission }, () => room.last_choice_key).filter(Boolean);
  if (previousMission !== room.current_mission && room.current_mission > previousMission) {
    const winningOutcome = outcomes[room.last_choice_key];
    if (winningOutcome && missionModal.classList.contains('open')) {
      showResult(`Your crew chose: ${winningOutcome.label} ${winningOutcome.text}`);
    }
    toast('Your crew reached a decision. The world has updated.');
  }
  save();
}

async function createOnlineRoom() {
  const playerName = document.getElementById('crewInput').value.trim();
  if (!playerName) { toast('Enter your player name first.'); return; }
  const button = document.getElementById('createRoom');
  button.disabled = true;
  try {
    await ensureGuestSession();
    const client = await getClient();
    const { data, error } = await client.rpc('create_loreloop_room', {
      p_code: makeRoomCode(), p_room_name: playerName, p_display_name: playerName
    });
    if (error) throw error;
    await connectRoom(data);
    crewModal.classList.remove('open');
    toast(`Room ${data.code} created. Share the invite link with your crew.`);
  } catch (error) {
    toast(error.message || 'Could not create an online room.');
  } finally { button.disabled = false; }
}

async function joinOnlineRoom() {
  const playerName = document.getElementById('crewInput').value.trim();
  const code = document.getElementById('roomCodeInput').value.trim().toUpperCase();
  if (!playerName) { toast('Enter your player name first.'); return; }
  if (!/^[A-Z0-9]{8}$/.test(code)) { toast('Enter the 8-character room code.'); return; }
  const button = document.getElementById('joinRoom');
  button.disabled = true;
  try {
    await ensureGuestSession();
    const client = await getClient();
    const { data, error } = await client.rpc('join_loreloop_room', {
      p_code: code, p_display_name: playerName
    });
    if (error) throw error;
    await connectRoom(data);
    crewModal.classList.remove('open');
    toast(`Joined ${data.room_name}'s world.`);
  } catch (error) { toast(error.message || 'Could not join this room.'); }
  finally { button.disabled = false; }
}

async function submitChoice(key) {
  const outcome = outcomes[key];
  if (!activeRoom) {
    state.choices.push(key);
    state.logs.push(outcome);
    state.mission = Math.min(state.mission + 1, 2);
    save();
    showResult(outcome.text);
    return;
  }
  try {
    const { data, error } = await supabaseClient.rpc('submit_loreloop_vote', {
      p_room_id: activeRoom.id,
      p_mission_index: activeRoom.current_mission,
      p_choice_key: key
    });
    if (error) throw error;
    if (data.current_mission > activeRoom.current_mission) {
      activeRoom = { ...activeRoom, ...data };
      await refreshRoom();
      const finalOutcome = outcomes[data.last_choice_key];
      showResult(finalOutcome ? `Your crew chose: ${finalOutcome.label} ${finalOutcome.text}` : outcome.text);
    } else {
      await refreshRoom();
      showResult(`Your vote is saved. The room needs ${data.required_votes} vote(s) for a majority; ${data.vote_count} vote(s) are in.`);
    }
  } catch (error) { toast(error.message || 'Your vote could not be saved.'); }
}

document.getElementById('playBtn').onclick = openMission;
document.getElementById('missionBtn').onclick = openMission;
document.getElementById('closeModal').onclick = () => missionModal.classList.remove('open');
document.getElementById('choices').onclick = event => {
  const button = event.target.closest('[data-choice]');
  if (button) submitChoice(button.dataset.choice);
};
document.getElementById('continueBtn').onclick = () => {
  missionModal.classList.remove('open');
  toast(activeRoom ? 'Crew decision saved online.' : 'World choice saved on this device.');
};
document.getElementById('inviteBtn').onclick = () => crewModal.classList.add('open');
document.getElementById('closeCrew').onclick = () => crewModal.classList.remove('open');
document.getElementById('createRoom').onclick = createOnlineRoom;
document.getElementById('joinRoom').onclick = joinOnlineRoom;
document.getElementById('roomCodeInput').oninput = event => { event.target.value = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); };
document.getElementById('saveCrew').onclick = () => {
  const name = document.getElementById('crewInput').value.trim();
  if (!name) { toast('Enter a crew name first.'); return; }
  state.crewName = name;
  state.players = [name];
  save();
  toast('Local crew saved on this device.');
};
document.getElementById('copyLink').onclick = async () => {
  const url = new URL(location.href);
  if (activeRoom?.code) url.searchParams.set('room', activeRoom.code);
  try { await navigator.clipboard.writeText(url.toString()); toast('Crew invite link copied.'); }
  catch { toast('Copy the game address from your browser.'); }
};
document.getElementById('resetBtn').onclick = () => {
  if (!confirm('Reset the local story and leave this room on this device?')) return;
  localStorage.removeItem(KEY);
  if (roomChannel && supabaseClient) supabaseClient.removeChannel(roomChannel);
  roomChannel = null;
  activeRoom = null;
  roomMembers = [];
  voteCount = 0;
  state = { ...base, players: ['You'] };
  const url = new URL(location.href);
  url.searchParams.delete('room');
  history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  save();
  toast('Local story restarted. The online room was not deleted.');
};
[missionModal, crewModal].forEach(modal => modal.addEventListener('click', event => {
  if (event.target === modal) modal.classList.remove('open');
}));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') { missionModal.classList.remove('open'); crewModal.classList.remove('open'); }
});

async function restoreSavedRoom() {
  const cfg = window.LORELOOP_SUPABASE;
  if (!cfg?.url || !cfg?.publishableKey || !window.supabase?.createClient) return;
  try {
    await getClient();
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    currentUserId = data.session?.user?.id || null;
    if (currentUserId && state.room?.id) {
      await connectRoom({ ...state.room, current_mission: state.mission, last_choice_key: state.choices.at(-1) || null });
    }
    const codeFromLink = new URLSearchParams(location.search).get('room');
    if (codeFromLink && !activeRoom) {
      document.getElementById('roomCodeInput').value = codeFromLink.toUpperCase();
      crewModal.classList.add('open');
    }
  } catch (error) {
    document.getElementById('syncStatus').textContent = 'LOCAL STORY';
    console.warn('LORELOOP online restore skipped:', error.message);
  }
}

render();
restoreSavedRoom();
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch(() => {}));

