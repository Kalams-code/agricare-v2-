"""FastAPI backend for AgriCare prediction and server-side Google AI services."""

from pathlib import Path
from typing import Optional
import logging
import os
from io import BytesIO
from collections import defaultdict, deque
from threading import Lock
from time import monotonic

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi import Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from google import genai
from google.genai import types
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field
from dotenv import load_dotenv
import tensorflow as tf

from class_config import CLASS_NAMES
from preprocessing import IMAGE_SIZE, preprocess_leaf_image

load_dotenv(Path(__file__).resolve().with_name(".env"))

MODEL_PATH = Path(__file__).resolve().parent / "model" / "agricare_final.keras"
MAX_UPLOAD_BYTES = 5 * 1024 * 1024
MAX_AI_OCR_BYTES = 10 * 1024 * 1024
ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}
ALLOWED_OCR_MIME_TYPES = ALLOWED_MIME_TYPES | {"application/pdf"}
GOOGLE_AI_MODEL = os.getenv("GOOGLE_AI_MODEL", "gemini-2.5-flash")
MIN_CONFIDENT_CROP_CONFIDENCE = 0.60
AI_SYSTEM_PROMPT = """You are AgriCare, a Bangla-first agricultural assistant for farmers in Bangladesh.
Prefer simple, practical Bengali unless English is requested. Be clear about uncertainty.
Never invent statistics, government approvals, pesticide dosages, safety intervals,
market prices, weather, or official notices. Do not give unsafe pesticide instructions;
recommend checking the official product label and consulting a local DAE/agricultural
officer. An image or OCR result is not a confirmed diagnosis or verified advice."""
logger = logging.getLogger(__name__)
AI_RATE_LIMIT_PER_MINUTE = 20
_ai_request_times: dict[str, deque[float]] = defaultdict(deque)
_ai_rate_limit_lock = Lock()
CROP_ALIASES = {
    "আলু": "Potato",
    "ধান": "Rice",
    "মরিচ": "Pepper",
    "টমেটো": "Tomato",
    "বেগুন": "Eggplant",
    "corn": "Corn",
    "potato": "Potato",
    "rice": "Rice",
    "wheat": "Wheat",
    "eggplant": "Eggplant",
}


class PredictionModel:
    def __init__(self) -> None:
        self.model = tf.keras.models.load_model(MODEL_PATH, compile=False)

    def predict(self, batch):
        # The model's Dense output layer already uses softmax, so return its
        # probabilities directly rather than applying softmax a second time.
        return self.model(batch, training=False).numpy()


predictor: Optional[PredictionModel] = None

app = FastAPI(title="AgriCare Prediction API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


class AITextRequest(BaseModel):
    question: str = Field(min_length=1, max_length=12000)
    language: str = Field(default="bn", pattern="^(bn|en)$")


def generate_google_ai_text(
    prompt: str,
    *,
    image_bytes: Optional[bytes] = None,
    mime_type: Optional[str] = None,
) -> str:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="AI service is not configured. Set GEMINI_API_KEY on the backend.",
        )

    contents: list = [prompt]
    if image_bytes is not None and mime_type is not None:
        contents.append(types.Part.from_bytes(data=image_bytes, mime_type=mime_type))

    try:
        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model=GOOGLE_AI_MODEL,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=AI_SYSTEM_PROMPT,
                temperature=0.3,
            ),
        )
    except Exception as exc:
        logger.exception("Google AI request failed")
        raise HTTPException(status_code=502, detail="Google AI request failed. Please try again later.") from exc

    text = (getattr(response, "text", None) or "").strip()
    if not text:
        raise HTTPException(status_code=502, detail="Google AI returned an empty response.")
    return text


def validate_uploaded_image(contents: bytes, mime_type: str) -> None:
    if mime_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(status_code=415, detail="Only JPEG, PNG, and WebP images are accepted")
    try:
        with Image.open(BytesIO(contents)) as image:
            if image.width * image.height > 40_000_000:
                raise HTTPException(status_code=413, detail="Image dimensions exceed the allowed limit")
            image.verify()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise HTTPException(status_code=400, detail="The uploaded image is invalid") from exc


