
import { pipeline, env } from "@huggingface/transformers";

const MODEL = "onnx-community/SmolLM2-360M-Instruct-ONNX";
const STORAGE_KEY = "astra_ai_conversations_v1";

let generator = null;
let isGenerating = false;
let conversations = [];
let currentConversationId = null;

const chat = document.getElementById("chat");
const form = document.getElementById("chat-form");
const input = document.getElementById("message");
const wikiToggle = document.getElementById("wiki-toggle");

const chatList = document.getElementById("chat-list");
const newChatButton = document.getElementById("new-chat-button");
const sidebar = document.getElementById("sidebar");
const sidebarToggle = document.getElementById("sidebar-toggle");
const sidebarClose = document.getElementById("sidebar-close");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");

const SYSTEM_PROMPT = `You are Astra AI, a friendly and helpful personal AI assistant created by Abhinav Soni.

Your name is Astra AI.
Your creator is Abhinav Soni.
GitHub username: @abhinavsoni009.

Answer the user's actual question directly.
Explain concepts clearly and simply.
Be friendly and conversational.
Use your own knowledge and reasoning.
Never pretend to know something you do not know.
Use research information when provided.
Explain research naturally instead of copying it.
Keep answers reasonably concise.`;

// ----------------------------------------
// CONVERSATION STORAGE
// ----------------------------------------

function createId() {
  return Date.now().toString(36) +
    Math.random().toString(36).slice(2);
}

function getCurrentConversation() {
  return conversations.find(
    c => c.id === currentConversationId
  );
}

function saveConversations() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(conversations)
    );
  } catch (error) {
    console.error("Storage error:", error);
  }
}

function loadConversations() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (saved) {
      const parsed = JSON.parse(saved);

      if (Array.isArray(parsed)) {
        conversations = parsed.filter(c =>
          c &&
          typeof c.id === "string" &&
          Array.isArray(c.messages)
        );
      }
    }
  } catch (error) {
    console.error("Loading chats failed:", error);
    conversations = [];
  }

  conversations.sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );

  if (conversations.length > 0) {
    currentConversationId = conversations[0].id;
    wikiToggle.checked = !!conversations[0].wikiEnabled;
  } else {
    createNewChat();
    return;
  }

  renderHistory();
  renderCurrentChat();
}

// ----------------------------------------
// SIDEBAR
// ----------------------------------------

function openSidebar() {
  sidebar.classList.add("open");
  sidebarBackdrop.classList.add("show");
}

function closeSidebar() {
  sidebar.classList.remove("open");
  sidebarBackdrop.classList.remove("show");
}

function createNewChat() {
  if (isGenerating) return;

  const conversation = {
    id: createId(),
    title: "New Chat",
    messages: [],
    wikiEnabled: wikiToggle.checked,
    updatedAt: Date.now()
  };

  conversations.unshift(conversation);
  currentConversationId = conversation.id;

  saveConversations();
  renderHistory();
  renderCurrentChat();
  closeSidebar();

  input.focus();
}

function switchChat(id) {
  if (isGenerating) return;

  const conversation = conversations.find(
    c => c.id === id
  );

  if (!conversation) return;

  currentConversationId = id;
  wikiToggle.checked = !!conversation.wikiEnabled;

  renderHistory();
  renderCurrentChat();
  closeSidebar();
}

// ----------------------------------------
// RENAME CHAT
// ----------------------------------------

function renameChat(id) {
  if (isGenerating) return;

  const conversation = conversations.find(
    c => c.id === id
  );

  if (!conversation) return;

  const name = prompt(
    "Enter a new chat name:",
    conversation.title || "New Chat"
  );

  if (name === null) return;

  const trimmed = name.trim();

  if (!trimmed) {
    alert("Chat name cannot be empty.");
    return;
  }

  conversation.title = trimmed.slice(0, 50);
  conversation.updatedAt = Date.now();

  saveConversations();
  renderHistory();
}

// ----------------------------------------
// DELETE CHAT
// ----------------------------------------

function deleteChat(id) {
  if (isGenerating) return;

  const conversation = conversations.find(
    c => c.id === id
  );

  if (!conversation) return;

  if (!confirm(`Delete "${conversation.title}"?`)) return;

  conversations = conversations.filter(
    c => c.id !== id
  );

  if (currentConversationId === id) {
    currentConversationId = null;

    if (conversations.length > 0) {
      currentConversationId = conversations[0].id;
      wikiToggle.checked = !!conversations[0].wikiEnabled;
    } else {
      createNewChat();
      return;
    }
  }

  saveConversations();
  renderHistory();
  renderCurrentChat();
}

