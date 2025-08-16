(() => {
  const STORAGE_KEYS = {
    MODE: "qna.mode",                 // "global" | "perSite"
    GLOBAL_NOTE: "qna.note.global",
    SITE_NOTE_PREFIX: "qna.note.site:", // + hostname
    UI: "qna.ui"                      // { top,left,width,height,visible }
  };

  // Create UI once per page
  let container = document.getElementById("qna-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "qna-container";
    container.innerHTML = `
      <div id="qna-frame">
        <div id="qna-header">
          <div id="qna-title">// Quick Notes</div>
          <div id="qna-controls">
            <button class="qna-btn" id="qna-mode">Global</button>
            <button class="qna-btn" id="qna-min">–</button>
            <button class="qna-btn" id="qna-close">×</button>
          </div>
        </div>
        <textarea id="qna-text" placeholder="Write notes here... (autosaves)"></textarea>
        <div id="qna-footer">
          <span id="qna-status">Saved</span>
          <span id="qna-hint">Alt+N to toggle</span>
        </div>
        <div id="qna-resizer"></div>
      </div>
    `;
    document.documentElement.appendChild(container);
  }

  const frame = container.querySelector("#qna-frame");
  const header = container.querySelector("#qna-header");
  const textEl = container.querySelector("#qna-text");
  const statusEl = container.querySelector("#qna-status");
  const modeBtn = container.querySelector("#qna-mode");
  const minBtn = container.querySelector("#qna-min");
  const closeBtn = container.querySelector("#qna-close");
  const resizer = container.querySelector("#qna-resizer");

  // Utilities
  const hostname = location.hostname;
  const siteKey = STORAGE_KEYS.SITE_NOTE_PREFIX + hostname;

  const get = (keys) => new Promise(res => chrome.storage.sync.get(keys, res));
  const set = (obj) => new Promise(res => chrome.storage.sync.set(obj, res));

  async function loadState() {
    const { [STORAGE_KEYS.MODE]: mode = "global",
            [STORAGE_KEYS.UI]: ui = {} } = await get([STORAGE_KEYS.MODE, STORAGE_KEYS.UI]);

    modeBtn.textContent = mode === "global" ? "Global" : "Per-site";

    // Load note
    const key = mode === "global" ? STORAGE_KEYS.GLOBAL_NOTE : siteKey;
    const got = await get([key]);
    textEl.value = got[key] || "";

    // Restore UI
    const { top = 64, left = null, width = 360, height = 260, visible = false, minimized = false } = ui || {};
    container.style.top = (typeof top === "number" ? top : 64) + "px";
    if (typeof left === "number") container.style.left = left + "px";
    container.style.width = width + "px";
    container.style.height = height + "px";
    container.style.display = visible ? "block" : "none";
    textEl.style.display = minimized ? "none" : "block";
    minBtn.textContent = minimized ? "+" : "–";
    setStatus("Ready");
  }

  function setStatus(msg) {
    statusEl.textContent = msg;
  }

  // Autosave (debounced)
  let saveTimer;
  async function saveNote() {
    setStatus("Saving…");
    const { [STORAGE_KEYS.MODE]: mode = "global" } = await get([STORAGE_KEYS.MODE]);
    const key = mode === "global" ? STORAGE_KEYS.GLOBAL_NOTE : siteKey;
    await set({ [key]: textEl.value });
    setStatus("Saved");
  }
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNote, 400);
  }

  // Dragging
  let drag = null;
  header.addEventListener("mousedown", (e) => {
    if (e.target.closest(".qna-btn")) return; // don't drag when clicking buttons
    const rect = container.getBoundingClientRect();
    drag = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    document.addEventListener("mousemove", onDrag);
    document.addEventListener("mouseup", stopDrag);
  });
  function onDrag(e) {
    if (!drag) return;
    container.style.left = Math.max(6, e.clientX - drag.dx) + "px";
    container.style.top = Math.max(6, e.clientY - drag.dy) + "px";
  }
  async function stopDrag() {
    if (!drag) return;
    drag = null;
    document.removeEventListener("mousemove", onDrag);
    document.removeEventListener("mouseup", stopDrag);
    await persistUI();
  }

  // Resizing
  let resizing = null;
  resizer.addEventListener("mousedown", (e) => {
    const rect = container.getBoundingClientRect();
    resizing = { startX: e.clientX, startY: e.clientY, w: rect.width, h: rect.height };
    document.addEventListener("mousemove", onResize);
    document.addEventListener("mouseup", stopResize);
  });
  function onResize(e) {
    if (!resizing) return;
    const nw = Math.max(260, resizing.w + (e.clientX - resizing.startX));
    const nh = Math.max(160, resizing.h + (e.clientY - resizing.startY));
    container.style.width = nw + "px";
    container.style.height = nh + "px";
  }
  async function stopResize() {
    if (!resizing) return;
    resizing = null;
    document.removeEventListener("mousemove", onResize);
    document.removeEventListener("mouseup", stopResize);
    await persistUI();
  }

  async function persistUI(extra = {}) {
    const rect = container.getBoundingClientRect();
    const ui = {
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      visible: container.style.display !== "none",
      minimized: textEl.style.display === "none",
      ...extra
    };
    await set({ [STORAGE_KEYS.UI]: ui });
  }

  // Buttons
  modeBtn.addEventListener("click", async () => {
    const { [STORAGE_KEYS.MODE]: mode = "global" } = await get([STORAGE_KEYS.MODE]);
    const next = mode === "global" ? "perSite" : "global";
    await set({ [STORAGE_KEYS.MODE]: next });
    modeBtn.textContent = next === "global" ? "Global" : "Per-site";
    await saveNote(); // save current before switching
    await loadState(); // reload content for new mode
  });

  minBtn.addEventListener("click", async () => {
    const minimized = textEl.style.display !== "none";
    textEl.style.display = minimized ? "none" : "block";
    minBtn.textContent = minimized ? "+" : "–";
    await persistUI();
  });

  closeBtn.addEventListener("click", async () => {
    container.style.display = "none";
    await persistUI({ visible: false });
  });

  // Input save
  textEl.addEventListener("input", scheduleSave);

  // Keyboard in note
  textEl.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      saveNote();
    }
    if (e.key === "Escape") {
      closeBtn.click();
    }
  });

  // Messages from background (toggle)
  chrome.runtime.onMessage.addListener(async (msg) => {
    if (msg?.type === "TOGGLE_NOTES") {
      const visible = container.style.display !== "none";
      container.style.display = visible ? "none" : "block";
      if (!visible) textEl.focus();
      await persistUI({ visible: !visible });
    }
  });

  // Initial
  loadState();
})();
