const MILLENNIUM_IS_CLIENT_MODULE = true, pluginName = "update-all-downloads";
(window.PLUGIN_LIST ||= {})[pluginName] ||= {};
window.MILLENNIUM_SIDEBAR_NAVIGATION_PANELS ||= {};

/*
 * Update All Downloads — Millennium plugin. This is the source: there is no build step.
 *
 * This file runs in Steam's hidden SharedJSContext. The visible library UI lives
 * in a separate window ("SP Desktop_uid0"), so everything we draw goes into that
 * window's document, not into `document` here.
 */
let PluginEntryPointMain = function () {
  return (function (exports, api) {
    "use strict";

    const LOG = "[UpdateAll]";
    const MAIN_WINDOW = "SP Desktop_uid0";
    const STYLE_ID = "uad-styles";
    const ROOT_ATTR = "data-uad-injected";
    const HEADER_RE = /^(Up Next|Scheduled|Unscheduled)\b/i;

    // ---------------------------------------------------------------- Steam API
    //
    // Matches Steam's own Downloads page code (steamui/sp.js):
    //  * Every SteamClient.Downloads call takes a client id as its 2nd argument
    //    ("0" = this PC, otherwise the remote PC picked in "Managing downloads for").
    //  * RegisterForDownloadItems hands back groups: [{ remote_client_id, item_data: [...] }].
    //  * The per-game download arrow on Up Next / Scheduled rows calls
    //    ResumeAppUpdate(appid, clientId), which moves that game to the top and starts it.

    const Downloads = () => window.SteamClient?.Downloads;
    const LOCAL_CLIENT = "0";
    const clientId = () => window.downloadsStore?.CurrentViewingRemoteClientID ?? LOCAL_CLIENT;

    let groups = new Map(); // remote_client_id -> item_data[] (only used without downloadsStore)
    const listeners = new Set();
    const notify = () => listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(LOG, e); } });

    function allItems() {
      const id = clientId();
      const fromStore = window.downloadsStore?.m_DownloadItems?.get?.(id);
      if (Array.isArray(fromStore)) return fromStore;
      return groups.get(String(id)) ?? [];
    }

    function needsAction(item) {
      // Not finished, and either waiting (Up Next / Scheduled / Unqueued) or paused.
      return item && item.appid && !item.completed && (!item.active || item.paused);
    }
    const pendingItems = () => allItems().filter(needsAction);

    let downloadSub = null;
    function subscribeDownloads() {
      if (downloadSub) return true;
      const store = window.downloadsStore;
      if (typeof store?.RegisterForDownloadItemsUpdate === "function") {
        downloadSub = store.RegisterForDownloadItemsUpdate(() => notify());
        console.log(LOG, "Using Steam's downloadsStore");
        return true;
      }
      const d = Downloads();
      if (typeof d?.RegisterForDownloadItems !== "function") return false;
      downloadSub = d.RegisterForDownloadItems((_isDownloading, data = []) => {
        for (const g of Array.isArray(data) ? data : []) {
          if (g && Array.isArray(g.item_data)) groups.set(String(g.remote_client_id ?? LOCAL_CLIENT), g.item_data);
        }
        notify();
      });
      console.log(LOG, "Using SteamClient.Downloads directly");
      return true;
    }

    function appName(appid) {
      try {
        const o = window.appStore?.GetAppOverviewByAppID?.(appid);
        if (o?.display_name) return o.display_name;
      } catch {}
      return `App ${appid}`;
    }

    // Order we want things to download in: current queue first, then scheduled
    // (soonest first), then anything else.
    function rank(item) {
      if (item.queue_index >= 0) return [0, item.queue_index];
      if (item.deferred_time) return [1, item.deferred_time];
      return [2, 0];
    }

    async function updateAll() {
      const d = Downloads();
      if (typeof d?.ResumeAppUpdate !== "function") throw new Error("SteamClient.Downloads.ResumeAppUpdate is not available");
      const id = clientId();

      const items = pendingItems().slice().sort((a, b) => {
        const [ga, va] = rank(a), [gb, vb] = rank(b);
        return ga - gb || va - vb;
      });

      // ResumeAppUpdate moves a game to the top of Up Next, so go through the list
      // backwards: the game we want first is moved to the top last.
      const results = [];
      for (const item of items.slice().reverse()) {
        const name = appName(item.appid);
        try {
          await d.ResumeAppUpdate(item.appid, id);
          results.push({ name, ok: true });
          console.log(LOG, `Queued ${name} (${item.appid})`);
        } catch (e) {
          console.error(LOG, `Failed to queue ${name} (${item.appid})`, e);
          results.push({ name, ok: false });
        }
        await new Promise((r) => setTimeout(r, 200)); // let Steam reorder between calls
      }

      // If downloads are paused globally, nothing will actually start.
      try {
        const overview = window.downloadsStore?.CurrentViewingDownloadOverview;
        if (!overview || overview.paused) await d.EnableAllDownloads?.(true, id);
      } catch (e) { console.warn(LOG, "EnableAllDownloads failed", e); }

      return results;
    }

    // ---------------------------------------------------------------- Styles

    const CSS = `
.uad-container { display: inline-flex; align-items: center; margin-left: 12px; vertical-align: middle; }
.uad-container--floating { position: fixed; top: 120px; right: 32px; z-index: 10001; margin: 0; }
.uad-button {
  display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; min-height: 30px;
  border: none; border-radius: 3px; cursor: pointer; white-space: nowrap; user-select: none;
  background: linear-gradient(135deg, #2a73ff, #1a5ae0); color: #fff;
  font-family: inherit; font-size: 13px; font-weight: 500; line-height: 1;
  box-shadow: 0 1px 3px rgba(0,0,0,.3); transition: filter .15s ease, transform .15s ease;
}
.uad-button:hover:not(:disabled) { filter: brightness(1.12); transform: translateY(-1px); }
.uad-button:disabled { background: rgba(255,255,255,.1); color: rgba(255,255,255,.35); cursor: default; box-shadow: none; transform: none; }
.uad-button--busy { pointer-events: none; }
.uad-button--done { background: #2e7d32 !important; color: #fff !important; }
.uad-icon { width: 16px; height: 16px; fill: currentColor; flex-shrink: 0; }
.uad-spinner { width: 13px; height: 13px; border: 2px solid rgba(255,255,255,.3); border-top-color: #fff; border-radius: 50%; animation: uad-spin .7s linear infinite; }
@keyframes uad-spin { to { transform: rotate(360deg); } }
.uad-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; background: #4caf50; color: #fff; font-size: 11px; font-weight: 700; }
.uad-badge--zero { background: rgba(255,255,255,.15); color: rgba(255,255,255,.7); }
.uad-toast {
  position: fixed; bottom: 24px; right: 24px; max-width: 350px; padding: 12px 20px; z-index: 10002;
  border-radius: 6px; border: 1px solid rgba(255,255,255,.1); border-left: 3px solid #2a73ff;
  background: rgba(30,35,40,.95); color: #fff; font-size: 13px; font-family: inherit;
  box-shadow: 0 4px 20px rgba(0,0,0,.5);
}
.uad-toast--success { border-left-color: #4caf50; }
.uad-toast--error { border-left-color: #f44336; }
`;

    const ICON_DOWNLOAD = '<svg class="uad-icon" viewBox="0 0 24 24"><path d="M12 16l-5-5h3V4h4v7h3l-5 5z"/><path d="M5 18h14v2H5z"/></svg>';
    const ICON_CHECK = '<svg class="uad-icon" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z"/></svg>';

    function ensureStyles(doc) {
      if (doc.getElementById(STYLE_ID)) return;
      const s = doc.createElement("style");
      s.id = STYLE_ID;
      s.textContent = CSS;
      (doc.head || doc.documentElement).appendChild(s);
    }

    function toast(doc, msg, kind = "info") {
      doc.querySelector(".uad-toast")?.remove();
      const t = doc.createElement("div");
      t.className = `uad-toast uad-toast--${kind}`;
      t.textContent = msg;
      doc.body.appendChild(t);
      setTimeout(() => t.remove(), 4000);
    }

    // ---------------------------------------------------------------- Button

    function createButton(doc) {
      let busy = false, done = false, destroyed = false;

      const root = doc.createElement("div");
      root.className = "uad-container";
      root.setAttribute(ROOT_ATTR, "true");

      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "uad-button";
      const icon = doc.createElement("span");
      const label = doc.createElement("span");
      const badge = doc.createElement("span");
      btn.append(icon, label, badge);
      root.appendChild(btn);

      function render() {
        if (destroyed) return;
        const n = pendingItems().length;
        badge.textContent = String(n);
        badge.className = n > 0 ? "uad-badge" : "uad-badge uad-badge--zero";
        btn.classList.toggle("uad-button--busy", busy);
        btn.classList.toggle("uad-button--done", done);
        if (busy) { icon.innerHTML = '<span class="uad-spinner"></span>'; label.textContent = "Updating..."; }
        else if (done) { icon.innerHTML = ICON_CHECK; label.textContent = "Done!"; }
        else { icon.innerHTML = ICON_DOWNLOAD; label.textContent = "Update All"; }
        btn.disabled = busy || done || n === 0;
        btn.title = n > 0 ? `Start updates for ${n} game${n === 1 ? "" : "s"}` : "No pending updates";
      }

      async function onClick() {
        if (busy || pendingItems().length === 0) return;
        busy = true; render();
        try {
          const results = await updateAll();
          const ok = results.filter((r) => r.ok).length;
          const bad = results.length - ok;
          if (bad === 0) toast(doc, `Started updates for ${ok} game${ok === 1 ? "" : "s"}`, "success");
          else toast(doc, `Started ${ok}, failed ${bad}. See the Steam console for details.`, "error");
          done = ok > 0 && bad === 0;
        } catch (e) {
          console.error(LOG, e);
          toast(doc, "Update All failed. See the Steam console for details.", "error");
        }
        busy = false; render();
        if (done) setTimeout(() => { done = false; render(); }, 2500);
      }

      btn.addEventListener("click", onClick);
      listeners.add(render);
      render();

      return {
        root,
        destroy() {
          destroyed = true;
          listeners.delete(render);
          root.remove();
        },
      };
    }

    // ---------------------------------------------------------------- Page detection

    function currentPath(win) {
      try {
        const store = window.SteamUIStore?.WindowStore;
        const p = store?.MainWindowInstance?.m_history?.location?.pathname
               ?? store?.SteamUIWindows?.[0]?.m_history?.location?.pathname;
        if (p) return p;
      } catch {}
      try { return win.location.pathname + win.location.hash; } catch { return ""; }
    }

    // Find a Downloads-page section header such as "Up Next (3)".
    function findQueueHeader(doc) {
      const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const t = node.data.trim();
          if (!t || t.length > 40) return NodeFilter.FILTER_SKIP;
          return HEADER_RE.test(t) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        },
      });
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        if (el && !el.closest(`[${ROOT_ATTR}]`) && el.offsetParent !== null) return el;
      }
      return null;
    }

    // ---------------------------------------------------------------- Window attach

    const attached = new WeakSet();

    function attachToWindow(popup) {
      const doc = popup?.m_popup?.document;
      const win = popup?.m_popup;
      if (!doc?.body || attached.has(doc)) return;
      attached.add(doc);
      ensureStyles(doc);
      console.log(LOG, "Attached to", popup.m_strName);

      let instance = null;
      let scheduled = false;

      function check() {
        scheduled = false;
        if (!doc.body) return;
        ensureStyles(doc);

        const path = currentPath(win);
        const routeSaysDownloads = /download/i.test(path);
        const routeKnown = !!path && /\/(library|store|routes)/i.test(path);

        if (routeKnown && !routeSaysDownloads) { remove(); return; }

        // Already sitting inline on the page: nothing to do.
        if (instance && doc.contains(instance.root) &&
            !instance.root.classList.contains("uad-container--floating")) return;

        const header = findQueueHeader(doc);
        const onDownloads = routeSaysDownloads || !!header;
        if (!onDownloads) { remove(); return; }

        if (instance && doc.contains(instance.root)) {
          // Already placed. Move from floating to inline if a header showed up.
          if (header && instance.root.classList.contains("uad-container--floating")) {
            instance.root.classList.remove("uad-container--floating");
            header.appendChild(instance.root);
          }
          return;
        }

        instance?.destroy();
        instance = createButton(doc);
        if (header) {
          header.appendChild(instance.root);
          console.log(LOG, "Button placed next to Downloads header");
        } else {
          instance.root.classList.add("uad-container--floating");
          doc.body.appendChild(instance.root);
          console.log(LOG, "Button placed floating on Downloads page");
        }
      }

      function remove() {
        if (instance) { instance.destroy(); instance = null; }
      }

      function schedule() {
        if (scheduled) return;
        scheduled = true;
        setTimeout(check, 400); // throttle: the Downloads page mutates constantly
      }

      const observer = new MutationObserver(schedule);
      observer.observe(doc.body, { childList: true, subtree: true });
      const interval = setInterval(schedule, 2000);
      schedule();

      cleanups.push(() => {
        observer.disconnect();
        clearInterval(interval);
        remove();
        doc.getElementById(STYLE_ID)?.remove();
      });

      try {
        win.addEventListener("unload", () => {
          observer.disconnect();
          clearInterval(interval);
        });
      } catch {}
    }

    const cleanups = [];

    function isMainWindow(popup) {
      return popup?.m_strName === MAIN_WINDOW || popup?.m_strName?.startsWith("SP Desktop");
    }

    async function start() {
      // Wait for Steam's services and the Downloads API.
      try { await window.App?.WaitForServicesInitialized?.(); } catch {}
      for (let i = 0; i < 60 && !subscribeDownloads(); i++) {
        await new Promise((r) => setTimeout(r, 1000));
      }
      if (!downloadSub) console.warn(LOG, "SteamClient.Downloads never became available");

      const Millennium = window.Millennium ?? api?.Millennium;
      const onWindow = (popup) => { if (isMainWindow(popup)) attachToWindow(popup); };

      try { onWindow(window.g_PopupManager?.GetExistingPopup?.(MAIN_WINDOW)); } catch (e) { console.warn(LOG, e); }
      try {
        for (const p of window.g_PopupManager?.m_mapPopups?.values?.() ?? []) onWindow(p);
      } catch {}

      if (typeof Millennium?.AddWindowCreateHook === "function") {
        Millennium.AddWindowCreateHook(onWindow);
      } else if (typeof window.g_PopupManager?.AddPopupCreatedCallback === "function") {
        window.g_PopupManager.AddPopupCreatedCallback(onWindow);
      } else {
        console.warn(LOG, "No window-create hook available; only the current main window is covered");
      }
    }

    const plugin = (api?.definePlugin ?? ((fn) => fn))(() => {
      console.log(LOG, "Plugin loaded");
      start().catch((e) => console.error(LOG, "Startup failed", e));
      return {
        icon: null,
        onDismount() {
          cleanups.forEach((fn) => { try { fn(); } catch {} });
          cleanups.length = 0;
          try { downloadSub?.unregister?.(); } catch {}
          listeners.clear();
          downloadSub = null;
          console.log(LOG, "Plugin unloaded");
        },
      };
    });

    exports.default = plugin;
    Object.defineProperty(exports, "__esModule", { value: true });
    return exports;
  })({}, window.MILLENNIUM_API);
};

(async () => {
  const n = PluginEntryPointMain();
  Object.assign(window.PLUGIN_LIST[pluginName], { ...n, __millennium_internal_plugin_name_do_not_use_or_change__: pluginName });
  const e = await n.default();
  if (e && e.title !== undefined && e.icon !== undefined && e.content !== undefined) {
    window.MILLENNIUM_SIDEBAR_NAVIGATION_PANELS[pluginName] = e;
  }
  MILLENNIUM_BACKEND_IPC.postMessage(1, { pluginName: pluginName });
})();
