/* AgriCare — first-party AI API client. Google credentials stay on the backend. */
(function (global) {
  'use strict';

  function apiBaseUrl() {
    const configured = String(global.AGRICARE_API_BASE_URL || '').trim().replace(/\/$/, '');
    if (configured) return configured;
    const isSeparateLocalFrontend = location.protocol === 'http:' &&
      (['localhost', '127.0.0.1'].includes(location.hostname) && location.port !== '8000');
    return isSeparateLocalFrontend ? 'http://127.0.0.1:8000' : '';
  }

  async function request(path, options) {
    const baseUrl = apiBaseUrl();
    const isPackagedApp = location.protocol === 'file:' ||
      location.protocol === 'capacitor:' || location.protocol === 'app:';
    if (!baseUrl && (location.hostname.endsWith('github.io') || isPackagedApp)) {
      throw new Error('AI ব্যাকএন্ডের HTTPS URL সেট করা নেই। প্যাকেজ করার আগে js/ai-config.js-এ AGRICARE_API_BASE_URL দিন অথবা নেটিভ অ্যাপ থেকে AGRICARE_RUNTIME_CONFIG.apiBaseUrl দিন। Gemini key অ্যাপে যোগ করবেন না।');
    }

    let response;
    try {
      response = await fetch(`${baseUrl}${path}`, options);
    } catch (_) {
      throw new Error('AgriCare AI সার্ভারে সংযোগ করা যায়নি। সার্ভার চালু আছে কি না পরীক্ষা করুন।');
    }

    let body;
    try {
      body = await response.json();
    } catch (_) {
      throw new Error(`AI API থেকে JSON উত্তর পাওয়া যায়নি (HTTP ${response.status})। API URL সঠিক কি না এবং Python backend deploy/running আছে কি না যাচাই করুন।`);
    }
    if (!response.ok) {
      throw new Error(typeof body.detail === 'string' ? body.detail : 'AI অনুরোধ সম্পন্ন হয়নি।');
    }
    return body;
  }

  function chat(question, language = 'bn') {
    return request('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, language })
    }).then(result => result.text);
  }

  function diagnoseCrop(file, crop, language = 'bn') {
    const form = new FormData();
    form.append('file', file, 'leaf.jpg');
    form.append('crop', crop || '');
    form.append('language', language);
    return request('/api/ai/diagnose', { method: 'POST', body: form })
      .then(result => result.text);
  }

  function extractTextFromImage(file) {
    const form = new FormData();
    form.append('file', file, file.name || 'document');
    return request('/api/ai/ocr', { method: 'POST', body: form })
      .then(result => result.text);
  }

  function explainDocument(text, language = 'bn') {
    return request('/api/ai/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: text, language })
    }).then(result => result.text);
  }

  global.AgriAI = { chat, diagnoseCrop, extractTextFromImage, explainDocument };
})(window);
