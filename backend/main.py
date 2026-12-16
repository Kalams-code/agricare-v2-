"""FastAPI backend for AgriCare leaf-disease prediction."""

from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import tensorflow as tf

from class_config import CLASS_NAMES
from preprocessing import IMAGE_SIZE, preprocess_leaf_image

MODEL_PATH = Path(__file__).resolve().parent / "model" / "agricare_final.keras"
MAX_UPLOAD_BYTES = 5 * 1024 * 1024
ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}
MIN_CONFIDENT_CROP_CONFIDENCE = 0.60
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
