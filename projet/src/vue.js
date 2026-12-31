'use strict';
// Ce que filment les caméras, vu depuis l'iPhone : de petites images prises dans OBS.
// Une seule prise à la fois, partagée entre les téléphones, et de plus en plus espacées si OBS peine :
// l'aperçu ne doit jamais ralentir le direct.
class Vue {
  constructor({ obs }) { this.obs = obs; this.cache = new Map(); this.queue = Promise.resolve(); this.cost = 0; }

  get(scene, { width, quality, maxAge }) {
    const key = `${scene}@${width}`, c = this.cache.get(key);
    if (c && c.wait) return c.wait;
    if (c && Date.now() - c.at < Math.max(maxAge, this.cost * 10)) return Promise.resolve(c.buf);
    const wait = this.queue.then(async () => {
      const t = Date.now();
      try {
        const buf = await this.obs.screenshot(scene, width, quality);
        this.cost = this.cost * 0.6 + (Date.now() - t) * 0.4;
        this.cache.set(key, { buf, at: Date.now() });
        return buf;
      } catch (e) { this.cache.delete(key); throw e; }
    });
    this.cache.set(key, { wait });
    this.queue = wait.catch(() => {});
    if (this.cache.size > 12) for (const [k, v] of this.cache) if (!v.wait && Date.now() - v.at > 60000) this.cache.delete(k);
    return wait;
  }

  // La veille des caméras (src/veille.js) attend son tour dans la même file : une petite image sans perte, jamais gardée
  sonde(source, width) {
    const p = this.queue.then(async () => { const t = Date.now(), buf = await this.obs.screenshot(source, width, 80, 'png'); return { buf, ms: Date.now() - t }; });
    this.queue = p.catch(() => {}); return p;
  }
}
module.exports = { Vue };
