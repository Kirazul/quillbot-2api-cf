// QuillBot Chat Worker - OpenAI Compatible Proxy
// Proxies requests to QuillBot's free AI chat

const CONFIG = {
  VERSION: "1.0.0",
  BASE_URL: "https://quillbot.com",
  CHAT_ENDPOINT: "/api/ai-chat/chat/conversation/",
  WEBAPP_VERSION: "40.2.2"
};

// Cache for cookies (in-memory, resets on worker restart)
let cachedCookies = null;
let cookieExpiry = 0;

// Generate random IDs like QuillBot does
function generateAnonID() {
  return Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
}

function generateQdid() {
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
}

// Get cookies by visiting QuillBot
async function getCookies() {
  const now = Date.now();
  
  // Return cached cookies if still valid (cache for 30 minutes)
  if (cachedCookies && now < cookieExpiry) {
    return cachedCookies;
  }
  
  try {
    // Visit the main page to get cookies
    const resp = await fetch("https://quillbot.com/ai-chat", {
      method: "GET",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9"
      }
    });
    
    // Extract Set-Cookie headers
    const cookies = [];
    const setCookieHeaders = resp.headers.getAll ? resp.headers.getAll("set-cookie") : [resp.headers.get("set-cookie")].filter(Boolean);
    
    for (const header of setCookieHeaders) {
      if (header) {
        const cookiePart = header.split(";")[0];
        cookies.push(cookiePart);
      }
    }
    
    // Generate our own IDs if not provided
    const anonID = generateAnonID();
    const qdid = generateQdid();
    
    // Build cookie string
    const cookieStr = `anonID=${anonID}; qdid=${qdid}; authenticated=false; premium=false`;
    
    cachedCookies = cookieStr;
    cookieExpiry = now + 30 * 60 * 1000; // 30 minutes
    
    console.log("Generated cookies:", cookieStr);
    return cookieStr;
  } catch (e) {
    console.error("Failed to get cookies:", e);
    // Fallback to generated cookies
    return `anonID=${generateAnonID()}; qdid=${generateQdid()}; authenticated=false; premium=false`;
  }
}

function generateUUID() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === "x" ? r : r & 3 | 8).toString(16);
  });
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization"
  };
}

function formatMessages(messages) {
  // Combine all messages into context for QuillBot
  // QuillBot doesn't have multi-turn in the same way, so we'll format it
  const lastUserMsg = messages.filter(m => m.role === "user").pop();
  const systemMsgs = messages.filter(m => m.role === "system");
  const history = messages.slice(0, -1);
  
  let content = "";
  
  // Add system context if present
  if (systemMsgs.length > 0) {
    content += "Context: " + systemMsgs.map(m => m.content).join("\n") + "\n\n";
  }
  
  // Add conversation history
  if (history.length > 1) {
    content += "Previous conversation:\n";
    for (const msg of history) {
      if (msg.role !== "system") {
        content += `${msg.role === "user" ? "User" : "Assistant"}: ${msg.content}\n`;
      }
    }
    content += "\nCurrent question: ";
  }
  
  content += lastUserMsg?.content || "";
  
  return content;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }
    
    if (url.pathname === "/favicon.ico") {
      return new Response(null, { status: 204 });
    }
    
    if (url.pathname === "/" || url.pathname === "/index.html") {
      return handleWebUI();
    }
    
    if (url.pathname === "/v1/models") {
      return handleModels();
    }
    
    if (url.pathname === "/v1/chat/completions") {
      return handleChat(request);
    }
    
    return new Response(JSON.stringify({ error: "Not Found" }), {
      status: 404,
      headers: { ...corsHeaders(), "Content-Type": "application/json" }
    });
  }
};

function handleModels() {
  const models = [
    { id: "quillbot", object: "model", owned_by: "quillbot" },
    { id: "quillbot-chat", object: "model", owned_by: "quillbot" }
  ];
  return new Response(JSON.stringify({ object: "list", data: models }), {
    headers: { ...corsHeaders(), "Content-Type": "application/json" }
  });
}