def enforce_ai_rate_limit(request: Request) -> None:
    client_ip = request.client.host if request.client else "unknown"
    now = monotonic()
    with _ai_rate_limit_lock:
        timestamps = _ai_request_times[client_ip]
        while timestamps and now - timestamps[0] >= 60:
            timestamps.popleft()
        if len(timestamps) >= AI_RATE_LIMIT_PER_MINUTE:
            raise HTTPException(status_code=429, detail="Too many AI requests. Please try again in a minute.")
        timestamps.append(now)


@app.post("/api/ai/chat")
def ai_chat(payload: AITextRequest, request: Request) -> dict:
    enforce_ai_rate_limit(request)
    question = payload.question.strip()
    if not question:
        raise HTTPException(status_code=422, detail="Question must not be empty")
    language_instruction = "Answer in English." if payload.language == "en" else "Answer in simple Bengali."
    text = generate_google_ai_text(f"{language_instruction}\nFarmer's question:\n{question}")
    return {"text": text}


@app.post("/api/ai/diagnose")
def ai_diagnose(
    request: Request,
    file: UploadFile = File(...),
    crop: str = Form(""),
    language: str = Form("bn"),
) -> dict:
    enforce_ai_rate_limit(request)
    if language not in {"bn", "en"}:
        raise HTTPException(status_code=422, detail="Language must be 'bn' or 'en'")
    if file.content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(status_code=415, detail="Only JPEG, PNG, and WebP images are accepted")
    contents = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Image exceeds the 5 MB upload limit")
    validate_uploaded_image(contents, file.content_type)

    language_instruction = "Answer in English." if language == "en" else "Answer mainly in simple Bengali."
    prompt = f"""{language_instruction} Analyze this uploaded crop image only. Crop context: {crop.strip() or 'not specified'}.
Return clear sections: crop name; visible symptoms; possible disease or pest (not confirmed);
likely causes; organic management suggestions; prevention; and when to contact an agricultural
officer. Do not provide fake confidence scores, pesticide names, dosages, safety intervals, or
government approval. If the image is unclear, say so and request a sharper close-up."""
    return {"text": generate_google_ai_text(prompt, image_bytes=contents, mime_type=file.content_type)}


@app.post("/api/ai/ocr")
def ai_ocr(request: Request, file: UploadFile = File(...)) -> dict:
    enforce_ai_rate_limit(request)
    if file.content_type not in ALLOWED_OCR_MIME_TYPES:
        raise HTTPException(status_code=415, detail="Upload a JPEG, PNG, WebP image, or PDF")
    contents = file.file.read(MAX_AI_OCR_BYTES + 1)
    if len(contents) > MAX_AI_OCR_BYTES:
        raise HTTPException(status_code=413, detail="OCR file exceeds the 10 MB upload limit")
    if file.content_type == "application/pdf":
        if not contents.startswith(b"%PDF-"):
            raise HTTPException(status_code=400, detail="The uploaded PDF is invalid")
    else:
        validate_uploaded_image(contents, file.content_type)
    prompt = "Extract all readable text from this agricultural label or document as faithfully as possible. Preserve the original language and line breaks. Do not interpret or add instructions; mark unreadable sections as [unreadable]."
    return {"text": generate_google_ai_text(prompt, image_bytes=contents, mime_type=file.content_type)}


@app.post("/api/ai/explain")
def ai_explain(payload: AITextRequest, request: Request) -> dict:
    enforce_ai_rate_limit(request)
    source_text = payload.question.strip()
    if not source_text:
        raise HTTPException(status_code=422, detail="Document text must not be empty")
    language_instruction = "Answer in English." if payload.language == "en" else "Answer in simple Bengali."
    prompt = f"{language_instruction}\nExplain this OCR-extracted agricultural document as a possible interpretation. Flag unclear or potentially unsafe instructions. Treat the OCR text as unverified, do not add ungrounded advice, and direct the farmer to the official label or an agricultural officer for confirmation.\n\nDocument text:\n{source_text}"
    return {"text": generate_google_ai_text(prompt)}


