/* AgriCare — Centralized Puter.js AI engine. No direct third-party AI APIs. */
(function (global) {
  'use strict';

  const SYSTEM_PROMPT = `You are AgriCare, a Bangla-first agricultural assistant for farmers in Bangladesh.
Prefer simple, practical Bangla unless the user asks for English.
Ask clarifying questions when crop, location, growth stage, symptoms, or treatment context is missing.
Clearly distinguish confirmed facts from possibilities and uncertainty.
Do not invent statistics, government approvals, pesticide dosages, safety intervals, market prices, weather, or official notices.
Do not provide unsafe pesticide recommendations. For chemical use, advise consulting a local DAE/agricultural officer and following the official product label.
Never claim that an uploaded image confirms a disease. Describe what is visible and what is possible.
When real-time weather, market, or government information is needed, say that live data must be checked through a verified source.`;

  let initialized = false;
  let conversation = [];

  function isSdkReady() { return typeof global.puter !== 'undefined' && global.puter.ai && global.puter.auth; }

  async function initialize() {
    if (!isSdkReady()) throw new Error('Puter.js SDK লোড হয়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।');
    if (!global.navigator.onLine) throw new Error('আপনি এখন অফলাইনে আছেন। ইন্টারনেট চালু করে আবার চেষ্টা করুন।');
    initialized = true;
    return true;
  }

  function isAuthenticated() {
    try { return isSdkReady() && global.puter.auth.isSignedIn(); } catch (_) { return false; }
  }

  async function getCurrentUser() {
    if (!isSdkReady()) return null;
    if (!isAuthenticated()) return null;
    try { return await global.puter.auth.getUser(); } catch (_) { return null; }
  }

  async function login() {
    await initialize();
    if (isAuthenticated()) return getCurrentUser();
    return global.puter.auth.signIn();
  }

  async function logout() {
    if (!isSdkReady()) return;
    await global.puter.auth.signOut();
  }

  function extractText(response) {
    if (typeof response === 'string') return response;
    const content = response?.message?.content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) return content.filter(x => typeof x?.text === 'string').map(x => x.text).join('\n');
    return '';
  }

  async function requireReady() {
    await initialize();
    if (!isAuthenticated()) throw new Error('Puter লগইন প্রয়োজন। নীচের “Puter দিয়ে লগইন” বাটনে ক্লিক করুন।');
  }

  async function chat(prompt, options = {}) {
    await requireReady();
    const history = Array.isArray(options.messages) ? options.messages : conversation;
    const messages = [...history];
    if (!messages.length || messages[0].role !== 'system') messages.unshift({ role: 'system', content: SYSTEM_PROMPT });
    if (typeof prompt === 'string' && prompt.trim()) messages.push({ role: 'user', content: prompt.trim() });
    const result = await global.puter.ai.chat(messages, { normalize: true, ...options.aiOptions });
    const text = extractText(result).trim();
    if (!text) throw new Error('Puter AI কোনো লেখা উত্তর দিতে পারেনি। আবার চেষ্টা করুন।');
    conversation = [...messages, { role: 'assistant', content: text }];
    return text;
  }

  function clearConversation() { conversation = []; }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('ছবিটি পড়া যায়নি।'));
      reader.readAsDataURL(blob);
    });
  }

  async function analyzeImage(file, question, options = {}) {
    await requireReady();
    if (!(file instanceof Blob) && typeof file !== 'string') throw new Error('সঠিক ছবি ফাইল পাওয়া যায়নি।');
    const imageUrl = file instanceof Blob ? await blobToDataUrl(file) : file;
    if (!imageUrl) throw new Error('ছবির ডেটা পাওয়া যায়নি।');
    const prompt = question || 'এই কৃষি ছবিটি বিশ্লেষণ করুন।';
    const messages = [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: imageUrl } }
        ]
      }
    ];
    const result = await global.puter.ai.chat(messages, {
      model: options.model || 'gpt-4o-mini',
      normalize: true,
      ...options
    });
    const text = extractText(result).trim();
    if (!text) throw new Error('ছবির বিশ্লেষণ পাওয়া যায়নি। স্পষ্ট আরেকটি ছবি দিন।');
    return text;
  }

  async function extractTextFromImage(file, options = {}) {
    await requireReady();
    if (!(file instanceof Blob) && typeof file !== 'string') throw new Error('OCR-এর জন্য সঠিক ছবি ফাইল দিন।');
    const result = await global.puter.ai.img2txt(file, options.model ? { model: options.model } : {});
    if (typeof result !== 'string' || !result.trim()) throw new Error('ছবিতে পড়া যায় এমন লেখা পাওয়া যায়নি। পরিষ্কার আলোকিত ছবি দিন।');
    return result.trim();
  }

  async function diagnoseCrop(file, crop = '', language = 'bn') {
    const langInstruction = language === 'en' ? 'Answer in English.' : 'Answer mainly in simple Bengali.';
    const prompt = `${langInstruction} Analyze this uploaded crop image only. Crop context: ${crop || 'not specified'}.
Return the following sections clearly:
১. Crop name
২. Visible symptoms
৩. Possible disease or pest (not confirmed)
৪. Likely causes
৫. Organic management suggestions
৬. Prevention
৭. When to contact an agricultural officer
Do not add fake confidence scores. Do not invent pesticide names, dosages, safety intervals, MRP, or government approval. If unclear, request a sharper close-up photo.`;
    return analyzeImage(file, prompt);
  }

  async function generateFarmerAdvice(question, language = 'bn') {
    return chat(`${language === 'en' ? 'Answer in English.' : 'Answer in simple Bengali.'}\n${question}`);
  }

  async function analyzePlantSymptoms(text, language = 'bn') {
    return chat(`${language === 'en' ? 'Answer in English.' : 'Answer in simple Bengali.'}\nAnalyze these plant symptoms and ask for a clear crop photo if needed:\n${text}`);
  }

  async function analyzeAgricultureDocument(text, language = 'bn') {
    return chat(`${language === 'en' ? 'Answer in English.' : 'Answer in simple Bengali.'}\nReview this extracted agricultural document text. Explain it as a likely interpretation, flag unclear or unsafe instructions, and never treat OCR text as verified advice:\n${text}`);
  }

  async function translate(text, target = 'bn') {
    return chat(`Translate accurately into ${target === 'en' ? 'English' : 'simple Bengali'}. Preserve uncertainty and agricultural terms:\n${text}`);
  }

  async function summarize(text, language = 'bn') {
    return chat(`${language === 'en' ? 'Summarize in English.' : 'বাংলায় সংক্ষিপ্ত সারাংশ দিন।'}\n${text}`);
  }

  async function generateSpeech(text, options = {}) {
    await requireReady();
    if (!global.puter.ai.txt2speech) throw new Error('Puter TTS এই সেশনটিতে উপলব্ধ নয়। ব্রাউজারের বাংলা ভয়েস ব্যবহার করুন।');
    if (!text || text.length > 3000) throw new Error('কথা বলানোর জন্য লেখা খালি বা ৩০০০ অক্ষরের বেশি।');
    return global.puter.ai.txt2speech(text, options.language || 'bn-BD', options.voice || 'Joanna', options.engine || 'neural', false);
  }

  async function getAvailableModels(provider) {
    await requireReady();
    if (!global.puter.ai.listModels) return [];
    return global.puter.ai.listModels(provider || null);
  }

  function handleError(error) {
    const code = error?.code || error?.error || '';
    const message = error?.message || error?.msg || String(error || 'অজানা ত্রুটি');
    if (/offline|network/i.test(message) || code === 'network_error') return 'ইন্টারনেট সংযোগ নষ্ট হয়েছে। সংযোগ ফিরে এলে আবার চেষ্টা করুন।';
    if (/insufficient_funds|balance|credit/i.test(`${code} ${message}`)) return 'Puter ব্যবহার ব্যালেন্স বা ব্যবহার সীমা শেষ হতে পারে। Puter অ্যাকাউন্টে ব্যালেন্স/কোটা পরীক্ষা করে আবার চেষ্টা করুন।';
    if (/rate|429|quota|limit/i.test(`${code} ${message}`)) return 'Puter AI-এর ব্যবহার সীমা reached; কিছুক্ষণ পর আবার চেষ্টা করুন।';
    if (/auth|login|signed|401|403/i.test(`${code} ${message}`)) return 'Puter লগইন বা অনুমতি প্রয়োজন। “Puter দিয়ে লগইন” বাটনে আবার চেষ্টা করুন।';
    if (/invalid|unknown|retired|bad_request/i.test(`${code} ${message}`)) return 'Puter AI অনুরোধ গ্রহণ করেনি। ভিন্ন মডেল বা পরিষ্কার ফাইল দিয়ে আবার চেষ্টা করুন।';
    if (/input_too_large/i.test(`${code} ${message}`)) return 'ফাইলটি খুব বড়। ৫ MB-এর ছোট JPEG/PNG/WebP ছবি ব্যবহার করুন।';
    return message;
  }

  global.AgriPuterAI = {
    initialize, isAuthenticated, getCurrentUser, login, logout,
    chat, clearConversation, analyzeImage, extractText, extractTextFromImage,
    diagnoseCrop, generateFarmerAdvice, analyzePlantSymptoms, analyzeAgricultureDocument,
    translate, summarize, generateSpeech, getAvailableModels, handleError
  };
})(window);
