function buildContext(project) {
  return [
    `Proyek belajar: ${project.title}`,
    `Kategori: ${project.category}`,
    `Deskripsi: ${project.description || "Tidak ada deskripsi."}`,
    `Progres: ${project.progress}%`,
    `Catatan pengguna:\n${project.notes || "Belum ada catatan."}`
  ].join("\n");
}

function extractGeminiText(payload) {
  const parts = payload.candidates && payload.candidates[0] && payload.candidates[0].content && payload.candidates[0].content.parts;
  return Array.isArray(parts) ? parts.map(part => part.text || "").join("\n").trim() : "";
}

export async function askAssistant({ prompt, project, settings, history = [] }) {
  if (!settings.aiKey) throw new Error("Tambahkan API key AI dulu lewat Pengaturan.");
  const systemContext = `Kamu adalah teman belajar yang ramah. Jawab dalam bahasa Indonesia dengan jelas dan santai. Gunakan konteks berikut bila relevan, jangan mengarang isi website yang tidak tersedia.\n\n${buildContext(project)}`;
  const conversation = history.slice(-10).map(message => ({ role: message.role, content: message.content }));

  if (settings.aiProvider === "openai") {
    const endpoint = settings.aiEndpoint.trim();
    if (!endpoint) throw new Error("Isi endpoint OpenAI-compatible di Pengaturan.");
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.aiKey}` },
      body: JSON.stringify({
        model: settings.aiModel || "gpt-4o-mini",
        messages: [{ role: "system", content: systemContext }, ...conversation, { role: "user", content: prompt }]
      })
    });
    const payload = await readResponse(response);
    const answer = payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content;
    if (typeof answer !== "string" || !answer.trim()) throw new Error("Penyedia AI tidak mengembalikan jawaban teks.");
    return answer.trim();
  }

  const model = encodeURIComponent(settings.aiModel || "gemini-2.0-flash");
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": settings.aiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemContext }] },
      contents: [
        ...conversation.map(message => ({ role: message.role === "assistant" ? "model" : "user", parts: [{ text: message.content }] })),
        { role: "user", parts: [{ text: prompt }] }
      ]
    })
  });
  const payload = await readResponse(response);
  const answer = extractGeminiText(payload);
  if (!answer) throw new Error("Penyedia AI tidak mengembalikan jawaban teks.");
  return answer;
}

async function readResponse(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload.error && payload.error.message ? payload.error.message : `Permintaan gagal (${response.status}).`;
    throw new Error(message);
  }
  return payload;
}