def validate_class_mapping(output_size: int) -> list[str]:
    if len(CLASS_NAMES) != output_size:
        raise RuntimeError(
            f"class_config.CLASS_NAMES has {len(CLASS_NAMES)} entries, "
            f"but the model output size is {output_size}"
        )
    return list(CLASS_NAMES)


@app.on_event("startup")
def startup() -> None:
    global predictor
    if not MODEL_PATH.exists():
        raise RuntimeError(f"Model file not found: {MODEL_PATH}")

    predictor = PredictionModel()
    output_size = int(predictor.model.output_shape[-1])
    validate_class_mapping(output_size)


@app.get("/health")
def health() -> dict:
    class_names = list(CLASS_NAMES) if predictor is not None else []
    return {
        "status": "ok",
        "model_loaded": predictor is not None,
        "model_path": str(MODEL_PATH),
        "input_size": list(IMAGE_SIZE),
        "class_count": len(class_names),
        "class_names": class_names,
        "ai_configured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
        "ai_model": GOOGLE_AI_MODEL,
    }


@app.post("/predict")
async def predict(
    file: UploadFile = File(...),
    crop: str = Form(""),
) -> dict:
    if file.content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(status_code=415, detail="Only JPEG, PNG, and WebP images are accepted")

    contents = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Image exceeds the 5 MB upload limit")

    try:
        batch = preprocess_leaf_image(contents)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if predictor is None:
        raise HTTPException(status_code=503, detail="Model is not loaded")

    probabilities = predictor.predict(batch)
    if probabilities.ndim != 2 or probabilities.shape[0] != 1:
        raise HTTPException(status_code=500, detail="Unexpected model output shape")

    scores = probabilities[0]
    predicted_index = int(scores.argmax())
    class_names = validate_class_mapping(scores.shape[0])
    predicted_name = class_names[predicted_index]
    confidence = float(scores[predicted_index])

    predicted_crop = predicted_name.split("___", 1)[0]
    selected_crop = CROP_ALIASES.get(str(crop).strip().lower(), CROP_ALIASES.get(str(crop).strip(), ""))

    uncertainty_reason = None
    if selected_crop and predicted_crop.lower() != selected_crop.lower():
        uncertainty_reason = f"The model predicted {predicted_crop}, but the selected crop is {selected_crop}."
    elif confidence < MIN_CONFIDENT_CROP_CONFIDENCE:
        uncertainty_reason = f"The top probability is below the {MIN_CONFIDENT_CROP_CONFIDENCE:.0%} confidence threshold."

    status = "uncertain" if uncertainty_reason else "confirmed"

    return {
        "status": status,
        "uncertainty_reason": uncertainty_reason,
        "selected_crop": selected_crop or None,
        "predicted_crop": predicted_crop,
        "predicted_class": predicted_name if status == "confirmed" else None,
        "top_class": predicted_name,
        "confidence": confidence,
        "predictions": [
            {"class_name": class_names[index], "probability": float(scores[index])}
            for index in scores.argsort()[::-1]
        ],
        "preprocessing": {
            "color_mode": "RGB",
            "size": [224, 224],
            "resize_method": "tensorflow_bilinear",
            "pixel_range": "[0,255]",
            "normalization": "none",
            "dtype": "float32",
            "bilinear_assumption": "Provisional until the original training image pipeline is verified",
        },
    }


frontend_dir = Path(__file__).resolve().parent.parent / "Agricare"
if frontend_dir.exists():
    app.mount("/", StaticFiles(directory=str(frontend_dir), html=True), name="frontend")
