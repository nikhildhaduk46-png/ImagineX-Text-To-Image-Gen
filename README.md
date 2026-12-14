# 🎨 AI Image Generator

Full-stack **text-to-image** app powered by **Cloudflare Workers AI**, with a **FastAPI** backend and a modern **React + Vite + Tailwind CSS** frontend.

![Python](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white)
![Cloudflare](https://img.shields.io/badge/Cloudflare-Workers_AI-F38020?logo=cloudflare&logoColor=white)

---

## ✨ Features

- **FLUX image generation** via Cloudflare Workers AI
- **Random & reusable seeds** for reproducible results
- **Batch generation** (up to 4 images in parallel)
- **Prompt enhancer** (LLM turns a simple idea into a detailed prompt)
- **Style buttons**: Anime, Realistic, Cyberpunk (add/remove style details in one click)
- **Image history** saved in browser IndexedDB (survives page refresh)
- **Download** the latest batch as a ZIP file
- **Full-size image preview**; copy prompt or seed from any image
- **Light / dark theme** (saved in localStorage)
- Secure design: the API token stays in the backend `.env`, never in the frontend

---

## 🧰 Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, Vite, Tailwind CSS |
| Backend | FastAPI, Uvicorn, HTTPX |
| AI | Cloudflare Workers AI (REST API) |
| Storage | Browser IndexedDB + localStorage |

---

## 📁 Project Structure

```
ai-image-generator/
├── backend/
│   ├── main.py            # FastAPI app (generate, enhance-prompt, models, health)
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/               # React app
│   ├── index.html
│   ├── package.json
│   └── vite.config.js     # proxies /api to http://localhost:8000
└── README.md
```

---

## 🚀 Getting Started

### Prerequisites
- Python 3.10+
- Node.js 18+
- A free [Cloudflare account](https://dash.cloudflare.com)

### 1) Cloudflare credentials
1. Go to https://dash.cloudflare.com → **Workers AI** → **Use REST API**
2. Copy your **Account ID**
3. Click **Create a Workers AI API Token** (permission: Workers AI - Read/Edit)

### 2) Backend
```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env             # Windows: copy .env.example .env
```

Open `backend/.env` and fill in your values:
```env
CF_ACCOUNT_ID=your_cloudflare_account_id
CF_API_TOKEN=your_workers_ai_api_token
CORS_ORIGINS=http://localhost:5173
```

Run the server:
```bash
uvicorn main:app --reload --port 8000
```
API docs: http://localhost:8000/docs

### 3) Frontend
Open a second terminal:
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5173 (Vite automatically proxies `/api` to port 8000).

---

## 📡 API Reference

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Server status and config check |
| GET | `/api/models` | Available models |
| POST | `/api/generate` | Generate image(s) |
| POST | `/api/enhance-prompt` | Improve a simple prompt |

### `POST /api/generate`
```json
{
  "prompt": "a red fox in a snowy forest, cinematic",
  "negative_prompt": "blurry",
  "model": "flux-schnell",
  "width": 1024,
  "height": 1024,
  "steps": 4,
  "guidance": 7.5,
  "randomize_seed": true,
  "seed": null,
  "batch_size": 4
}
```

Response:
```json
{
  "model": "flux-schnell",
  "images": [
    { "seed": 123, "mime": "image/jpeg", "image_base64": "..." }
  ]
}
```

### `POST /api/enhance-prompt`
Request:
```json
{ "prompt": "a cat in a garden" }
```
Response:
```json
{ "prompt": "A detailed image-generation prompt..." }
```

---

## 🤖 Models

| Key | Cloudflare model |
|---|---|
| `flux-schnell` | `@cf/black-forest-labs/flux-1-schnell` |

The prompt enhancer uses `@cf/meta/llama-3.3-70b-instruct-fp8-fast`.

To add a new model, add an entry to the `MODELS` dict in `backend/main.py`.

---

## 💾 Browser Storage

- Generated images and prompts are stored in **IndexedDB**, so they persist across page refreshes.
- Theme preference is stored in **localStorage**.
- **Clear history** removes the saved images from IndexedDB.

---

## 📝 Notes

- The Cloudflare free tier has a daily **Neurons** limit. A larger batch size uses it up faster.
- Never put the API token in the frontend. Keep it only in `backend/.env`.
- `.env` is git-ignored. Only `.env.example` should be committed.

---

## 🗺️ Roadmap

- [ ] Image-to-image and inpainting
- [ ] User login and cloud gallery
- [ ] Rate limiting
- [ ] Docker setup and live deployment

---

## 📄 License

This project is licensed under the MIT License. Add a `LICENSE` file to your repository if you want to use it.
