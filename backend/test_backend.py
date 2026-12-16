from io import BytesIO

import numpy as np
from PIL import Image

from preprocessing import preprocess_leaf_image


def make_test_jpeg() -> bytes:
    image = Image.new("RGB", (300, 150), color=(255, 128, 32))
    buffer = BytesIO()
    image.save(buffer, format="JPEG")
    return buffer.getvalue()


def test_preprocess_shape_dtype_and_raw_range():
    batch = preprocess_leaf_image(make_test_jpeg())

    assert batch.shape == (1, 224, 224, 3)
    assert batch.dtype == np.float32
    assert float(batch.min()) >= 0.0
    assert float(batch.max()) <= 255.0


def test_preprocess_rejects_invalid_image():
    try:
        preprocess_leaf_image(b"not an image")
    except ValueError:
        return
    raise AssertionError("Invalid image bytes should raise ValueError")


def test_centralized_class_mapping():
    from class_config import CLASS_NAMES

    assert len(CLASS_NAMES) == 14
    assert len(set(CLASS_NAMES)) == 14
    assert all("___" in name or "__" in name for name in CLASS_NAMES)
