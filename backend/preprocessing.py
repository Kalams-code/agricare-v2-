"""Image preprocessing for the AgriCare Keras model.

Keep this code isolated so it can later be replaced with the exact training
preprocessing pipeline. Until that pipeline is verified, resizing is assumed to
use TensorFlow bilinear interpolation.
"""

from io import BytesIO

import numpy as np
from PIL import Image, UnidentifiedImageError
import tensorflow as tf

IMAGE_SIZE = (224, 224)


def preprocess_leaf_image(image_bytes: bytes) -> np.ndarray:
    """Convert one uploaded image to the model input tensor.

    The current provisional pipeline is:
      1. Decode and convert the image to RGB.
      2. Resize to 224 x 224 with TensorFlow bilinear interpolation.
      3. Cast to float32.
      4. Preserve raw [0, 255] pixels; do not divide or normalize.

    Returns a float32 NumPy batch with shape (1, 224, 224, 3).
    """
    try:
        with Image.open(BytesIO(image_bytes)) as pil_image:
            rgb_image = pil_image.convert("RGB")

            tensor = tf.convert_to_tensor(np.asarray(rgb_image), dtype=tf.float32)
            tensor = tf.image.resize(
                tensor,
                size=IMAGE_SIZE,
                method=tf.image.ResizeMethod.BILINEAR,
            )
            tensor = tf.cast(tensor, tf.float32)

            batch = tf.expand_dims(tensor, axis=0)
            return batch.numpy()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise ValueError("The uploaded file is not a readable image") from exc
