/* ============================================
   Umami — AI Food Image Generator
   Frontend logic
   ============================================ */

// -------- Configuration --------
const API_BASE_URL = "http://localhost:5000"; // change to your deployed Flask backend URL
const GENERATE_ENDPOINT = `${API_BASE_URL}/generate`;
const USE_MOCK_FALLBACK = true; // if the backend isn't reachable, fall back to a placeholder demo image so the UI is still explorable

const EXAMPLE_PROMPTS = [
  "RAW photo, a slice of pepperoni pizza on a white ceramic plate, melted mozzarella, food photography, 8k uhd, DSLR, sharp focus, natural window light, overhead shot",
  "RAW photo, a rich chocolate birthday cake with lit candles on a wooden table, food photography, 8k uhd, DSLR, sharp focus, warm restaurant lighting",
  "RAW photo, a fresh deli sandwich with lettuce, tomato and cheese, food photography, 8k uhd, DSLR, sharp focus, soft natural light, 45-degree angle",
  "RAW photo, a bowl of hot vegetable soup with steam rising, food photography, 8k uhd, DSLR, sharp focus, restaurant lighting, close-up",
  "RAW photo, a glazed donut with pink sugar glaze on a marble surface, food photography, 8k uhd, DSLR, sharp focus, soft diffused light",
  "RAW photo, grilled salmon fillet with asparagus on a slate board, food photography, 8k uhd, DSLR, sharp focus, moody side lighting",
  "RAW photo, a stack of fluffy pancakes with maple syrup and blueberries, food photography, 8k uhd, DSLR, sharp focus, morning natural light",
  "RAW photo, sushi platter with salmon and tuna nigiri on a black stone plate, food photography, 8k uhd, DSLR, sharp focus, studio lighting"
];

const DEFAULT_NEGATIVE_PROMPT =
  "oversaturated, ugly, 3d, render, cartoon, grain, low-res, kitsch, blurred, soft, deformed, extra limbs, close up, b&w, weird colors, watermark, blur, text, writing, logo, oversharpen";

// -------- State --------
let promptHistory = JSON.parse(localStorage.getItem("umami_history") || "[]");
let galleryItems = JSON.parse(localStorage.getItem("umami_gallery") || "[]");

// -------- DOM refs --------
const form = document.getElementById("generateForm");
const promptEl = document.getElementById("prompt");
const negativePromptEl = document.getElementById("negativePrompt");
const sizeEl = document.getElementById("imageSize");
const numImagesEl = document.getElementById("numImages");
const seedEl = document.getElementById("seed");
const guidanceEl = document.getElementById("guidance");
const guidanceValueEl = document.getElementById("guidanceValue");
const generateBtn = document.getElementById("generateBtn");
const generateBtnLabel = document.getElementById("generateBtnLabel");
const progressWrap = document.getElementById("progressWrap");
const progressBar = document.getElementById("progressBar");
const progressText = document.getElementById("progressText");
const results = document.getElementById("results");
const resultsLoading = document.getElementById("resultsLoading");
const resultsGrid = document.getElementById("resultsGrid");
const historyList = document.getElementById("historyList");
const galleryGrid = document.getElementById("galleryGrid");
const galleryEmpty = document.getElementById("galleryEmpty");
const charCount = document.getElementById("charCount");
const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("fileInput");
const toastStack = document.getElementById("toastStack");

// Modal
const previewModal = document.getElementById("previewModal");
const modalImage = document.getElementById("modalImage");
const modalPrompt = document.getElementById("modalPrompt");
const modalDownload = document.getElementById("modalDownload");
const modalCopyPrompt = document.getElementById("modalCopyPrompt");
const modalClose = document.getElementById("modalClose");
const modalBackdrop = document.getElementById("modalBackdrop");

negativePromptEl.value = DEFAULT_NEGATIVE_PROMPT;

