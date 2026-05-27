# Luther King Chatbot Server

Lightweight Node/Express server to connect Twilio calls with Gemini text generation and Google Text-to-Speech.

Environment variables (copy from `.env.example`):

- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_NUMBER` (Twilio phone number in E.164 format)
- `GEMINI_API_KEY` (Google Cloud API key with access to Generative and TTS APIs)
- `PUBLIC_URL` (public HTTPS URL after deployment, used for Twilio callbacks)

Deploy to Vercel as a Node server or run locally with `npm install` then `npm run dev`.

Deployment and Twilio setup
 - Deploy the `server` folder to Vercel as a Node.js project. In Vercel, set environment variables from `.env.example`:
	 - `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_NUMBER`, `GEMINI_API_KEY`, `PUBLIC_URL`
 - `PUBLIC_URL` should be the HTTPS URL Vercel provides for your server (e.g. `https://lk-chatbot.vercel.app`).
 - In your Twilio console, for the Twilio phone number, set the Voice webhook to `https://<your-server>/voice` (HTTP POST or GET). Our server expects Twilio to request `/voice` when a call is created.

Local testing
 - Install dependencies: 
 ```bash
 cd server
 npm install
 ```
 - Create a `.env` file based on `.env.example` and set values. For local Twilio testing, you can use `ngrok` to expose `http://localhost:3000` to a public HTTPS URL and set `PUBLIC_URL` to that ngrok URL.
 - Start server:
 ```bash
 npm run dev
 ```

Notes and next steps
 - This scaffold uses Google Gemini for text generation and Google Text-to-Speech REST API for audio. Ensure your `GEMINI_API_KEY` has permissions for both Generative Language and Text-to-Speech.
 - Costs: Twilio calls and Google Cloud API usage may incur charges.
 - For interactive, lower-latency streaming you can replace Twilio's Gather with Twilio Media Streams to stream audio in real-time to your backend.

