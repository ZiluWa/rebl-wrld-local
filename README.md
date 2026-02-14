# rebl-wrld

Interactive AI video generation. Describe a scene, get a video.

rebl-wrld is a local app where you provide creative input — scene descriptions, character ideas, plot directions, anything — and AI translates it into short video clips. The interaction is conversational: build on previous clips, steer the direction, and watch your story come to life.

## How it works

```
You describe a scene
  -> LLM (DeepSeek) crafts a detailed cinematic video prompt
  -> Video model (Wan) generates a video clip
  -> You watch it and continue the story
```

## Quick start

```bash
git clone https://github.com/ZiluWa/rebl-wrld.git
cd rebl-wrld
npm install
node server.js
```

Open `http://localhost:7860`, click Settings, enter your API keys, and start creating.

## API keys needed

| Service | What for | Get one |
|---------|----------|---------|
| DeepSeek | Text LLM (prompt engineering) | https://platform.deepseek.com |
| DashScope (Alibaba Cloud) | Wan video generation | https://www.alibabacloud.com/product/model-studio |

## Features

- **Freeform input** — describe anything: scenes, characters, moods, plot twists
- **AI prompt engineering** — DeepSeek translates your ideas into optimized video prompts (camera angles, lighting, composition)
- **Wan video generation** — text-to-video via DashScope API, supports up to 1080p and 15s clips
- **Session history** — conversations persist, build on previous clips
- **Live progress** — real-time elapsed timer and status updates during generation
- **API key validation** — keys are tested on save, region mismatches caught immediately
- **Dark theme** — easy on the eyes

## Tech stack

- **Backend:** Node.js + Express, no database (JSONL files)
- **Frontend:** Vanilla HTML/JS/CSS, no build step, no framework
- **LLM:** DeepSeek (OpenAI-compatible API)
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
    ├── sessions/          # JSONL conversation logs
    ├── videos/            # Cached generated videos
    └── secrets.json       # API keys (never committed)
```

## Roadmap

- [ ] Additional LLM backends (Claude, OpenAI, OpenRouter, local/Ollama)
- [ ] Additional video backends (Runway, ComfyUI, Kling, Pika)
- [ ] Image upload as input (reference images)
- [ ] Continuous video mode (stitch clips into one long video)
- [ ] Edit/regenerate prompts before sending to video model
- [ ] Per-clip video parameter controls
- [ ] Export session as video compilation

## License

AGPL-3.0 — see [LICENSE](LICENSE)
