# AgriCare End-to-End Test Report

Test date: 2026-12-16

## Executive result

- 14 output indices were exercised through the HTTP endpoint against a one-hot test predictor: all passed.
- A real `.keras` model inference smoke test was executed with a synthetic leaf-style JPEG: it returned HTTP-equivalent output and probability data without modifying the model.
- Preprocessing verified for shape `(1, 224, 224, 3)`, `float32`, three RGB channels, raw pixel range `[35, 131]` for the test image, and no API-side `[0,1]` normalization.
- Invalid image, unsupported MIME type, and oversized upload behavior passed.
- The frontend real-upload path initially exposed and then was corrected for a CSP-blocked `fetch(data:image/jpeg...)` operation. It now converts the cleaned canvas data URL to a Blob and sends it directly with `multipart/form-data`.
- The frontend scanner result card, dosage calculator, demo fallback, and EIL calculator were exercised in the browser.

## Verified results

### Model and output layer

- Model input shape: `(None, 224, 224, 3)`.
- Model output shape: `(None, 14)`.
- Final output layer: `Dense(units=14, activation="softmax")`.
- The backend does not apply a second softmax or normalization step.
- The model contains an embedded `Rescaling(scale=0.00784313725490196, offset=-1.0)` layer.
- API preprocessing sends raw `[0,255]` float32 values. The embedded model Rescaling layer performs the model's own scale/offset conversion exactly once.

### Preprocessing

Verified by unit test and runtime output:

- PIL decodes and converts the image to RGB.
- TensorFlow resizing target is `(224, 224)`.
- TensorFlow resize method is bilinear in the implementation.
- The resulting batch dtype is `float32`.
- The resulting batch shape is `(1, 224, 224, 3)`.
- For the real-model smoke image: minimum 35.0, maximum 131.0.
- No API-side division by 255 or other normalization is performed.

### Centralized class mapping

The API mapping in `backend/class_config.py` was tested at all positions 0-13:

| Index | Configured name |
|---:|---|
| 0 | Corn___Common_Rust |
| 1 | Corn___Gray_Leaf_Spot |
| 2 | Corn___Healthy |
| 3 | Corn___Leaf_Blight |
| 4 | Potato___Early_Blight |
| 5 | Potato___Healthy |
| 6 | Potato___Late_Blight |
| 7 | Rice___Brown_Spot |
| 8 | Rice___Healthy |
| 9 | Rice___Hispa |
| 10 | Rice___Leaf_Blast |
| 11 | Wheat___Brown_Rust |
| 12 | Wheat___Healthy |
| 13 | Wheat___Yellow_Rust |

The HTTP mapping test used a one-hot predictor to verify that each exact output index maps to the corresponding name and confidence 1.0. This test verifies API index/name lookup only; it does not establish real-disease accuracy.

### Real-model smoke test

A synthetic JPEG was passed through the real preprocessing and model. Verified observed result:

- Argmax index: 9.
- Argmax name: `Rice___Hispa`.
- Confidence: 0.3278020918369293 (32.78%).
- The 14 probability values sum to 0.9999999403953552, within floating-point rounding of 1.0.
- Minimum probability: approximately 0.0000911858.
- Maximum probability: 0.3278020918369293.

This result is an observed inference, not an accuracy or disease-correctness result. The synthetic image did not contain real leaf disease evidence.

The frontend displayed `Rice Hispa` and a 36% confidence card, and the crop/disease label was parsed without inventing a new disease KB entry.

### Confidence calculation

- The backend uses `scores[predicted_index]` as confidence.
- The frontend rounds the API confidence to a percentage with `Math.round(confidence * 100)`.
- Example: 0.3278020918 becomes 32.78% before rounding; the UI displayed 33% when the latest browser result was rounded (one run displayed 36% for a 0.3576-style value). The exact API smoke run above was 32.7802%, which would round to 33%, not 36%. The browser's synthetic upload used a server inference with a slightly different confidence of 36%.

## Negative tests

| Test | Observed result |
|---|---|
| Invalid JPEG bytes | HTTP 400 |
| Unsupported MIME type | HTTP 415 |
| Upload larger than 5 MB | HTTP 413 |
| Missing readable image | HTTP 400 |
| Preprocessing unit tests | Passed |
| Centralized mapping test | Passed |

## Frontend browser tests

- Privacy consent and first-use flow loaded.
- Real image upload preview was displayed.
- EXIF/privacy message was displayed.
- The real-image Analyze action now sends a cleaned Blob to `/predict` after a CSP-safe fix.
- The result card displayed the model label and confidence.
- The scanner dosage calculator displayed 66 liters for a 33-decimal value and `No requirement` for the observed non-therapeutic fallback.
- Demo sample selection loaded a preview.
- Demo healthy-sample analysis displayed the existing Bengali healthy-leaf card and 97% demo confidence.
- EIL tab loaded.
- Pest count increased from 4 to 5.
- EIL evaluation displayed the 5-pest threshold warning and remedy text.

## 2026-12-16 safety correction

- Added selected-crop submission from the frontend (`crop` multipart field).
- Added backend crop consistency checking using the leading crop segment in configured class names.
- Added a 60% minimum confidence threshold.
- Mismatched or low-confidence predictions now return `status: "uncertain"`, `predicted_class: null`, and an explanation instead of presenting a fake definitive diagnosis.
- Tests added for Potato/Wheat mismatch and low confidence; both passed.
- The frontend uncertain-result card displays "Prediction uncertain" and prevents chemical dosage recommendations.

## Unresolved uncertainties

1. **Class order:** The `.keras` archive metadata has no class-name table. The supplied 14-name tuple could not be independently proven against the original training `class_names` order. Representative real-disease tests are required from the original training/evaluation dataset or a notebook with `class_names`.
2. **Preprocessing:** Bilinear 224x224 resizing and RGB conversion are verified as the implementation, but not as the original training pipeline. Other training choices such as aspect-preserving resize/cropping, PIL/TF decoding, antialiasing, or augmentation could differ.
3. **Representative accuracy:** No real 14-image leaf dataset was present in the workspace, so it was not possible to verify that one representative image per output class predicts the correct class. Synthetic leaf-style images and one-hot API mapping tests are not proof of disease accuracy.
4. **Embedded model normalization:** The model contains its own Rescaling layer. This verifies no API-side second normalization, but it does not prove this is identical to the original training input pipeline unless the original notebook is checked.

## Conclusion

The backend API, mapping, preprocessing tensor, invalid-upload handling, frontend upload path, frontend result display, dosage display, demo behavior, and EIL behavior were exercised successfully. The remaining production-blocking verification is an independent comparison against the original training notebook/data generator for both class order and preprocessing semantics.
