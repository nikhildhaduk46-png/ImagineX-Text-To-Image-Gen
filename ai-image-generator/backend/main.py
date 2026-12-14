"""FastAPI backend: text-to-image using Cloudflare Workers AI (REST API)."""
import asyncio
import base64
import os
import random

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

load_dotenv()

ACCOUNT_ID = os.getenv("CF_ACCOUNT_ID", "")
API_TOKEN = os.getenv("CF_API_TOKEN", "")
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")]
MAX_SEED = 2**32 - 1

# Model registry. steps_key: model ke hisaab se parameter ka naam alag hota hai.
MODELS = {
    "flux-schnell": {
        "id": "@cf/black-forest-labs/flux-1-schnell",
        "label": "FLUX.1 [schnell]",
        "steps_key": "steps", "max_steps": 8, "default_steps": 4,
        "supports_negative": False, "supports_guidance": False, "supports_size": False,
        "supports_seed": False,
    },
}

app = FastAPI(title="AI Image Generator (Cloudflare Workers AI)")
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)


class GenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=2000)
    negative_prompt: str = Field("", max_length=2000)
    model: str = "flux-schnell"
    width: int = Field(1024, ge=256, le=2048)
    height: int = Field(1024, ge=256, le=2048)
    steps: int | None = Field(None, ge=1, le=20)
    guidance: float = Field(7.5, ge=1, le=20)
    seed: int | None = Field(None, ge=0, le=MAX_SEED)  # None => random
    randomize_seed: bool = True
    batch_size: int = Field(1, ge=1, le=4)


class PromptEnhanceRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=2000)


class ImageOut(BaseModel):
    seed: int
    mime: str
    image_base64: str


class GenerateResponse(BaseModel):
    model: str
    images: list[ImageOut]


def build_payload(req: GenerateRequest, cfg: dict, seed: int) -> dict:
    steps = min(req.steps or cfg["default_steps"], cfg["max_steps"])
    payload = {"prompt": req.prompt, cfg["steps_key"]: steps}
    if cfg.get("supports_seed", True):
        payload["seed"] = seed
    if cfg["supports_negative"] and req.negative_prompt:
        payload["negative_prompt"] = req.negative_prompt
    if cfg["supports_guidance"]:
        payload["guidance"] = req.guidance
    if cfg["supports_size"]:
        payload["width"] = req.width
        payload["height"] = req.height
    return payload


async def run_model(client: httpx.AsyncClient, cfg: dict, payload: dict, seed: int) -> ImageOut:
    url = f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/run/{cfg['id']}"
    try:
        resp = await client.post(
            url,
            headers={"Authorization": f"Bearer {API_TOKEN}"},
            json=payload,
        )
    except httpx.TimeoutException:
        raise HTTPException(504, "Cloudflare Workers AI timeout ho gaya, dobara try karein.")
    except httpx.HTTPError as e:
        raise HTTPException(502, f"Cloudflare se connect nahi ho paya: {e}")

    ctype = resp.headers.get("content-type", "")
    if resp.status_code != 200:
        try:
            errors = resp.json().get("errors") or []
            msg = "; ".join(e.get("message", "") for e in errors) or resp.text[:300]
        except Exception:
            msg = resp.text[:300]
        raise HTTPException(resp.status_code if resp.status_code in (400, 401, 403, 429) else 502,
                            f"Cloudflare error: {msg}")

    # SDXL-type models raw image bytes return karte hain
    if ctype.startswith("image/"):
        return ImageOut(seed=seed, mime=ctype.split(";")[0],
                        image_base64=base64.b64encode(resp.content).decode())

    # FLUX type models JSON me base64 image dete hain
    data = resp.json()
    b64 = (data.get("result") or {}).get("image")
    if not b64:
        raise HTTPException(502, "Cloudflare se image nahi mili.")
    return ImageOut(seed=seed, mime="image/jpeg", image_base64=b64)


@app.get("/api/health")
async def health():
    return {"status": "ok", "configured": bool(ACCOUNT_ID and API_TOKEN)}


@app.get("/api/models")
async def models():
    return [
        {"key": k, "label": v["label"], "default_steps": v["default_steps"],
         "max_steps": v["max_steps"], "supports_negative": v["supports_negative"],
         "supports_guidance": v["supports_guidance"], "supports_size": v["supports_size"],
         "supports_seed": v.get("supports_seed", True)}
        for k, v in MODELS.items()
    ]


@app.post("/api/enhance-prompt")
async def enhance_prompt(req: PromptEnhanceRequest):
    if not (ACCOUNT_ID and API_TOKEN):
        raise HTTPException(500, "CF_ACCOUNT_ID / CF_API_TOKEN .env me set nahi hain.")
    if not req.prompt.strip():
        raise HTTPException(400, "Prompt khali nahi ho sakta.")

    url = f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast"
    payload = {
        "messages": [
            {
                "role": "system",
                "content": (
                    "Expand the user's short idea into one vivid, detailed image-generation prompt "
                    "in English. Preserve the original subject and intent; add useful composition, "
                    "lighting, color, setting, and visual details. Return only the prompt, with no "
                    "introductory text, quotes, or explanations."
                ),
            },
            {"role": "user", "content": req.prompt.strip()},
        ],
        "max_tokens": 256,
        "temperature": 0.7,
    }

    try:
        async with httpx.AsyncClient(timeout=60) as client:
            resp = await client.post(
                url,
                headers={"Authorization": f"Bearer {API_TOKEN}"},
                json=payload,
            )
    except httpx.TimeoutException:
        raise HTTPException(504, "Prompt enhancer timeout ho gaya, dobara try karein.")
    except httpx.HTTPError as e:
        raise HTTPException(502, f"Cloudflare se connect nahi ho paya: {e}")

    try:
        data = resp.json()
    except ValueError:
        raise HTTPException(502, "Cloudflare se valid prompt response nahi mila.")

    if resp.status_code != 200:
        errors = data.get("errors") or []
        msg = "; ".join(e.get("message", "") for e in errors) or resp.text[:300]
        raise HTTPException(
            resp.status_code if resp.status_code in (400, 401, 403, 429) else 502,
            f"Cloudflare error: {msg}",
        )

    enhanced = (data.get("result") or {}).get("response")
    if not isinstance(enhanced, str) or not enhanced.strip():
        raise HTTPException(502, "Prompt enhancer ne khali response diya.")
    return {"prompt": enhanced.strip()}


@app.post("/api/generate", response_model=GenerateResponse)
async def generate(req: GenerateRequest):
    if not (ACCOUNT_ID and API_TOKEN):
        raise HTTPException(500, "CF_ACCOUNT_ID / CF_API_TOKEN .env me set nahi hain.")
    cfg = MODELS.get(req.model)
    if not cfg:
        raise HTTPException(400, f"Unknown model: {req.model}")

    # Seeds: random ya base seed + index (reproducible batch)
    if req.randomize_seed or req.seed is None:
        seeds = [random.randint(0, MAX_SEED) for _ in range(req.batch_size)]
    else:
        seeds = [(req.seed + i) % (MAX_SEED + 1) for i in range(req.batch_size)]

    async with httpx.AsyncClient(timeout=120) as client:
        results = await asyncio.gather(
            *(run_model(client, cfg, build_payload(req, cfg, s), s) for s in seeds)
        )
    return GenerateResponse(model=req.model, images=list(results))
