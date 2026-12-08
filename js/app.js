import { loadState, saveState, saveProject, deleteProject, getProject, recordActivity, saveSettings, exportState, importState } from "./storage.js";
import { createFocusTimer, formatDuration } from "./timer.js";
import { askAssistant } from "./ai-assistant.js";
import { renderProjectCards, renderCategoryFilters, renderPaletteResults, renderChat, showToast, showIframeFallback, hideIframeFallback } from "./ui-components.js";

let state = loadState();
let activeProjectId = null;
let selectedCategory = "Semua";
let listMode = false;
let noteSaveTimeout = null;

const $ = selector => document.querySelector(selector);
const dashboard = $("#dashboard-view");
const workspace = $("#workspace-view");
const projectGrid = $("#project-grid");
const continueGrid = $("#continue-grid");
const timerToggle = $("#timer-toggle");
const timerDisplay = $("#timer-display");
const chatMessages = $("#chat-messages");

function persist() {
  saveState(state);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $("#theme-select").value = theme;
  $("#theme-toggle").setAttribute("aria-label", `Tema saat ini ${theme}. Klik untuk mengganti tema.`);
}

function renderDashboard() {
  const query = $("#project-search").value.trim().toLocaleLowerCase("id");
  const matching = state.projects.filter(project => {
    const categoryMatches = selectedCategory === "Semua" || project.category === selectedCategory;
    const queryMatches = `${project.title} ${project.category} ${project.description}`.toLocaleLowerCase("id").includes(query);
    return categoryMatches && queryMatches;
  });
  const continuing = [...state.projects].filter(project => project.pinned || project.status === "in-progress" || project.status === "to-review")
    .sort((a, b) => Number(b.pinned) - Number(a.pinned)).slice(0, 3);
  renderProjectCards(continueGrid, continuing, { continueMode: true });
  renderProjectCards(projectGrid, matching);
  projectGrid.classList.toggle("is-list", listMode);
  $("#empty-state").classList.toggle("hidden", matching.length > 0);
  renderCategoryFilters($("#category-filters"), state.projects, selectedCategory, category => {
    selectedCategory = category;
    renderDashboard();
  });
  const categories = [...new Set(state.projects.map(project => project.category))];
  $("#category-options").replaceChildren(...categories.map(category => {
    const option = document.createElement("option");
    option.value = category;
    return option;
  }));
  const today = new Date().toISOString().slice(0, 10);
  const minutes = state.activities.filter(activity => activity.date === today).reduce((sum, item) => sum + item.seconds, 0);
  $("#today-minutes").textContent = minutes ? `${Math.floor(minutes / 60)} menit belajar hari ini ✦` : "";
  $("#grid-view-toggle").classList.toggle("is-selected", !listMode);
  $("#list-view-toggle").classList.toggle("is-selected", listMode);
}

function openModal(modal) {
  modal.classList.remove("hidden");
  const firstField = modal.querySelector("input:not([type=hidden]), textarea, select");
  if (firstField) firstField.focus();
}

function closeModals() {
  document.querySelectorAll(".modal-backdrop").forEach(modal => modal.classList.add("hidden"));
}

function safeProjectUrl(rawUrl) {
  const url = rawUrl.trim();
  if (!url) throw new Error("Alamat website belum diisi.");
  if (/^(https?:\/\/|\.{0,2}\/|\/|[a-zA-Z]:\\)/.test(url)) return url;
  throw new Error("Gunakan URL http(s) atau path lokal seperti ./materi/index.html.");
}

function showProjectForm(project = null) {
  const form = $("#project-form");
  form.reset();
  $("#project-id").value = project ? project.id : "";
  $("#project-modal-title").textContent = project ? "Edit tempat belajar" : "Tambah tempat belajar";
  $("#project-title").value = project ? project.title : "";
  $("#project-url").value = project ? project.url : "";
  $("#project-category").value = project ? project.category : "";
  $("#project-status").value = project ? project.status : "in-progress";
  $("#project-progress").value = project ? project.progress : 0;
  $("#progress-value").textContent = `${project ? project.progress : 0}%`;
  $("#project-review").value = project ? project.reviewDate : "";
  $("#project-description").value = project ? project.description : "";
  $("#project-note").value = project ? project.notes : "";
  $("#project-pinned").checked = project ? project.pinned : false;
  $("#project-delete").classList.toggle("hidden", !project);
  openModal($("#project-modal"));
}

