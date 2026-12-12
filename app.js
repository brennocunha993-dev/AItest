// ── Configurações salvas ──────────────────────────────────────────────────────
const CFG_KEY = 'pongoai_cfg';

function loadCfg() {
  try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch { return {}; }
}

function saveCfg(obj) {
  localStorage.setItem(CFG_KEY, JSON.stringify({ ...loadCfg(), ...obj }));
}

// ── Estado global ─────────────────────────────────────────────────────────────
let cfg = loadCfg();
let currentExpression = 'normal'; // normal | relax | think | happy
let isSpeaking = false;
let mouthInterval = null;
let blinkTimeout = null;

// ── Elementos DOM ─────────────────────────────────────────────────────────────
const chatBox        = document.getElementById('chat-box');
const userInput      = document.getElementById('user-input');
const sendBtn        = document.getElementById('send-btn');
const micBtn         = document.getElementById('mic-btn');
const stopBtn        = document.getElementById('stop-btn');
const statusBar      = document.getElementById('status-bar');
const voiceSelect    = document.getElementById('voice-select');
const rateRange      = document.getElementById('rate-range');
const pitchRange     = document.getElementById('pitch-range');
const rateVal        = document.getElementById('rate-val');
const pitchVal       = document.getElementById('pitch-val');
const providerSelect = document.getElementById('provider-select');
const apiKeyInput    = document.getElementById('api-key-input');
const backendUrl     = document.getElementById('backend-url-input');
const backendToken   = document.getElementById('backend-token-input');
const saveBtn        = document.getElementById('save-settings-btn');

// ── SVG refs ──────────────────────────────────────────────────────────────────
const mouthOuter = document.getElementById('mouth-outer');
const mouthInner = document.getElementById('mouth-inner');

const eyeParts = {
  left:  { open: 'eye-left-open',  closed: 'eye-left-closed',  relax: 'eye-left-relax',  think: 'eye-left-think',  happy: 'eye-left-happy'  },
  right: { open: 'eye-right-open', closed: 'eye-right-closed', relax: 'eye-right-relax', think: 'eye-right-think', happy: 'eye-right-happy' },
};

// ── Avatar: expressões ────────────────────────────────────────────────────────
const EXPRESSIONS = {
  normal: { left: 'open',   right: 'open'   },
  relax:  { left: 'relax',  right: 'relax'  },
  think:  { left: 'think',  right: 'think'  },
  happy:  { left: 'happy',  right: 'happy'  },
};

function setEyes(expr, blink = false) {
  const state = blink ? { left: 'closed', right: 'closed' } : EXPRESSIONS[expr] || EXPRESSIONS.normal;
  ['left', 'right'].forEach(side => {
    const parts = eyeParts[side];
    Object.keys(parts).forEach(k => {
      document.getElementById(parts[k]).setAttribute('opacity', state[side] === k ? '1' : '0');
    });
  });
}

function setExpression(expr) {
  currentExpression = expr;
  setEyes(expr);
}

// ── Avatar: piscada automática ────────────────────────────────────────────────
function scheduleBlink() {
  const delay = 3000 + Math.random() * 4000;
  blinkTimeout = setTimeout(() => {
    setEyes(currentExpression, true);
    setTimeout(() => {
      setEyes(currentExpression, false);
      scheduleBlink();
    }, 150);
  }, delay);
}

scheduleBlink();

// ── Avatar: boca ──────────────────────────────────────────────────────────────
function setMouth(open) {
  if (open) {
    const ry = 8 + Math.random() * 8; // varia entre 8 e 16
    mouthOuter.setAttribute('ry', ry);
    mouthInner.setAttribute('ry', Math.max(2, ry - 4));
    mouthInner.setAttribute('cy', 112 + ry * 0.4);
  } else {
    mouthOuter.setAttribute('ry', '10');
    mouthInner.setAttribute('ry', '5');
    mouthInner.setAttribute('cy', '116');
  }
}

