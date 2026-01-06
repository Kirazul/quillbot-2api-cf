# QuillBot to OpenAI API - Cloudflare Worker

OpenAI-compatible API proxy for [QuillBot](https://quillbot.com) free AI chat.

## Features

- **Free AI Chat**: Access QuillBot's AI assistant without login
- **OpenAI Compatible**: Works with any OpenAI-compatible client
- **Streaming Support**: Real-time streaming responses
- **No API Key Required**: Uses QuillBot's free tier

## Deploy to Cloudflare Workers

### Option 1: Wrangler CLI

1. Install Wrangler:
```bash
npm install -g wrangler
```

2. Login to Cloudflare:
```bash
wrangler login
```

3. Deploy:
```bash
wrangler deploy
```

### Option 2: Cloudflare Dashboard

1. Go to [Cloudflare Workers](https://dash.cloudflare.com/?to=/:account/workers)
2. Create a new Worker
3. Paste the contents of `worker.js`
4. Deploy

## Usage

### API Endpoint
```
https://your-worker.workers.dev/v1
```

### Chat Completion
```bash
curl https://your-worker.workers.dev/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "quillbot",
    "messages": [{"role": "user", "content": "Hello!"}],
    "stream": true
  }'
```

### Client Configuration

For OpenAI-compatible clients (Cherry Studio, NextChat, etc.):
- **API Base URL**: `https://your-worker.workers.dev/v1`
- **API Key**: Any value (e.g., `free`)
- **Model**: `quillbot`

## Web UI

Visit `https://your-worker.workers.dev/` for a built-in test interface.

## Limitations

- QuillBot may have daily usage limits for free users
- Response quality depends on QuillBot's backend models
- No vision/image support (chat only)

## License

MIT
