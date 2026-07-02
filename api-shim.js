'use strict';
// Web 版 api 适配层 — 接口与 Electron preload.js 一致
const PROGRESS_KEY = 'jp-memo-progress';
window.api = {
  loadDecks: async () => (await fetch('data/decks.json')).json(),
  loadProgress: async () => {
    try { return JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}'); }
    catch (e) { return {}; }
  },
  saveProgress: async (data) => {
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(data)); return true; }
    catch (e) { return false; }
  }
};
