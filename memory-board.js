(() => {
  'use strict';
  const config = window.MEMORY_WALL_CONFIG || {};
  const configured = /^https:\/\//.test(config.url || '') &&
    !/YOUR_|example/i.test(config.url || '') &&
    !!config.publishableKey && !/YOUR_|example/i.test(config.publishableKey) &&
    !!config.boardId && !/YOUR_|example/i.test(config.boardId);
  const $ = selector => document.querySelector(selector);
  const canvas = $('#memoryCanvas'), pinLayer = $('#pinLayer'), svg = $('#threadLayer');
  const status = $('#wallStatus');
  const localKey = 'cjValMemoryWallPins', localThreadsKey = 'cjValMemoryWallThreads';
  const colors = ['cream', 'sage', 'rose', 'sunshine'];
  const state = { memories: [], connections: [], shared: false, connectMode: false, connectFrom: null, drag: null, photoData: null, toastTimer: 0 };

  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }
  function toast(text) {
    const el = $('#wallToast'); el.textContent = text; el.classList.add('show');
    clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
  }
  function setStatus(text, kind = 'info') { status.textContent = text; status.dataset.kind = kind; }
  function localRead(key, fallback = []) { try { const val = JSON.parse(localStorage.getItem(key) || 'null'); return val ?? fallback; } catch { return fallback; } }
  function localWrite(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch { return false; } }
  function setBoardControls(enabled) {
    ['#addMemory', '#addPhotoButton', '#wallConnect'].forEach(selector => { $(selector).disabled = !enabled; });
  }
  async function api(path, options = {}) {
    const headers = { apikey: config.publishableKey, ...(options.headers || {}) };
    // Legacy anon keys are JWTs and still need the Authorization header.
    // New sb_publishable keys belong only in apikey.
    if (/^eyJ/.test(config.publishableKey)) headers.Authorization = `Bearer ${config.publishableKey}`;
    const response = await fetch(`${config.url.replace(/\/$/, '')}${path}`, { ...options, headers });
    const data = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.message || data?.error || data?.hint || 'The shared board could not be reached.');
    return data;
  }
  function publicImageUrl(path) {
    return `${config.url.replace(/\/$/, '')}/storage/v1/object/public/memories/${path.split('/').map(encodeURIComponent).join('/')}`;
  }

  function canvasMetrics() {
    const width = canvas.clientWidth || 900;
    const columns = Math.max(1, Math.floor((width - 36) / 248));
    const rows = Math.max(3, Math.ceil(Math.max(state.memories.length, 1) / columns));
    const height = Math.max(760, rows * 265 + 140);
    canvas.style.height = `${height}px`;
    return { width, height, columns };
  }
  function choosePosition() {
    const { width, height, columns } = canvasMetrics();
    const pinWidth = width < 700 ? 184 : 220;
    const rows = Math.max(3, Math.ceil((state.memories.length + 1) / columns));
    const positions = [];
    for (let row = 0; row < rows + 2; row++) for (let col = 0; col < columns; col++) {
      const left = 18 + col * (width - pinWidth - 36) / Math.max(columns - 1, 1) + (Math.random() * 22 - 11);
      const top = 28 + row * 250 + (Math.random() * 28 - 14);
      if (top < height - 230) positions.push({ left: Math.max(12, Math.min(width - pinWidth - 12, left)), top: Math.max(20, top) });
    }
    positions.sort(() => Math.random() - .5);
    const placed = state.memories.map(m => ({ left: Number(m.x_position) / 100 * width, top: Number(m.y_position) / 100 * height }));
    const free = positions.find(point => placed.every(other => Math.abs(point.left - other.left) > pinWidth * .78 || Math.abs(point.top - other.top) > 195));
    const point = free || { left: 20 + Math.random() * Math.max(1, width - pinWidth - 40), top: Math.max(24, height - 250) };
    return { x_position: +(point.left / width * 100).toFixed(2), y_position: +(point.top / height * 100).toFixed(2), rotation: +(Math.random() * 10 - 5).toFixed(2) };
  }
  function dateLabel(value) {
    try { return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch { return 'A little while ago'; }
  }
  function pinMarkup(memory) {
    const image = memory.image_url || memory.image_data;
    const photo = image ? `<div class="photo-frame"><img class="pin-photo" src="${escapeHTML(image)}" alt="${escapeHTML(memory.caption)}" loading="lazy" data-preview="${escapeHTML(memory.id)}"></div><p class="pin-caption">${escapeHTML(memory.caption)}</p>` : `<div class="pin-note">${escapeHTML(memory.caption)}</div>`;
    return `<article class="memory-pin" data-id="${escapeHTML(memory.id)}" data-color="${colors.includes(memory.card_color) ? memory.card_color : 'cream'}" style="left:${Number(memory.x_position)}%;top:${Number(memory.y_position)}%;--twist:${Number(memory.rotation) || 0}deg"><span class="pin-head" aria-hidden="true"></span><button class="pin-drag" type="button" aria-label="Move memory pin; use arrow keys or drag" title="Drag or use arrow keys to move">⠿</button><button class="pin-delete" type="button" data-delete="${escapeHTML(memory.id)}" aria-label="Delete memory">×</button>${photo}<div class="pin-meta"><span class="pin-credit">${escapeHTML(memory.creator_name || 'A friend')}</span><time>${escapeHTML(dateLabel(memory.created_at))}</time></div><button class="pin-select" type="button" data-select-pin="${escapeHTML(memory.id)}">${state.connectFrom === memory.id ? 'Selected · pick another' : 'Connect this memory'}</button></article>`;
  }
  function render() {
    canvasMetrics();
    pinLayer.innerHTML = state.memories.map(pinMarkup).join('');
    $('#emptyWall').hidden = state.memories.length > 0;
    $('#wallCount').textContent = state.memories.length ? `${state.memories.length} little ${state.memories.length === 1 ? 'moment' : 'moments'}` : '';
    $('#wallConnectionMode').textContent = state.connectMode ? 'Choose two pins to connect' : 'Threads: click a line or label to remove it';
    canvas.classList.toggle('wall-connect-mode', state.connectMode);
    drawThreads();
  }
  function drawThreads() {
    const rect = canvas.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${canvas.clientWidth} ${canvas.clientHeight}`);
    svg.setAttribute('width', canvas.clientWidth); svg.setAttribute('height', canvas.clientHeight);
    svg.innerHTML = state.connections.map(edge => {
      const a = canvas.querySelector(`[data-id="${CSS.escape(edge.memory_a_id)}"]`), b = canvas.querySelector(`[data-id="${CSS.escape(edge.memory_b_id)}"]`);
      if (!a || !b) return '';
      const x1 = a.offsetLeft + a.offsetWidth / 2, y1 = a.offsetTop + 9;
      const x2 = b.offsetLeft + b.offsetWidth / 2, y2 = b.offsetTop + 9;
      const bend = Math.max(25, Math.abs(x2 - x1) * .18);
      const curve = `M ${x1} ${y1} C ${x1 + bend} ${y1 - bend}, ${x2 - bend} ${y2 + bend}, ${x2} ${y2}`;
      return `<path class="thread-path" d="${curve}" data-thread="${escapeHTML(edge.id)}" aria-label="Remove thread"/>`;
    }).join('');
    $('#wallConnections').innerHTML = state.connections.map(edge => {
      const a = state.memories.find(m => m.id === edge.memory_a_id), b = state.memories.find(m => m.id === edge.memory_b_id);
      return `<button class="connection-chip" type="button" data-remove-thread="${escapeHTML(edge.id)}">${escapeHTML((a?.caption || 'Memory').slice(0, 22))} ↔ ${escapeHTML((b?.caption || 'Memory').slice(0, 22))} ×</button>`;
    }).join('');
  }
  function localLoad() {
    const memories = localRead(localKey, []), connections = localRead(localThreadsKey, []);
    state.memories = Array.isArray(memories) ? memories : [];
    state.connections = Array.isArray(connections) ? connections : [];
    state.shared = false;
    setStatus('Private preview · pins and small photos save only on this device. Add your Supabase URL and key to share with Val.', 'local');
    setBoardControls(true);
    render();
  }
  async function remoteLoad() {
    if (!configured) return localLoad();
    setBoardControls(false);
    setStatus('Opening the shared board…');
    try {
      const board = encodeURIComponent(config.boardId);
      const [memories, connections] = await Promise.all([
        api(`/rest/v1/memories?select=*&board_id=eq.${board}&order=created_at.asc`),
        api(`/rest/v1/connections?select=*&board_id=eq.${board}`)
      ]);
      state.memories = memories.map(memory => ({ ...memory, image_url: memory.image_path ? publicImageUrl(memory.image_path) : null }));
      state.connections = connections;
      state.shared = true;
      setBoardControls(true);
      setStatus('Shared board is live · posts are anonymous, so anyone with this page can view or change its pins.');
      render();
    } catch (error) {
      state.shared = false; state.memories = []; state.connections = [];
      setBoardControls(false);
      setStatus(`${error.message} Check the Supabase URL, publishable/anon key, board UUID, and SQL setup.`, 'error');
      render();
    }
  }

  function saveLocal() {
    if (!localWrite(localKey, state.memories) || !localWrite(localThreadsKey, state.connections)) {
      setStatus('This browser is low on storage. Remove a large photo or connect Supabase for shared storage.', 'error');
      return false;
    }
    return true;
  }
  async function compressPhoto(file) {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Choose a JPG, PNG, or WebP image.');
    if (file.size > 8 * 1024 * 1024) throw new Error('Choose an image smaller than 8 MB.');
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 1500 / Math.max(image.width, image.height));
    const canvasEl = document.createElement('canvas'); canvasEl.width = Math.round(image.width * scale); canvasEl.height = Math.round(image.height * scale);
    canvasEl.getContext('2d').drawImage(image, 0, 0, canvasEl.width, canvasEl.height); image.close?.();
    const blob = await new Promise((resolve, reject) => canvasEl.toBlob(value => value ? resolve(value) : reject(new Error('This photo could not be prepared.')), 'image/jpeg', .8));
    const dataUrl = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('This photo could not be read.')); reader.readAsDataURL(blob); });
    if (blob.size > 7.5 * 1024 * 1024) throw new Error('This image is still too large after resizing. Choose a smaller photo.');
    return { blob, dataUrl };
  }
  async function saveMemory(event) {
    event.preventDefault();
    const type = $('#memoryForm input[name="pinType"]:checked').value;
    const caption = $('#memoryCaption').value.trim();
    const file = $('#memoryImage').files[0];
    if (!caption) { $('#memoryCaption').focus(); toast(type === 'note' ? 'Add a little note first.' : 'Add a caption for this photo.'); return; }
    if (caption.length > 500) { toast('Keep each caption to 500 characters.'); return; }
    if (type === 'photo' && !file) { $('#memoryImage').focus(); toast('Choose a photo for this pin.'); return; }
    const saveButton = $('#saveMemory'); saveButton.disabled = true; saveButton.textContent = 'Pinning…';
    let path = null;
    try {
      const pinPosition = choosePosition();
      const id = crypto.randomUUID();
      const prepared = type === 'photo' ? await compressPhoto(file) : null;
      const creator = $('#memoryCreator').value;
      if (state.shared) {
        if (prepared) {
          path = `${config.boardId}/${id}/${id}.jpg`;
          await api('/storage/v1/object/memories/' + path.split('/').map(encodeURIComponent).join('/'), { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }, body: prepared.blob });
        }
        const body = { id, board_id: config.boardId, caption, image_path: path, creator_name: creator, ...pinPosition, card_color: $('input[name="paperColor"]:checked').value };
        await api('/rest/v1/memories', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify(body) });
        $('#memoryDialog').close(); $('#memoryForm').reset(); resetPhotoPreview(); await remoteLoad(); toast('A new little moment is on the wall.');
      } else {
        const memory = { id, caption, image_data: prepared?.dataUrl || null, creator_name: creator, created_at: new Date().toISOString(), card_color: $('input[name="paperColor"]:checked').value, ...pinPosition };
        state.memories.push(memory);
        if (!saveLocal()) { state.memories.pop(); return; }
        $('#memoryDialog').close(); $('#memoryForm').reset(); resetPhotoPreview(); render(); toast('Pinned to this device’s private preview.');
      }
    } catch (error) {
      if (path && state.shared) api('/storage/v1/object/memories', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [path] }) }).catch(() => {});
      setStatus(error.message, 'error');
    } finally { saveButton.disabled = false; saveButton.textContent = 'Pin this memory'; }
  }
  function resetPhotoPreview() { const image = $('#uploadPreview'); image.removeAttribute('src'); image.classList.remove('visible'); state.photoData = null; }
  function openMemoryDialog() { $('#memoryForm').reset(); resetPhotoPreview(); $('#memoryDialog').showModal(); }
  function onTypeChange() {
    const photo = $('#memoryForm input[name="pinType"]:checked').value === 'photo';
    $('#photoFields').hidden = !photo;
    $('#memoryCaptionLabel').textContent = photo ? 'Caption' : 'Your note';
    $('#memoryCaption').placeholder = photo ? 'A little caption for this moment…' : 'Write the little thing you want to remember…';
  }
  function previewUpload(event) {
    const file = event.target.files[0]; resetPhotoPreview(); if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) { event.target.value = ''; toast('Choose a JPG, PNG, or WebP under 8 MB.'); return; }
    const preview = $('#uploadPreview'); preview.src = URL.createObjectURL(file); preview.classList.add('visible');
  }

  async function persistPosition(memory, pin) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    memory.x_position = +(pin.offsetLeft / width * 100).toFixed(2);
    memory.y_position = +(pin.offsetTop / height * 100).toFixed(2);
    if (!state.shared) { saveLocal(); return; }
    try { await api(`/rest/v1/memories?id=eq.${encodeURIComponent(memory.id)}&board_id=eq.${encodeURIComponent(config.boardId)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ x_position: memory.x_position, y_position: memory.y_position }) }); }
    catch (error) { setStatus(`The pin moved on screen but did not sync: ${error.message}`, 'error'); }
  }
  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  function pointerDown(event) {
    if (event.button !== 0) return;
    const grip = event.target.closest('.pin-drag'); if (!grip) return;
    const pin = grip.closest('.memory-pin'), memory = state.memories.find(item => item.id === pin.dataset.id); if (!pin || !memory) return;
    event.preventDefault(); grip.setPointerCapture(event.pointerId);
    state.drag = { pointerId: event.pointerId, grip, pin, memory, startX: event.clientX, startY: event.clientY, left: pin.offsetLeft, top: pin.offsetTop };
  }
  function pointerMove(event) {
    const drag = state.drag; if (!drag || drag.pointerId !== event.pointerId) return;
    const rect = canvas.getBoundingClientRect();
    drag.pin.style.left = `${clamp(drag.left + event.clientX - drag.startX, 6, canvas.clientWidth - drag.pin.offsetWidth - 6)}px`;
    drag.pin.style.top = `${clamp(drag.top + event.clientY - drag.startY, 8, canvas.clientHeight - drag.pin.offsetHeight - 8)}px`;
    drawThreads();
  }
  async function pointerUp(event) { if (!state.drag || state.drag.pointerId !== event.pointerId) return; const drag = state.drag; state.drag = null; await persistPosition(drag.memory, drag.pin); drawThreads(); }
  async function nudgePin(event) {
    const grip = event.target.closest('.pin-drag'); if (!grip || !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault(); const pin = grip.closest('.memory-pin'), memory = state.memories.find(item => item.id === pin.dataset.id); if (!memory) return;
    const step = event.shiftKey ? 30 : 14;
    const left = pin.offsetLeft + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0);
    const top = pin.offsetTop + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0);
    pin.style.left = `${clamp(left, 6, canvas.clientWidth - pin.offsetWidth - 6)}px`;
    pin.style.top = `${clamp(top, 8, canvas.clientHeight - pin.offsetHeight - 8)}px`;
    await persistPosition(memory, pin); drawThreads();
  }

  async function connectPins(id) {
    if (!state.connectFrom) { state.connectFrom = id; render(); toast('Now choose the other memory.'); return; }
    const first = state.connectFrom; state.connectFrom = null;
    if (first === id) { render(); return; }
    const found = state.connections.find(edge => (edge.memory_a_id === first && edge.memory_b_id === id) || (edge.memory_a_id === id && edge.memory_b_id === first));
    if (found) { render(); toast('Those two memories already have a thread.'); return; }
    try {
      if (state.shared) {
        await api('/rest/v1/connections', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify({ board_id: config.boardId, memory_a_id: first, memory_b_id: id }) });
        await remoteLoad();
      } else {
        state.connections.push({ id: crypto.randomUUID(), memory_a_id: first, memory_b_id: id }); saveLocal(); render();
      }
      toast('A little thread connects those memories.');
    } catch (error) { setStatus(error.message, 'error'); render(); }
  }
  async function removeConnection(id) {
    const edge = state.connections.find(item => item.id === id); if (!edge) return;
    try {
      if (state.shared) await api(`/rest/v1/connections?id=eq.${encodeURIComponent(id)}&board_id=eq.${encodeURIComponent(config.boardId)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      state.connections = state.connections.filter(item => item.id !== id); if (!state.shared) saveLocal(); render(); toast('Thread removed.');
    } catch (error) { setStatus(error.message, 'error'); }
  }
  async function deleteMemory(id) {
    const memory = state.memories.find(item => item.id === id); if (!memory || !confirm('Remove this memory from the board?')) return;
    try {
      if (state.shared) {
        if (memory.image_path) await api('/storage/v1/object/memories', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [memory.image_path] }) });
        await api(`/rest/v1/memories?id=eq.${encodeURIComponent(id)}&board_id=eq.${encodeURIComponent(config.boardId)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); await remoteLoad();
      } else {
        state.memories = state.memories.filter(item => item.id !== id); state.connections = state.connections.filter(edge => edge.memory_a_id !== id && edge.memory_b_id !== id); saveLocal(); render();
      }
      toast('Memory removed from the wall.');
    } catch (error) { setStatus(error.message, 'error'); }
  }

  function installHandlers() {
    $('#addMemory').addEventListener('click', openMemoryDialog);
    $('#wallConnect').addEventListener('click', () => { state.connectMode = !state.connectMode; state.connectFrom = null; render(); toast(state.connectMode ? 'Choose two memories to tie together.' : 'Thread mode closed.'); });
    $('#memoryForm').addEventListener('submit', saveMemory); $('#cancelMemory').addEventListener('click', () => $('#memoryDialog').close()); $('#closeMemoryDialog').addEventListener('click', () => $('#memoryDialog').close());
    document.querySelectorAll('#memoryForm input[name="pinType"]').forEach(input => input.addEventListener('change', onTypeChange));
    $('#memoryImage').addEventListener('change', previewUpload);
    $('#addPhotoButton').addEventListener('click', () => { $('#memoryForm input[value="photo"]').checked = true; onTypeChange(); $('#memoryImage').click(); });
    $('#pinLayer').addEventListener('pointerdown', pointerDown); $('#pinLayer').addEventListener('pointermove', pointerMove); $('#pinLayer').addEventListener('pointerup', pointerUp); $('#pinLayer').addEventListener('pointercancel', pointerUp); $('#pinLayer').addEventListener('keydown', nudgePin);
    $('#pinLayer').addEventListener('click', event => {
      const remove = event.target.closest('[data-delete]'); if (remove) { deleteMemory(remove.dataset.delete); return; }
      const select = event.target.closest('[data-select-pin]'); if (select && state.connectMode) connectPins(select.dataset.selectPin);
      const image = event.target.closest('[data-preview]'); if (image) { $('#previewImage').src = image.src; $('#previewCaption').textContent = image.alt; $('#photoPreview').showModal(); }
    });
    $('#threadLayer').addEventListener('click', event => { const path = event.target.closest('[data-thread]'); if (path) removeConnection(path.dataset.thread); });
    $('#wallConnections').addEventListener('click', event => { const button = event.target.closest('[data-remove-thread]'); if (button) removeConnection(button.dataset.removeThread); });
    $('#closePreview').addEventListener('click', () => $('#photoPreview').close());
    window.addEventListener('resize', () => { canvasMetrics(); drawThreads(); });
  }
  function init() {
    installHandlers(); onTypeChange();
    if (!configured) { localLoad(); return; }
    remoteLoad();
  }
  init();
})();
