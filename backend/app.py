"""
Umami — AI Food Image Generator backend
-----------------------------------------
Flask API that loads Stable Diffusion (Realistic Vision v5.1) with a
food-domain LoRA adapter (trained with PEFT on the UNet cross-attention /
feed-forward layers) and serves a /generate endpoint used by the frontend.

Run with:  python app.py
"""

import io
import os
import base64
import logging

import torch
from flask import Flask, request, jsonify
from flask_cors import CORS
from diffusers import StableDiffusionPipeline, DPMSolverMultistepScheduler
from peft import PeftModel

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("umami-backend")

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
BASE_MODEL_ID = "stablediffusionapi/realistic-vision-v51"

# Folder containing adapter_model.safetensors + adapter_config.json
# (see README further down for exactly where to place these two files)
LORA_WEIGHTS_DIR = os.path.join(os.path.dirname(__file__), "lora_weights")

DEVICE = "cuda" if torch.cuda.is_available() else ("mps" if torch.backends.mps.is_available() else "cpu")
DTYPE = torch.float16 if DEVICE == "cuda" else torch.float32

DEFAULT_NEGATIVE_PROMPT = (
    "oversaturated, ugly, 3d, render, cartoon, grain, low-res, kitsch, blurred, "
    "soft, deformed, extra limbs, close up, b&w, weird colors, watermark, blur, "
    "text, writing, logo, oversharpen"
)

MAX_SIDE = 1024       # hard cap on width/height requested by the client
MAX_IMAGES_PER_CALL = 4
NUM_INFERENCE_STEPS = 30
DEFAULT_GUIDANCE_SCALE = 9.0

# ---------------------------------------------------------------------------
# Flask app
# ---------------------------------------------------------------------------
app = Flask(__name__)
CORS(app)  # allow the static frontend (served from a different origin/port) to call this API

pipe = None  # lazily loaded, see load_pipeline()


def load_pipeline():
    """Loads the Realistic Vision v5.1 base pipeline and applies the food LoRA
    adapter to its UNet. Called once at process startup."""
    global pipe

    logger.info("Loading base model: %s (device=%s, dtype=%s)", BASE_MODEL_ID, DEVICE, DTYPE)
    pipe = StableDiffusionPipeline.from_pretrained(
        BASE_MODEL_ID,
        torch_dtype=DTYPE,
        safety_checker=None,
    )

    adapter_file = os.path.join(LORA_WEIGHTS_DIR, "adapter_model.safetensors")
    config_file = os.path.join(LORA_WEIGHTS_DIR, "adapter_config.json")

    if os.path.exists(adapter_file) and os.path.exists(config_file):
        logger.info("Applying LoRA adapter from %s", LORA_WEIGHTS_DIR)
        pipe.unet = PeftModel.from_pretrained(pipe.unet, LORA_WEIGHTS_DIR)
        # Fuse for faster inference (optional — comment out if you want to
        # swap adapters at runtime instead)
        try:
            pipe.unet = pipe.unet.merge_and_unload()
        except Exception as exc:  # noqa: BLE001
            logger.warning("Could not fuse LoRA weights, running unfused: %s", exc)
    else:
        logger.warning(
            "LoRA weights not found in %s — serving with the base model only. "
            "Copy adapter_model.safetensors and adapter_config.json into that folder.",
            LORA_WEIGHTS_DIR,
        )

    pipe.scheduler = DPMSolverMultistepScheduler.from_config(
        pipe.scheduler.config,
        use_karras_sigmas=True,
        algorithm_type="dpmsolver++",
    )
    pipe = pipe.to(DEVICE)

    if DEVICE == "cuda":
        pipe.enable_attention_slicing()
        try:
            pipe.enable_xformers_memory_efficient_attention()
        except Exception:  # noqa: BLE001
            pass

    logger.info("Pipeline ready.")


def round_to_multiple_of_8(value: int) -> int:
    return max(64, (value // 8) * 8)


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "device": DEVICE, "model_loaded": pipe is not None})


@app.route("/generate", methods=["POST"])
def generate():
    if pipe is None:
        return jsonify({"error": "Model is still loading, try again shortly."}), 503

    data = request.get_json(silent=True) or {}

    prompt = (data.get("prompt") or "").strip()
    if not prompt:
        return jsonify({"error": "'prompt' is required."}), 400

    negative_prompt = data.get("negative_prompt") or DEFAULT_NEGATIVE_PROMPT
    width = round_to_multiple_of_8(min(int(data.get("width", 512)), MAX_SIDE))
    height = round_to_multiple_of_8(min(int(data.get("height", 512)), MAX_SIDE))
    guidance_scale = float(data.get("guidance_scale", DEFAULT_GUIDANCE_SCALE))
    num_images = min(int(data.get("num_images", 1)), MAX_IMAGES_PER_CALL)
    seed = data.get("seed", None)

    generator = None
    if seed is not None:
        generator = torch.Generator(device=DEVICE).manual_seed(int(seed))

    logger.info(
        "Generating: prompt=%r size=%dx%d guidance=%.1f seed=%s n=%d",
        prompt, width, height, guidance_scale, seed, num_images,
    )

    try:
        result = pipe(
            prompt=prompt,
            negative_prompt=negative_prompt,
            width=width,
            height=height,
            guidance_scale=guidance_scale,
            num_inference_steps=NUM_INFERENCE_STEPS,
            num_images_per_prompt=num_images,
            generator=generator,
        )
    except Exception as exc:  # noqa: BLE001
        logger.exception("Generation failed")
        return jsonify({"error": f"Generation failed: {exc}"}), 500

    images_b64 = []
    for img in result.images:
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        images_b64.append(base64.b64encode(buf.getvalue()).decode("utf-8"))

    # Single-image calls return {"image": ...} to match the simple contract
    # in the spec; multi-image calls also include the full "images" list.
    response = {
        "image": images_b64[0],
        "images": images_b64,
        "prompt": prompt,
        "negative_prompt": negative_prompt,
        "width": width,
        "height": height,
        "seed": seed,
    }
    return jsonify(response)


if __name__ == "__main__":
    load_pipeline()
    app.run(host="0.0.0.0", port=5000, debug=False)
