# AgriCare FastAPI Backend

## Preprocessing

`preprocessing.py` contains the isolated upload preprocessing function:

- PIL converts the uploaded image to RGB.
- TensorFlow resizes it to `224 x 224` using bilinear interpolation.
- Pixels are cast to `float32` and remain in raw `[0, 255]` range.
- No division by 255 and no additional normalization are applied.

Bilinear resizing is a **provisional assumption** because the original training-notebook image loading and resizing code could not be located. Verify the training pipeline before changing this function.

## Setup

From the workspace root:

```powershell
cd g:\Agricare-v1\backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\uvicorn.exe main:app --host 127.0.0.1 --port 8000
```

Open `http://127.0.0.1:8000/diagnose.html` for the UI. API documentation is at `http://127.0.0.1:8000/docs`.

The diagnosis scanner sends the EXIF-stripped, compressed image and selected crop as a multipart request to `POST /predict`. When the UI is opened from a separate local frontend server (or directly as a file), it targets `http://127.0.0.1:8000`; otherwise it uses the same origin. Keep the API running while analyzing images. The generated demo leaf images are synthetic and their model results are not meaningful for real diagnosis.

## Class names

The ordered 14 model labels are centralized in `class_config.py`. They correspond to output indices `0-13` in that file. The API validates that exactly 14 names match the model's 14 outputs at startup.

The mapping is applied only as supplied; the `.keras` archive metadata does not contain a class-name table, so it cannot independently prove that the output indices match the original training `class_names` order. Confirm this against the original training notebook/data generator before relying on predictions.

## Test with a real leaf image

Use PowerShell or Swagger UI:

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:8000/predict" -Method Post -Form @{ file = Get-Item "C:\path\to\leaf.jpg" }
```

The response includes `predicted_class`, `confidence`, per-class probabilities, and the preprocessing settings actually used.

Recommended test images:

- One healthy leaf and one visibly diseased leaf.
- JPEG, PNG, and WebP files from a phone or camera.
- A different crop or poor-quality image to verify error handling.

Do not compare this result as a final accuracy measurement until the original training preprocessing and class order are verified.
