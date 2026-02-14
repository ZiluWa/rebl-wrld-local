# rebl-wrld

Interactive video storytelling. You drive the story, AI brings it to life as video.

rebl-wrld is a local app where you experience stories through AI-generated video. You interact with the story — make choices, take actions, introduce characters, steer the plot — and the AI continues the narrative as video clips you watch. Think SillyTavern, but the story is a video you live in.

## How it works

```
You: "I walk into a dark tavern and sit at the bar"
  -> AI writes a cinematic video prompt (camera angles, lighting, action, continuity)
  -> Video model generates a clip of you entering the tavern
  -> You watch it, then decide what happens next
You: "I ask the bartender what happened to the missing girl"
  -> AI continues the story, maintaining characters and setting
  -> Next clip generates
  -> The story keeps going as long as you want
```

The AI maintains story continuity — characters stay visually consistent, settings persist, plot threads carry forward across clips.

## Quick start

```bash
git clone https://github.com/ZiluWa/rebl-wrld.git
cd rebl-wrld
npm install
node server.js
```

Open `http://localhost:7860`, click Settings, enter your API keys, and start your story.

## API keys needed

| Service | What for | Get one |
|---------|----------|---------|
| DeepSeek | Story AI — interprets your input and writes video prompts | https://platform.deepseek.com |
| DashScope (Alibaba Cloud) | Wan video generation | https://www.alibabacloud.com/product/model-studio |

## Features

- **Interactive storytelling** — drive the story with actions, dialogue, and choices
- **AI film director** — DeepSeek translates your story input into cinematic video prompts with camera work, lighting, and composition
- **Story continuity** — characters, settings, and plot threads persist across clips
- **Wan video generation** — text-to-video via DashScope API, up to 1080p / 15s clips
- **Session history** — stories persist, pick up where you left off
- **Live progress** — real-time timer and status during video generation
- **API key validation** — keys tested on save, region mismatches caught immediately
- **Dark theme** — built for long storytelling sessions

## Tech stack

- **Backend:** Node.js + Express, no database (JSONL files)
- **Frontend:** Vanilla HTML/JS/CSS, no build step, no framework
- **Story AI:** DeepSeek (OpenAI-compatible API)
- **Video:** Wan model via DashScope async API

## Project structure

```
rebl-wrld/
├── server.js              # Entry point
├── src/
│   ├── endpoints/         # Express API routes
│   ├── services/          # Generation pipeline, prompt builder
│   └── adapters/          # LLM and video backend adapters
├── public/                # Frontend (vanilla JS)
│   ├── scripts/           # App logic, API client, UI components
│   └── css/               # Dark theme styles
└── data/                  # User data (gitignored)
    ├── sessions/          # JSONL story logs
    ├── videos/            # Cached generated videos
    └── secrets.json       # API keys (never committed)
```

## Roadmap

- [ ] Additional LLM backends (Claude, OpenAI, OpenRouter, local/Ollama)
- [ ] Additional video backends (Runway, ComfyUI, Kling, Pika)
- [ ] Image upload as story input (reference images)
- [ ] Continuous video mode — stitch clips into one seamless story
- [ ] Edit/regenerate prompts before sending to video model
- [ ] Per-clip video parameter controls
- [ ] Export story as video compilation
- [ ] Branching narratives — rewind and take a different path

## License

AGPL-3.0 — see [LICENSE](LICENSE)