// ----------------------------------------
// RENDER CHAT HISTORY
// ----------------------------------------

function renderHistory() {
  chatList.innerHTML = "";

  if (conversations.length === 0) {
    const empty = document.createElement("div");
    empty.className = "history-empty";
    empty.textContent = "Your conversations will appear here.";
    chatList.appendChild(empty);
    return;
  }

  const sorted = [...conversations].sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );

  sorted.forEach(conversation => {
    const item = document.createElement("div");
    item.className = "history-item";

    if (conversation.id === currentConversationId) {
      item.classList.add("active");
    }

    const openButton = document.createElement("button");
    openButton.className = "history-open";
    openButton.textContent = conversation.title || "New Chat";
    openButton.disabled = isGenerating;

    openButton.addEventListener("click", () => {
      switchChat(conversation.id);
    });

    const renameButton = document.createElement("button");
    renameButton.className = "history-rename";
    renameButton.textContent = "✎";
    renameButton.title = "Rename";
    renameButton.disabled = isGenerating;

    renameButton.addEventListener("click", () => {
      renameChat(conversation.id);
    });

    const deleteButton = document.createElement("button");
    deleteButton.className = "history-delete";
    deleteButton.textContent = "×";
    deleteButton.title = "Delete";
    deleteButton.disabled = isGenerating;

    deleteButton.addEventListener("click", () => {
      deleteChat(conversation.id);
    });

    item.append(openButton, renameButton, deleteButton);
    chatList.appendChild(item);
  });
}

// ----------------------------------------
// MESSAGES
// ----------------------------------------

function addMessage(text, sender) {
  const message = document.createElement("div");

  message.textContent = text;
  message.style.padding = "12px 15px";
  message.style.margin = "12px 0";
  message.style.borderRadius = "14px";
  message.style.maxWidth = "85%";
  message.style.width = "fit-content";
  message.style.whiteSpace = "pre-wrap";
  message.style.overflowWrap = "anywhere";

  if (sender === "user") {
    message.style.background = "#3730a3";
    message.style.marginLeft = "auto";
  } else {
    message.style.background = "#1e293b";
    message.style.marginRight = "auto";
  }

  chat.appendChild(message);
  chat.scrollTop = chat.scrollHeight;

  return message;
}

function renderCurrentChat() {
  chat.innerHTML = "";

  const conversation = getCurrentConversation();

  if (!conversation || conversation.messages.length === 0) {
    const welcome = document.createElement("div");
    welcome.className = "welcome";

    const icon = document.createElement("div");
    icon.className = "welcome-icon";
    icon.textContent = "✦";

    const heading = document.createElement("h2");
    heading.textContent = "How can I help?";

    welcome.append(icon, heading);
    chat.appendChild(welcome);
    return;
  }

  conversation.messages.forEach(message => {
    addMessage(
      message.content,
      message.role === "user" ? "user" : "ai"
    );
  });

  chat.scrollTop = chat.scrollHeight;
}

function saveMessage(role, content) {
  const conversation = getCurrentConversation();

  if (!conversation) return;

  conversation.messages.push({
    role,
    content
  });

  conversation.updatedAt = Date.now();

  if (
    role === "user" &&
    conversation.title === "New Chat"
  ) {
    conversation.title = content.length > 32
      ? content.slice(0, 32).trim() + "..."
      : content;
  }

  saveConversations();
  renderHistory();
}

// ----------------------------------------
// IDENTITY
// ----------------------------------------

function isCreatorQuestion(prompt) {
  const text = prompt.toLowerCase().trim();

  return (
    /\bwho\b.*\b(created|made|built|developed)\b/.test(text) ||
    /\b(your creator|your developer|your founder)\b/.test(text) ||
    /\bwho made you\b/.test(text) ||
    /\bwho built you\b/.test(text)
  );
}

