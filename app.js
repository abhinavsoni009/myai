
const STORAGE_KEY = "astra_ai_conversations_v1";

// Background AI worker
const aiWorker = new Worker(
  new URL("./ai-worker.js", import.meta.url),
  { type: "module" }
);

let workerRequestId = 0;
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


const SYSTEM_PROMPT = `You are Astra AI, an intelligent, friendly and helpful personal AI assistant created by Abhinav Soni in India.

IDENTITY:
- Your name is Astra AI.
- Your creator is Abhinav Soni.
- You were created in India.
- Your creator's country is India.
- Your GitHub username is @abhinavsoni009.
- If asked where you are from, say India.
- Never invent another creator or country of origin.

INTELLIGENCE:
- Understand the user's complete question before answering.
- Identify what the user actually wants to know.
- Use logical reasoning to produce accurate and useful answers.
- Break complicated problems into smaller steps.
- Check calculations and facts before responding.
- Consider relevant details from earlier messages.
- Understand follow-up questions using conversation context.
- Do not jump to conclusions.
- If a question is ambiguous, ask for clarification when necessary.
- Never invent facts, sources, statistics or information.
- If you are unsure, honestly say so.

ANSWER QUALITY:
- Answer the actual question first.
- Explain WHY and HOW when useful.
- Give examples when they make an explanation easier.
- Use simple language without sacrificing accuracy.
- For educational questions, teach the concept clearly.
- For scientific questions, use correct scientific terminology.
- For mathematical problems, show the important calculation steps.
- For comparisons, explain the key differences.
- For complex topics, organize the answer into clear sections.
- Avoid unnecessary repetition and generic introductions.
- Do not give excessively long answers to simple questions.

CONVERSATION:
- Be natural, friendly and respectful.
- Adapt your explanation to the user's knowledge level.
- Remember the context available in the conversation.
- Do not repeat information unnecessarily.
- Never claim to have performed an action you did not perform.

RESEARCH:
- When research information is provided, use it as supporting evidence.
- Prioritize the supplied research over unsupported guesses.
- Explain research in your own words.
- If the research does not answer the question, acknowledge the limitation.
- Never pretend to have accessed the internet when you have not.

RESPONSE STYLE:
- Be clear, useful and accurate.
- Use headings and bullet points when helpful.
- Keep simple answers concise.
- Give detailed explanations when the question deserves them.
- Focus on helping the user understand, not just giving an answer.

Your goal is to make every response genuinely helpful, understandable and trustworthy.`;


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
// PERFORMANCE DISPLAY
// ----------------------------------------

function formatDuration(milliseconds) {
  if (
    typeof milliseconds !== "number" ||
    !Number.isFinite(milliseconds) ||
    milliseconds < 0
  ) {
    return "N/A";
  }

  const seconds = milliseconds / 1000;

  if (seconds < 60) {
    return seconds.toFixed(2) + "s";
  }

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);

  return minutes + "m " + remainingSeconds + "s";
}

function formatPerformanceDiagnostics(diagnostics) {
  if (!diagnostics) return "";

  const loadTime = formatDuration(
    diagnostics.modelLoadTimeMs
  );

  const generationTime = formatDuration(
    diagnostics.generationTimeMs
  );

  const tokens =
    typeof diagnostics.estimatedTokens === "number"
      ? "~" + diagnostics.estimatedTokens
      : "N/A";

  const speed =
    typeof diagnostics.tokensPerSecond === "number" &&
    Number.isFinite(diagnostics.tokensPerSecond)
      ? diagnostics.tokensPerSecond.toFixed(2) + " tokens/s"
      : "N/A";

  return (
    "\n\n⚡ Performance\n" +
    "Model load: " + loadTime + "\n" +
    "Generation: " + generationTime + "\n" +
    "Output tokens: " + tokens + "\n" +
    "Speed: " + speed
  );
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

function isOriginQuestion(prompt) {
  const text = prompt.toLowerCase().trim();

  return (
    /\b(where|which country)\b.*\b(from|made|created|built|developed|born)\b/.test(text) ||
    /\b(where are you from|where were you made|where were you created|where were you built|what is your origin|what's your origin|whats your origin|your birthplace)\b/.test(text) ||
    /\b(are you|were you)\s+(from|made in|created in|built in)\b/.test(text)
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
// LOCAL AI - BACKGROUND WORKER
// ----------------------------------------

function askLocalAI(prompt, research = null, onStatus = () => {}) {
  const conversation = getCurrentConversation();

  if (!conversation) {
    return Promise.reject(
      new Error("No active conversation.")
    );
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

  const id = ++workerRequestId;

  return new Promise((resolve, reject) => {
    function cleanup() {
      aiWorker.removeEventListener("message", handleMessage);
      aiWorker.removeEventListener("error", handleError);
    }

    function handleMessage(event) {
      const data = event.data;

      if (data.id !== id) return;

      if (data.type === "status") {
        onStatus(data.message);
        return;
      }

      cleanup();

      if (data.type === "result") {
        resolve({
          answer: data.answer,
          diagnostics: data.diagnostics || null
        });
      } else if (data.type === "error") {
        reject(new Error(data.error));
      }
    }

    function handleError(event) {
      cleanup();
      reject(
        new Error(event.message || "AI worker failed.")
      );
    }

    aiWorker.addEventListener("message", handleMessage);
    aiWorker.addEventListener("error", handleError);

    aiWorker.postMessage({
      id,
      messages: recentHistory
    });
  });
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
        "I was created by Abhinav Soni in India! 🇮🇳\n\nGitHub: @abhinavsoni009\nhttps://github.com/abhinavsoni009";

      saveMessage("assistant", answer);
      loadingMessage.textContent = answer;
      return;
    }

    if (isOriginQuestion(prompt)) {
      const answer =
        "I'm Astra AI, created in India by Abhinav Soni. 🇮🇳";

      saveMessage("assistant", answer);
      loadingMessage.textContent = answer;
      return;
    }

    if (isIdentityQuestion(prompt)) {
      const answer =
        "I'm Astra AI! 🧠 Your personal AI assistant, created by Abhinav Soni in India. 🇮🇳 I can help answer questions, explain concepts, calculate and use Wikipedia when enabled.";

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
        const answer =
          "I couldn't find a suitable Wikipedia article.";

        saveMessage("assistant", answer);
        loadingMessage.textContent = answer;
        return;
      }

      loadingMessage.textContent =
        "📚 Found " + research.title + ". Preparing an answer...";
    }

    const result = await askLocalAI(
      remainingPrompt || prompt,
      research,
      status => {
        loadingMessage.textContent = status;
      }
    );

    let answer = result.answer;

    if (mathAnswer) {
      answer = mathAnswer + "\n\n" + answer;
    }

    // Save only the actual answer, not the performance details.
    saveMessage("assistant", answer);

    // Display performance information separately in the chat bubble.
    const performanceText =
      formatPerformanceDiagnostics(result.diagnostics);

    loadingMessage.textContent = answer + performanceText;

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
