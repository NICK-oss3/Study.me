const STATUS_LABELS = {
  "in-progress": "Lagi dijalanin",
  "to-review": "Perlu diulang",
  done: "Udah beres"
};

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function makeProgress(project) {
  const wrapper = makeElement("div", "project-card-progress");
  const track = makeElement("div", "progress-track");
  const fill = makeElement("div", "progress-fill");
  fill.style.width = `${project.progress}%`;
  track.append(fill);
  wrapper.append(track, makeElement("span", "", `${project.progress}%`));
  return wrapper;
}

function statusBadge(project) {
  return makeElement("span", `status-badge ${project.status === "done" ? "status-done" : project.status === "to-review" ? "status-review" : ""}`, STATUS_LABELS[project.status] || STATUS_LABELS["in-progress"]);
}

function makeProjectCard(project) {
  const card = makeElement("article", "project-card");
  const top = makeElement("div", "project-card-top");
  const identity = makeElement("div", "project-card-top");
  const symbol = makeElement("span", "project-symbol", project.title.slice(0, 1).toUpperCase());
  const titleGroup = makeElement("div");
  titleGroup.append(makeElement("h3", "project-card-title", project.title), makeElement("p", "project-card-category", project.category));
  identity.append(symbol, titleGroup);
  top.append(identity, statusBadge(project));
  const description = makeElement("p", "project-card-description", project.description || "Tempat baru buat belajar sesuatu.");
  const meta = makeElement("div", "project-card-meta");
  meta.append(makeElement("span", "", project.reviewDate ? `Review ${project.reviewDate}` : project.pinned ? "Disematkan" : ""));
  meta.append(makeElement("span", "", project.pinned ? "✦ Favorit" : ""));
  const actions = makeElement("div", "project-card-actions");
  const open = makeElement("button", "card-action", "Mulai belajar →");
  open.type = "button";
  open.dataset.action = "open";
  open.dataset.id = project.id;
  const rightActions = makeElement("div", "card-actions-right");
  const edit = makeElement("button", "card-action", "Edit");
  edit.type = "button";
  edit.dataset.action = "edit";
  edit.dataset.id = project.id;
  rightActions.append(edit);
  actions.append(open, rightActions);
  card.append(top, description, makeProgress(project), meta, actions);
  card.dataset.projectId = project.id;
  return card;
}

export function renderProjectCards(container, projects, { continueMode = false } = {}) {
  container.replaceChildren();
  projects.forEach(project => {
    if (!continueMode) {
      container.append(makeProjectCard(project));
      return;
    }
    const card = makeElement("article", "continue-card");
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.dataset.action = "open";
    card.dataset.id = project.id;
    const top = makeElement("div", "continue-top");
    top.append(makeElement("span", "project-symbol", project.title.slice(0, 1).toUpperCase()), statusBadge(project));
    const title = makeElement("h3", "", project.title);
    const description = makeElement("p", "", project.category);
    const progress = makeElement("div", "continue-progress");
    const track = makeElement("div", "progress-track");
    const fill = makeElement("div", "progress-fill");
    fill.style.width = `${project.progress}%`;
    track.append(fill);
    progress.append(track, makeElement("span", "", `${project.progress}%`));
    card.append(top, title, description, progress);
    container.append(card);
  });
}

export function renderCategoryFilters(container, projects, selected, onSelect) {
  container.replaceChildren();
  const categories = ["Semua", ...new Set(projects.map(project => project.category).filter(Boolean))];
  categories.forEach(category => {
    const button = makeElement("button", `filter-chip ${selected === category ? "is-active" : ""}`, category);
    button.type = "button";
    button.addEventListener("click", () => onSelect(category));
    container.append(button);
  });
}

export function showToast(message, type = "success") {
  const region = document.getElementById("toast-region");
  const toast = makeElement("div", `toast ${type === "error" ? "toast-error" : ""}`, message);
  region.append(toast);
  window.setTimeout(() => toast.remove(), 3600);
}

export function renderPaletteResults(container, projects, query) {
  container.replaceChildren();
  const term = query.trim().toLocaleLowerCase("id");
  const matches = projects.filter(project => `${project.title} ${project.category} ${project.description}`.toLocaleLowerCase("id").includes(term)).slice(0, 8);
  if (!matches.length) {
    container.append(makeElement("div", "palette-empty", "Belum ada yang cocok."));
    return;
  }
  matches.forEach(project => {
    const button = makeElement("button", "palette-result");
    button.type = "button";
    button.dataset.id = project.id;
    const icon = makeElement("span", "project-symbol", project.title.slice(0, 1).toUpperCase());
    const label = makeElement("span");
    label.append(makeElement("strong", "", project.title), makeElement("small", "", `${project.category} · ${STATUS_LABELS[project.status] || ""}`));
    button.append(icon, label);
    container.append(button);
  });
}

export function showIframeFallback() {
  document.getElementById("iframe-help").classList.remove("hidden");
}

export function hideIframeFallback() {
  document.getElementById("iframe-help").classList.add("hidden");
}

export function renderChat(container, messages, onSave) {
  container.replaceChildren();
  if (!messages.length) {
    container.append(makeElement("div", "chat-welcome", "Tanya apa saja tentang yang sedang kamu pelajari. Aku akan ikut membawa konteks proyek dan catatanmu."));
    return;
  }
  messages.forEach((message, index) => {
    const bubble = makeElement("div", `chat-message ${message.role === "assistant" ? "assistant" : "user"}${message.error ? " error" : ""}`);
    bubble.append(document.createTextNode(message.content));
    if (message.role === "assistant" && !message.error) {
      const save = makeElement("button", "save-note-button", "＋ Simpan ke Catatan");
      save.type = "button";
      save.addEventListener("click", () => onSave(message.content, index));
      bubble.append(save);
    }
    container.append(bubble);
  });
  container.scrollTop = container.scrollHeight;
}
