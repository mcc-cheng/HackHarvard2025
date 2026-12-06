import io
import re
import subprocess
import uuid
from functools import lru_cache
from pathlib import Path
from textwrap import dedent

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from google import genai

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
STL_DIR = BASE_DIR / "stl"
TMP_DIR = BASE_DIR / "tmp"
STL_DIR.mkdir(exist_ok=True)
TMP_DIR.mkdir(exist_ok=True)

ALLOWED_IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp"}
OPENSCAD_TIMEOUT_SECONDS = 180

app = FastAPI()

app.mount("/stl", StaticFiles(directory=STL_DIR), name="stl")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@lru_cache(maxsize=1)
def get_client() -> genai.Client:
    return genai.Client()


def extract_scad(text: str) -> str:
    """Pull the SCAD source out of the model's reply, with or without a code fence."""
    match = re.search(r"```(?:scad|openscad)?\s*\n(.*?)```", text, re.DOTALL)
    return (match.group(1) if match else text).strip()


# Plain `def` so FastAPI runs this in a worker thread: the Gemini and OpenSCAD
# calls below block for a long time and would otherwise stall the event loop.
@app.post("/generate")
def generate(image: UploadFile = File(...)):
    if image.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(400, "File must be a PNG, JPEG or WebP image")

    try:
        client = get_client()
    except ValueError:
        raise HTTPException(
            500, "GEMINI_API_KEY is not set. Add it to backend/.env and restart the server."
        )

    print("Uploading file to Google GenAI...")
    image_data = image.file.read()
    if not image_data:
        raise HTTPException(400, "Uploaded image is empty")

    try:
        file = client.files.upload(
            file=io.BytesIO(image_data),
            config={
                "mime_type": image.content_type,
                "display_name": image.filename or "sketch",
            },
        )

        print("Generating SCAD code from image...")
        response = client.models.generate_content(
            model="gemini-2.5-pro",
            contents=[
                file,
                dedent("""
                    Given this hand-drawn sketch, I need you to write SCAD code to model this in 3D.
                    I need you to make the model match as close to the original sketch as possible.
                    Your final response should be SCAD code only. Do not include any other text or comments.
                    Surround your SCAD code with ```scad and ```.
                """),
            ],
        )
    except Exception as e:
        print(f"Gemini request failed: {e}")
        raise HTTPException(502, f"Gemini request failed: {e}")

    scad_code = extract_scad(response.text or "")
    if not scad_code:
        raise HTTPException(502, "The model did not return any SCAD code")

    print("Converting SCAD to STL...")
    model_id = str(uuid.uuid4())
    scad_path = TMP_DIR / f"{model_id}.scad"
    stl_path = STL_DIR / f"{model_id}.stl"
    scad_path.write_text(scad_code)
    try:
        result = subprocess.run(
            ["openscad", "-o", str(stl_path), str(scad_path)],
            capture_output=True,
            text=True,
            timeout=OPENSCAD_TIMEOUT_SECONDS,
        )
    except FileNotFoundError:
        raise HTTPException(500, "OpenSCAD is not installed or not on PATH")
    except subprocess.TimeoutExpired:
        stl_path.unlink(missing_ok=True)
        raise HTTPException(504, "OpenSCAD took too long to render the model")
    finally:
        scad_path.unlink(missing_ok=True)

    if result.returncode != 0 or not stl_path.exists():
        stl_path.unlink(missing_ok=True)
        print(f"OpenSCAD failed:\n{result.stderr}")
        raise HTTPException(
            502, f"OpenSCAD could not render the generated code: {result.stderr[-500:]}"
        )

    print(f"Done! Model ID: {model_id}")
    return {"model_id": model_id}