function startMouthAnim() {
  mouthInterval = setInterval(() => setMouth(true), 180);
}

function stopMouthAnim() {
  clearInterval(mouthInterval);
  setMouth(false);
}

// ── TTS ───────────────────────────────────────────────────────────────────────
let voices = [];

function loadVoices() {
  voices = speechSynthesis.getVoices();
  voiceSelect.innerHTML = '';
  voices.forEach((v, i) => {
    const opt = document.createElement('option');
    opt.value = i;
    opt.textContent = `${v.name} (${v.lang})`;
    if (v.lang.startsWith('pt')) opt.selected = true;
    voiceSelect.appendChild(opt);
  });
  // restaura seleção salva
  if (cfg.voiceIndex !== undefined) voiceSelect.value = cfg.voiceIndex;
}

speechSynthesis.onvoiceschanged = loadVoices;
loadVoices();

function speak(text) {
  speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(text);
  utt.lang  = 'pt-BR';
  utt.rate  = parseFloat(rateRange.value);
  utt.pitch = parseFloat(pitchRange.value);
  const vi  = parseInt(voiceSelect.value);
  if (voices[vi]) utt.voice = voices[vi];

  utt.onstart = () => {
    isSpeaking = true;
    setExpression('relax');
    startMouthAnim();
    setStatus('Falando...');
  };

  utt.onboundary = () => setMouth(true);

  utt.onend = utt.onerror = () => {
    isSpeaking = false;
    stopMouthAnim();
    setExpression('normal');
    setStatus('Pronto.');
  };

  speechSynthesis.speak(utt);
}

stopBtn.addEventListener('click', () => {
  speechSynthesis.cancel();
  stopMouthAnim();
  setExpression('normal');
  setStatus('Fala interrompida.');
});

// ── STT ───────────────────────────────────────────────────────────────────────
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = 'pt-BR';
  recognition.interimResults = false;

  recognition.onresult = e => {
    userInput.value = e.results[0][0].transcript;
    sendMessage();
  };

  recognition.onerror = () => setStatus('Erro no microfone.');
  recognition.onend   = () => micBtn.textContent = '🎤';

  micBtn.addEventListener('click', () => {
    recognition.start();
    micBtn.textContent = '🔴';
    setStatus('Ouvindo...');
  });
} else {
  micBtn.disabled = true;
  micBtn.title = 'SpeechRecognition não suportado neste navegador';
}

// ── Chat ──────────────────────────────────────────────────────────────────────
function addMsg(text, role) {
  const div = document.createElement('div');
  div.className = `msg ${role}`;
  div.textContent = text;
  chatBox.appendChild(div);
  chatBox.scrollTop = chatBox.scrollHeight;
}

function setStatus(msg) { statusBar.textContent = msg; }

sendBtn.addEventListener('click', sendMessage);
userInput.addEventListener('keydown', e => { if (e.key === 'Enter') sendMessage(); });

async function sendMessage() {
  const text = userInput.value.trim();
  if (!text) return;
  userInput.value = '';
  addMsg(text, 'user');
  setStatus('Pensando...');
  setExpression('think');

  try {
    const reply = await callAI(text);
    addMsg(reply, 'ai');
    setExpression('happy');
    speak(reply);

    // tenta executar comando local se backend configurado
    const cmd = extractCommand(reply);
    if (cmd) await sendToBackend(cmd);
  } catch (err) {
    addMsg('Erro: ' + err.message, 'ai');
    setExpression('normal');
    setStatus('Erro na requisição.');
  }
}

