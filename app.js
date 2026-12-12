// ── Matrix background ─────────────────────────────────────────────────────────
const canvas = document.getElementById('matrix-canvas');
const ctx    = canvas.getContext('2d');

const CHARS = '01アイウエオカキクケコサシスセソタチツテトナニヌネノ∑∆∫√π±×÷=><[]{}#@!?%&ABCDEFabcdef0123456789';

let cols, drops;

function initMatrix() {
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;
  cols  = Math.floor(canvas.width / 18);
  drops = Array(cols).fill(1);
}

function drawMatrix() {
  ctx.fillStyle = 'rgba(0,0,0,0.05)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = '14px monospace';

  drops.forEach((y, i) => {
    const char = CHARS[Math.floor(Math.random() * CHARS.length)];
    const alpha = 0.3 + Math.random() * 0.7;
    ctx.fillStyle = `rgba(0, 180, 255, ${alpha})`;
    ctx.fillText(char, i * 18, y * 18);
    if (y * 18 > canvas.height && Math.random() > 0.975) drops[i] = 0;
    drops[i]++;
  });
}

initMatrix();
window.addEventListener('resize', initMatrix);
setInterval(drawMatrix, 50);

// ── Config ────────────────────────────────────────────────────────────────────
const CFG_KEY = 'pongoai_cfg';
function loadCfg() { try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch { return {}; } }
function saveCfg(obj) { localStorage.setItem(CFG_KEY, JSON.stringify({ ...loadCfg(), ...obj })); }

let cfg = loadCfg();
let currentExpression = 'normal';
let isSpeaking = false;
let mouthInterval = null;

// ── DOM ───────────────────────────────────────────────────────────────────────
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
const backendUrlInput  = document.getElementById('backend-url-input');
const backendTokenInput = document.getElementById('backend-token-input');
const saveBtn        = document.getElementById('save-settings-btn');

// ── SVG refs ──────────────────────────────────────────────────────────────────
const mouthOuter  = document.getElementById('mouth-outer');
const mouthInner  = document.getElementById('mouth-inner');
const leftPupil   = document.getElementById('eye-left-pupil');
const rightPupil  = document.getElementById('eye-right-pupil');

const eyeParts = {
  left:  { open:'eye-left-open',  closed:'eye-left-closed',  relax:'eye-left-relax',  think:'eye-left-think',  happy:'eye-left-happy'  },
  right: { open:'eye-right-open', closed:'eye-right-closed', relax:'eye-right-relax', think:'eye-right-think', happy:'eye-right-happy' },
};

const EXPRESSIONS = {
  normal: { left:'open',  right:'open'  },
  relax:  { left:'relax', right:'relax' },
  think:  { left:'think', right:'think' },
  happy:  { left:'happy', right:'happy' },
};

// ── Expressões ────────────────────────────────────────────────────────────────
function setEyes(expr, blink = false) {
  const state = blink ? { left:'closed', right:'closed' } : (EXPRESSIONS[expr] || EXPRESSIONS.normal);
  ['left','right'].forEach(side => {
    const parts = eyeParts[side];
    Object.keys(parts).forEach(k => {
      document.getElementById(parts[k]).setAttribute('opacity', state[side] === k ? '1' : '0');
    });
    // esconde pupila durante piscada ou expressões não-abertas
    const pupil = side === 'left' ? leftPupil : rightPupil;
    pupil.setAttribute('opacity', (!blink && state[side] === 'open') ? '1' : '0');
  });
}

function setExpression(expr) {
  currentExpression = expr;
  setEyes(expr);
}

// ── Piscada ───────────────────────────────────────────────────────────────────
function scheduleBlink() {
  setTimeout(() => {
    setEyes(currentExpression, true);
    setTimeout(() => { setEyes(currentExpression, false); scheduleBlink(); }, 140);
  }, 3000 + Math.random() * 4000);
}
scheduleBlink();

// ── Boca ──────────────────────────────────────────────────────────────────────
function setMouth(open) {
  if (open) {
    const ry = 7 + Math.random() * 9;
    mouthOuter.setAttribute('ry', ry);
    mouthInner.setAttribute('ry', Math.max(2, ry - 4));
    mouthInner.setAttribute('cy', 116 + ry * 0.35);
  } else {
    mouthOuter.setAttribute('ry', '9');
    mouthInner.setAttribute('ry', '5');
    mouthInner.setAttribute('cy', '120');
  }
}

function startMouthAnim() { mouthInterval = setInterval(() => setMouth(true), 160); }
function stopMouthAnim()  { clearInterval(mouthInterval); setMouth(false); }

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
  if (cfg.voiceIndex !== undefined) voiceSelect.value = cfg.voiceIndex;
}

speechSynthesis.onvoiceschanged = loadVoices;
loadVoices();

function speak(text) {
  speechSynthesis.cancel();
  const utt   = new SpeechSynthesisUtterance(text);
  utt.lang    = 'pt-BR';
  utt.rate    = parseFloat(rateRange.value);
  utt.pitch   = parseFloat(pitchRange.value);
  const vi    = parseInt(voiceSelect.value);
  if (voices[vi]) utt.voice = voices[vi];

  utt.onstart    = () => { isSpeaking = true; setExpression('relax'); startMouthAnim(); setStatus('[ falando... ]'); };
  utt.onboundary = () => setMouth(true);
  utt.onend = utt.onerror = () => { isSpeaking = false; stopMouthAnim(); setExpression('normal'); setStatus('[ aguardando ]'); };

  speechSynthesis.speak(utt);
}

