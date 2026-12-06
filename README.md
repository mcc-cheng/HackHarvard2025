# VibeCAD
I built this HackHarvard 2025 and never uploaded it. Saw this in my files and decided to improve it. This was back in November 2025 when coding agents weren't very good so many features were not implemented to their maximum potential. 

This program was inspired by Tony Stark being able to just wave his hands around and design anything. It turns a hand-drawn sketch into a 3D model: the frontend sends the sketch to the backend, Gemini writes OpenSCAD code for it, and OpenSCAD renders an STL you can view and download.

## Running it

You need [uv](https://docs.astral.sh/uv/), [pnpm](https://pnpm.io/), [OpenSCAD](https://openscad.org/) on your `PATH`, and a Gemini API key.

Backend (http://localhost:8000):

```sh
cd backend
cp .env.example .env   # then put your real key in GEMINI_API_KEY
uv run python main.py
```

Frontend (http://localhost:3000):

```sh
cd frontend
pnpm install
pnpm dev
```

If the backend is not on `localhost:8000`, set `NEXT_PUBLIC_API_URL` in `frontend/.env.local`.