async function handleChat(request) {
  try {
    const body = await request.json();
    const messages = body.messages || [];
    const stream = body.stream !== false;
    
    const conversationId = generateUUID();
    const content = formatMessages(messages);
    
    const quillbotBody = {
      message: {
        content: content,
        files: [],
        prompt: { id: "ai_chat" }
      },
      context: {},
      origin: {
        name: "ai-chat.chat",
        url: "https://quillbot.com"
      }
    };
    
    console.log("QuillBot request - content length:", content.length);
    
    // Get cookies first
    const cookies = await getCookies();
    
    const upstreamResp = await fetch(`${CONFIG.BASE_URL}${CONFIG.CHAT_ENDPOINT}${conversationId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
        "useridtoken": "empty-token",
        "webapp-version": CONFIG.WEBAPP_VERSION,
        "platform-type": "webapp",
        "qb-product": "",
        "Origin": "https://quillbot.com",
        "Referer": "https://quillbot.com/ai-chat",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
        "Cookie": cookies
      },
      body: JSON.stringify(quillbotBody)
    });
    
    if (!upstreamResp.ok) {
      const errText = await upstreamResp.text();
      return new Response(JSON.stringify({ error: `Upstream error: ${errText}` }), {
        status: upstreamResp.status,
        headers: { ...corsHeaders(), "Content-Type": "application/json" }
      });
    }
    
    const completionID = `chatcmpl-${generateUUID().substring(0, 29)}`;
    
    if (stream) {
      return handleStreamResponse(upstreamResp, completionID);
    } else {
      return handleNonStreamResponse(upstreamResp, completionID);
    }
    
  } catch (e) {
    console.error("Chat error:", e);
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: { ...corsHeaders(), "Content-Type": "application/json" }
    });
  }
}


async function handleStreamResponse(upstreamResp, completionID) {
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  const model = "quillbot";
  
  (async () => {
    const reader = upstreamResp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    
    try {
      // Send initial chunk with role
      await writer.write(encoder.encode(`data: ${JSON.stringify({
        id: completionID,
        object: "chat.completion.chunk",
        created: Math.floor(Date.now() / 1000),
        model,
        choices: [{ index: 0, delta: { role: "assistant" }, finish_reason: null }]
      })}\n\n`));
      
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        buffer += decoder.decode(value, { stream: true });
        
        // QuillBot sends JSON objects separated by newlines (not SSE format)
        const lines = buffer.split(/(?<=\})\s*(?=\{)/);
        buffer = "";
        
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;
          
          try {
            const data = JSON.parse(line);
            
            // Only send content chunks
            if (data.type === "content" && data.content) {
              await writer.write(encoder.encode(`data: ${JSON.stringify({
                id: completionID,
                object: "chat.completion.chunk",
                created: Math.floor(Date.now() / 1000),
                model,
                choices: [{ index: 0, delta: { content: data.content }, finish_reason: null }]
              })}\n\n`));
            }
          } catch (e) {
            // Incomplete JSON, keep in buffer
            if (i === lines.length - 1) {
              buffer = line;
            }
          }
        }
      }
      
      // Send final chunk
      await writer.write(encoder.encode(`data: ${JSON.stringify({
        id: completionID,
        object: "chat.completion.chunk",
        created: Math.floor(Date.now() / 1000),
        model,
        choices: [{ index: 0, delta: {}, finish_reason: "stop" }]
      })}\n\n`));
      await writer.write(encoder.encode("data: [DONE]\n\n"));
      
    } catch (e) {
      console.error("Stream error:", e);
    } finally {
      await writer.close();
    }
  })();
  
  return new Response(readable, {
    headers: { ...corsHeaders(), "Content-Type": "text/event-stream", "Cache-Control": "no-cache" }
  });
}

async function handleNonStreamResponse(upstreamResp, completionID) {
  const reader = upstreamResp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullContent = "";
  
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
  }
  
  // Parse all JSON objects and extract content
  const jsonObjects = buffer.split(/(?<=\})\s*(?=\{)/);
  for (const jsonStr of jsonObjects) {
    try {
      const data = JSON.parse(jsonStr.trim());
      if (data.type === "content" && data.content) {
        fullContent += data.content;
      }
    } catch (e) {}
  }
  
  return new Response(JSON.stringify({
    id: completionID,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: "quillbot",
    choices: [{ index: 0, message: { role: "assistant", content: fullContent }, finish_reason: "stop" }],
    usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
  }), { headers: { ...corsHeaders(), "Content-Type": "application/json" } });
}

function handleWebUI() {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>QuillBot API (v${CONFIG.VERSION})</title>
  <style>
    :root { --bg: #0d1117; --panel: #161b22; --text: #c9d1d9; --accent: #10b981; --border: #30363d; }
    body { margin: 0; font-family: system-ui, sans-serif; background: var(--bg); color: var(--text); min-height: 100vh; display: flex; flex-direction: column; align-items: center; padding: 40px 20px; }
    .container { max-width: 700px; width: 100%; }
    h1 { color: var(--accent); margin-bottom: 10px; }
    .badge { background: var(--accent); color: #000; padding: 2px 8px; border-radius: 4px; font-size: 12px; margin-left: 10px; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 8px; padding: 20px; margin: 20px 0; }
    .label { font-size: 12px; color: #8b949e; margin-bottom: 5px; }
    input, textarea { width: 100%; background: var(--bg); border: 1px solid var(--border); color: var(--text); padding: 10px; border-radius: 4px; box-sizing: border-box; font-family: monospace; }
    button { background: var(--accent); color: #000; border: none; padding: 12px 24px; border-radius: 4px; cursor: pointer; font-weight: bold; width: 100%; margin-top: 10px; }
    button:hover { opacity: 0.9; }
    .output { background: #000; border-radius: 4px; padding: 15px; margin-top: 20px; white-space: pre-wrap; font-family: monospace; font-size: 13px; max-height: 400px; overflow-y: auto; }
    .info { font-size: 12px; color: #6e7681; margin-top: 10px; }
  </style>
</head>
<body>
  <div class="container">
    <h1>QuillBot API <span class="badge">v${CONFIG.VERSION}</span></h1>
    <p style="color: #8b949e;">OpenAI-compatible API proxy for QuillBot AI Chat</p>
    
    <div class="card">
      <div class="label">API Endpoint</div>
      <input type="text" id="apiUrl" readonly onclick="this.select()">
      <div class="info">Use with any OpenAI-compatible client. API key can be anything.</div>
    </div>
    
    <div class="card">
      <div class="label">Message</div>
      <textarea id="prompt" rows="3">Hello, introduce yourself briefly.</textarea>
      <button onclick="sendChat()">Send Message</button>
    </div>
    
    <div class="output" id="output">Ready to test...</div>
  </div>
  <script>
    document.getElementById('apiUrl').value = location.origin + '/v1';
    
    async function sendChat() {
      const output = document.getElementById('output');
      const prompt = document.getElementById('prompt').value;
      output.textContent = 'Sending...';
      
      try {
        const response = await fetch('/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'quillbot',
            messages: [{ role: 'user', content: prompt }],
            stream: true
          })
        });
        
        if (!response.ok) {
          output.textContent = 'Error: ' + await response.text();
          return;
        }
        
        output.textContent = '';
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\\n');
          buffer = lines.pop();
          for (const line of lines) {
            if (line.startsWith('data: ') && line !== 'data: [DONE]') {
              try {
                const data = JSON.parse(line.slice(6));
                if (data.choices?.[0]?.delta?.content) {
                  output.textContent += data.choices[0].delta.content;
                }
              } catch {}
            }
          }
        }
      } catch (e) {
        output.textContent = 'Error: ' + e.message;
      }
    }
  </script>
</body>
</html>`;
  return new Response(html, { headers: { ...corsHeaders(), "Content-Type": "text/html" } });
}
