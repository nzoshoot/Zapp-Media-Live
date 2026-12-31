// Faux OBS (WebSocket v5) pour tester TABLO sans OBS : scènes, sources, capture, tampon de relecture,
// sources média (durée, curseur, vitesse, fin de lecture).
const { WebSocketServer } = require('ws');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function createMock({ port = 4455, password = 'secret123', image, replayBuffer = true, replayMs = 30000, adMs = 3000, quiet = false, replayFile = '', saveDelayMs = 200 } = {}) {
  const IMAGE = fs.readFileSync(image || require('./image-tableau').image).toString('base64');
  const sha = (s) => crypto.createHash('sha256').update(s).digest('base64');
  const st = {
    current: 'Plan large',
    scenes: { 'Plan large': [], 'Cam 2 — Banc': [], 'Cam 3 — Tableau': [], 'Mi-temps': [] },
    inputs: { 'Cam Tableau': { kind: 'dshow_input', settings: {} }, 'Cam 1 Sony': { kind: 'dshow_input', settings: {} } },
    key: 'cle-secrete-test', net: { bytes: 0, step: 750000, total: 0, skip: 0, lose: 0, enc: 0, encSkip: 0 }, sound: undefined, // sound : niveau envoyé 20 fois par seconde (1 = maximum)
    media: {}, outputs: [], rbActive: false, rbEnabled: replayBuffer, saved: 0, log: [], history: ['Plan large'],
  };
  let itemSeq = 1;
  const wss = new WebSocketServer({ port });
  const emit = (eventType, eventData) => { for (const c of wss.clients) c.send(JSON.stringify({ op: 5, d: { eventType, eventIntent: 1, eventData } })); };
  const endTimers = {};
  const stopOutput = (stream) => { st.outputs = st.outputs.filter((k) => /rtmp|whip|srt/.test(k) !== stream); emit(stream ? 'StreamStateChanged' : 'RecordStateChanged', { outputActive: false, outputState: 'OBS_WEBSOCKET_OUTPUT_STOPPED' }); };
  const meters = setInterval(() => { if (st.sound !== undefined) emit('InputVolumeMeters', { inputs: [{ inputName: 'Micro', inputLevelsMul: [[st.sound / 2, st.sound, 0.5], [st.sound / 2, st.sound, 0.5]] }] }); }, 50); meters.unref();
  function schedulePlay(name) {
    const m = st.media[name]; clearTimeout(endTimers[name]);
    m.state = 'OBS_MEDIA_STATE_PLAYING'; m.playStart = Date.now();
    const ms = ((m.duration - m.cursor) * 100) / (m.speed || 100);
    endTimers[name] = setTimeout(() => { m.state = 'OBS_MEDIA_STATE_ENDED'; emit('MediaInputPlaybackEnded', { inputName: name }); }, ms);
  }
  wss.on('connection', (ws) => {
    const salt = crypto.randomBytes(8).toString('base64'), challenge = crypto.randomBytes(8).toString('base64');
    ws.send(JSON.stringify({ op: 0, d: { obsWebSocketVersion: '5.5.0', rpcVersion: 1, authentication: password ? { salt, challenge } : undefined } }));
    ws.on('message', (raw) => {
      const { op, d } = JSON.parse(raw);
      if (op === 1) {
        if (password && d.authentication !== sha(sha(password + salt) + challenge)) return ws.close(4009, 'Authentication failed');
        return ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }));
      }
      if (op !== 6) return;
      const q = d.requestData || {};
      const reply = (responseData = {}, ok = true, comment, code = 600) => ws.send(JSON.stringify({ op: 7, d: { requestType: d.requestType, requestId: d.requestId, requestStatus: { result: ok, code: ok ? 100 : code, comment }, responseData } }));
      st.log.push([d.requestType, q]);
      const names = Object.keys(st.scenes);
      if (st.refuse && st.refuse[d.requestType] > 0) { st.refuse[d.requestType]--; return reply({}, false, 'OBS occupé', 207); } // panne passagère demandée par un test
      switch (d.requestType) {
        case 'GetSceneList': return reply({ currentProgramSceneName: st.current, scenes: names.map((n, i) => ({ sceneName: n, sceneIndex: names.length - 1 - i })) });
        case 'GetCurrentProgramScene': return reply({ currentProgramSceneName: st.current, sceneName: st.current });
        case 'SetCurrentProgramScene':
          if (!st.scenes[q.sceneName]) return reply({}, false, 'Scène inconnue');
          st.current = q.sceneName; st.history.push(q.sceneName); reply();
          if (!quiet) console.log('[faux OBS] scène ->', st.current);
          { const sceneName = st.current; return st.fadeMs ? setTimeout(() => emit('CurrentProgramSceneChanged', { sceneName }), st.fadeMs) : emit('CurrentProgramSceneChanged', { sceneName }); } // le vrai OBS l'annonce à la fin de sa transition
        case 'SetSceneName': {
          if (!st.scenes[q.sceneName] || st.scenes[q.newSceneName]) return reply({}, false, 'Renommage impossible');
          st.scenes[q.newSceneName] = st.scenes[q.sceneName]; delete st.scenes[q.sceneName];
          if (st.current === q.sceneName) st.current = q.newSceneName;
          reply(); return emit('SceneNameChanged', { oldSceneName: q.sceneName, sceneName: q.newSceneName });
        }
        case 'SetInputName': {
          if (!st.inputs[q.inputName] || st.inputs[q.newInputName]) return reply({}, false, 'Renommage impossible');
          st.inputs[q.newInputName] = st.inputs[q.inputName]; delete st.inputs[q.inputName];
          for (const items of Object.values(st.scenes)) for (const it of items) if (it.source === q.inputName) it.source = q.newInputName;
          if (st.media && st.media[q.inputName]) { st.media[q.newInputName] = st.media[q.inputName]; delete st.media[q.inputName]; }
          reply(); return emit('InputNameChanged', { oldInputName: q.inputName, inputName: q.newInputName });
        }
        case 'CreateScene': if (st.scenes[q.sceneName] || st.inputs[q.sceneName]) return reply({}, false, 'A source already exists by that scene name.'); st.scenes[q.sceneName] = []; reply(); return emit('SceneCreated', { sceneName: q.sceneName });
        case 'GetInputList': return reply({ inputs: Object.entries(st.inputs).map(([n, v]) => ({ inputName: n, inputKind: v.kind })) });
        case 'CreateInput':
          if (st.inputs[q.inputName]) return reply({}, false, 'Existe déjà');
          st.inputs[q.inputName] = { kind: q.inputKind, settings: { ...q.inputSettings } };
          st.scenes[q.sceneName].push({ id: itemSeq, source: q.inputName, enabled: q.sceneItemEnabled !== false });
          return reply({ sceneItemId: itemSeq++ });
        case 'GetSceneItemId': {
          const it = (st.scenes[q.sceneName] || []).find((x) => x.source === q.sourceName);
          return it ? reply({ sceneItemId: it.id }) : reply({}, false, 'Introuvable');
        }
        case 'SetSceneItemEnabled': { const it = (st.scenes[q.sceneName] || []).find((x) => x.id === q.sceneItemId); if (it) it.enabled = q.sceneItemEnabled; return reply(); }
        case 'CreateSceneItem': {
          if (!st.scenes[q.sceneName] || !st.inputs[q.sourceName]) return reply({}, false, 'Introuvable');
          st.scenes[q.sceneName].push({ id: itemSeq, source: q.sourceName, enabled: q.sceneItemEnabled !== false });
          return reply({ sceneItemId: itemSeq++ });
        }
        case 'GetSceneItemList': return reply({ sceneItems: (st.scenes[q.sceneName] || []).map((x, i) => ({ sceneItemId: x.id, sourceName: x.source, sceneItemIndex: i, sceneItemEnabled: x.enabled !== false })) });
        case 'SetSceneItemIndex': {
          const arr = st.scenes[q.sceneName] || []; const i = arr.findIndex((x) => x.id === q.sceneItemId);
          if (i >= 0) { const [it] = arr.splice(i, 1); arr.splice(Math.min(q.sceneItemIndex, arr.length), 0, it); }
          return reply();
        }
        case 'RemoveSceneItem': { const arr = st.scenes[q.sceneName] || [], k = arr.findIndex((x) => x.id === q.sceneItemId); if (k >= 0) arr.splice(k, 1); return reply(); }
        case 'RemoveInput': delete st.inputs[q.inputName]; for (const n of names) st.scenes[n] = st.scenes[n].filter((x) => x.source !== q.inputName); return reply();
        case 'GetInputKindList': return reply({ inputKinds: ['dshow_input', 'ffmpeg_source', 'browser_source', 'image_source'] });
        case 'GetInputPropertiesListPropertyItems': return reply({ propertyItems: [{ itemName: 'Cam Link 4K', itemValue: 'Cam Link 4K:\\\\?\\usb#1', itemEnabled: true }, { itemName: 'USB Video', itemValue: 'USB Video:\\\\?\\usb#2', itemEnabled: true }] });
        case 'SetSceneItemTransform': return reply();
        case 'GetVideoSettings': return reply({ baseWidth: 1920, baseHeight: 1080, outputWidth: 1920, outputHeight: 1080 });
        case 'SetInputSettings': {
          const inp = st.inputs[q.inputName]; if (!inp) return reply({}, false, 'Source inconnue');
          Object.assign(inp.settings, q.inputSettings); reply();
          if (inp.kind === 'ffmpeg_source' && q.inputSettings.local_file) {
            const isReplay = /Replay/i.test(q.inputSettings.local_file);
            st.media[q.inputName] = { duration: 0, cursor: 0, speed: inp.settings.speed_percent || 100, state: 'OBS_MEDIA_STATE_OPENING' };
            setTimeout(() => { const m = st.media[q.inputName]; if (/illisible/.test(q.inputSettings.local_file)) { m.state = 'OBS_MEDIA_STATE_ENDED'; return; } m.duration = isReplay ? replayMs : adMs; schedulePlay(q.inputName); }, 120);
          }
          return;
        }
        case 'GetMediaInputStatus': { const m = st.media[q.inputName]; return m ? reply({ mediaState: m.state, mediaDuration: m.duration, mediaCursor: /PLAYING/.test(m.state) ? Math.min(m.duration, m.cursor + ((Date.now() - m.playStart) * m.speed) / 100) : m.cursor }) : reply({}, false, 'Pas de média'); }
        case 'SetMediaInputCursor': { const m = st.media[q.inputName]; if (m) { m.cursor = q.mediaCursor; if (m.state === 'OBS_MEDIA_STATE_PLAYING') schedulePlay(q.inputName); } return reply(); }
        case 'TriggerMediaInputAction': {
          const m = st.media[q.inputName]; reply();
          if (!m) return;
          if (/RESTART/.test(q.mediaAction)) { m.cursor = 0; schedulePlay(q.inputName); }
          else if (/PLAY/.test(q.mediaAction)) schedulePlay(q.inputName);
          else if (/PAUSE/.test(q.mediaAction)) { clearTimeout(endTimers[q.inputName]); m.state = 'OBS_MEDIA_STATE_PAUSED'; }
          else if (/STOP/.test(q.mediaAction)) { clearTimeout(endTimers[q.inputName]); m.state = 'OBS_MEDIA_STATE_STOPPED'; }
          return;
        }
        case 'GetCurrentSceneTransition': return reply({ transitionName: 'Fondu', transitionKind: 'fade_transition', transitionFixed: false, transitionDuration: 300 });
        case 'PressInputPropertiesButton': return reply();
        case 'GetReplayBufferStatus': return reply({ outputActive: st.rbActive });
        case 'StartReplayBuffer':
          if (!st.rbEnabled) return reply({}, false, 'Replay buffer is not available');
          st.rbActive = true; reply(); return emit('ReplayBufferStateChanged', { outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_STARTED' });
        case 'SaveReplayBuffer': {
          if (!st.rbActive) return reply({}, false, 'Replay buffer is not active');
          const f = st.replayFile || replayFile || `C:\\Users\\obs\\Videos\\Replay ${++st.saved}.mkv`; st.saved++; st.lastReplay = f; reply();
          return setTimeout(() => emit('ReplayBufferSaved', { savedReplayPath: f }), saveDelayMs);
        }
        case 'GetLastReplayBufferReplay': return reply({ savedReplayPath: st.lastReplay || '' });
        case 'GetOutputList': return reply({ outputs: [{ outputName: 'Replay Buffer', outputKind: 'replay_buffer', outputActive: st.rbActive }, ...st.outputs.map((k) => ({ outputName: k, outputKind: k, outputActive: true }))] });
        case 'GetInputSettings': { const i = st.inputs[q.inputName]; return i ? reply({ inputSettings: i.settings || {}, inputKind: i.kind }) : reply({}, false, 'Source introuvable'); }
        case 'GetInputMute': { const i = st.inputs[q.inputName]; return i && /dshow|wasapi/.test(i.kind) ? reply({ inputMuted: !!i.muted }) : reply({}, false, 'Pas de son sur cette source'); }
        case 'SetInputMute': { const i = st.inputs[q.inputName]; if (!i) return reply({}, false, 'Source introuvable'); const was = !!i.muted; i.muted = !!q.inputMuted; reply(); if (was !== i.muted) emit('InputMuteStateChanged', { inputName: q.inputName, inputMuted: i.muted }); return; }
        case 'GetStreamStatus': case 'GetRecordStatus': {
          const on = st.outputs.some((k) => (d.requestType === 'GetStreamStatus') === /rtmp|whip|srt/.test(k)), n = st.net;
          if (on && d.requestType === 'GetStreamStatus' && !n.stuck) { n.bytes += n.step; n.total += 100; n.skip += n.lose; }
          return reply({ outputActive: on, outputDuration: st.liveMs || 0, outputReconnecting: !!n.reco, outputCongestion: 0, outputBytes: n.bytes, outputTotalFrames: n.total, outputSkippedFrames: n.skip });
        }
        case 'GetStats': st.net.enc += 100; st.net.encSkip += st.net.slow || 0; return reply({ outputTotalFrames: st.net.enc, outputSkippedFrames: st.net.encSkip, renderTotalFrames: st.net.enc, renderSkippedFrames: 0, availableDiskSpace: st.disk || 250000 });
        case 'GetStreamServiceSettings': return reply({ streamServiceType: 'rtmp_common', streamServiceSettings: { service: 'YouTube - RTMPS', key: st.key } });
        case 'StartStream': case 'StartRecord': {
          const kind = d.requestType === 'StartStream' ? 'rtmp_output' : 'ffmpeg_muxer', ev = kind === 'rtmp_output' ? 'StreamStateChanged' : 'RecordStateChanged';
          reply();
          if (kind === 'rtmp_output' && !st.key) return setTimeout(() => emit(ev, { outputActive: false, outputState: 'OBS_WEBSOCKET_OUTPUT_STOPPED' }), 100);
          return setTimeout(() => { st.outputs.push(kind); emit(ev, { outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_STARTED' }); }, 300);
        }
        case 'StopStream': case 'StopRecord': reply(); return setTimeout(() => stopOutput(d.requestType === 'StopStream'), 200);
        // onShot peut ne rien rendre, comme le vrai OBS : 702 quand la source n'a pas d'image, 600 quand elle n'existe plus
        case 'GetSourceScreenshot': if (st.onShot) return st.onShot(q, (b, code) => (b ? reply({ imageData: `data:image/${q.imageFormat || 'jpg'};base64,` + b.toString('base64') }) : reply({}, false, 'Failed to render screenshot.', code || 702))); return reply({ imageData: 'data:image/jpeg;base64,' + IMAGE });
        default: return reply({}, false, 'Non simulé : ' + d.requestType);
      }
    });
  });
  const output = (list) => { st.outputs = list; emit('StreamStateChanged', { outputActive: list.length > 0 }); };
  return { st, emit, output, stopOutput, close: () => new Promise((r) => { for (const c of wss.clients) c.terminate(); wss.close(r); }) };
}

module.exports = { createMock };
if (require.main === module) {
  createMock({ port: Number(process.env.MOCK_PORT || 4455), password: process.env.MOCK_PW || 'secret123', image: process.env.MOCK_IMAGE });
  console.log(`[faux OBS] écoute sur ${process.env.MOCK_PORT || 4455}, mot de passe "${process.env.MOCK_PW || 'secret123'}"`);
}