// -------- Toasts --------
function showToast(message, type = "info") {
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  toastStack.appendChild(toast);
  setTimeout(() => {
    toast.classList.add("hide");
    setTimeout(() => toast.remove(), 250);
  }, 3200);
}

// -------- Nav / hero CTAs scroll to generator --------
document.getElementById("navGenerateBtn").addEventListener("click", () => {
  document.getElementById("generator").scrollIntoView({ behavior: "smooth" });
});
document.getElementById("heroGenerateBtn").addEventListener("click", () => {
  document.getElementById("generator").scrollIntoView({ behavior: "smooth" });
  setTimeout(() => promptEl.focus(), 500);
});

// -------- Char count --------
promptEl.addEventListener("input", () => {
  charCount.textContent = `${promptEl.value.length} chars`;
});

// -------- Guidance slider --------
guidanceEl.addEventListener("input", () => {
  guidanceValueEl.textContent = parseFloat(guidanceEl.value).toFixed(1);
});

// -------- Random example prompt --------
document.getElementById("randomPromptBtn").addEventListener("click", () => {
  const random = EXAMPLE_PROMPTS[Math.floor(Math.random() * EXAMPLE_PROMPTS.length)];
  promptEl.value = random;
  charCount.textContent = `${random.length} chars`;
  showToast("Loaded a random example prompt", "info");
});

// -------- Copy prompt button --------
document.getElementById("copyPromptBtn").addEventListener("click", async () => {
  if (!promptEl.value.trim()) {
    showToast("Nothing to copy yet", "error");
    return;
  }
  try {
    await navigator.clipboard.writeText(promptEl.value);
    showToast("Prompt copied to clipboard", "success");
  } catch {
    showToast("Couldn't copy — try selecting manually", "error");
  }
});

// -------- Drag & drop (image-to-image placeholder) --------
["dragenter", "dragover"].forEach(evt =>
  dropzone.addEventListener(evt, e => {
    e.preventDefault();
    dropzone.classList.add("dragover");
  })
);
["dragleave", "drop"].forEach(evt =>
  dropzone.addEventListener(evt, e => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
  })
);
dropzone.addEventListener("drop", e => {
  const file = e.dataTransfer.files?.[0];
  if (file) handleUploadedFile(file);
});
dropzone.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  if (fileInput.files?.[0]) handleUploadedFile(fileInput.files[0]);
});
function handleUploadedFile(file) {
  if (!file.type.startsWith("image/")) {
    showToast("Please upload an image file", "error");
    return;
  }
  showToast(`"${file.name}" attached — image-to-image is coming soon`, "info");
}

// -------- History rendering --------
function renderHistory() {
  historyList.innerHTML = "";
  if (promptHistory.length === 0) {
    historyList.innerHTML = `<li class="history-empty">Your recent prompts will show up here.</li>`;
    return;
  }
  promptHistory.slice(0, 12).forEach((entry, idx) => {
    const li = document.createElement("li");
    li.className = "history-item";
    li.innerHTML = `<span title="${escapeHtml(entry.prompt)}">${escapeHtml(entry.prompt)}</span><button aria-label="Remove">&times;</button>`;
    li.querySelector("span").addEventListener("click", () => {
      promptEl.value = entry.prompt;
      negativePromptEl.value = entry.negative_prompt || DEFAULT_NEGATIVE_PROMPT;
      charCount.textContent = `${entry.prompt.length} chars`;
      document.getElementById("generator").scrollIntoView({ behavior: "smooth" });
    });
    li.querySelector("button").addEventListener("click", e => {
      e.stopPropagation();
      promptHistory.splice(idx, 1);
      persistHistory();
      renderHistory();
    });
    historyList.appendChild(li);
  });
}
function persistHistory() {
  localStorage.setItem("umami_history", JSON.stringify(promptHistory));
}
function addToHistory(prompt, negativePrompt) {
  promptHistory.unshift({ prompt, negative_prompt: negativePrompt, ts: Date.now() });
  promptHistory = promptHistory.slice(0, 20);
  persistHistory();
  renderHistory();
}
renderHistory();

