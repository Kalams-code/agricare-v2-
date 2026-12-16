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

The diagnosis scanner sends the EXIF-stripped, compressed image and selected crop as a multipart request to `POST /api/ai/diagnose`. Voice chat, OCR, and document explanation use `POST /api/ai/chat`, `/api/ai/ocr`, and `/api/ai/explain`. These routes call Google Gemini from this backend; the browser never receives the API key. When the UI is opened from a separate local frontend server (or directly as a file), it targets `http://127.0.0.1:8000`; otherwise it uses the same origin. Keep the API running while using AI features. The generated demo leaf images are synthetic and their model results are not meaningful for real diagnosis.

## Google Gemini API configuration

1. Install the backend requirements, including `google-genai` and `python-dotenv`.
2. Paste your key after `GEMINI_API_KEY=` in `backend/.env`. This local file is loaded by the backend and ignored by Git. Never put the key in HTML, JavaScript, browser storage, or commit it.
3. Optionally change `GOOGLE_AI_MODEL` in that file (defaults to `gemini-2.5-flash`).
4. Restart Uvicorn after saving the file.

The key is read only by `backend/main.py`; missing configuration returns HTTP 503. AI upload limits are 5 MB for leaf images and 10 MB for OCR documents. AI endpoints also have an in-process per-IP request limit.

## Deploying the API for GitHub Pages

GitHub Pages hosts static files; a GitHub Actions secret does not start the FastAPI server or make the secret available to a running API. This repository includes a Render Blueprint in `render.yaml` for the backend:

1. In Render, create a Blueprint deployment from this GitHub repository and deploy the `agricare-api` web service.
2. In the Render service's Environment settings, set `GEMINI_API_KEY` to the rotated Gemini key. Do not rely on the GitHub Actions secret for the running service.
3. After deployment, check `https://<your-render-service>.onrender.com/health`; it should return JSON and show `ai_configured: true`.
4. Put the backend's public base URL (no trailing slash) in `Agricare/js/ai-config.js` as the value of `window.AGRICARE_API_BASE_URL`, then commit/push that public URL configuration. It is an address, not a secret. The frontend is already CSP-configured for Render-hosted APIs.
5. Redeploy/refresh the GitHub Pages site and retry chat or image analysis.

The diagnosis/voice pages show a specific configuration error if GitHub Pages is used without an API URL. Non-JSON responses include the HTTP status so an API URL that points to the static Pages site can be identified quickly.

## Electron and Android packaging

Do not bundle `backend/.env`, `GEMINI_API_KEY`, or the Python server in Electron or the APK. Deploy the API once to an HTTPS host (the Render Blueprint above is one option); the installed apps then call that remote API and do not need a local Python process. AI features require internet access.

- For a simple build, set the public API origin in `Agricare/js/ai-config.js` before packaging. The origin is not a secret.
- Electron can instead expose `window.AGRICARE_RUNTIME_CONFIG = { apiBaseUrl: 'https://your-api-host' }` from its preload script before the page loads. Keep `contextIsolation` enabled and expose only this public URL, never the API key.
- For an Android WebView package, set the same public HTTPS origin in the packaged `ai-config.js` (or inject the `AGRICARE_RUNTIME_CONFIG` object before loading the app page) and grant the app internet permission. Do not use `127.0.0.1` for the production API; on a phone that address means the phone itself.
- If using a custom API domain rather than `*.onrender.com`, add that exact HTTPS host to the `connect-src` Content Security Policy on `diagnose.html` and `voice.html`.

The current Render Blueprint is a hosted Python API, not a local server dependency. If the deployment platform sleeps or is unavailable, the mobile app cannot use Gemini until the hosted API responds. A managed/serverless API host can be substituted later without changing the app as long as it implements the same `/api/ai/*` endpoints.

The current CORS configuration is permissive for local development. Before public deployment, restrict `allow_origins` to the frontend origin, configure HTTPS, and add real user authentication / gateway quotas and a shared rate limiter; the in-process IP limit is only a basic safeguard and is not sufficient by itself for a public service using a billable API key. Keep the frontend and API same-origin where possible, or configure the production API origin in `window.AGRICARE_API_BASE_URL` and allow that origin in the page CSP and backend CORS settings.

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
