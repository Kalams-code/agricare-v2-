"""End-to-end API mapping and validation checks.

This suite uses synthetic fixtures for HTTP/mapping coverage. It does not
assert which real disease a model predicts from an arbitrary fixture.
"""

from io import BytesIO

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

import main


class OneHotPredictor:
    def __init__(self, output_index: int) -> None:
        self.output_index = output_index

    def predict(self, batch):
        output = np.zeros((1, 14), dtype=np.float32)
        output[0, self.output_index] = 1.0
        return output


def test_mapped_output_indices_end_to_end():
    with TestClient(main.app) as client:
        for index, name in enumerate(main.CLASS_NAMES):
            main.predictor = OneHotPredictor(index)
            response = client.post(
                "/predict",
                files={"file": (f"class_{index}.jpg", make_jpeg_bytes(), "image/jpeg")},
            )
            assert response.status_code == 200
            body = response.json()
            assert body["predicted_class"] == name
            assert body["confidence"] == 1.0

            crop = name.split("___", 1)[0]
            assert body["predicted_class"].startswith(crop + "___")
            assert len(body["predictions"]) == 14
            assert sum(item["probability"] for item in body["predictions"])


def test_invalid_image_returns_400():
    with TestClient(main.app) as client:
        response = client.post(
            "/predict",
            files={"file": ("invalid.jpg", b"not an image", "image/jpeg")},
        )
        assert response.status_code == 400


def test_invalid_mime_returns_415():
    with TestClient(main.app) as client:
        response = client.post(
            "/predict",
            files={"file": ("image.txt", b"text", "text/plain")},
        )
        assert response.status_code == 415


def test_oversized_upload_returns_413():
    with TestClient(main.app) as client:
        oversize = make_jpeg_bytes(size=(2200, 2200), quality=100)
        oversize += b"x" * (5 * 1024 * 1024)
        response = client.post(
            "/predict",
            files={"file": ("oversized.jpg", oversize, "image/jpeg")},
        )
        assert response.status_code == 413


def test_crop_mismatch_returns_uncertain():
    with TestClient(main.app) as client:
        main.predictor = OneHotPredictor(11)  # Wheat___Brown_Rust
        response = client.post(
            "/predict",
            data={"crop": "আলু"},
            files={"file": ("potato.jpg", make_jpeg_bytes(), "image/jpeg")},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "uncertain"
        assert body["selected_crop"] == "Potato"
        assert body["predicted_crop"] == "Wheat"
        assert body["predicted_class"] is None


def test_unsupported_selected_crop_returns_uncertain():
    with TestClient(main.app) as client:
        main.predictor = OneHotPredictor(0)  # Corn___Common_Rust
        response = client.post(
            "/predict",
            data={"crop": "বেগুন"},
            files={"file": ("eggplant.jpg", make_jpeg_bytes(), "image/jpeg")},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "uncertain"
        assert body["selected_crop"] == "Eggplant"
        assert body["predicted_crop"] == "Corn"
        assert body["predicted_class"] is None


class LowConfidencePredictor:
    def predict(self, batch):
        output = np.full((1, 14), 1.0 / 14.0, dtype=np.float32)
        output[0, 4] = 0.55
        output[0, :] /= output[0, :].sum()
        return output


def test_low_confidence_returns_uncertain():
    with TestClient(main.app) as client:
        main.predictor = LowConfidencePredictor()
        response = client.post(
            "/predict",
            data={"crop": "আলু"},
            files={"file": ("potato.jpg", make_jpeg_bytes(), "image/jpeg")},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "uncertain"
        assert body["confidence"] < main.MIN_CONFIDENT_CROP_CONFIDENCE


def make_jpeg_bytes(size=(224, 224), quality=90) -> bytes:
    image = Image.new("RGB", size, color=(90, 140, 60))
    buffer = BytesIO()
    image.save(buffer, format="JPEG", quality=quality)
    return buffer.getvalue()