// -------- Gallery rendering --------
function renderGallery() {
  galleryGrid.innerHTML = "";
  galleryEmpty.hidden = galleryItems.length > 0;
  galleryItems.slice(0, 16).forEach(item => {
    galleryGrid.appendChild(buildImageCard(item, "gallery-card"));
  });
}
function persistGallery() {
  // Only keep light metadata + last 24 images to avoid blowing localStorage limits
  localStorage.setItem("umami_gallery", JSON.stringify(galleryItems.slice(0, 24)));
}
function addToGallery(items) {
  galleryItems = [...items, ...galleryItems].slice(0, 60);
  try {
    persistGallery();
  } catch {
    /* localStorage full — ignore, in-memory gallery still works for this session */
  }
  renderGallery();
}
renderGallery();

// -------- Building an image card (shared by results + gallery) --------
function buildImageCard(item, extraClass) {
  const card = document.createElement("div");
  card.className = `result-card ${extraClass}`;
  card.innerHTML = `
    <img src="${item.url}" alt="${escapeHtml(item.prompt.slice(0, 80))}" loading="lazy">
    <div class="card-overlay">
      <div class="card-prompt">${escapeHtml(truncate(item.prompt, 90))}</div>
      <div class="card-actions">
        <button class="icon-btn" data-action="download" aria-label="Download image">
          <svg viewBox="0 0 24 24" fill="none"><path d="M12 3v12m0 0l-4-4m4 4l4-4M5 21h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <button class="icon-btn" data-action="fullscreen" aria-label="Fullscreen preview">
          <svg viewBox="0 0 24 24" fill="none"><path d="M8 3H4v4M16 3h4v4M8 21H4v-4M16 21h4v-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
      </div>
    </div>
  `;
  card.querySelector('[data-action="download"]').addEventListener("click", e => {
    e.stopPropagation();
    downloadImage(item);
  });
  card.addEventListener("click", () => openPreview(item));
  return card;
}