function saveProjectForm(event) {
  event.preventDefault();
  try {
    const id = $("#project-id").value || `project-${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;
    const existing = getProject(state, id);
    const progress = Number($("#project-progress").value);
    const status = $("#project-status").value;
    const project = {
      id,
      title: $("#project-title").value.trim(),
      url: safeProjectUrl($("#project-url").value),
      category: $("#project-category").value.trim() || "Lainnya",
      description: $("#project-description").value.trim(),
      status,
      progress: status === "done" ? 100 : progress,
      notes: $("#project-note").value,
      reviewDate: $("#project-review").value,
      pinned: $("#project-pinned").checked,
      createdAt: existing ? existing.createdAt : new Date().toISOString()
    };
    saveProject(state, project);
    closeModals();
    renderDashboard();
    showToast(existing ? "Tempat belajar berhasil diperbarui." : "Tempat belajar baru sudah ditambahkan.");
    if (activeProjectId === id) refreshWorkspaceProject();
  } catch (error) {
    showToast(error.message, "error");
  }
}

function removeProject() {
  const id = $("#project-id").value;
  const project = getProject(state, id);
  if (!project || !window.confirm(`Hapus "${project.title}" beserta catatan dan chat-nya?`)) return;
  if (activeProjectId === id) timer.finish();
  deleteProject(state, id);
  if (activeProjectId === id) goToDashboard();
  closeModals();
  renderDashboard();
  showToast("Tempat belajar sudah dihapus.");
}

function refreshWorkspaceProject() {
  const project = getProject(state, activeProjectId);
  if (!project) return;
  $("#workspace-project-title").textContent = project.title;
  $("#project-notes").value = project.notes || "";
  updateNoteCount();
  renderCurrentChat();
}

function openWorkspace(projectId) {
  const project = getProject(state, projectId);
  if (!project) return;
  if (activeProjectId && activeProjectId !== projectId) {
    flushCurrentNotes();
    timer.finish();
  }
  activeProjectId = projectId;
  dashboard.classList.add("hidden");
  workspace.classList.remove("hidden");
  $("#workspace-content").classList.remove("drawer-closed");
  $("#drawer-toggle").setAttribute("aria-label", "Tutup panel kanan");
  $("#learning-frame").src = project.url;
  $("#iframe-open-link").onclick = () => openExternal(project);
  hideIframeFallback();
  window.clearTimeout(openWorkspace.fallbackTimer);
  openWorkspace.fallbackTimer = window.setTimeout(() => showIframeFallback(), 8500);
  refreshWorkspaceProject();
  timer.reset();
  timerToggle.textContent = "Mulai";
  $("#back-to-dashboard").focus();
}

function goToDashboard() {
  flushCurrentNotes();
  timer.finish();
  timerToggle.textContent = "Mulai";
  workspace.classList.add("hidden");
  dashboard.classList.remove("hidden");
  $("#learning-frame").src = "about:blank";
  window.clearTimeout(openWorkspace.fallbackTimer);
  activeProjectId = null;
  renderDashboard();
}

function openExternal(project = getProject(state, activeProjectId)) {
  if (!project) return;
  const opened = window.open(project.url, "_blank", "noopener,noreferrer");
  if (!opened) showToast("Tab baru diblokir browser. Izinkan pop-up atau salin URL dari pengaturan proyek.", "error");
}

function updateNoteCount() {
  const note = $("#project-notes").value;
  const words = note.trim() ? note.trim().split(/\s+/).length : 0;
  $("#notes-count").textContent = `${words} kata`;
}

function flushCurrentNotes() {
  window.clearTimeout(noteSaveTimeout);
  saveCurrentNotes();
}

function saveCurrentNotes() {
  if (!activeProjectId) return;
  const project = getProject(state, activeProjectId);
  if (!project) return;
  project.notes = $("#project-notes").value;
  saveState(state);
  $("#notes-save-status").textContent = "Tersimpan";
  window.setTimeout(() => { $("#notes-save-status").textContent = "Tersimpan otomatis"; }, 1200);
}

function setDrawerOpen(open) {
  $("#workspace-content").classList.toggle("drawer-closed", !open);
  $("#drawer-toggle").setAttribute("aria-label", open ? "Tutup panel kanan" : "Buka panel kanan");
}

function renderCurrentChat() {
  const messages = state.chats[activeProjectId] || [];
  renderChat(chatMessages, messages, saveChatReplyToNotes);
}

function saveChatReplyToNotes(content) {
  const project = getProject(state, activeProjectId);
  if (!project) return;
  project.notes = `${project.notes ? `${project.notes}\n\n` : ""}${content}`;
  $("#project-notes").value = project.notes;
  saveState(state);
  updateNoteCount();
  showToast("Balasan AI ditambahkan ke catatan.");
}

async function sendChat(prompt) {
  const project = getProject(state, activeProjectId);
  if (!project || !prompt.trim()) return;
  const messages = state.chats[activeProjectId] || [];
  messages.push({ role: "user", content: prompt.trim() });
  state.chats[activeProjectId] = messages;
  persist();
  $("#chat-input").value = "";
  renderCurrentChat();
  const submit = $("#chat-form").querySelector("button");
  submit.disabled = true;
  submit.textContent = "…";
  try {
    const answer = await askAssistant({ prompt: prompt.trim(), project, settings: state.settings, history: messages.slice(0, -1) });
    messages.push({ role: "assistant", content: answer });
    persist();
    renderCurrentChat();
  } catch (error) {
    messages.push({ role: "assistant", content: error.message, error: true });
    persist();
    renderCurrentChat();
  } finally {
    submit.disabled = false;
    submit.textContent = "↑";
  }
}

const timer = createFocusTimer(seconds => {
  timerDisplay.textContent = formatDuration(seconds);
}, seconds => {
  if (activeProjectId) recordActivity(state, activeProjectId, seconds);
  renderDashboard();
  showToast(`Sesi fokus ${Math.round(seconds / 60)} menit sudah tercatat. Keren!`);
  timerToggle.textContent = "Mulai";
});

function openSettings() {
  $("#theme-select").value = state.settings.theme;
  $("#ai-provider").value = state.settings.aiProvider;
  $("#ai-key").value = state.settings.aiKey;
  $("#ai-model").value = state.settings.aiModel || (state.settings.aiProvider === "gemini" ? "gemini-2.0-flash" : "gpt-4o-mini");
  $("#ai-endpoint").value = state.settings.aiEndpoint;
  updateEndpointVisibility();
  openModal($("#settings-modal"));
}

function updateEndpointVisibility() {
  $("#ai-endpoint-label").classList.toggle("hidden", $("#ai-provider").value !== "openai");
  if (!$("#ai-model").value) $("#ai-model").value = $("#ai-provider").value === "gemini" ? "gemini-2.0-flash" : "gpt-4o-mini";
}

function saveSettingsForm(event) {
  event.preventDefault();
  saveSettings(state, {
    theme: $("#theme-select").value,
    aiProvider: $("#ai-provider").value,
    aiKey: $("#ai-key").value.trim(),
    aiModel: $("#ai-model").value.trim(),
    aiEndpoint: $("#ai-endpoint").value.trim()
  });
  applyTheme(state.settings.theme);
  closeModals();
  showToast("Pengaturan sudah disimpan.");
}

function openPalette() {
  renderPaletteResults($("#palette-results"), state.projects, "");
  $("#palette-input").value = "";
  openModal($("#palette-modal"));
  $("#palette-input").focus();
}

function handleGlobalKeys(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    openPalette();
  } else if (event.key === "Escape") {
    closeModals();
  } else if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
    event.preventDefault();
    $("#project-search").focus();
  }
}

function bindEvents() {
  $("#project-form").addEventListener("submit", saveProjectForm);
  $("#project-delete").addEventListener("click", removeProject);
  $("#project-progress").addEventListener("input", event => { $("#progress-value").textContent = `${event.target.value}%`; });
  $("#add-project-open").addEventListener("click", () => showProjectForm());
  $("#settings-open").addEventListener("click", openSettings);
  $("#settings-form").addEventListener("submit", saveSettingsForm);
  $("#ai-provider").addEventListener("change", () => {
    const model = $("#ai-model").value.trim();
    if (model === "gemini-2.0-flash" || model === "gpt-4o-mini" || !model) {
      $("#ai-model").value = $("#ai-provider").value === "gemini" ? "gemini-2.0-flash" : "gpt-4o-mini";
    }
    updateEndpointVisibility();
  });
  $("#export-data").addEventListener("click", () => exportState(state));
  $("#import-data").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      if (!window.confirm("Import akan mengganti data yang tersimpan sekarang. Lanjutkan?")) return;
      state = await importState(file);
      applyTheme(state.settings.theme);
      renderDashboard();
      closeModals();
      showToast("Backup berhasil diimpor.");
    } catch (error) {
      showToast(`Import gagal: ${error.message}`, "error");
    } finally {
      event.target.value = "";
    }
  });
  $("#theme-toggle").addEventListener("click", () => {
    const themes = ["light", "dark", "sepia"];
    const next = themes[(themes.indexOf(state.settings.theme) + 1) % themes.length];
    saveSettings(state, { theme: next });
    applyTheme(next);
  });
  $("#project-search").addEventListener("input", renderDashboard);
  $("#grid-view-toggle").addEventListener("click", () => { listMode = false; renderDashboard(); });
  $("#list-view-toggle").addEventListener("click", () => { listMode = true; renderDashboard(); });
  $("#project-grid").addEventListener("click", event => {
    const action = event.target.closest("[data-action]");
    if (!action) return;
    if (action.dataset.action === "open") openWorkspace(action.dataset.id);
    if (action.dataset.action === "edit") showProjectForm(getProject(state, action.dataset.id));
  });
  $("#continue-grid").addEventListener("click", event => {
    const card = event.target.closest('[data-action="open"]');
    if (card) openWorkspace(card.dataset.id);
  });
  $("#continue-grid").addEventListener("keydown", event => {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches(".continue-card")) {
      event.preventDefault();
      openWorkspace(event.target.dataset.id);
    }
  });
  $("#back-to-dashboard").addEventListener("click", goToDashboard);
  $("#home-link").addEventListener("click", event => { event.preventDefault(); goToDashboard(); });
  $("#open-external").addEventListener("click", () => openExternal());
  $("#drawer-toggle").addEventListener("click", () => setDrawerOpen($("#workspace-content").classList.contains("drawer-closed")));
  $("#drawer-close").addEventListener("click", () => setDrawerOpen(false));
  $("#notes-tab").addEventListener("click", () => selectDrawerTab("notes"));
  $("#ai-tab").addEventListener("click", () => selectDrawerTab("ai"));
  $("#project-notes").addEventListener("input", () => {
    updateNoteCount();
    $("#notes-save-status").textContent = "Menyimpan...";
    window.clearTimeout(noteSaveTimeout);
    noteSaveTimeout = window.setTimeout(saveCurrentNotes, 350);
  });
  $("#timer-toggle").addEventListener("click", () => {
    if (timer.isRunning()) {
      timer.pause();
      timerToggle.textContent = "Lanjut";
    } else {
      timer.start();
      timerToggle.textContent = "Jeda";
    }
  });
  $("#timer-finish").addEventListener("click", () => {
    const elapsed = timer.finish();
    timerToggle.textContent = "Mulai";
    if (!elapsed) showToast("Mulai timer dulu, lalu selesaikan sesi saat siap.", "error");
  });
  $("#chat-form").addEventListener("submit", event => { event.preventDefault(); sendChat($("#chat-input").value); });
  document.querySelectorAll(".quick-prompts button").forEach(button => button.addEventListener("click", () => {
    selectDrawerTab("ai");
    sendChat(button.dataset.prompt);
  }));
  $("#open-palette").addEventListener("click", openPalette);
  $("#palette-input").addEventListener("input", event => renderPaletteResults($("#palette-results"), state.projects, event.target.value));
  $("#palette-results").addEventListener("click", event => {
    const result = event.target.closest(".palette-result");
    if (result) {
      closeModals();
      openWorkspace(result.dataset.id);
    }
  });
  document.querySelectorAll("[data-close-modal]").forEach(button => button.addEventListener("click", closeModals));
  document.querySelectorAll(".modal-backdrop").forEach(backdrop => backdrop.addEventListener("click", event => {
    if (event.target === backdrop) closeModals();
  }));
  document.addEventListener("keydown", handleGlobalKeys);
  $("#iframe-help-dismiss").addEventListener("click", hideIframeFallback);
  $("#learning-frame").addEventListener("load", () => {
    if ($("#learning-frame").src !== "about:blank") {
      window.clearTimeout(openWorkspace.fallbackTimer);
      openWorkspace.fallbackTimer = window.setTimeout(showIframeFallback, 1400);
    }
  });
}

function selectDrawerTab(tab) {
  const notesActive = tab === "notes";
  $("#notes-tab").classList.toggle("is-active", notesActive);
  $("#notes-tab").setAttribute("aria-selected", String(notesActive));
  $("#ai-tab").classList.toggle("is-active", !notesActive);
  $("#ai-tab").setAttribute("aria-selected", String(!notesActive));
  $("#notes-panel").classList.toggle("hidden", !notesActive);
  $("#ai-panel").classList.toggle("hidden", notesActive);
}

applyTheme(state.settings.theme);
bindEvents();
renderDashboard();
