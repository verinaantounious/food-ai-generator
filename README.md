# Umami — AI Food Image Generator

A full-stack demo app: a static HTML/CSS/JS frontend for prompting, and a
Flask backend that serves Stable Diffusion (Realistic Vision v5.1) fine-tuned
with your food-domain LoRA adapter.

```
food-ai-generator/
├── frontend/
│   ├── index.html
│   ├── style.css
│   └── script.js
├── backend/
│   ├── app.py
│   ├── requirements.txt
│   └── lora_weights/          ← put your LoRA files here (see below)
└── README.md
```

## 1. Where to put your LoRA files

Copy the two files that came out of your training notebook into
`backend/lora_weights/`:

```
backend/lora_weights/adapter_model.safetensors
backend/lora_weights/adapter_config.json
```

That's it — `app.py` loads `stablediffusionapi/realistic-vision-v51` as the
base pipeline, then calls `PeftModel.from_pretrained(pipe.unet, "lora_weights")`
to attach your adapter to the UNet, matching the LoRA config you trained with
(`r=8`, `alpha=16`, targeting `to_q/to_k/to_v/to_out.0/proj_in/proj_out/ff.net.0.proj/ff.net.2`).
If the folder is empty, the server still starts and generates with the base
model only (useful for testing the UI before your weights are ready).

## 2. Install backend dependencies

Requires Python 3.10+ and, for realistic speed, an NVIDIA GPU with CUDA.
CPU-only will work but generation will take minutes per image instead of
seconds.

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

If you're on a CUDA machine and want the matching torch build, install torch
first from https://pytorch.org/get-started/locally/ before running the
command above, then install the rest of `requirements.txt`.

## 3. Run the backend

```bash
python app.py
```

This downloads `stablediffusionapi/realistic-vision-v51` from Hugging Face on
first run (a few GB — make sure you're logged in with `huggingface-cli login`
if the repo requires it), loads your LoRA adapter from `lora_weights/`, and
starts the API on **http://localhost:5000**.

Check it's alive:

```bash
curl http://localhost:5000/health
```

Generate an image directly from the terminal:

```bash
curl -X POST http://localhost:5000/generate \
  -H "Content-Type: application/json" \
  -d '{"prompt": "a slice of pepperoni pizza on a white plate, food photography", "width": 512, "height": 512}'
```

The response is JSON with a base64 PNG in `"image"`.

## 4. Run the frontend

The frontend is static — no build step. Simplest option, serve it with
Python's built-in server so the browser doesn't block `fetch()` calls under
a `file://` origin:

```bash
cd frontend
python -m http.server 8000
```

Then open **http://localhost:8000** in your browser.

By default `script.js` points at `http://localhost:5000/generate` (see the
`API_BASE_URL` constant near the top of the file) — change that if you
deploy the backend elsewhere. If the backend isn't reachable, the UI falls
back to a generated placeholder image so you can still click through the
whole flow while your model is loading or training.

## 5. Notes on the API contract

```
POST /generate
{
  "prompt": "string, required",
  "negative_prompt": "string, optional",
  "width": 512,
  "height": 512,
  "num_images": 1,
  "seed": 12345,
  "guidance_scale": 9.0
}
```

Returns:

```
{
  "image": "base64 PNG (first image)",
  "images": ["base64 PNG", "..."],
  "prompt": "...",
  "negative_prompt": "...",
  "width": 512,
  "height": 512,
  "seed": 12345
}
```

Widths/heights are capped at 1024px and rounded down to a multiple of 8 (a
Stable Diffusion requirement); requests for more than 4 images per call are
clamped to 4 to keep VRAM usage predictable.
