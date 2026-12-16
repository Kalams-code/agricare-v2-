/* ==========================================================================
   AgriCare — AI Crop Leaf Scanner, Dosage Calc, Dealer-Proof & EIL Calculator
   ========================================================================== */
(function (global) {
  'use strict';

  const DEMO_SAMPLES = [];

  let currentImageDataUrl = '';
  let currentImageIsDemo = false;
  let currentDiagnosis = null;
  let currentRemedyTab = 'chemical';
  let eilCount = 4;

  function generateSampleLeafDataUrl(sample) {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');

    // Natural soil/field backdrop
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 480, 300);

    // Leaf shape
    ctx.fillStyle = sample.bg;
    ctx.beginPath();
    ctx.moveTo(40, 160);
    ctx.quadraticCurveTo(240, 20, 440, 150);
    ctx.quadraticCurveTo(240, 280, 40, 160);
    ctx.fill();

    // Leaf midrib vein
    ctx.strokeStyle = '#bef264';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(48, 160);
    ctx.lineTo(430, 150);
    ctx.stroke();

    // Disease lesion markers or healthy shine
    if (sample.id !== 'healthy-leaf') {
      const spots = [
        [150, 130, 24, 11],
        [235, 175, 28, 13],
        [310, 125, 22, 10],
        [190, 110, 18, 9],
        [355, 162, 20, 10]
      ];
      spots.forEach(([x, y, rx, ry]) => {
        ctx.fillStyle = sample.borderColor;
        ctx.beginPath();
        ctx.ellipse(x, y, rx + 4, ry + 3, 0.15, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = sample.spotColor;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0.15, 0, Math.PI * 2);
        ctx.fill();
      });
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.ellipse(220, 115, 110, 18, -0.05, 0, Math.PI * 2);
      ctx.fill();
    }

    return canvas.toDataURL('image/jpeg', 0.85);
  }

  function showPreviewStage(dataUrl, exifStripped) {
    const stage = document.getElementById('scannerStage');
    const preview = document.getElementById('preview');
    const privacyPill = document.getElementById('exifPrivacyPill');
    if (preview) preview.src = dataUrl;
    if (stage) stage.hidden = false;
    if (privacyPill) privacyPill.hidden = !exifStripped;
  }

  function getApiBaseUrl() {
    const isLocalFrontend = location.protocol === 'file:' ||
      (['localhost', '127.0.0.1'].includes(location.hostname) && location.port !== '8000');
    return isLocalFrontend ? 'http://127.0.0.1:8000' : '';
  }

  function dataUrlToBlob(dataUrl) {
    const [header, encoded] = dataUrl.split(',', 2);
    const mimeType = header.match(/^data:([^;]+)/)?.[1] || 'image/jpeg';
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mimeType });
  }

  function renderApiPredictionResult(result, latencyMs, isDemo) {
    const container = document.getElementById('pestResult');
    if (!container) return;

    const { el, clearNode } = global.Security;
    clearNode(container);
    const confidence = Math.max(0, Math.min(100, Math.round(Number(result.confidence || 0) * 100)));
    const isUncertain = result.status !== 'confirmed';
    const classLabel = String(result.top_class || result.predicted_class || 'Unknown')
      .replace('___', ' — ')
      .replaceAll('_', ' ');
    const predictions = Array.isArray(result.predictions) ? result.predictions.slice(0, 3) : [];
    const card = el('div', { className: 'diag-card' });

    card.appendChild(el('div', { className: 'diag-header' }, [
      el('div', {}, [
        el('div', { className: 'diag-title', text: isUncertain ? 'অনিশ্চিত AI পূর্বাভাস' : classLabel }),
        el('div', { className: 'diag-subtitle', text: `মডেল শনাক্ত করেছে: ${classLabel} · বিশ্লেষণ সময়: ${latencyMs.toLocaleString('bn-BD')} ms` })
      ]),
      el('span', { className: `tag${isUncertain ? ' warning' : ''}`, text: isUncertain ? 'যাচাই প্রয়োজন' : 'মডেল ফলাফল' })
    ]));

    card.appendChild(el('div', { style: 'display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:var(--ink-secondary);' }, [
      el('span', { text: 'মডেলের confidence' }),
      el('span', { text: `${confidence.toLocaleString('bn-BD')}%` })
    ]));
    card.appendChild(el('div', { className: 'confidence-track' }, [
      el('div', { className: 'confidence-fill', style: `width:${confidence}%` })
    ]));

    if (isUncertain && result.uncertainty_reason) {
      card.appendChild(el('p', { style: 'margin-top:10px;font-size:13px;color:var(--ink-secondary);', text: result.uncertainty_reason }));
    }
    card.appendChild(el('p', { style: 'margin-top:10px;font-size:13px;color:var(--ink-secondary);', text: isDemo
      ? 'এটি একটি কৃত্রিম ডেমো ছবি; এর মডেল ফলাফল বাস্তব পাতার রোগ নির্ণয়ের জন্য ব্যবহার করবেন না।'
      : 'এটি AI মডেলের শ্রেণিবিন্যাস, নিশ্চিত রোগ নির্ণয় নয়। পাতার লক্ষণ মাঠে যাচাই করুন বা কৃষি কর্মকর্তার পরামর্শ নিন।' }));

    if (predictions.length) {
      card.appendChild(el('strong', { style: 'display:block;margin-top:12px;font-size:12px;', text: 'শীর্ষ মডেল পূর্বাভাস' }));
      predictions.forEach(item => {
        const label = String(item.class_name || '').replace('___', ' — ').replaceAll('_', ' ');
        const percent = Math.round(Number(item.probability || 0) * 100);
        card.appendChild(el('p', { style: 'font-size:12px;color:var(--ink-secondary);margin-top:4px;', text: `${label}: ${percent.toLocaleString('bn-BD')}%` }));
      });
    }

    container.appendChild(card);
    container.classList.add('show');
    container.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function requestDiagnosis(crop) {
    const formData = new FormData();
    formData.append('file', dataUrlToBlob(currentImageDataUrl), 'leaf.jpg');
    formData.append('crop', crop);

    const response = await fetch(`${getApiBaseUrl()}/predict`, { method: 'POST', body: formData });
    let result;
    try {
      result = await response.json();
    } catch (_) {
      throw new Error('সার্ভার থেকে সঠিক উত্তর পাওয়া যায়নি');
    }
    if (!response.ok) {
      const message = typeof result.detail === 'string' ? result.detail : 'ছবি বিশ্লেষণ করা যায়নি';
      throw new Error(message);
    }
    return result;
  }

  function renderDiagnosisResult(disease, latencyMs) {
    currentDiagnosis = disease;
    const container = document.getElementById('pestResult');
    if (!container) return;

    const { el, clearNode } = global.Security;
    clearNode(container);

    const severityTagClass = disease.severity === 'healthy'
      ? 'tag'
      : disease.severity === 'high'
        ? 'tag danger'
        : 'tag warning';

    const card = el('div', { className: 'diag-card' });

    // Header
    card.appendChild(el('div', { className: 'diag-header' }, [
      el('div', {}, [
        el('div', { className: 'diag-title', text: disease.bnName }),
        el('div', { className: 'diag-subtitle', text: `${disease.enName} · বিশ্লেষণ সময়: ${latencyMs.toLocaleString('bn-BD')} ms` })
      ]),
      el('span', { className: severityTagClass, text: disease.severityLabel })
    ]));

    // Confidence bar
    card.appendChild(el('div', { style: 'display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:var(--ink-secondary);' }, [
      el('span', { text: 'শনাক্তকরণ নির্ভুলতা (Confidence)' }),
      el('span', { text: `${disease.confidenceDefault.toLocaleString('bn-BD')}%` })
    ]));
    card.appendChild(el('div', { className: 'confidence-track' }, [
      el('div', { className: 'confidence-fill', style: `width:${disease.confidenceDefault}%` })
    ]));

    // Symptoms + TTS button
    card.appendChild(el('p', { style: 'font-size:13px;color:var(--ink-secondary);margin-bottom:10px;' }, [
      el('strong', { text: 'লক্ষণ: ' }),
      document.createTextNode(disease.symptoms)
    ]));

    card.appendChild(el('button', {
      type: 'button',
      className: 'secondary-btn',
      onClick: () => {
        const chemMsg = disease.dosagePerLiter > 0
          ? `অনুমোদিত জেনেরিক উপাদান ${disease.activeIngredient}, প্রতি লিটার পানিতে ${disease.dosagePerLiter} ${disease.dosageUnit} স্প্রে করুন।`
          : 'কোনো কীটনাশকের প্রয়োজন নেই।';
        global.VoiceModule?.speakBengali(`${disease.bnName}। ${disease.symptoms} ${chemMsg} ${disease.organicRemedy}`);
      }
    }, [el('i', { className: 'fa-solid fa-volume-high', 'aria-hidden': 'true' }), ' 🔊 পরামর্শ বাংলায় শুনুন']));

    // Remedy tabs (Chemical / Organic / Prevention)
    const remedyTabs = el('div', { className: 'remedy-tabs' });
    const remedyBox = el('div', { className: 'remedy-box' });

    function updateRemedyView(tabKey) {
      currentRemedyTab = tabKey;
      remedyTabs.querySelectorAll('.remedy-tab').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === tabKey);
      });
      clearNode(remedyBox);
      if (tabKey === 'chemical') {
        if (disease.dosagePerLiter > 0) {
          remedyBox.appendChild(el('p', { style: 'margin-bottom:6px;' }, [
            el('strong', { text: 'অনুমোদিত জেনেরিক উপাদান: ' }),
            document.createTextNode(disease.activeIngredient)
          ]));
          remedyBox.appendChild(el('p', { style: 'margin-bottom:6px;' }, [
            el('strong', { text: 'মাত্রা: ' }),
            document.createTextNode(`প্রতি লিটার পানিতে ${disease.dosagePerLiter.toLocaleString('bn-BD')} ${disease.dosageUnit}`)
          ]));
          remedyBox.appendChild(el('p', { style: 'font-size:12px;color:var(--muted);', text: `ফসল সংগ্রহের নিরাপদ বিরতি (PHI): স্প্রে করার অন্তত ${disease.phiDays.toLocaleString('bn-BD')} দিন পর ফসল তুলুন।` }));
        } else {
          remedyBox.appendChild(el('p', { text: 'এই অবস্থায় কোনো রাসায়নিক বালাইনাশক স্প্রে করার প্রয়োজন নেই।' }));
        }
      } else if (tabKey === 'organic') {
        remedyBox.appendChild(el('p', { text: disease.organicRemedy }));
      } else {
        remedyBox.appendChild(el('p', { text: disease.prevention }));
      }
    }

    [
      ['chemical', 'রাসায়নিক'],
      ['organic', 'জৈব পরিচর্যা'],
      ['prevention', 'প্রতিরোধ']
    ].forEach(([key, label]) => {
      remedyTabs.appendChild(el('button', {
        type: 'button',
        className: `remedy-tab${key === currentRemedyTab ? ' active' : ''}`,
        dataset: { tab: key },
        text: label,
        onClick: () => updateRemedyView(key)
      }));
    });
    card.appendChild(remedyTabs);
    card.appendChild(remedyBox);
    updateRemedyView('chemical');

    // Interactive Land-Area Dosage Calculator
    let landValue = 33;
    let landUnit = 'decimal'; // decimal or bigha
    const dosageBox = el('div', { className: 'dosage-calc-box' });
    const waterOut = el('strong', { id: 'calcWaterOut', text: '—' });
    const medOut = el('strong', { id: 'calcMedOut', text: '—' });

    function recalcDosage() {
      const decimals = landUnit === 'bigha' ? landValue * 33 : landValue;
      const waterLiters = Math.round(decimals * (disease.waterPerDecimal || 2));
      const totalMed = Number((waterLiters * (disease.dosagePerLiter || 0)).toFixed(1));
      waterOut.textContent = `${waterLiters.toLocaleString('bn-BD')} লিটার`;
      medOut.textContent = disease.dosagePerLiter > 0
        ? `${totalMed.toLocaleString('bn-BD')} ${disease.dosageUnit}`
        : 'প্রয়োজন নেই';
      return { decimals, waterLiters, totalMed };
    }

    const landRange = el('input', {
      type: 'range',
      min: '1',
      max: '200',
      value: '33',
      style: 'width:100%;accent-color:var(--green);margin:8px 0;'
    });
    const landNumInput = el('input', {
      type: 'number',
      min: '1',
      max: '500',
      value: '33',
      style: 'width:80px;border:1.5px solid #bae6fd;border-radius:8px;padding:6px 8px;background:#fff;font-weight:700;'
    });
    const unitSelect = el('select', {
      style: 'border:1.5px solid #bae6fd;border-radius:8px;padding:6px 10px;background:#fff;font-weight:700;'
    }, [
      el('option', { value: 'decimal', text: 'শতাংশ (Decimal)' }),
      el('option', { value: 'bigha', text: 'বিঘা (৩৩ শতাংশ)' })
    ]);

    landRange.addEventListener('input', () => {
      landValue = Math.max(1, Number(landRange.value) || 1);
      landNumInput.value = String(landValue);
      recalcDosage();
    });
    landNumInput.addEventListener('input', () => {
      landValue = Math.max(1, Math.min(500, Number(landNumInput.value) || 1));
      landRange.value = String(Math.min(200, landValue));
      recalcDosage();
    });
    unitSelect.addEventListener('change', () => {
      landUnit = unitSelect.value;
      recalcDosage();
    });

    dosageBox.appendChild(el('strong', { style: 'font-size:13px;color:#0369a1;display:block;margin-bottom:6px;', text: '📐 জমির পরিমাণ অনুযায়ী সঠিক মাত্রা ক্যালকুলেটর' }));
    dosageBox.appendChild(el('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;' }, [
      landNumInput,
      unitSelect
    ]));
    dosageBox.appendChild(landRange);
    dosageBox.appendChild(el('div', { className: 'dosage-output' }, [
      el('div', { className: 'dosage-stat' }, [el('span', { text: 'প্রয়োজনীয় পানি' }), waterOut]),
      el('div', { className: 'dosage-stat' }, [el('span', { text: 'প্রয়োজনীয় ওষুধ' }), medOut])
    ]));
    card.appendChild(dosageBox);
    recalcDosage();

    // Action row: Dealer-Proof Modal + Save to Offline Records
    const actionRow = el('div', { className: 'diag-action-row' }, [
      el('button', {
        type: 'button',
        className: 'secondary-btn',
        style: 'width:100%;padding:11px 8px;',
        text: '🛡️ দোকানদারকে দেখান',
        onClick: () => openDealerProofModal(disease, recalcDosage())
      }),
      el('button', {
        type: 'button',
        className: 'primary-btn',
        style: 'margin-top:0;padding:11px 8px;font-size:12.5px;',
        text: '💾 অফলাইনে সেভ করুন',
        onClick: () => {
          const calc = recalcDosage();
          const saved = global.Storage.addScanRecord({
            crop: disease.crop,
            diseaseId: disease.id,
            bnName: disease.bnName,
            enName: disease.enName,
            activeIngredient: disease.activeIngredient,
            dosagePerLiter: `${disease.dosagePerLiter} ${disease.dosageUnit}/লিটার`,
            confidence: disease.confidenceDefault,
            landSize: landValue,
            landUnit,
            waterLiters: calc.waterLiters,
            medicineAmount: disease.dosagePerLiter > 0 ? `${calc.totalMed} ${disease.dosageUnit}` : 'প্রয়োজন নেই',
            imageDataUrl: currentImageDataUrl
          });
          global.AppShell?.toast(
            saved.syncStatus === 'synced'
              ? 'রেকর্ড সেভ ও সিঙ্ক সম্পন্ন হয়েছে'
              : 'অফলাইনে সংরক্ষিত (Pending Sync) — প্রোফাইলে দেখুন',
            'success'
          );
        }
      })
    ]);

    card.appendChild(actionRow);
    container.appendChild(card);
    container.classList.add('show');
    container.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function openDealerProofModal(disease, calc) {
    const { el } = global.Security;
    const existing = document.getElementById('dealerProofModal');
    if (existing) existing.remove();

    const backdrop = el('div', {
      id: 'dealerProofModal',
      className: 'modal-backdrop',
      role: 'dialog',
      'aria-modal': 'true'
    });

    const shopkeeperText = disease.dosagePerLiter > 0
      ? `দোকানদার ভাই, আমাকে অনুগ্রহ করে ${disease.activeIngredient} জেনেরিকের অনুমোদিত ওষুধ দিন। আমার জমির জন্য মোট ${calc.totalMed} ${disease.dosageUnit} পরিমাণ প্রয়োজন। প্রতি লিটার পানিতে ${disease.dosagePerLiter} ${disease.dosageUnit} মাত্রায় লাগবে।`
      : 'এই ফসলটি সুস্থ আছে, কোনো রাসায়নিক বালাইনাশকের প্রয়োজন নেই।';

    const card = el('div', { className: 'modal-card dealer-proof-card' }, [
      el('div', { style: 'display:flex;justify-content:space-between;align-items:center;' }, [
        el('span', { className: 'tag', text: '🛡️ ডিলার-প্রুফ প্রেসক্রিপশন' }),
        el('button', {
          type: 'button',
          className: 'secondary-btn',
          text: 'বন্ধ করুন',
          onClick: () => backdrop.remove()
        })
      ]),
      el('p', { style: 'font-size:12px;color:var(--muted);margin-top:8px;', text: 'শুধুমাত্র অনুমোদিত জেনেরিক উপাদান (অপ্রয়োজনীয় বাড়তি ওষুধ এড়াতে):' }),
      el('div', { className: 'dealer-generic-box' }, [
        el('span', { style: 'font-size:11px;opacity:0.85;', text: 'APPROVED ACTIVE INGREDIENT' }),
        el('strong', { text: disease.activeIngredient }),
        el('div', { style: 'font-size:14px;margin-top:6px;', text: disease.dosagePerLiter > 0 ? `মাত্রা: ${disease.dosagePerLiter.toLocaleString('bn-BD')} ${disease.dosageUnit} / লিটার পানি` : 'কোনো স্প্রে প্রয়োজন নেই' })
      ]),
      el('div', { style: 'background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;font-size:13px;margin-bottom:12px;' }, [
        el('div', { text: `রোগ: ${disease.bnName} (${disease.crop})` }),
        el('div', { text: `প্রয়োজনীয় মোট পানি: ${calc.waterLiters.toLocaleString('bn-BD')} লিটার` }),
        el('div', { text: `মোট ওষুধ: ${disease.dosagePerLiter > 0 ? `${calc.totalMed.toLocaleString('bn-BD')} ${disease.dosageUnit}` : '০'}` })
      ]),
      el('button', {
        type: 'button',
        className: 'primary-btn',
        onClick: () => global.VoiceModule?.speakBengali(shopkeeperText)
      }, [el('i', { className: 'fa-solid fa-volume-high', 'aria-hidden': 'true' }), ' 🔊 দোকানদারকে শুনিয়ে বলুন'])
    ]);

    backdrop.appendChild(card);
    backdrop.addEventListener('click', e => {
      if (e.target === backdrop) backdrop.remove();
    });
    document.body.appendChild(backdrop);
  }

  function renderPuterDiagnosis(text, latencyMs) {
    const container = document.getElementById('pestResult');
    if (!container) return;
    const { el, clearNode } = global.Security;
    clearNode(container);

    const card = el('div', { className: 'diag-card' });
    card.appendChild(el('div', { className: 'diag-header' }, [
      el('div', {}, [
        el('div', { className: 'diag-title', text: 'Puter Vision AI — ছবি বিশ্লেষণ' }),
        el('div', { className: 'diag-subtitle', text: `আপলোড করা ছবির AI ব্যাখ্যা · সময়: ${latencyMs.toLocaleString('bn-BD')} ms` })
      ]),
      el('span', { className: 'tag warning', text: 'নিশ্চিত রোগ নয়' })
    ]));
    card.appendChild(el('pre', {
      style: 'white-space:pre-wrap;font-family:inherit;font-size:13px;line-height:1.65;margin:10px 0;color:var(--ink-secondary);',
      text: String(text || 'বিশ্লেষণ পাওয়া যায়নি')
    }));
    card.appendChild(el('p', {
      style: 'font-size:12px;color:var(--muted);',
      text: 'এই ফলাফল নিশ্চিত রোগ নির্ণয় নয়। ছবি অস্পষ্ট হলে নতুন পরিষ্কার ছবি দিন এবং স্থানীয় কৃষি অফিসে যোগাযোগ করুন।'
    }));
    card.appendChild(el('button', {
      type: 'button',
      className: 'secondary-btn',
      onClick: async () => {
        try {
          await navigator.clipboard.writeText(String(text || ''));
          global.AppShell?.toast('বিশ্লেষণ কপি হয়েছে', 'success');
        } catch (_) {
          global.AppShell?.toast('কপি করা যায়নি', 'error');
        }
      }
    }, [el('i', { className: 'fa-solid fa-copy', 'aria-hidden': 'true' }), ' ফলাফল কপি করুন']));
    container.appendChild(card);
    container.classList.add('show');
    container.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function initScannerTab() {
    const fileInput = document.getElementById('pestImage');
    const cropSelect = document.getElementById('pestCrop');
    const analyzeBtn = document.getElementById('analyzePestBtn');
    const demoWrap = document.getElementById('demoSampleButtons');
    const laser = document.getElementById('scanLaser');
    const authStatus = document.getElementById('diagnosePuterStatus');
    const loginBtn = document.getElementById('diagnosePuterLoginBtn');
    const { el, clearNode } = global.Security;

    async function refreshPuterAuth() {
      if (!global.AgriPuterAI) return;
      try {
        await global.AgriPuterAI.initialize();
        const signedIn = global.AgriPuterAI.isAuthenticated();
        if (authStatus) {
          authStatus.textContent = signedIn ? 'Puter লগইন আছে — Vision/OCR প্রস্তুত' : 'Puter লগইন প্রয়োজন — আপনার Puter ব্যালেন্স/কোটা ব্যবহার হবে';
          authStatus.className = `alert ${signedIn ? 'success' : 'info'}`;
        }
        if (loginBtn) loginBtn.hidden = signedIn;
      } catch (error) {
        if (authStatus) {
          authStatus.textContent = global.AgriPuterAI.handleError(error);
          authStatus.className = 'alert danger';
        }
      }
    }
    if (loginBtn) loginBtn.addEventListener('click', async () => {
      try { await global.AgriPuterAI.login(); await refreshPuterAuth(); global.AppShell?.toast('Puter লগইন সফল হয়েছে','success'); }
      catch (error) { global.AppShell?.toast(global.AgriPuterAI.handleError(error),'error'); }
    });
    refreshPuterAuth();

    if (demoWrap) {
      clearNode(demoWrap);
      const note = el('p', { style: 'font-size:12px;color:var(--muted);margin:0;', text: 'কৃত্রিম নমুনা বন্ধ করা হয়েছে। নিশ্চিত AI বিশ্লেষণের জন্য নিজের পাতার স্পষ্ট ছবি দিন।' });
      demoWrap.appendChild(note);
    }

    if (fileInput) {
      fileInput.addEventListener('change', async e => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const clean = await global.Security.stripExifAndCompress(file);
          currentImageDataUrl = clean.dataUrl;
          currentImageIsDemo = false;
          showPreviewStage(clean.dataUrl, true);
          global.AppShell?.toast('ছবি যাচাই ও EXIF/GPS মুছে ফেলা হয়েছে', 'success');
        } catch (err) {
          fileInput.value = '';
          global.AppShell?.toast(err.message || 'অবৈধ ছবি ফাইল', 'error');
        }
      });
    }

    if (analyzeBtn) {
      analyzeBtn.addEventListener('click', async () => {
        if (!global.Security.rateLimit('analyze_pest', 600)) return;
        if (!currentImageDataUrl) {
          global.AppShell?.toast('প্রথমে আপনার নিজস্ব পাতার ছবি তুলুন বা আপলোড করুন', 'error');
          return;
        }
        if (!global.navigator.onLine) {
          global.AppShell?.toast('আপনি অফলাইনে আছেন। Puter Vision-এর জন্য ইন্টারনেট চালু করুন।', 'error');
          return;
        }
        analyzeBtn.disabled = true;
        if (laser) laser.hidden = false;
        const t0 = performance.now();
        try {
          const crop = cropSelect ? cropSelect.value : 'ধান';
          await global.AgriPuterAI.initialize();
          const blob = dataUrlToBlob(currentImageDataUrl);
          const text = await global.AgriPuterAI.diagnoseCrop(blob, crop, global.Storage.getLang() === 'en' ? 'en' : 'bn');
          if (laser) laser.hidden = true;
          analyzeBtn.disabled = false;
          renderPuterDiagnosis(text, Math.max(120, Math.round(performance.now() - t0)));
        } catch (err) {
          if (laser) laser.hidden = true;
          analyzeBtn.disabled = false;
          global.AppShell?.toast(global.AgriPuterAI?.handleError(err) || err.message || 'ছবি বিশ্লেষণ করা যায়নি', 'error');
        }
      });
    }
  }

  function initEilTab() {
    const pestSel = document.getElementById('eilPest');
    const stageSel = document.getElementById('eilStage');
    const minusBtn = document.getElementById('eilMinusBtn');
    const plusBtn = document.getElementById('eilPlusBtn');
    const countVal = document.getElementById('eilCountVal');
    const evalBtn = document.getElementById('eilEvaluateBtn');
    const resultEl = document.getElementById('eilResult');
    if (!pestSel || !stageSel || !resultEl) return;

    const { el, clearNode } = global.Security;

    function updateCountDisplay() {
      if (countVal) countVal.textContent = eilCount.toLocaleString('bn-BD');
    }
    updateCountDisplay();

    if (minusBtn) {
      minusBtn.addEventListener('click', () => {
        eilCount = Math.max(0, eilCount - 1);
        updateCountDisplay();
      });
    }
    if (plusBtn) {
      plusBtn.addEventListener('click', () => {
        eilCount = Math.min(50, eilCount + 1);
        updateCountDisplay();
      });
    }

    function evaluateEil() {
      const pest = pestSel.value;
      const stage = stageSel.value;
      const rule = global.AgriData.EIL_RULES[pest];
      if (!rule) return;
      const threshold = rule.thresholds[stage] ?? 5;
      const above = eilCount >= threshold;

      clearNode(resultEl);
      resultEl.className = `alert ${above ? 'danger' : 'success'}`;
      resultEl.appendChild(el('i', { className: `fa-solid ${above ? 'fa-triangle-exclamation' : 'fa-shield-halved'}`, 'aria-hidden': 'true' }));
      resultEl.appendChild(el('div', { className: 'alert-body' }, [
        el('strong', { text: above ? `⚠️ অর্থনৈতিক ক্ষতির সীমা (ETL: ${threshold.toLocaleString('bn-BD')} ${rule.unit}) অতিক্রম করেছে!` : `✅ নিরাপদ সীমার নিচে (ETL: ${threshold.toLocaleString('bn-BD')} ${rule.unit})` }),
        el('p', { style: 'margin-top:6px;', text: above ? rule.aboveRemedy : rule.belowAdvice }),
        el('button', {
          type: 'button',
          className: 'alert-speak-btn',
          text: '🔊 বাংলায় শুনুন',
          onClick: () => global.VoiceModule?.speakBengali(above ? rule.aboveRemedy : rule.belowAdvice)
        })
      ]));
      resultEl.hidden = false;
    }

    if (evalBtn) evalBtn.addEventListener('click', evaluateEil);
  }

  function initOcrTab() {
    const fileInput = document.getElementById('ocrImage');
    const extractBtn = document.getElementById('ocrExtractBtn');
    const privacy = document.getElementById('ocrPrivacy');
    const resultEl = document.getElementById('ocrResult');
    let selectedFile = null;

    if (fileInput) fileInput.addEventListener('change', e => {
      selectedFile = e.target.files?.[0] || null;
      if (!selectedFile) return;
      if (privacy) privacy.hidden = false;
      if (selectedFile.size > 10 * 1024 * 1024) {
        selectedFile = null;
        fileInput.value = '';
        global.AppShell?.toast('OCR ফাইল ১০ MB-এর কম হতে হবে', 'error');
      }
    });

    if (extractBtn) extractBtn.addEventListener('click', async () => {
      if (!selectedFile) return global.AppShell?.toast('লেবেল বা দস্তাবেজের ছবি বেছে নিন', 'error');
      if (!global.navigator.onLine) return global.AppShell?.toast('OCR-এর জন্য ইন্টারনেট প্রয়োজন', 'error');
      if (!global.Security.rateLimit('ocr_extract', 800)) return;
      extractBtn.disabled = true;
      try {
        let sourceFile = selectedFile;
        if (!/^application\/pdf$/i.test(selectedFile.type)) {
          const clean = await global.Security.stripExifAndCompress(selectedFile);
          sourceFile = dataUrlToBlob(clean.dataUrl);
        }
        await global.AgriPuterAI.initialize();
        const text = await global.AgriPuterAI.extractTextFromImage(sourceFile, { model: 'mistral-ocr-latest' });
        clearNodeResult(resultEl, text);
      } catch (error) {
        global.AppShell?.toast(global.AgriPuterAI.handleError(error),'error');
      } finally { extractBtn.disabled=false; }
    });

    function clearNodeResult(container, text) {
      const { el, clearNode } = global.Security;
      clearNode(container);
      container.style.display = 'block';
      container.appendChild(el('h3', { text: 'OCR থেকে পাওয়া লেখা' }));
      container.appendChild(el('pre', { style:'white-space:pre-wrap;font-family:inherit;font-size:13px;line-height:1.6;', text }));
      container.appendChild(el('p', { style:'font-size:12px;color:var(--muted);', text:'সতর্কতা: OCR ভুল পড়তে পারে। লেখা যাচাইহীন কৃষি নির্দেশনা হিসেবে নেবেন না।' }));
      const controls = el('div',{style:'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;'});
      controls.appendChild(el('button',{type:'button',className:'secondary-btn',onClick:async()=>{
        try { await navigator.clipboard.writeText(text); global.AppShell?.toast('লেখা কপি হয়েছে','success'); } catch (_) { global.AppShell?.toast('কপি করা যায়নি','error'); }
      }},[el('i',{className:'fa-solid fa-copy','aria-hidden':'true'}),' কপি']));
      controls.appendChild(el('button',{type:'button',className:'secondary-btn',onClick:()=>{
        sessionStorage.setItem('agricare_ai_prefill', text);
        location.href='voice.html';
      }},[el('i',{className:'fa-solid fa-arrow-up-right-from-square','aria-hidden':'true'}),' চ্যাটে পাঠান']));
      controls.appendChild(el('button',{type:'button',className:'secondary-btn',onClick:async()=>{
        try {
          const answer = await global.AgriPuterAI.analyzeAgricultureDocument(text, global.Storage.getLang() === 'en'?'en':'bn');
          clearNode(container);
          container.appendChild(el('h3',{text:'Puter AI—নথি ব্যাখ্যা'}));
          container.appendChild(el('pre',{style:'white-space:pre-wrap;font-family:inherit;font-size:13px;line-height:1.6;',text:answer}));
          container.appendChild(el('p',{style:'font-size:12px;color:var(--muted);',text:'এটি যাচাইহীন ব্যাখ্যা। প্রয়োগের আগে সরকারি কৃষি কর্মকর্তা ও অফিসিয়াল লেবেল দেখুন।'}));
        } catch(error){ global.AppShell?.toast(global.AgriPuterAI.handleError(error),'error'); }
      }},[el('i',{className:'fa-solid fa-wand-magic-sparkles','aria-hidden':'true'}),' AI ব্যাখ্যা']));
      container.appendChild(controls);
    }
  }

  function initDiagnosePage() {
    const tabBtns = document.querySelectorAll('[data-diag-tab]');
    const tabScanner = document.getElementById('tabScannerPanel');
    const tabEil = document.getElementById('tabEilPanel');
    const tabOcr = document.getElementById('tabOcrPanel');

    function activateTab(tab) {
      tabBtns.forEach(b => b.classList.toggle('active', b.dataset.diagTab === tab));
      if (tabScanner) tabScanner.hidden = tab !== 'scanner';
      if (tabEil) tabEil.hidden = tab !== 'eil';
      if (tabOcr) tabOcr.hidden = tab !== 'ocr';
    }

    tabBtns.forEach(b => b.addEventListener('click', () => activateTab(b.dataset.diagTab)));
    if (global.location.hash === '#eil') activateTab('eil');
    if (global.location.hash === '#ocr') activateTab('ocr');

    initScannerTab();
    initEilTab();
    initOcrTab();
  }

  global.renderPuterDiagnosis = renderPuterDiagnosis;
  global.DiagnosePage = global.DiagnosePage || { initDiagnosePage, renderPuterDiagnosis };
})(window);
