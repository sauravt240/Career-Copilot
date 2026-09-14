# Career Copilot Deployment Guide

This guide outlines how to deploy Career Copilot using **Vercel** for the frontend and **Render** for the Python/FastAPI backend.

---

## 1. Architecture Split

| Component | Platform | Directory | Runtime / Framework |
| :--- | :--- | :--- | :--- |
| **Frontend** | **Vercel** | `frontend/` | Vite (React + TypeScript) |
| **Backend** | **Render** | `backend/` | Python 3.10+ (FastAPI + Uvicorn) |

> [!NOTE]
> `vercel.json` has been configured specifically for the frontend Vite application. The backend runs on Render because `sentence-transformers` and `torch` exceed Vercel serverless function package size limits.

---

## 2. Frontend Deployment (Vercel)

1. Import the repository in your Vercel Dashboard.
2. Configure project settings:
   - **Root Directory**: `frontend`
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Set the following **Environment Variable** on Vercel:
   - `VITE_API_URL`: The full URL of your deployed Render backend (e.g., `https://career-copilot-backend.onrender.com`).

---

## 3. Backend Deployment (Render)

1. In the Render Dashboard, create a new **Web Service** connected to this repository.
2. Configure service settings:
   - **Root Directory**: `backend` (or leave as root and run from backend)
   - **Environment**: `Python 3`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `uvicorn main:app --host 0.0.0.0 --port $PORT`
3. Set the following **Environment Variables** on Render:
   - `GEMINI_API_KEY`: Your Google Gemini API key (or `OPENAI_API_KEY` / `ANTHROPIC_API_KEY`).
   - `BACKEND_HOST`: `0.0.0.0`
   - `BACKEND_PORT`: `8000` (Render will also automatically assign `$PORT`)
   - `ALLOWED_ORIGINS`: Your deployed Vercel frontend URL (e.g., `https://your-career-copilot.vercel.app`), or `*` to allow all origins.

---

## 4. Operational Considerations & Warnings

- **RAM Risk on Free Tier Hosts**: `sentence-transformers` loads the `all-MiniLM-L6-v2` embedding model into memory, which along with PyTorch typically uses 300MB–450MB RAM. Render's free tier provides 512MB RAM, meaning heavy concurrent requests could encounter memory pressure (OOM). We have configured `requirements.txt` to install the lightweight CPU-only PyTorch wheel (`--extra-index-url https://download.pytorch.org/whl/cpu`) to keep the installation footprint as low as possible.
- **SQLite Persistence Warning**: SQLite data may not persist reliably on Render's free tier because the free instance filesystem is ephemeral and resets on restarts and redeploys.
