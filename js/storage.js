// All data stays in this browser's localStorage. No camera images are stored.
import { ACHIEVEMENTS } from './player-analytics.js';

const KEY = 'pushupBird.v1';
export const DEFAULT_SETTINGS = { music: 0.4, sfx: 0.7, muted: false, sensitivity: 1, kneeWarnings: true, cheatWarnings: true, skeleton: false };

const fresh = () => ({ version: 1, best: 0, totalReps: 0, history: [], achievements: {}, settings: { ...DEFAULT_SETTINGS } });

export class Store {
  constructor(backend) {
    try { this.backend = backend ?? globalThis.localStorage; } catch { this.backend = null; }
    this.data = fresh();
    try {
      const raw = this.backend?.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && d.version === 1 && Array.isArray(d.history)) {
          this.data = { ...fresh(), ...d, settings: { ...DEFAULT_SETTINGS, ...d.settings } };
        }
      }
    } catch { /* unreadable data: start clean */ }
    this.persistent = !!this.backend;
  }

  save() {
    try { this.backend.setItem(KEY, JSON.stringify(this.data)); this.persistent = true; }
    catch { this.persistent = false; }
  }

  get settings() { return this.data.settings; }
  setSetting(k, v) { this.data.settings[k] = v; this.save(); }

  addSession(summary, when = Date.now()) {
    const d = this.data;
    const previousBest = d.best;
    const newRecord = summary.mode === 'classic' && summary.score > previousBest;
    if (newRecord) d.best = summary.score;
    d.totalReps += summary.reps;
    d.history.push({ ...summary, when });
    d.history = d.history.slice(-200);
    const unlocked = ACHIEVEMENTS.filter((a) => !d.achievements[a.id] && a.test(summary));
    for (const a of unlocked) d.achievements[a.id] = when;
    this.save();
    return { previousBest, newRecord, unlocked };
  }

  export() { return JSON.stringify(this.data, null, 2); }

  clear() {
    const settings = this.data.settings;
    this.data = { ...fresh(), settings };
    this.save();
  }
}