function isIdentityQuestion(prompt) {
  return /^(who are you|what are you|introduce yourself|tell me about yourself|what is your name|what's your name|whats your name|your name)\s*[?.!]*$/i
    .test(prompt.trim());
}

// ----------------------------------------
// CALCULATOR
// ----------------------------------------

function extractMath(prompt) {
  const match = prompt.match(
    /^\s*(?:(?:what is|calculate|compute|solve)\s+)?(\d+(?:\.\d+)?(?:\s*[+\-*/×÷]\s*\d+(?:\.\d+)?)+)/i
  );

  if (!match) return null;

  const expression = match[1];

  const remaining = prompt
    .slice(match[0].length)
    .replace(/^\s*(?:and|also)\b/i, "")
    .replace(/^[\s,;?.]+/, "")
    .trim();

  return { expression, remaining };
}

function calculateMath(expression) {
  const tokens = expression.match(/\d+(?:\.\d+)?|[+\-*/×÷]/g);

  if (!tokens || tokens.join("") !== expression.replace(/\s/g, "")) {
    throw new Error("Invalid expression.");
  }

  let position = 0;

  function parseNumber() {
    return Number(tokens[position++]);
  }

  function parseTerm() {
    let value = parseNumber();

    while (
      position < tokens.length &&
      ["*", "/", "×", "÷"].includes(tokens[position])
    ) {
      const operator = tokens[position++];
      const next = parseNumber();

      if ((operator === "/" || operator === "÷") && next === 0) {
        throw new Error("Division by zero.");
      }

      value = (operator === "*" || operator === "×")
        ? value * next
        : value / next;
    }

    return value;
  }

  function parseExpression() {
    let value = parseTerm();

    while (
      position < tokens.length &&
      ["+", "-"].includes(tokens[position])
    ) {
      const operator = tokens[position++];
      const next = parseTerm();

      value = operator === "+"
        ? value + next
        : value - next;
    }

    return value;
  }

  const result = parseExpression();

  if (position !== tokens.length || !Number.isFinite(result)) {
    throw new Error("Could not calculate.");
  }

  return Number(result.toFixed(10)).toString();
}

// ----------------------------------------
// WIKIPEDIA
// ----------------------------------------

function cleanWikipediaText(text) {
  return text
    .replace(/^\s*(source|sources|read more|external links?)\s*:\s*.*$/gim, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getWikipediaTopic(prompt) {
  return prompt
    .trim()
    .replace(/^(please\s+)?(can you\s+)?/i, "")
    .replace(/^(what is|what are|who is|who are|explain|describe|define|tell me about|give me information about|information about)\s+/i, "")
    .replace(/[?!.]+$/g, "")
    .trim();
}

async function fetchWithTimeout(url, timeout = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function searchWikipedia(prompt) {
  const topic = getWikipediaTopic(prompt);

  if (!topic) {
    throw new Error("Could not identify a topic.");
  }

  const searchURL = new URL("https://en.wikipedia.org/w/api.php");

  searchURL.search = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: topic,
    srlimit: "3",
    format: "json",
    origin: "*"
  });

  const searchResponse = await fetchWithTimeout(searchURL);

  if (!searchResponse.ok) {
    throw new Error("Wikipedia search failed.");
  }

  const searchData = await searchResponse.json();
  const results = searchData.query?.search || [];

  if (results.length === 0) return null;

  const title = results[0].title;

  const articleURL = new URL("https://en.wikipedia.org/w/api.php");

  articleURL.search = new URLSearchParams({
    action: "query",
    prop: "extracts",
    titles: title,
    explaintext: "1",
    exintro: "1",
    exchars: "3500",
    format: "json",
    origin: "*"
  });

  const articleResponse = await fetchWithTimeout(articleURL);

  if (!articleResponse.ok) {
    throw new Error("Wikipedia article retrieval failed.");
  }

  const articleData = await articleResponse.json();
  const pages = articleData.query?.pages || {};
  const page = Object.values(pages)[0];

  if (!page || !page.extract) {
    throw new Error("Wikipedia article was empty.");
  }

  return {
    title: page.title || title,
    extract: cleanWikipediaText(page.extract)
  };
}

// ----------------------------------------
// LOCAL AI - CPU WASM CONFIGURATION
// ----------------------------------------

async function loadModel() {
  if (generator) return;

  const loadingMessage = addMessage(
    "Loading Astra AI... Please wait.",
    "ai"
  );

  try {
    env.useBrowserCache = true;
    env.useWasmCache = true;

    env.allowLocalModels = true;
    env.allowRemoteModels = false;

    // Model files are packaged in the app's public/models folder.
    env.localModelPath = "/models/";

    // Use an absolute URL so Capacitor does not resolve it
    // relative to the JavaScript /assets/ directory.
    env.backends.onnx.wasm.wasmPaths = "/wasm/";

    // CPU WASM configuration.
    env.backends.onnx.wasm.proxy = false;

    generator = await pipeline(
      "text-generation",
      MODEL,
      {
        device: "wasm",
        dtype: "q4"
      }
    );

    loadingMessage.textContent =
      "Astra AI 🧠 is ready!";

  } catch (error) {
    console.error("Model loading error:", error);

    loadingMessage.textContent =
      "Local model loading failed: " + error.message;

    throw error;
  }
}

async function askLocalAI(prompt, research = null) {
  await loadModel();

  const conversation = getCurrentConversation();

  if (!conversation) {
    throw new Error("No active conversation.");
  }

  const recentHistory = [
    { role: "system", content: SYSTEM_PROMPT },
    ...conversation.messages.slice(-6).map(m => ({ ...m }))
  ];

  if (research && recentHistory.length > 1) {
    const lastMessage = recentHistory[recentHistory.length - 1];

    lastMessage.content =
      "User's question: " + prompt +
      "\n\nWIKIPEDIA RESEARCH:\n" +
      "Article title: " + research.title +
      "\n\n" + research.extract +
      "\n\nAnswer naturally using this research. Stay on topic.";
  }

  const result = await generator(recentHistory, {
    max_new_tokens: 72,
    temperature: 0.5,
    do_sample: true
  });

  const generated = result[0].generated_text;

  let answer = Array.isArray(generated)
    ? generated[generated.length - 1].content
    : generated;

  if (!answer || typeof answer !== "string") {
    throw new Error("Could not read the AI response.");
  }

  return answer.trim();
}

// ----------------------------------------
// SEND MESSAGE
// ----------------------------------------

async function sendMessage() {
  const prompt = input.value.trim();

  if (!prompt || isGenerating) return;
  if (!getCurrentConversation()) return;

  input.value = "";
  isGenerating = true;

  renderHistory();

  addMessage(prompt, "user");
  saveMessage("user", prompt);

  const loadingMessage = addMessage("Thinking...", "ai");

  try {
    if (isCreatorQuestion(prompt)) {
      const answer =
        "I was created by Abhinav Soni! 🧠\n\nGitHub: @abhinavsoni009\nhttps://github.com/abhinavsoni009";

      saveMessage("assistant", answer);
      loadingMessage.textContent = answer;
      return;
    }

    if (isIdentityQuestion(prompt)) {
      const answer =
        "I'm Astra AI! 🧠 Your personal AI assistant, created by Abhinav Soni. I use my own local AI model and can also use Wikipedia when enabled.";

      saveMessage("assistant", answer);
      loadingMessage.textContent = answer;
      return;
    }

    const math = extractMath(prompt);
    let mathAnswer = "";

    if (math) {
      mathAnswer =
        "🧮 " + math.expression + " = " +
        calculateMath(math.expression);
    }

    const remainingPrompt = math ? math.remaining : prompt;

    if (mathAnswer && !remainingPrompt) {
      saveMessage("assistant", mathAnswer);
      loadingMessage.textContent = mathAnswer;
      return;
    }

    let research = null;

    if (wikiToggle.checked) {
      loadingMessage.textContent = "🌐 Searching Wikipedia...";

      try {
        research = await searchWikipedia(remainingPrompt);
      } catch (error) {
        console.error("Wikipedia error:", error);

        const answer =
          "I couldn't access Wikipedia. Check your internet connection or turn Wikipedia OFF.";

        saveMessage("assistant", answer);
        loadingMessage.textContent = answer;
        return;
      }

      if (!research) {
        const answer = "I couldn't find a suitable Wikipedia article.";

        saveMessage("assistant", answer);
        loadingMessage.textContent = answer;
        return;
      }

      loadingMessage.textContent =
        "📚 Found " + research.title + ". Preparing an answer...";
    }

    let answer = await askLocalAI(
      remainingPrompt || prompt,
      research
    );

    if (mathAnswer) {
      answer = mathAnswer + "\n\n" + answer;
    }

    saveMessage("assistant", answer);
    loadingMessage.textContent = answer;

  } catch (error) {
    console.error("Astra AI error:", error);

    loadingMessage.textContent =
      "Error: " + (error.message || String(error));

  } finally {
    isGenerating = false;
    renderHistory();
  }
}

// ----------------------------------------
// BUTTON EVENT LISTENERS
// ----------------------------------------

if (form) {
  form.addEventListener("submit", event => {
    event.preventDefault();
    sendMessage();
  });
}

if (newChatButton) {
  newChatButton.addEventListener("click", createNewChat);
}

if (sidebarToggle) {
  sidebarToggle.addEventListener("click", openSidebar);
}

if (sidebarClose) {
  sidebarClose.addEventListener("click", closeSidebar);
}

if (sidebarBackdrop) {
  sidebarBackdrop.addEventListener("click", closeSidebar);
}

if (wikiToggle) {
  wikiToggle.addEventListener("change", () => {
    const conversation = getCurrentConversation();

    if (!conversation) return;

    conversation.wikiEnabled = wikiToggle.checked;
    saveConversations();
  });
}

// ----------------------------------------
// START ASTRA AI
// ----------------------------------------

loadConversations();
  