function truncate(str, n) {
  return str.length > n ? str.slice(0, n - 1) + "…" : str;
}
function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// -------- Download --------
function downloadImage(item) {
  const a = document.createElement("a");
  a.href = item.url;
  a.download = `umami-${item.seed || Date.now()}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast("Download started", "success");
}

// -------- Fullscreen preview modal --------
let activePreviewItem = null;
function openPreview(item) {
  activePreviewItem = item;
  modalImage.src = item.url;
  modalPrompt.textContent = item.prompt;
  previewModal.hidden = false;
  document.body.style.overflow = "hidden";
}
function closePreview() {
  previewModal.hidden = true;
  document.body.style.overflow = "";
}
modalClose.addEventListener("click", closePreview);
modalBackdrop.addEventListener("click", closePreview);
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !previewModal.hidden) closePreview();
});
modalDownload.addEventListener("click", () => activePreviewItem && downloadImage(activePreviewItem));
modalCopyPrompt.addEventListener("click", async () => {
  if (!activePreviewItem) return;
  await navigator.clipboard.writeText(activePreviewItem.prompt);
  showToast("Prompt copied to clipboard", "success");
});

// -------- Progress bar animation while waiting on the backend --------
let progressInterval = null;
function startProgress() {
  progressWrap.hidden = false;
  progressBar.style.width = "0%";
  let pct = 0;
  const messages = [
    "Warming up the kitchen…",
    "Prepping the plate…",
    "Diffusing the details…",
    "Plating for the camera…",
    "Almost ready to serve…"
  ];
  let msgIdx = 0;
  progressText.textContent = messages[0];
  progressInterval = setInterval(() => {
    pct = Math.min(pct + Math.random() * 9 + 3, 92);
    progressBar.style.width = `${pct}%`;
    const nextIdx = Math.min(Math.floor((pct / 100) * messages.length), messages.length - 1);
    if (nextIdx !== msgIdx) {
      msgIdx = nextIdx;
      progressText.textContent = messages[msgIdx];
    }
  }, 450);
}
function finishProgress() {
  clearInterval(progressInterval);
  progressBar.style.width = "100%";
  progressText.textContent = "Plated.";
  setTimeout(() => {
    progressWrap.hidden = true;
  }, 500);
}

// -------- Placeholder image generator (used only if the backend can't be reached) --------
function buildPlaceholderImage(prompt, width, height, seed) {
  const hue = Math.abs(hashCode(prompt + seed)) % 360;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <defs>
        <radialGradient id="g" cx="50%" cy="40%" r="75%">
          <stop offset="0%" stop-color="hsl(${hue},70%,55%)"/>
          <stop offset="100%" stop-color="hsl(${(hue + 40) % 360},60%,18%)"/>
        </radialGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#g)"/>
      <circle cx="${width * 0.5}" cy="${height * 0.45}" r="${Math.min(width, height) * 0.28}" fill="rgba(255,255,255,0.08)"/>
      <text x="50%" y="92%" text-anchor="middle" fill="rgba(255,255,255,0.55)" font-family="sans-serif" font-size="${Math.max(12, width * 0.035)}">demo preview — connect backend for real renders</text>
    </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
function hashCode(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}

// -------- Form submit → call Flask backend --------
form.addEventListener("submit", async e => {
  e.preventDefault();

  const prompt = promptEl.value.trim();
  if (!prompt) {
    showToast("Please enter a prompt first", "error");
    return;
  }

  const negative_prompt = negativePromptEl.value.trim();
  const [width, height] = sizeEl.value.split("x").map(Number);
  const numImages = parseInt(numImagesEl.value, 10);
  const seed = seedEl.value ? parseInt(seedEl.value, 10) : null;
  const guidance_scale = parseFloat(guidanceEl.value);

  generateBtn.disabled = true;
  generateBtnLabel.textContent = "Generating…";
  results.hidden = false;
  resultsLoading.hidden = false;
  resultsGrid.innerHTML = "";
  startProgress();

  try {
    const images = [];
    for (let i = 0; i < numImages; i++) {
      const imgSeed = seed !== null ? seed + i : Math.floor(Math.random() * 1_000_000);
      const url = await requestImage({ prompt, negative_prompt, width, height, seed: imgSeed, guidance_scale });
      images.push({ url, prompt, negative_prompt, width, height, seed: imgSeed });
    }

    finishProgress();
    resultsLoading.hidden = true;
    images.forEach(item => resultsGrid.appendChild(buildImageCard(item, "")));
    addToGallery(images);
    addToHistory(prompt, negative_prompt);
    showToast(`Generated ${images.length} image${images.length > 1 ? "s" : ""}`, "success");
  } catch (err) {
    console.error(err);
    finishProgress();
    resultsLoading.hidden = true;
    showToast("Generation failed — check that the backend is running", "error");
  } finally {
    generateBtn.disabled = false;
    generateBtnLabel.textContent = "Generate Image";
  }
});

// Calls the Flask /generate endpoint. Expects either a JSON body with a base64
// "image" field, or a raw image response (image/png).
async function requestImage({ prompt, negative_prompt, width, height, seed, guidance_scale }) {
  try {
    const response = await fetch(GENERATE_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, negative_prompt, width, height, seed, guidance_scale })
    });

    if (!response.ok) throw new Error(`Server responded ${response.status}`);

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const data = await response.json();
      if (data.image) return `data:image/png;base64,${data.image}`;
      if (data.image_url) return data.image_url;
      throw new Error("Unexpected JSON response shape");
    }
    // Raw image bytes
    const blob = await response.blob();
    return URL.createObjectURL(blob);
  } catch (err) {
    if (!USE_MOCK_FALLBACK) throw err;
    console.warn("Backend unreachable, using placeholder image:", err.message);
    await new Promise(r => setTimeout(r, 500));
    return buildPlaceholderImage(prompt, width, height, seed);
  }
}
