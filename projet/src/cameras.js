'use strict';
// Les 3 caméras du direct. Chaque bouton CAM correspond à une scène OBS : une scène que tu as déjà,
// ou une scène « Caméra 1 / 2 / 3 » que l'appli crée avec la caméra choisie et l'habillage par-dessus.
const { isInternalName } = require('./playback');
const COUNT = 3;
const DSHOW = 'dshow_input';
const NOT_VIDEO = /wasapi|pulse|coreaudio|audio|text|color_source|image_source|slideshow/i;

class Cameras {
  constructor({ obs, config, save, putOverlay }) {
    Object.assign(this, { obs, config, save, putOverlay });
    const old = Array.isArray(config.cameras) ? config.cameras : [];
    config.cameras = Array.from({ length: COUNT }, (_, i) => Object.assign({ name: '', src: '', scene: '', made: false, source: '' }, old[i]));
    // 2.0 : les noms viennent du rôle (plan large, équipe à domicile, équipe extérieure)
    if (!config.camRoles) { config.camRoles = 1; for (const c of config.cameras) c.name = ''; }
  }

  // Caméras branchées au PC : OBS donne la liste à travers une source « périphérique de capture vidéo »
  async devices(inputs) {
    let probe = inputs.find((i) => i.inputKind === DSHOW), temp = false;
    if (!probe) {
      const { inputKinds } = await this.obs.call('GetInputKindList', {}).catch(() => ({ inputKinds: [] }));
      if (!(inputKinds || []).includes(DSHOW)) return [];
      const { scenes } = await this.obs.call('GetSceneList');
      const host = scenes.map((s) => s.sceneName).find(isInternalName); if (!host) return [];
      await this.obs.call('CreateInput', { sceneName: host, inputName: 'ZAPP LIVE · Recherche caméras', inputKind: DSHOW, inputSettings: {}, sceneItemEnabled: false });
      probe = { inputName: 'ZAPP LIVE · Recherche caméras' }; temp = true;
    }
    try {
      const { propertyItems } = await this.obs.call('GetInputPropertiesListPropertyItems', { inputName: probe.inputName, propertyName: 'video_device_id' });
      return (propertyItems || []).filter((x) => x.itemValue && x.itemEnabled !== false).map((x) => ({ id: String(x.itemValue), name: String(x.itemName) }));
    } finally { if (temp) await this.obs.call('RemoveInput', { inputName: probe.inputName }).catch(() => {}); }
  }

  async choices() {
    if (!this.obs.connected) throw new Error('OBS n’est pas connecté');
    const { inputs } = await this.obs.call('GetInputList');
    const { list } = await this.obs.scenes();
    const mine = this.config.cameras.filter((c) => c.made).map((c) => c.scene);
    return {
      devices: await this.devices(inputs).catch(() => []),
      inputs: inputs.filter((i) => !NOT_VIDEO.test(i.inputKind || '') && !isInternalName(i.inputName)).map((i) => i.inputName),
      scenes: list.filter((n) => !isInternalName(n) && !mine.includes(n)),
    };
  }

  // Une caméra USB ou une carte d'acquisition ne s'ouvre qu'une fois : si OBS l'utilise déjà, on reprend sa source
  async inputForDevice(id) {
    const { inputs } = await this.obs.call('GetInputList');
    for (const i of inputs.filter((x) => x.inputKind === DSHOW)) {
      const r = await this.obs.call('GetInputSettings', { inputName: i.inputName }).catch(() => null);
      if (r && (r.inputSettings || {}).video_device_id === id) return i.inputName;
    }
    return null;
  }

  async set(i, { name, src, label }) {
    const cam = this.config.cameras[i]; if (!cam) throw new Error('Caméra inconnue');
    if (name !== undefined) cam.name = String(name).trim().slice(0, 18);
    if (src !== undefined && src !== cam.src) {
      if (!src) Object.assign(cam, { src: '', scene: '', made: false, source: '' });
      else {
        if (!this.obs.connected) throw new Error('OBS n’est pas connecté');
        const at = src.indexOf(':'), kind = src.slice(0, at), ref = src.slice(at + 1);
        if (kind === 'scene') Object.assign(cam, { src, scene: ref, made: false, source: '' });
        else if (kind === 'input' || kind === 'dev') await this.build(cam, i, kind, ref, String(label || '').slice(0, 60), src);
        else throw new Error('Choix de caméra inconnu');
      }
    }
    this.save();
  }

  // Mi-temps : les équipes changent de côté, CAM 2 et CAM 3 échangent leurs images (les noms restent aux équipes)
  swap() {
    const [, a, b] = this.config.cameras, pick = ({ src, scene, made, source }) => ({ src, scene, made, source });
    if (!a.scene || !b.scene) throw new Error('Choisis d’abord CAM 2 et CAM 3');
    const x = pick(a), y = pick(b);
    Object.assign(a, y); Object.assign(b, x); this.save();
  }

  async build(cam, i, kind, ref, label, src) {
    const { obs } = this;
    const { list } = await obs.scenes();
    let scene = cam.made && list.includes(cam.scene) ? cam.scene : '';
    if (!scene) {
      // OBS refuse une scène qui porte le nom d'une source
      const taken = [...list, ...(await obs.call('GetInputList')).inputs.map((x) => x.inputName)];
      scene = `Caméra ${i + 1}`;
      for (let n = 2; taken.includes(scene); n++) scene = `Caméra ${i + 1} (${n})`; // jamais dans une scène à toi
      await obs.call('CreateScene', { sceneName: scene });
    }
    const before = (await obs.call('GetSceneItemList', { sceneName: scene })).sceneItems || [];
    let input = kind === 'input' ? ref : await this.inputForDevice(ref), id;
    if (input) id = (await obs.call('CreateSceneItem', { sceneName: scene, sourceName: input, sceneItemEnabled: true })).sceneItemId;
    else {
      const { inputs } = await obs.call('GetInputList'), taken = inputs.map((x) => x.inputName), base = label || `Caméra ${i + 1} vidéo`;
      input = base; for (let n = 2; taken.includes(input) || list.includes(input) || input === scene; n++) input = `${base} (${n})`;
      id = (await obs.call('CreateInput', { sceneName: scene, inputName: input, inputKind: DSHOW, inputSettings: { video_device_id: ref }, sceneItemEnabled: true })).sceneItemId;
    }
    const v = await obs.call('GetVideoSettings'), W = v.baseWidth || 1920, H = v.baseHeight || 1080;
    await obs.call('SetSceneItemTransform', { sceneName: scene, sceneItemId: id, sceneItemTransform: { positionX: 0, positionY: 0, alignment: 5, boundsType: 'OBS_BOUNDS_SCALE_INNER', boundsAlignment: 0, boundsWidth: W, boundsHeight: H } }).catch(() => {});
    await obs.call('SetSceneItemIndex', { sceneName: scene, sceneItemId: id, sceneItemIndex: 0 }).catch(() => {});
    // la nouvelle image est en place : on retire seulement l'ancienne caméra posée par l'appli
    if (cam.made && cam.scene === scene) for (const it of before) if (it.sourceName === cam.source) await obs.call('RemoveSceneItem', { sceneName: scene, sceneItemId: it.sceneItemId }).catch(() => {});
    Object.assign(cam, { src, scene, made: true, source: input });
    await this.putOverlay(scene);
  }
}
module.exports = { Cameras };
