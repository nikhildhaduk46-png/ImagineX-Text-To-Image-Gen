# AI Image Generator (Cloudflare Workers AI + FastAPI + React)

Full-stack text-to-image app. Features: FLUX image generation, batch downloads, IndexedDB
image history, prompt styles and enhancement, image preview, light/dark theme, and copy controls.

## 1) Cloudflare credentials
1. https://dash.cloudflare.com -> **Workers AI** -> **Use REST API**
2. **Account ID** copy karein.
3. **Create a Workers AI API Token** (permission: Workers AI - Read/Edit) banayein.

## 2) Backend
```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env             # Windows: copy .env.example .env  -> phir values bharein
uvicorn main:app --reload --port 8000
```
Docs: http://localhost:8000/docs

## 3) Frontend
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5173 (Vite `/api` ko automatically port 8000 pe proxy karta hai).

## API
- `GET  /api/health`
- `GET  /api/models`
- `POST /api/generate`
- `POST /api/enhance-prompt`

Prompt enhancer request: `{ "prompt": "a cat in a garden" }`
Response: `{ "prompt": "A detailed image-generation prompt..." }`
```json
{
  "prompt": "a red fox in a snowy forest, cinematic",
  "negative_prompt": "blurry",
  "model": "flux-schnell",
  "width": 1024, "height": 1024,
  "steps": 4, "guidance": 7.5,
  "randomize_seed": true, "seed": null,
  "batch_size": 4
}
```
Response: `{ "model": "flux-schnell", "images": [{ "seed": 123, "mime": "image/jpeg", "image_base64": "..." }] }`

## Models
| key | Cloudflare model |
|---|---|
| flux-schnell | @cf/black-forest-labs/flux-1-schnell |

Naye model add karne ke liye `MODELS` dict in `backend/main.py` me entry add karein.

## Frontend features
- Generated images and prompts persist in browser IndexedDB across page refreshes.
- Anime, Realistic, and Cyberpunk style buttons add/remove prompt style details.
- Enhance prompt uses Cloudflare Workers AI `@cf/meta/llama-3.3-70b-instruct-fp8-fast`.
- Download the latest generated batch as a ZIP file.
- Click an image to open the full-size preview; copy prompt or seed from each image.
- Theme preference is saved in localStorage. Clear history removes saved images from IndexedDB.

## Notes
- Free tier me daily Neurons limit hoti hai; batch size zyada rakhne se limit jaldi khatam hogi.
- API token kabhi frontend me use na karein - sirf backend `.env` me rakhein.
