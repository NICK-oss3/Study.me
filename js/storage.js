import { defaultProjects } from "../data/default-projects.js";

const STORAGE_KEY = "ruang-belajar-state-v1";
const THEMES = ["light", "dark", "sepia"];
const STATUSES = ["in-progress", "to-review", "done"];

function createInitialState() {
  return {
    version: 1,
    projects: defaultProjects.map(project => ({ ...project })),
    activities: [],
    chats: {},
    settings: { theme: "light", aiProvider: "gemini", aiKey: "", aiModel: "gemini-2.0-flash", aiEndpoint: "https://api.openai.com/v1/chat/completions" }
  };
}

function normalizeState(candidate) {
  if (!candidate || typeof candidate !== "object" || !Array.isArray(candidate.projects)) {
    throw new Error("Format backup tidak valid: daftar proyek tidak ditemukan.");
  }
  const projects = candidate.projects.map((project, index) => {
    if (!project || typeof project !== "object" || typeof project.title !== "string" || typeof project.url !== "string") {
      throw new Error(`Data proyek nomor ${index + 1} tidak valid.`);
    }
    return {
      ...project,
      id: typeof project.id === "string" && project.id ? project.id : `project-${Date.now()}-${index}`,
      category: typeof project.category === "string" && project.category ? project.category : "Lainnya",
      description: typeof project.description === "string" ? project.description : "",
      notes: typeof project.notes === "string" ? project.notes : "",
      progress: Number.isFinite(Number(project.progress)) ? Math.max(0, Math.min(100, Number(project.progress))) : 0,
      status: STATUSES.includes(project.status) ? project.status : "in-progress",
      reviewDate: typeof project.reviewDate === "string" ? project.reviewDate : "",
      pinned: Boolean(project.pinned),
      createdAt: typeof project.createdAt === "string" ? project.createdAt : new Date().toISOString()
    };
  });
  const settings = candidate.settings && typeof candidate.settings === "object" ? candidate.settings : {};
  const theme = THEMES.includes(settings.theme) ? settings.theme : "light";
  return {
    version: 1,
    projects,
    activities: Array.isArray(candidate.activities) ? candidate.activities.filter(item => item && typeof item === "object") : [],
    chats: candidate.chats && typeof candidate.chats === "object" && !Array.isArray(candidate.chats) ? candidate.chats : {},
    settings: {
      theme,
      aiProvider: settings.aiProvider === "openai" ? "openai" : "gemini",
      aiKey: typeof settings.aiKey === "string" ? settings.aiKey : "",
      aiModel: typeof settings.aiModel === "string" ? settings.aiModel : "gemini-2.0-flash",
      aiEndpoint: typeof settings.aiEndpoint === "string" ? settings.aiEndpoint : "https://api.openai.com/v1/chat/completions"
    }
  };
}

export function loadState() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) {
      const initial = createInitialState();
      saveState(initial);
      return initial;
    }
    return normalizeState(JSON.parse(stored));
  } catch (error) {
    if (error instanceof SyntaxError) {
      console.error("Data ruang belajar tidak dapat dibaca.", error);
      const initial = createInitialState();
      saveState(initial);
      return initial;
    }
    throw error;
  }
}

export function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function exportState(state) {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `ruang-belajar-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export async function importState(file) {
  const parsed = JSON.parse(await file.text());
  const normalized = normalizeState(parsed);
  saveState(normalized);
  return normalized;
}

export function getProject(state, projectId) {
  return state.projects.find(project => project.id === projectId) || null;
}

export function saveProject(state, project) {
  const index = state.projects.findIndex(item => item.id === project.id);
  if (index === -1) state.projects.unshift(project);
  else state.projects[index] = project;
  saveState(state);
}

export function deleteProject(state, projectId) {
  state.projects = state.projects.filter(project => project.id !== projectId);
  state.activities = state.activities.filter(activity => activity.projectId !== projectId);
  delete state.chats[projectId];
  saveState(state);
}

export function recordActivity(state, projectId, seconds, date = new Date()) {
  if (!Number.isFinite(seconds) || seconds < 1) return;
  const day = date.toISOString().slice(0, 10);
  const existing = state.activities.find(item => item.projectId === projectId && item.date === day);
  if (existing) existing.seconds += Math.round(seconds);
  else state.activities.push({ projectId, date: day, seconds: Math.round(seconds) });
  saveState(state);
}

export function saveSettings(state, settings) {
  state.settings = { ...state.settings, ...settings, theme: THEMES.includes(settings.theme) ? settings.theme : state.settings.theme };
  saveState(state);
}
