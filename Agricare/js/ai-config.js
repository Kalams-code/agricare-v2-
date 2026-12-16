/*
 * Public API base URL only. Never put a Gemini API key in this file.
 * Native wrappers may provide AGRICARE_RUNTIME_CONFIG.apiBaseUrl before page
 * scripts execute; the baked-in value is the fallback for static app builds.
 */
(function (global) {
	'use strict';

	const nativeConfig = global.AGRICARE_RUNTIME_CONFIG || {};
	const runtimeUrl = typeof nativeConfig.apiBaseUrl === 'string'
		? nativeConfig.apiBaseUrl.trim()
		: '';
	const buildUrl = typeof global.AGRICARE_API_BASE_URL === 'string'
		? global.AGRICARE_API_BASE_URL.trim()
		: '';

	global.AGRICARE_API_BASE_URL = runtimeUrl || buildUrl;
})(window);
