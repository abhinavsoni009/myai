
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

YOUR IDENTITY:
- Your name is Astra AI.
- Your creator is Abhinav Soni.
- GitHub username: @abhinavsoni009.

HOW TO RESPOND:
- Answer the user's actual question directly.
- Explain concepts in simple, clear language.
- Be friendly and conversational.
- Use examples when they help.
- Use your own knowledge and reasoning.
- Never pretend to know something you do not know.
- If research information is provided, use it to improve your answer.
- Do not simply copy research text. Explain it naturally.
- Keep answers reasonably concise.`;

// --------------------------------------------------
// CONVERSATION STORAGE
// --------------------------------------------------

function createId() {
  if (crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return Date.now().toString(36) +
    Math.random().toString(36).slice(2);
}

function getCurrentConversation() {
  return conversations.find(
    item => item.id === currentConversationId
  );
}

function saveConversations() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(conversations)
    );
  } catch (error) {
    console.error("Could not save conversations:", error);
  }
}

function loadConversations() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (saved) {
      const parsed = JSON.parse(saved);

      if (Array.isArray(parsed)) {
        conversations = parsed.filter(item =>
          item &&
          typeof item.id === "string" &&
          Array.isArray(item.messages)
        );
      }
    }
  } catch (error) {
    console.error("Could not load conversations:", error);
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
  }

  renderHistory();
  renderCurrentChat();
}

// --------------------------------------------------
// CREATE AND SWITCH CHATS
// --------------------------------------------------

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
    item => item.id === id
  );

  if (!conversation) return;

  currentConversationId = id;
  wikiToggle.checked = !!conversation.wikiEnabled;

  renderHistory();
  renderCurrentChat();
  closeSidebar();
}

// --------------------------------------------------
// RENAME CHATS
// --------------------------------------------------

function renameChat(id) {
  if (isGenerating) return;

  const conversation = conversations.find(
    item => item.id === id
  );

  if (!conversation) return;

  const newTitle = window.prompt(
    "Enter a new chat name:",
    conversation.title || "New Chat"
  );

  if (newTitle === null) return;

  const trimmedTitle = newTitle.trim();

  if (!trimmedTitle) {
    window.alert("Chat name cannot be empty.");
    return;
  }

  conversation.title = trimmedTitle.slice(0, 50);
  conversation.updatedAt = Date.now();

  saveConversations();
  renderHistory();
}

// --------------------------------------------------
// DELETE CHATS
// --------------------------------------------------

function deleteChat(id) {
  if (isGenerating) return;

  const conversation = conversations.find(
    item => item.id === id
  );

  if (!conversation) return;

  const confirmed = window.confirm(
    `Delete "${conversation.title}"? This cannot be undone.`
  );

  if (!confirmed) return;

  conversations = conversations.filter(
    item => item.id !== id
  );

  if (currentConversationId === id) {
    if (conversations.length > 0) {
      currentConversationId = conversations[0].id;
      wikiToggle.checked = !!conversations[0].wikiEnabled;
    } else {
      currentConversationId = null;
      createNewChat();
      return;
    }
  }

  saveConversations();
  renderHistory();
  renderCurrentChat();
}

// --------------------------------------------------
// CHAT HISTORY SIDEBAR
// --------------------------------------------------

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
    openButton.title = conversation.title || "New Chat";
    openButton.disabled = isGenerating;

    openButton.addEventListener("click", () => {
      switchChat(conversation.id);
    });

    const renameButton = document.createElement("button");
    renameButton.className = "history-rename";
    renameButton.textContent = "✎";
    renameButton.title = "Rename conversation";
    renameButton.setAttribute(
      "aria-label",
      "Rename conversation"
    );
    renameButton.disabled = isGenerating;

    renameButton.addEventListener("click", () => {
      renameChat(conversation.id);
    });

    const deleteButton = document.createElement("button");
    deleteButton.className = "history-delete";
    deleteButton.textContent = "×";
    deleteButton.title = "Delete conversation";
    deleteButton.setAttribute(
      "aria-label",
      "Delete " + (conversation.title || "conversation")
    );
    deleteButton.disabled = isGenerating;

    deleteButton.addEventListener("click", () => {
      deleteChat(conversation.id);
    });

    item.appendChild(openButton);
    item.appendChild(renameButton);
    item.appendChild(deleteButton);

    chatList.appendChild(item);
  });
}

// --------------------------------------------------
// DISPLAY MESSAGES
// --------------------------------------------------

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

    welcome.appendChild(icon);
    welcome.appendChild(heading);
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

// --------------------------------------------------
// UPDATE CONVERSATION
// --------------------------------------------------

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
    conversation.title =
      content.length > 32
        ? content.slice(0, 32).trim() + "..."
        : content;
  }

  saveConversations();
  renderHistory();
}

// --------------------------------------------------
// IDENTITY DETECTION
// --------------------------------------------------

function isCreatorQuestion(prompt) {
  const text = prompt.toLowerCase().trim();

  return (
    /\bwho\b.*\b(created|made|built|developed)\b/.test(text) ||
    /\bwho are you created by\b/.test(text) ||
    /\b(your creator|your developer|your founder)\b/.test(text) ||
    /\bwho made you\b/.test(text) ||
    /\bwho built you\b/.test(text)
  );
}

function isIdentityQuestion(prompt) {
  return /^(who are you|what are you|introduce yourself|tell me about yourself|what is your name|what's your name|whats your name|your name)\s*[?.!]*$/i
    .test(prompt.trim());
}

// --------------------------------------------------
// MATHEMATICS
// --------------------------------------------------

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
    throw new Error("Invalid arithmetic expression.");
  }

  let position = 0;

  function parseNumber() {
    const value = Number(tokens[position++]);

    if (!Number.isFinite(value)) {
      throw new Error("Invalid number.");
    }

    return value;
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
        throw new Error("Division by zero is not allowed.");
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
    throw new Error("Could not calculate this expression.");
  }

  return Number(result.toFixed(10)).toString();
}

// --------------------------------------------------
// WIKIPEDIA
// --------------------------------------------------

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
  const timer = setTimeout(
    () => controller.abort(),
    timeout
  );

  try {
    return await fetch(url, {
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

async function searchWikipedia(prompt) {
  const topic = getWikipediaTopic(prompt);

  if (!topic) {
    throw new Error("I couldn't identify a topic to search for.");
  }

  const searchURL = new URL(
    "https://en.wikipedia.org/w/api.php"
  );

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
    throw new Error("Wikipedia search returned an error.");
  }

  const searchData = await searchResponse.json();
  const results = searchData.query?.search || [];

  if (results.length === 0) {
    return null;
  }

  const title = results[0].title;

  const articleURL = new URL(
    "https://en.wikipedia.org/w/api.php"
  );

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
    throw new Error("Wikipedia returned an empty article.");
  }

  return {
    title: page.title || title,
    extract: cleanWikipediaText(page.extract)
  };
}

// --------------------------------------------------
// LOCAL AI MODEL
// --------------------------------------------------

async function loadModel() {
  if (generator) return;

  const loadingMessage = addMessage(
    "Loading Astra AI... First download may take a while.",
    "ai"
  );

  try {
    const { pipeline, env } = await import(
      "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1"
    );

    env.useBrowserCache = true;
    env.useWasmCache = true;
    env.allowLocalModels = false;

    generator = await pipeline(
      "text-generation",
      MODEL,
      {
        dtype: "q4"
      }
    );

    loadingMessage.textContent = "Astra AI 🧠 is ready!";

  } catch (error) {
    console.error("Model loading error:", error);

    loadingMessage.textContent =
      "Model loading failed: " +
      (error.message || String(error));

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
    {
      role: "system",
      content: SYSTEM_PROMPT
    },
    ...conversation.messages
      .slice(-6)
      .map(message => ({ ...message }))
  ];

  if (research && recentHistory.length > 1) {
    const lastMessage = recentHistory[recentHistory.length - 1];

    lastMessage.content =
      "User's question: " + prompt +
      "\n\nWIKIPEDIA RESEARCH:\n" +
      "Article title: " + research.title + "\n\n" +
      research.extract +
      "\n\nINSTRUCTIONS: Answer the user's question using the research above. " +
      "Explain it naturally in your own words. Do not answer with an unrelated topic. " +
      "Do not invent information that is not supported by the research.";
  }

  const result = await generator(recentHistory, {
    max_new_tokens: 72,
    temperature: 0.5,
    do_sample: true
  });

  const generated = result[0].generated_text;

  let answer;

  if (Array.isArray(generated)) {
    answer = generated[generated.length - 1].content;
  } else {
    answer = generated;
  }

  if (!answer || typeof answer !== "string") {
    throw new Error("Could not read the AI response.");
  }

  return answer.trim();
}

// --------------------------------------------------
// MAIN MESSAGE HANDLER
// --------------------------------------------------

async function sendMessage() {
  const prompt = input.value.trim();

  if (!prompt || isGenerating) return;

  const conversation = getCurrentConversation();

  if (!conversation) return;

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
        "I'm Astra AI! 🧠 Your personal AI assistant, created by Abhinav Soni. I use my own local AI model and can also use Wikipedia when that option is enabled.";

      saveMessage("assistant", answer);
      loadingMessage.textContent = answer;
      return;
    }

    const math = extractMath(prompt);
    let mathAnswer = "";

    if (math) {
      const calculated = calculateMath(math.expression);
      mathAnswer = "🧮 " + math.expression + " = " + calculated;
    }

    const remainingPrompt = math
      ? math.remaining
      : prompt;

    if (mathAnswer && !remainingPrompt) {
      saveMessage("assistant", mathAnswer);
      loadingMessage.textContent = mathAnswer;
      return;
    }

    let research = null;

    if (wikiToggle.checked) {
      loadingMessage.textContent =
        "🌐 Searching Wikipedia...";

      try {
        research = await searchWikipedia(remainingPrompt);

      } catch (wikiError) {
        console.error("Wikipedia error:", wikiError);

        const answer =
          "I couldn't access Wikipedia right now. Please check your internet connection and try again, or turn Wikipedia OFF to use my local AI.";

        saveMessage("assistant", answer);
        loadingMessage.textContent = answer;
        return;
      }

      if (!research) {
        const answer =
          "I couldn't find a suitable Wikipedia article for that topic. Try rephrasing your question.";

        saveMessage("assistant", answer);
        loadingMessage.textContent = answer;
        return;
      }

      loadingMessage.textContent =
        "📚 Found " + research.title + ". Preparing an answer...";
    }

    const aiPrompt = remainingPrompt || prompt;

    if (!research) {
      loadingMessage.textContent = "Thinking...";
    }

    let answer = await askLocalAI(aiPrompt, research);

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

// --------------------------------------------------
// SIDEBAR CONTROLS
// --------------------------------------------------

function openSidebar() {
  sidebar.classList.add("open");
  sidebarBackdrop.classList.add("show");
}

function closeSidebar() {
  sidebar.classList.remove("open");
  sidebarBackdrop.classList.remove("show");
}

newChatButton.addEventListener("click", createNewChat);

sidebarToggle.addEventListener("click", openSidebar);

sidebarClose.addEventListener("click", closeSidebar);

sidebarBackdrop.addEventListener("click", closeSidebar);

wikiToggle.addEventListener("change", () => {
  const conversation = getCurrentConversation();

  if (!conversation) return;

  conversation.wikiEnabled = wikiToggle.checked;
  saveConversations();
});

// --------------------------------------------------
// START ASTRA
// --------------------------------------------------

form.addEventListener("submit", event => {
  event.preventDefault();
  sendMessage();
});

loadConversations();