// ── IA: Gemini / Groq ─────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `Você é Pongo, um assistente simpático e direto em português brasileiro.
Quando o usuário pedir para executar uma ação no PC (abrir programa, verificar CPU/RAM, desligar, apagar arquivo),
responda normalmente E inclua ao final da mensagem um bloco JSON no formato:
<cmd>{"action":"NOME_DA_ACAO","params":{}}</cmd>
Ações disponíveis: open_app, system_info, shutdown, delete_file.
Caso não haja ação, não inclua o bloco <cmd>.`;

let conversationHistory = [];

async function callAI(userText) {
  cfg = loadCfg();
  const key      = cfg.apiKey || '';
  const provider = cfg.provider || 'gemini';

  if (!key) throw new Error('Configure sua chave de API nas configurações.');

  conversationHistory.push({ role: 'user', content: userText });

  if (provider === 'gemini') return callGemini(key);
  if (provider === 'groq')   return callGroq(key);
  throw new Error('Provedor desconhecido.');
}

async function callGemini(key) {
  const model = 'gemini-1.5-flash';
  const url   = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;

  const contents = conversationHistory.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const body = {
    system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents,
  };

  const res  = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();

  if (!res.ok) throw new Error(data.error?.message || 'Erro Gemini');

  const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || '(sem resposta)';
  conversationHistory.push({ role: 'assistant', content: reply });
  return reply;
}

async function callGroq(key) {
  const url  = 'https://api.groq.com/openai/v1/chat/completions';
  const msgs = [{ role: 'system', content: SYSTEM_PROMPT }, ...conversationHistory];

  const res  = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
    body: JSON.stringify({ model: 'llama-3.3-70b-versatile', messages: msgs }),
  });
  const data = await res.json();

  if (!res.ok) throw new Error(data.error?.message || 'Erro Groq');

  const reply = data.choices?.[0]?.message?.content || '(sem resposta)';
  conversationHistory.push({ role: 'assistant', content: reply });
  return reply;
}

// ── Extrai comando da resposta da IA ──────────────────────────────────────────
function extractCommand(text) {
  const match = text.match(/<cmd>([\s\S]*?)<\/cmd>/);
  if (!match) return null;
  try { return JSON.parse(match[1]); } catch { return null; }
}

// ── Backend local ─────────────────────────────────────────────────────────────
async function sendToBackend(cmd) {
  cfg = loadCfg();
  const url   = cfg.backendUrl?.trim();
  const token = cfg.backendToken?.trim();
  if (!url || !token) return;

  try {
    const res = await fetch(`${url}/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Token': token },
      body: JSON.stringify(cmd),
    });
    const data = await res.json();
    if (data.result) addMsg(`[PC] ${data.result}`, 'ai');
  } catch {
    addMsg('[PC] Não foi possível conectar ao backend local.', 'ai');
  }
}

// ── Configurações UI ──────────────────────────────────────────────────────────
function applySettings() {
  cfg = loadCfg();
  if (cfg.rate)         { rateRange.value  = cfg.rate;  rateVal.textContent  = cfg.rate; }
  if (cfg.pitch)        { pitchRange.value = cfg.pitch; pitchVal.textContent = cfg.pitch; }
  if (cfg.provider)     providerSelect.value = cfg.provider;
  if (cfg.apiKey)       apiKeyInput.value    = cfg.apiKey;
  if (cfg.backendUrl)   backendUrl.value     = cfg.backendUrl;
  if (cfg.backendToken) backendToken.value   = cfg.backendToken;
}

rateRange.addEventListener('input',  () => rateVal.textContent  = parseFloat(rateRange.value).toFixed(1));
pitchRange.addEventListener('input', () => pitchVal.textContent = parseFloat(pitchRange.value).toFixed(1));

saveBtn.addEventListener('click', () => {
  saveCfg({
    voiceIndex:   voiceSelect.value,
    rate:         rateRange.value,
    pitch:        pitchRange.value,
    provider:     providerSelect.value,
    apiKey:       apiKeyInput.value,
    backendUrl:   backendUrl.value,
    backendToken: backendToken.value,
  });
  setStatus('Configurações salvas!');
});

applySettings();
