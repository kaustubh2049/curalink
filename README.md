# CuraLink – AI-Powered Medical Assistance Platform

CuraLink is an AI-powered healthcare assistance platform designed to help patients understand their health concerns, access medical information, and connect with healthcare professionals.

It combines a multi-agent AI assessment system, multilingual symptom understanding, medical research retrieval, patient and clinician workflows, and a Retrieval-Augmented Generation (RAG) service.

The platform is built around two independently running services:

- **Main Application:** Next.js application responsible for authentication, patient and clinician interfaces, assessments, appointments, medical records, messaging, and application workflows.
- **RAG Service:** Python-based service responsible for document ingestion, storage, retrieval, and retrieval-assisted medical information workflows.

---

## Table of Contents

- [Project Overview](#project-overview)
- [Key Features](#key-features)
- [System Architecture](#system-architecture)
- [AI Architecture](#ai-architecture)
- [Technology Stack](#technology-stack)
- [Prerequisites](#prerequisites)
- [Project Setup](#project-setup)
  - [1. Clone the Repository](#1-clone-the-repository)
  - [2. Main Application Setup](#2-main-application-setup)
  - [3. RAG Service Setup](#3-rag-service-setup)
  - [4. Ollama Setup](#4-ollama-setup)
  - [5. Configure Environment Variables](#5-configure-environment-variables)
- [Running the Application](#running-the-application)
- [Assessment Worker](#assessment-worker)
- [Vapi Voice Assistant](#vapi-voice-assistant)
- [Testing](#testing)
- [Security and Environment Guidelines](#security-and-environment-guidelines)
- [Troubleshooting](#troubleshooting)

---

## Project Overview

CuraLink aims to make healthcare information more accessible through conversational AI and structured medical assistance.

Patients can interact with the platform to:

- Create and manage their accounts.
- Submit symptoms for AI-assisted assessment.
- View assessment history and generated reports.
- Discover doctors and manage appointments.
- Access medical records.
- Communicate through the messaging system.
- Receive assistance through the integrated voice interface.

Clinicians have a separate interface for their professional workflows.

The AI assessment process uses multiple specialized agents that analyze different aspects of a patient's submitted information. Their outputs are combined into a consolidated assessment report.

**Important:** CuraLink provides AI-assisted medical information and preliminary assessment support. It does not replace professional medical diagnosis, emergency services, or treatment decisions made by qualified healthcare professionals.

---

## Key Features

### Patient Platform

- Patient registration and authentication using Google OAuth.
- Patient dashboard and profile management.
- Multilingual symptom submission.
- AI-powered medical assessments.
- Assessment history and report viewing.
- Doctor discovery.
- Appointment management.
- Medical records.
- Patient-clinician messaging.
- Support interface.
- Conversational voice assistant powered by Vapi.

### Clinician Platform

- Dedicated clinician interface.
- Clinician registration and profile management.
- Clinician-oriented patient and healthcare workflows.
- Appointment and communication functionality.

### AI-Powered Medical Assessment

- Multi-agent assessment architecture.
- Symptom interpretation and structuring.
- Medical literature research.
- Patient risk assessment.
- Consolidated assessment generation.
- Provider fallback handling.
- Asynchronous assessment processing.

### Medicine Analyzer

- Medicine image analysis.
- AI-assisted medicine identification and explanation.
- Information about precautions and potential side effects.

### RAG Service

- PDF document ingestion.
- Document storage and retrieval.
- Embedding generation using Ollama.
- Retrieval-assisted information generation.
- Protected communication between the main application and RAG service.

---

## System Architecture

CuraLink uses a service-oriented architecture.

```text
                         PATIENT / CLINICIAN
                                  |
                                  v
                       NEXT.JS MAIN APPLICATION
                                  |
             +--------------------+-------------------+
             |                    |                   |
             v                    v                   v
       Authentication       Application APIs     Frontend UI
             |                    |
             |                    v
             |               MongoDB
             |                    |
             |                    v
             |             Assessment Queue
             |                    |
             |                    v
             |          Assessment Background Worker
             |                    |
             |                    v
             |             AI AGENT PIPELINE
             |                    |
             |          +---------+---------+
             |          |         |         |
             |          v         v         v
             |       Groq      Gemini    RAG Service
             |          |         |         |
             |          +---------+---------+
             |                    |
             |                    v
             |             Assessment Report
             |                    |
             +--------------------+
                                  |
                                  v
                            PATIENT UI
```

### Main Application

The Next.js application handles:

- Frontend rendering and navigation.
- Authentication and session management.
- API routes.
- MongoDB data access.
- Patient and clinician workflows.
- Assessment submission and result retrieval.
- Background worker integration.
- External AI provider integration.

### RAG Service

The Python service runs separately from the Next.js application.

It is responsible for:

- Accepting supported document ingestion requests.
- Processing PDF documents.
- Generating embeddings through Ollama.
- Maintaining document storage.
- Retrieving relevant document content.
- Supporting retrieval-assisted AI workflows.

The main application communicates with the RAG service through its configured internal service URL and shared authentication token.

---

## AI Architecture

The medical assessment pipeline uses specialized agents, each responsible for a particular stage of analysis.

| Agent                         | Responsibility                                                      |
| ----------------------------- | ------------------------------------------------------------------- |
| Bhasha – Translator          | Handles multilingual symptom input and translation.                 |
| Lakshan – Symptom Analyzer   | Structures patient symptoms into clinically meaningful information. |
| Shodh – Medical Researcher   | Searches relevant medical literature and research.                  |
| Suraksha – Risk Assessment   | Evaluates relevant patient risk factors.                            |
| Nidan – Diagnosis Aggregator | Combines agent outputs into a consolidated assessment.              |

### AI Providers

| Provider      | Purpose                                                                         |
| ------------- | ------------------------------------------------------------------------------- |
| Groq          | Primary provider for the existing assessment model calls.                       |
| Google Gemini | Fallback for supported assessment calls and additional Gemini-powered features. |
| OpenRouter    | Server-side provider for the Medicine Analyzer.                                 |
| Ollama        | Local embedding and generation models used by the RAG service.                  |

The configured Groq model is:

`openai/gpt-oss-120b`

The configured Gemini model is:

`gemini-3.8-flash`

The Medicine Analyzer uses:

`nvidia/nemotron-3.5-super-vl:free`

The RAG service uses:

- Embedding model: `qwen3-embedding:0.6b`
- Generation model: `gemma3:4b`

---

## Technology Stack

| Category             | Technologies                    |
| -------------------- | ------------------------------- |
| Frontend             | Next.js, React, TypeScript      |
| Backend              | Next.js API routes, Node.js     |
| Database             | MongoDB, Mongoose               |
| Authentication       | NextAuth.js, Google OAuth       |
| AI Orchestration     | Multi-agent architecture        |
| Primary AI Provider  | Groq                            |
| Fallback AI Provider | Google Gemini                   |
| Medicine Analyzer    | OpenRouter                      |
| RAG Backend          | Python, FastAPI                 |
| Embeddings           | Ollama, Qwen3 Embedding         |
| Local Generation     | Ollama, Gemma 3                 |
| Voice Assistant      | Vapi                            |
| Messaging            | Supabase                        |
| Testing              | Vitest and Python testing tools |

---

# Prerequisites

Install the following before setting up the project.

| Software | Purpose                                   |
| -------- | ----------------------------------------- |
| Node.js  | Run the Next.js application               |
| npm      | Install JavaScript dependencies           |
| Python 3 | Run the RAG service                       |
| pip      | Install Python dependencies               |
| MongoDB  | Store application data                    |
| Ollama   | Run local embedding and generation models |
| Git      | Clone and manage the repository           |

You will also need accounts and API credentials for the external services you intend to use:

- MongoDB Atlas.
- Google Cloud Console (OAuth credentials).
- Groq.
- Google AI Studio.
- OpenRouter.
- Supabase.
- Vapi.

---

# Project Setup

## 1. Clone the Repository

```bash
git clone <YOUR_REPOSITORY_URL>
cd CuraLink
```

The project contains two independently configured services:

```text
CuraLink/
│
├── Main Next.js application
│
├── rag-service/
│   ├── Python backend
│   ├── storage/
│   └── .env
│
├── .env.local
├── package.json
└── README.md
```

Refer to the actual repository structure for the precise locations of application source files.

---

## 2. Main Application Setup

### Step 1: Install Dependencies

Open a terminal in the main project directory.

```bash
npm install
```

For a clean installation using the committed lockfile, use:

```bash
npm ci
```

Use one installation command, not both.

### Step 2: Create the Environment File

Create a file named:

```text
.env.local
```

Place it in the root directory of the Next.js application, alongside `package.json`.

### Step 3: Configure Environment Variables

Add the following configuration and replace the placeholders with your own credentials.

```env
# ==========================================
# DATABASE
# ==========================================

MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>/<database>?retryWrites=true&w=majority


# ==========================================
# NEXTAUTH AUTHENTICATION
# ==========================================

NEXTAUTH_SECRET=replace-with-at-least-32-random-characters
NEXTAUTH_URL=http://localhost:3000

GOOGLE_CLIENT_ID=replace-with-google-client-id
GOOGLE_CLIENT_SECRET=replace-with-google-client-secret


# ==========================================
# GROQ - PRIMARY ASSESSMENT PROVIDER
# ==========================================

GROQ_API_KEY=
GROQ_MODEL=openai/gpt-oss-120b

# Optional per-agent completion limits

GROQ_MAX_TOKENS_LAKSHAN=2400
GROQ_MAX_TOKENS_SHODH=1400
GROQ_MAX_TOKENS_SURAKSHA=1600
GROQ_MAX_TOKENS_NIDAN=2200


# ==========================================
# GOOGLE GEMINI - FALLBACK PROVIDER
# ==========================================

GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.8-flash


# ==========================================
# OPENROUTER - MEDICINE ANALYZER
# ==========================================

OPENROUTER_API_KEY=
OPENROUTER_MODEL=nvidia/nemotron-3.5-super-vl:free


# ==========================================
# PUBMED / NCBI
# ==========================================

NCBI_EMAIL=


# ==========================================
# TEST DATABASE
# ==========================================

MONGODB_TEST_URI=mongodb://127.0.0.1:27017/curalink-test


# ==========================================
# SUPABASE MESSAGING
# ==========================================

NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_<your-key>

SUPABASE_SECRET_KEY=sb_secret_<server-only-key>


# ==========================================
# GOOGLE CALENDAR TOKEN ENCRYPTION
# ==========================================

CALENDAR_TOKEN_ENCRYPTION_KEY=<base64-encoded-32-byte-key>


# ==========================================
# RAG SERVICE CONNECTION
# ==========================================

RAG_SERVICE_URL=http://127.0.0.1:8000

# Must match RAG_SERVICE_TOKEN in rag-service/.env

RAG_SERVICE_TOKEN=replace-with-a-random-token-of-at-least-32-characters


# ==========================================
# VAPI VOICE ASSISTANT
# ==========================================

NEXT_PUBLIC_VAPI_PUBLIC_KEY=
NEXT_PUBLIC_VAPI_ASSISTANT_ID=

# Must match the saved Vapi Function-tool Bearer credential
VAPI_TOOL_WEBHOOK_SECRET=replace-with-a-random-secret-of-at-least-32-characters

# Keep false until privacy and data-processing terms are reviewed
VAPI_DATA_PROCESSING_APPROVED=false
```

### Important Environment Notes

**MongoDB**

Create a MongoDB Atlas cluster and obtain its connection string.

Replace:

- `<username>` with your database username.
- `<password>` with your database password.
- `<cluster>` with your cluster address.
- `<database>` with the intended database name.

Ensure your MongoDB Atlas network access configuration allows connections from your development environment.

**Google OAuth**

Create OAuth credentials through Google Cloud Console.

Configure the local authorized redirect URI according to the application's NextAuth configuration. For the usual Google provider callback, this is:

```text
http://localhost:3000/api/auth/callback/google
```

**Groq and Gemini**

Add the API keys from their respective provider dashboards.

Keep API keys server-side. Never expose them through `NEXT_PUBLIC_` variables.

**Supabase**

Create a Supabase project and obtain:

- Project URL.
- Publishable key.
- Secret key.

Only the publishable key should be exposed to the browser.

**Calendar Encryption Key**

Generate a Base64-encoded 32-byte encryption key.

Example:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Use the generated value for `CALENDAR_TOKEN_ENCRYPTION_KEY`.

**RAG Service Token**

Generate a strong random token:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use the same generated token in both:

- Main application's `.env.local`.
- `rag-service/.env`.

Do not use the example token in production.

**Vapi**

- `NEXT_PUBLIC_VAPI_PUBLIC_KEY`: Vapi public API key.
- `NEXT_PUBLIC_VAPI_ASSISTANT_ID`: Assistant ID from the Vapi dashboard.
- `VAPI_TOOL_WEBHOOK_SECRET`: Shared secret for authenticated Vapi Function-tool requests.
- `VAPI_DATA_PROCESSING_APPROVED`: Keep `false` until the relevant privacy review is complete.

Never place the Vapi private API key in browser environment variables.

---

## 3. RAG Service Setup

The RAG service runs independently using Python.

### Step 1: Navigate to the RAG Directory

```bash
cd rag-service
```

### Step 2: Create a Virtual Environment

Windows:

```bash
python -m venv venv
```

Activate it:

```bash
venv\Scripts\activate
```

Linux/macOS:

```bash
python3 -m venv venv
source venv/bin/activate
```

### Step 3: Install Python Dependencies

If the repository contains a `requirements.txt` file:

```bash
pip install -r requirements.txt
```

If it uses another dependency manager or manifest, follow the corresponding project configuration instead.

### Step 4: Create the RAG Environment File

Create:

```text
rag-service/.env
```

Add:

```env
# ==========================================
# INTERNAL SERVICE AUTHENTICATION
# ==========================================

RAG_SERVICE_TOKEN=replace-with-the-same-token-used-in-main-env


# ==========================================
# SERVICE CONFIGURATION
# ==========================================

RAG_SERVICE_URL=http://127.0.0.1:8000


# ==========================================
# DOCUMENT STORAGE
# ==========================================

RAG_STORAGE_DIR=./rag-service/storage


# ==========================================
# OLLAMA CONNECTION
# ==========================================

OLLAMA_BASE_URL=http://127.0.0.1:11434


# ==========================================
# AI MODELS
# ==========================================

EMBEDDING_MODEL=qwen3-embedding:0.6b
GENERATION_MODEL=gemma3:4b


# ==========================================
# PDF PROCESSING LIMITS
# ==========================================

MAX_PDF_BYTES=26214400
MAX_PDF_PAGES=500
```

**Important:** If the RAG service loads `.env` relative to its working directory, keep the file inside `rag-service/` and start the service from that directory.

The storage directory must be writable by the application.

---

## 4. Ollama Setup

The RAG service uses Ollama to run its local embedding and generation models.

### Step 1: Install Ollama

Download and install Ollama:

https://ollama.com/download

### Step 2: Download the Required Models

Open a terminal and execute:

```bash
ollama pull qwen3-embedding:0.6b
```

Then:

```bash
ollama pull gemma3:4b
```

### Step 3: Verify Installed Models

```bash
ollama list
```

Both models should appear in the installed model list.

### Step 4: Verify Ollama Is Running

```bash
ollama serve
```

If Ollama is already running as a background service, you do not need to start another instance.

The default local Ollama endpoint is:

```text
http://127.0.0.1:11434
```

---

## 5. Environment Configuration Checklist

Before running the application, verify the following:

| Configuration       | Expected state                      |
| ------------------- | ----------------------------------- |
| MongoDB URI         | Valid connection string             |
| NextAuth secret     | Strong random secret                |
| Google OAuth        | Client ID and secret configured     |
| Groq API            | API key configured                  |
| Gemini API          | API key configured                  |
| OpenRouter          | API key configured                  |
| Supabase            | URL and keys configured             |
| Calendar encryption | Valid Base64-encoded 32-byte key    |
| Main RAG token      | Configured                          |
| RAG service token   | Identical to main application token |
| Vapi public key     | Configured                          |
| Vapi assistant ID   | Configured                          |
| Ollama              | Running locally                     |
| Embedding model     | Pulled                              |
| Generation model    | Pulled                              |

Some variables are feature-specific or optional. Refer to the implementation to determine which features require each provider.

---

# Running the Application

Both services must run independently.

For local development, use separate terminal windows.

## Terminal 1: Start the RAG Service

Open a terminal:

```bash
cd rag-service
```

Activate the virtual environment:

```bash
venv\Scripts\activate
```

Start the Python application using the actual FastAPI entrypoint configured in the repository.

A typical FastAPI command is:

```bash
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

If the application entrypoint is located in a package, adjust the module path accordingly.

The RAG service should be available at:

```text
http://127.0.0.1:8000
```

If FastAPI Swagger documentation is enabled:

```text
http://127.0.0.1:8000/docs
```

## Terminal 2: Start the Main Next.js Application

Open another terminal in the main project directory.

```bash
npm run dev
```

The application should be available at:

```text
http://localhost:3000
```

Open the URL in your browser and sign in.

---

## Assessment Worker

CuraLink uses asynchronous assessment processing.

The patient submits an assessment, and the application stores it before the background worker processes it.

The worker discovers pending assessment jobs, executes the assessment pipeline, and updates the stored result.

Start the worker in a separate terminal:

```bash
npm run worker:assessments
```

Keep this process running during assessment testing.

### Development Terminal Overview

| Terminal   | Service           | Command                                 |
| ---------- | ----------------- | --------------------------------------- |
| Terminal 1 | RAG Service       | FastAPI/Uvicorn command                 |
| Terminal 2 | Main Application  | `npm run dev`                         |
| Terminal 3 | Assessment Worker | `npm run worker:assessments`          |
| Terminal 4 | Ollama            | `ollama serve` if not already running |

The Ollama process may already be running in the background.

---

# Vapi Voice Assistant

CuraLink integrates Vapi to provide conversational voice interaction.

The patient can explicitly activate the assistant through the voice interface and have a natural conversation.

### Configuration

The following variables must be configured in the main `.env.local` file:

```env
NEXT_PUBLIC_VAPI_PUBLIC_KEY=
NEXT_PUBLIC_VAPI_ASSISTANT_ID=
```

The webhook secret is used only when authenticated backend Function Tools are configured.

```env
VAPI_TOOL_WEBHOOK_SECRET=
```

Keep the data-processing approval flag disabled until the privacy review has been completed:

```env
VAPI_DATA_PROCESSING_APPROVED=false
```

### Expected Behaviour

- The microphone activates only after the patient explicitly starts a conversation.
- The assistant listens and responds through voice.
- The patient can end the conversation manually.
- The assistant should not listen continuously in the background.

---

# Testing

Run the available tests before considering the setup complete.

### Main Application

Check the scripts available in `package.json`.

Typical commands may include:

```bash
npm test
```

If the project uses Vitest:

```bash
npx vitest run
```

### RAG Service

Activate the Python virtual environment and run the repository's configured test command.

If the project uses pytest:

```bash
pytest
```

Use the actual test scripts and configuration committed in the repository.

### Manual Testing Checklist

- [ ] Main application starts successfully.
- [ ] RAG service starts successfully.
- [ ] Ollama is reachable.
- [ ] MongoDB connection succeeds.
- [ ] Google authentication works.
- [ ] Patient dashboard loads.
- [ ] Clinician dashboard loads.
- [ ] Assessment submission works.
- [ ] Assessment worker processes pending jobs.
- [ ] Completed assessment results are displayed.
- [ ] Assessment history loads.
- [ ] Doctor discovery works.
- [ ] Appointment workflows work.
- [ ] Medical records load.
- [ ] Messaging works.
- [ ] Medicine Analyzer works.
- [ ] RAG document ingestion and retrieval work.
- [ ] Vapi voice conversation works.

---

# Security and Environment Guidelines

1. Never commit `.env.local`, `rag-service/.env`, or other secret-bearing environment files.
2. Never expose Groq, Gemini, OpenRouter, Supabase secret, MongoDB, or Vapi private API credentials to the browser.
3. Use only Vapi's public API key in browser-side configuration.
4. Keep the RAG service token identical across both services.
5. Validate authentication and authorization for every patient-specific operation.
6. Never trust patient IDs supplied directly by an AI model or browser request.
7. Restrict access to internal service endpoints.
8. Use synthetic patient data during development and demonstrations.
9. Review external AI provider data-processing and retention terms before sending real patient information.
10. Rotate any secret that has been accidentally exposed.

---

# Troubleshooting

### 1. MongoDB Connection Error

Check:

- MongoDB URI.
- Database username and password.
- Atlas network access configuration.
- Database availability.

### 2. Google OAuth Error

Verify:

- Client ID.
- Client secret.
- Authorized redirect URI.
- `NEXTAUTH_URL`.
- `NEXTAUTH_SECRET`.

### 3. Assessment Remains Pending

Check whether the assessment worker is running:

```bash
npm run worker:assessments
```

Also inspect worker logs and confirm the main application and worker use the intended MongoDB database.

### 4. Groq API Errors

Check:

- API key validity.
- Model availability.
- Provider rate limits.
- Per-agent completion token limits.

Gemini fallback behaviour depends on the configured provider adapter and supported fallback paths.

### 5. RAG Service Connection Error

Verify:

- RAG service is running on port 8000.
- `RAG_SERVICE_URL` is correct.
- The same `RAG_SERVICE_TOKEN` is configured in both services.
- Both services can communicate over the configured address.

### 6. Ollama Model Not Found

Check installed models:

```bash
ollama list
```

Pull missing models:

```bash
ollama pull qwen3-embedding:0.6b
ollama pull gemma3:4b
```

### 7. Vapi Assistant Does Not Connect

Verify:

- Public API key.
- Assistant ID.
- Browser microphone permission.
- Vapi assistant configuration.
- Browser console and network errors.

Restart the Next.js development server after changing environment variables.

---

## Development Notes

- Run the main application, RAG service, and assessment worker as separate processes.
- Restart the relevant service after modifying its environment variables.
- Do not use production credentials in local development.
- Keep the MongoDB database configuration consistent between the main application and background worker.
- Check the repository's `package.json`, Python dependency files, and application entrypoints before changing startup commands.

---

## Project Status

CuraLink is an actively developed healthcare AI platform. Features, model providers, integrations, and workflows may evolve as development progresses.

**Built with the goal of making healthcare information more accessible through AI-assisted medical support.**
