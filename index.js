const express = require('express');
const path = require('path');
const twilio = require('twilio');
const cors = require('cors');
const crypto = require('crypto');

let fetch = global.fetch;
if (!fetch) {
  fetch = async (...args) => {
    const { default: nodeFetch } = await import('node-fetch');
    return nodeFetch(...args);
  };
}

require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const {
  TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN,
  TWILIO_NUMBER,
  GEMINI_API_KEY,
  PUBLIC_URL
} = process.env;

const twilioClient = TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN ? twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN) : null;

// In-memory audio store (id -> {buffer, contentType})
const audioStore = new Map();

function makeId() {
  return crypto.randomBytes(8).toString('hex');
}

async function generateTextFromGemini(prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${GEMINI_API_KEY}`;
  const body = {
    contents: [{
      role: 'user',
      parts: [{ text: prompt }]
    }],
    generationConfig: { temperature: 0.7, maxOutputTokens: 300 }
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error('Gemini error: ' + err);
  }
  const data = await res.json();
  if (!data.candidates || !data.candidates[0] || !data.candidates[0].content) return null;
  return data.candidates[0].content.parts[0].text;
}

async function synthesizeSpeech(text) {
  // Uses Google Cloud Text-to-Speech REST API
  const url = `https://texttospeech.googleapis.com/v1/text:synthesize?key=${GEMINI_API_KEY}`;
  const body = {
    input: { text },
    voice: { languageCode: 'en-US', name: 'en-US-Wavenet-D' },
    audioConfig: { audioEncoding: 'MP3' }
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error('TTS error: ' + err);
  }
  const data = await res.json();
  if (!data.audioContent) throw new Error('No audio returned');
  const buffer = Buffer.from(data.audioContent, 'base64');
  return { buffer, contentType: 'audio/mpeg' };
}

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.post('/request-call', async (req, res) => {
  const { phone } = req.body;
  if (!phone) return res.status(400).json({ error: 'phone required' });
  if (!twilioClient) return res.status(500).json({ error: 'Twilio not configured' });

  try {
    // instruct Twilio to fetch /voice which will return TwiML
    const call = await twilioClient.calls.create({
      url: `${PUBLIC_URL}/voice?phone=${encodeURIComponent(phone)}`,
      to: phone,
      from: TWILIO_NUMBER
    });

    res.json({ success: true, sid: call.sid });
  } catch (err) {
    console.error('Call error', err);
    res.status(500).json({ error: 'Failed to place call' });
  }
});

app.get('/voice', async (req, res) => {
  const phone = req.query.phone;
  const twiml = new twilio.twiml.VoiceResponse();

  try {
    const prompt = `You are Martin's phone assistant. Greet the caller warmly, ask how you can help, and offer to connect them to Martin. Keep it short.`;
    const text = await generateTextFromGemini(prompt);
    const audio = await synthesizeSpeech(text || 'Hello! This is Martin. How can I help you?');

    const id = makeId();
    audioStore.set(id, audio);

    // Play the greeting and then gather speech input
    twiml.play(`${PUBLIC_URL}/audio/${id}`);
    const gather = twiml.gather({ input: 'speech', action: '/gather', method: 'POST', timeout: 5 });
    gather.say('Please tell me briefly why you are calling.');

    res.type('text/xml').send(twiml.toString());
  } catch (err) {
    console.error('Voice webhook error:', err);
    twiml.say('Sorry, an error occurred. Please try again later.');
    res.type('text/xml').send(twiml.toString());
  }
});

app.post('/gather', async (req, res) => {
  // Twilio posts speechResult parameter when using input="speech"
  const speech = req.body.SpeechResult || req.body.speechResult || '';
  const twiml = new twilio.twiml.VoiceResponse();

  try {
    if (!speech) {
      twiml.say('I did not catch that. Goodbye.');
      return res.type('text/xml').send(twiml.toString());
    }

    // Send speech text to Gemini for a helpful reply
    const prompt = `Caller said: "${speech}"\n\nAs Martin's assistant, respond helpfully and offer next steps.`;
    const replyText = await generateTextFromGemini(prompt);
    const audio = await synthesizeSpeech(replyText || 'Thanks for that. I will ask Martin to contact you.');

    const id = makeId();
    audioStore.set(id, audio);

    twiml.play(`${PUBLIC_URL}/audio/${id}`);
    twiml.say('Goodbye.');

    res.type('text/xml').send(twiml.toString());
  } catch (err) {
    console.error('Gather error:', err);
    twiml.say('Sorry, an error occurred during processing. Goodbye.');
    res.type('text/xml').send(twiml.toString());
  }
});

app.get('/audio/:id', (req, res) => {
  const id = req.params.id;
  const entry = audioStore.get(id);
  if (!entry) return res.status(404).send('Not found');
  res.set('Content-Type', entry.contentType);
  res.send(entry.buffer);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
