# Skipper Pipes

**Official Website**: https://skipperpipes.in/                                                                                                      
**Skipper Pipes** is an AI-powered meeting and call-recording analysis platform. It converts uploaded or live-recorded conversations into organised meeting notes, discussion points, decisions, action items, next steps, open questions, and searchable transcripts. It is designed to give teams one clear record of what was discussed and what must happen next.

## Project Description

| Item | Details |
| --- | --- |
| Project name | Skipper Pipes |
| Project type | Full-stack web application |
| Primary purpose | Meeting notes, call recording analysis, and follow-up tracking |
| Frontend | React, TypeScript, Vite, Tailwind CSS, shadcn/ui |
| Backend | Python Flask REST API |
| Data storage | SQLite |
| AI services | OpenAI transcription and analysis, with optional Groq chat fallback |

## 4.1 Introduction

Teams often leave meetings with incomplete notes, unclear ownership, and missed follow-ups. Skipper Pipes addresses this problem by recording or accepting an audio file, transcribing the conversation, and using AI to prepare structured, shareable meeting documentation.

The product is focused on business meetings, project discussions, planning calls, client calls, and internal team conversations. It does not position itself as an educational, clinical, or nursing tool.

## 4.2 Organization Profile

Skipper Pipes is presented as a productivity and collaboration platform for teams that want to retain the important outcomes of their conversations. The platform supports an end-to-end workflow:

1. A user creates an account and signs in.
2. The user uploads an audio recording or records a meeting in the browser.
3. The platform transcribes and analyses the recording.
4. The user reviews the generated meeting notes.
5. The notes can be exported or shared with selected team members.

The branding, user interface, notification emails, and AI prompts use the Skipper Pipes name and meeting-intelligence purpose.

## 4.3 Problem Statement

Meeting outcomes are frequently lost because participants rely on memory, scattered messages, or manual notes. This causes several practical problems:

- Decisions are not documented consistently.
- Action items have no clear owner or due date.
- Team members who did not attend lack context.
- Follow-ups are delayed or duplicated.
- Important discussion details are difficult to find later.

Skipper Pipes solves this by turning a recording into a structured source of truth that can be reviewed, shared, and exported.

## 4.4 Project Objectives

The main objectives of Skipper Pipes are to:

- Capture meeting and call recordings through upload or in-browser recording.
- Transcribe recordings accurately, including multilingual conversations where supported by the transcription model.
- Generate concise meeting summaries and key takeaways.
- Identify discussion topics, decisions, action items, owners, due dates, next steps, and open questions.
- Provide a transcript with speakers and timestamps when available.
- Allow users to ask an AI assistant questions about a specific meeting.
- Support secure access, team creation, and note sharing.
- Provide exportable meeting analysis for offline use and follow-up.

## 4.5 Scope of the Project

### In scope

- User registration, login, and token-based authentication.
- Uploading common audio files and recording audio in the browser.
- Automated transcription and AI meeting analysis.
- Meeting dashboard with search, grid/list views, deletion, and sharing.
- Structured pages for summary, discussion, action items, decisions, next steps, open questions, and transcript.
- AI chat sessions tied to a meeting.
- Team management and shared meeting notes.
- Email notifications for shared notes when SMTP is configured.
- Light/dark theme support and responsive design.

### Out of scope

- Live video-conferencing or calendar scheduling.
- Automatic task creation in external project-management products.
- Automatic identification of people not named in the recording.
- Guaranteed attribution of an action item or due date when it was not stated in the conversation.
- Replacing legal, HR, compliance, or confidential-record handling processes.

## 4.6 Technologies and Tools Used

| Layer | Technologies and tools |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, React Router, TanStack Query |
| User interface | Tailwind CSS, shadcn/ui, Radix UI, Lucide icons, Framer Motion |
| Backend | Python, Flask, Flask-CORS |
| Authentication | JSON Web Tokens (JWT) and PBKDF2-SHA256 password hashing |
| Database | SQLite |
| AI analysis | OpenAI chat-completions models, configurable through environment variables |
| Speech-to-text | `gpt-4o-transcribe`, `gpt-4o-mini-transcribe`, or `whisper-1` |
| AI chat fallback | Groq with `llama-3.3-70b-versatile` when configured |
| Notifications | SMTP email |
| Testing and quality | Vitest, TypeScript compiler, ESLint, Vite production build |

## 4.7 System Architecture

```text
┌─────────────────────────────────────────────────────┐
│                    React Frontend                    │
│  Landing page · Authentication · Dashboard · Teams   │
│  Meeting analysis · Sharing · AI meeting assistant   │
└───────────────────────┬─────────────────────────────┘
                        │ HTTPS / JSON API
┌───────────────────────▼─────────────────────────────┐
│                    Flask Backend                     │
│  JWT auth · Audio uploads · Analysis orchestration   │
│  Sharing · Chat sessions · Email notifications       │
└───────┬─────────────────────┬────────────────────────┘
        │                     │
┌───────▼────────┐   ┌────────▼───────────────────────┐
│ SQLite Database │   │ AI Services                     │
│ Users           │   │ OpenAI transcription            │
│ Meetings        │   │ OpenAI meeting analysis         │
│ Analyses        │   │ Optional Groq AI chat fallback  │
│ Teams/shares    │   └────────────────────────────────┘
│ Chat sessions   │
└────────────────┘
```

### Main application flow

