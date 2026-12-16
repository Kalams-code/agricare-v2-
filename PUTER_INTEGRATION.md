# AgriCare Puter.js Integration

## Added/modified
- `Agricare/js/puter-ai.js`: centralized Puter.js authentication, chat, vision, OCR, document, translation, summary, model, TTS, error and rate-limit handling.
- `Agricare/js/voice.js`: Puter AI chat assistant, login/logout, clear, copy, speech recognition and browser TTS.
- `Agricare/js/page-diagnose.js`: real uploaded-image Puter Vision workflow, OCR UI integration and EXIF-stripped image handling.
- `Agricare/diagnose.html`: Vision/OCR tabs and Puter login/status UI.
- `Agricare/voice.html`: Puter login/status/chat controls and SDK loading.
- `Agricare/index.html`: Puter SDK/CSP loading.

Existing local Keras/FastAPI files remain unchanged and are not treated as the Puter cloud AI provider. Existing ordinary weather, market, storage, profile, finance, navigation and DAE features remain.

## Local setup
Serve AgriCare over HTTP, not `file://`:

```powershell
cd g:\Agricare-v1
python -m http.server 8080 --directory g:\Agricare-v1\Agricare
```

Open `http://127.0.0.1:8080/`.

Puter.js usage requires an internet connection and a Puter account for AI calls. Click **Puter দিয়ে লগইন** before Vision, OCR or chat requests. Puter.js opens its official authentication window. Puter usage is billed to or limited by the authenticated user's Puter account; no developer API key is included.

## Test status
Passed:
- Pre-modification backup created: `G:\Agricare-v1-backup-20261216.zip`
- JavaScript syntax validation for `puter-ai.js`, `voice.js`, and `page-diagnose.js`
- VS Code/Pylance diagnostics: no errors in modified JavaScript modules
- `/diagnose.html` loads in the local browser with no JavaScript page error
- `/voice.html` loads in the local browser with no JavaScript page error
- OCR and vision UI are present and offline/authentication states are shown

Not fully testable in this environment:
- Actual Puter login popup/account authentication
- Paid/usage-limited Puter responses
- Real crop Vision accuracy
- OCR recognition against real pesticide/fertilizer documents
- Bangla/English Puter text and TTS generation
- File chooser invalid/oversize edge cases in an automated browser

## Remaining limitations
- Puter AI availability and model selection can change; the app does not hardcode a provider-specific model for chat/vision.
- OCR is model-supported by Puter. OCR text is not verification of labels or safety instructions.
- The local Keras classifier remains separate and optional; it must be clearly identified as a local model prediction, not Puter Vision output.
- Web Speech Recognition support varies by browser. Browser TTS is retained as fallback.