stopBtn.addEventListener('click', () => {
  speechSynthesis.cancel();
  stopMouthAnim();
  setExpression('normal');
  setStatus('[ fala interrompida ]');
});

// ── STT ───────────────────────────────────────────────────────────────────────
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = 'pt-BR';
  recognition.interimResults = false;
  recognition.onresult = e => { userInput.value = e.results[0][0].transcript; sendMessage(); };
  recognition.onerror  = () => setStatus('[ erro no microfone ]');
  recognition.onend    = () => micBtn.textContent = '🎤';
  micBtn.addEventListener('click', () => { recognition.start(); micBtn.textContent = '🔴'; setStatus('[ ouvindo... ]'); });
} else {
  micBtn.disabled = true;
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
  setStatus('[ processando... ]');
  setExpression('think');

  try {
    const reply = await callAI(text);
    addMsg(reply, 'ai');
    setExpression('happy');
    speak(reply);
    const cmd = extractCommand(reply);
    if (cmd) await sendToBackend(cmd);
  } catch (err) {
    addMsg('Erro: ' + err.message, 'ai');
    setExpression('normal');
    setStatus('[ erro ]');
  }
}

// ── IA ────────────────────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `Você é Pongo, um assistente simpático e direto em português brasileiro.
Quando o usuário pedir para executar uma ação no PC (abrir programa, verificar CPU/RAM, desligar, apagar arquivo),
responda normalmente E inclua ao final da mensagem um bloco JSON no formato:
<cmd>{"action":"NOME_DA_ACAO","params":{}}</cmd>
Ações disponíveis: open_app, system_info, shutdown, delete_file.
Caso não haja ação, não inclua o bloco <cmd>.`;

let conversationHistory = [];

async function callAI(userText) {
  cfg = loadCfg();
  const provider = cfg.provider || 'ollama';
  const key      = cfg.apiKey || '';
  conversationHistory.push({ role: 'user', content: userText });
  if (provider === 'ollama')  return callOllama(userText);
  if (provider === 'gemini')  return callGemini(key);
  if (provider === 'groq')    return callGroq(key);
  throw new Error('Provedor desconhecido.');
}

async function callOllama(userText) {
  cfg = loadCfg();
  const url   = cfg.backendUrl?.trim();
  const token = cfg.backendToken?.trim();
  if (!url || !token) throw new Error('Configure o Backend URL e Token nas configurações.');

  const history = conversationHistory.slice(0, -1); // sem a última (já enviamos em message)
  const res  = await fetch(`${url}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Token': token },
    body: JSON.stringify({ message: userText, history }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Erro Ollama');
  const reply = data.reply;
  conversationHistory.push({ role: 'assistant', content: reply });
  return reply;
}

async function callGemini(key) {
  const url  = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${key}`;
  const body = {
    system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: conversationHistory.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
  };
  const res  = await fetch(url, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Erro Gemini');
  const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || '(sem resposta)';
  conversationHistory.push({ role:'assistant', content: reply });
  return reply;
}

async function callGroq(key) {
  const url  = 'https://api.groq.com/openai/v1/chat/completions';
  const msgs = [{ role:'system', content: SYSTEM_PROMPT }, ...conversationHistory];
  const res  = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type':'application/json', 'Authorization': `Bearer ${key}` },
    body: JSON.stringify({ model: 'llama-3.3-70b-versatile', messages: msgs }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Erro Groq');
  const reply = data.choices?.[0]?.message?.content || '(sem resposta)';
  conversationHistory.push({ role:'assistant', content: reply });
  return reply;
}

// ── Comando backend ───────────────────────────────────────────────────────────
function extractCommand(text) {
  const match = text.match(/<cmd>([\s\S]*?)<\/cmd>/);
  if (!match) return null;
  try { return JSON.parse(match[1]); } catch { return null; }
}

async function sendToBackend(cmd) {
  cfg = loadCfg();
  const url   = cfg.backendUrl?.trim();
  const token = cfg.backendToken?.trim();
  if (!url || !token) return;
  try {
    const res  = await fetch(`${url}/execute`, {
      method: 'POST',
      headers: { 'Content-Type':'application/json', 'X-Token': token },
      body: JSON.stringify(cmd),
    });
    const data = await res.json();
    if (data.result) addMsg(`[PC] ${data.result}`, 'ai');
  } catch {
    addMsg('[PC] Não foi possível conectar ao backend.', 'ai');
  }
}

// ── Settings ──────────────────────────────────────────────────────────────────
function applySettings() {
  cfg = loadCfg();
  if (cfg.rate)         { rateRange.value  = cfg.rate;  rateVal.textContent  = cfg.rate; }
  if (cfg.pitch)        { pitchRange.value = cfg.pitch; pitchVal.textContent = cfg.pitch; }
  if (cfg.provider)     providerSelect.value    = cfg.provider;
  if (cfg.apiKey)       apiKeyInput.value        = cfg.apiKey;
  if (cfg.backendUrl)   backendUrlInput.value    = cfg.backendUrl;
  if (cfg.backendToken) backendTokenInput.value  = cfg.backendToken;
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
    backendUrl:   backendUrlInput.value,
    backendToken: backendTokenInput.value,
  });
  setStatus('[ configurações salvas ]');
});

applySettings();