1. The frontend sends an audio file or recorded audio to the Flask API.
2. The backend stores the recording and begins transcription.
3. The transcript is supplied to the Skipper Pipes AI meeting-analysis prompt.
4. The backend stores the structured JSON analysis in SQLite.
5. The frontend polls the meeting status and renders the completed analysis.
6. The user may export the notes, share them with a team, or use the AI assistant for follow-up questions.

## 4.8 Methodology

The project follows an iterative, feature-driven development approach:

1. **Requirements analysis** — Define the need for reliable meeting documentation and follow-up tracking.
2. **Interface design** — Create responsive screens for onboarding, meeting management, analysis, sharing, and teams.
3. **Backend development** — Implement authentication, audio handling, SQLite persistence, sharing, and REST APIs.
4. **AI integration** — Configure transcription and structured analysis prompts to extract only the details supported by the recording.
5. **Validation** — Use TypeScript checks, automated tests, backend syntax checks, and production builds.
6. **Refinement** — Improve the analysis structure and rebrand all user-facing content for the Skipper Pipes meeting-notes workflow.

The AI analysis uses a controlled JSON format with the following high-level sections:

- Meeting summary and participants
- Topics and discussion points
- Decisions and supporting context
- Action items, owners, and due dates
- Next steps and open questions
- Timestamped transcript segments

When a recording does not state an owner, due date, or decision, the AI is instructed to mark it as unassigned or not specified instead of inventing information.

## 4.9 Expected Outcomes

Skipper Pipes is expected to provide the following outcomes:

- Faster preparation of meeting notes.
- Clear visibility of responsibilities and deadlines.
- Better alignment for attendees and absent team members.
- A searchable record of discussions and decisions.
- Reduced loss of context between meetings.
- More consistent follow-up across projects and teams.
- A reusable, central meeting record that can be exported or shared.

## 4.10 Certificates of Completion and Other Communication Proof

No certificates or communication proofs are currently stored in this repository. Add the relevant evidence before a formal project submission, for example:

- Project completion certificate
- Internship or training completion certificate, if applicable
- Client or mentor approval email
- Deployment confirmation email
- Review or acceptance communication

Recommended storage location: create a `docs/evidence/` directory, add only non-sensitive files, and link them here. Do not commit private email contents, passwords, API keys, or confidential recordings.

## Key Features

- **Meeting recording and upload:** Record in the browser or upload an audio file.
- **AI meeting analysis:** Generate a summary, decisions, actions, next steps, and open questions.
- **Meeting transcript:** Review timestamped speaker segments when available.
- **AI meeting assistant:** Ask questions about one meeting in a persistent chat session.
- **Meeting dashboard:** Search and manage saved meetings in grid or list view.
- **Teams and sharing:** Create teams and share meeting notes with members.
- **Export:** Download an analysis as a text file.
- **Secure access:** JWT-protected routes and user-specific data.

## Local Setup

### Prerequisites

- Node.js 18 or later
- npm
- Python 3.10 or later
- An OpenAI API key for transcription and analysis
- Optional: a Groq API key and SMTP credentials

### 1. Install frontend dependencies

```bash
npm install
```

### 2. Install backend dependencies

```bash
pip install flask flask-cors pyjwt openai requests
```

### 3. Configure environment variables

Set the following in your local environment before starting the backend:

```text
OPENAI_API_KEY=your_openai_key
SECRET_KEY=a_secure_random_secret

# Optional
GROQ_API_KEY=your_groq_key
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=your_smtp_username
SMTP_PASS=your_smtp_password
SITE_URL=http://localhost:8080

# Optional model overrides
TRANSCRIBE_MODEL=gpt-4o-transcribe
ANALYSIS_MODEL=gpt-4o
CHAT_MODEL_OAI=gpt-4o-mini
CHAT_MODEL_GROQ=llama-3.3-70b-versatile
```

For local development, point the frontend to the backend API if needed:

```text
VITE_API_URL=http://localhost:5010
```

### 4. Start the backend

```bash
python backend/app.py
```

The Flask server runs on port `5010` by default.

### 5. Start the frontend

```bash
npm run dev
```

Vite is configured to use port `8080`. Open the local URL shown in the terminal.

## Available Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the frontend development server |
| `npm run build` | Create a production frontend build |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run ESLint |
| `npm run test` | Run the Vitest test suite |
| `npx tsc --noEmit -p tsconfig.app.json` | Run TypeScript type checking |

## Project Structure

```text
.
├── backend/
│   ├── app.py                 # Flask API, AI workflow, database, sharing, and email
│   ├── uploads/               # Stored audio recordings
│   ├── images/                # Generated image assets, if enabled
│   ├── logs/                  # Processing and usage logs
│   └── billing/               # AI usage records
├── src/
│   ├── components/            # Shared user-interface components
│   ├── pages/                 # Landing, auth, dashboard, meeting, team, and sharing pages
│   ├── hooks/                 # Reusable React hooks
│   └── lib/                   # API client and meeting-analysis data helpers
├── public/                    # Static frontend assets
├── package.json               # Frontend scripts and dependencies
└── vite.config.ts             # Vite configuration
```

## Security and Privacy Notes

- Keep API keys and SMTP passwords in environment variables; never commit them to the repository.
- Restrict access to the deployed API with appropriate CORS, origin, and infrastructure settings.
- Obtain consent from participants before recording conversations.
- Avoid uploading confidential or regulated material unless the deployment is configured to meet the required organisational and legal controls.
- Review AI-generated notes before acting on them, especially action owners and due dates.

## License

Add the appropriate license for your organisation or academic submission before public distribution.
