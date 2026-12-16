/* AgriCare — first-party AI API client. Google credentials stay on the backend. */
(function (global) {
  'use strict';

  function apiBaseUrl() {
    const configured = String(global.AGRICARE_API_BASE_URL || '').trim().replace(/\/$/, '');
    if (configured) return configured;
    const isSeparateLocalFrontend = location.protocol === 'file:' ||
      (['localhost', '127.0.0.1'].includes(location.hostname) && location.port !== '8000');
    return isSeparateLocalFrontend ? 'http://127.0.0.1:8000' : '';
  }

  async function request(path, options) {
    let response;
    try {
      response = await fetch(`${apiBaseUrl()}${path}`, options);
    } catch (_) {
      throw new Error('AgriCare AI সার্ভারে সংযোগ করা যায়নি। সার্ভার চালু আছে কি না পরীক্ষা করুন।');
    }

    let body;
    try {
      body = await response.json();
    } catch (_) {
      throw new Error('সার্ভার থেকে সঠিক উত্তর পাওয়া যায়নি।');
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
