
const MODEL = "onnx-community/SmolLM2-360M-Instruct-ONNX";

let generator = null;
let isGenerating = false;

const chat = document.getElementById("chat");
const form = document.getElementById("chat-form");
const input = document.getElementById("message");
const wikiToggle = document.getElementById("wiki-toggle");

const history = [
  {
    role: "system",
    content: `You are Astra AI, a friendly and helpful personal AI assistant created by Abhinav Soni.

YOUR IDENTITY:
- Your name is Astra AI.
- Your creator is Abhinav Soni.
- GitHub username: @abhinavsoni009.

HOW TO RESPOND:
- Answer the user's actual question directly.
- Explain concepts in simple, clear language.
- Be friendly and conversational.
- Use examples when helpful.
- Use your own knowledge and reasoning.
- Never pretend to know something you do not know.
- When Wikipedia research is provided, use it as the main source of facts.
- Explain researched information in your own words.
- Do not invent facts or change the meaning of research.
- Keep answers reasonably concise.`
  }
];

// Display messages.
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

// Creator questions.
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

// Identity questions.
function isIdentityQuestion(prompt) {
  return /^(who are you|what are you|introduce yourself|tell me about yourself|what is your name|what's your name|whats your name|your name)\s*[?.!]*$/i
    .test(prompt.trim());
}

// Basic maths detection.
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

// Safe arithmetic parser.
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

// Clean Wikipedia text.
function cleanWikipediaText(text) {
  return text
    .replace(/^\s*(source|sources|read more|external links?)\s*:\s*.*$/gim, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Turn a question into a useful Wikipedia search phrase.
function getWikipediaTopic(prompt) {
  return prompt
    .trim()
    .replace(/^(please\s+)?(can you\s+)?/i, "")
    .replace(/^(what is|what are|who is|who are|explain|describe|define|tell me about|give me information about|information about)\s+/i, "")
    .replace(/[?!.]+$/g, "")
    .trim();
}

// Fetch with a timeout so searches cannot hang indefinitely.
async function fetchWithTimeout(url, timeout = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    return await fetch(url, {
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

// Search Wikipedia and retrieve the article extract.
async function searchWikipedia(prompt) {
  const topic = getWikipediaTopic(prompt);

  if (!topic) {
    throw new Error("I couldn't identify a topic to search for.");
  }

  // Search for the topic.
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

  // Retrieve actual article text from the best search result.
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

// Load the local AI model.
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

// Generate an answer using Astra's local AI.
async function askLocalAI(prompt, research = null) {
  await loadModel();

  // Clone messages so research never changes saved chat history.
  const recentHistory = [
    history[0],
    ...history.slice(-6).map(message => ({ ...message }))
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

// Main message handler.
async function sendMessage() {
  const prompt = input.value.trim();

  if (!prompt || isGenerating) return;

  input.value = "";
  addMessage(prompt, "user");

  history.push({
    role: "user",
    content: prompt
  });

  isGenerating = true;

  const loadingMessage = addMessage("Thinking...", "ai");

  try {
    // 1. Creator questions.
    if (isCreatorQuestion(prompt)) {
      const answer =
        "I was created by Abhinav Soni! 🧠\n\nGitHub: @abhinavsoni009\nhttps://github.com/abhinavsoni009";

      history.push({
        role: "assistant",
        content: answer
      });

      loadingMessage.textContent = answer;
      return;
    }

    // 2. Identity questions.
    if (isIdentityQuestion(prompt)) {
      const answer =
        "I'm Astra AI! 🧠 Your personal AI assistant, created by Abhinav Soni. I use my own local AI model and can also use Wikipedia when that option is enabled.";

      history.push({
        role: "assistant",
        content: answer
      });

      loadingMessage.textContent = answer;
      return;
    }

    // 3. Mathematics.
    const math = extractMath(prompt);
    let mathAnswer = "";

    if (math) {
      const calculated = calculateMath(math.expression);
      mathAnswer = "🧮 " + math.expression + " = " + calculated;
    }

    const remainingPrompt = math
      ? math.remaining
      : prompt;

    // 4. Maths-only answer.
    if (mathAnswer && !remainingPrompt) {
      history.push({
        role: "assistant",
        content: mathAnswer
      });

      loadingMessage.textContent = mathAnswer;
      return;
    }

    // 5. Wikipedia mode.
    let research = null;

    if (wikiToggle && wikiToggle.checked) {
      loadingMessage.textContent =
        "🌐 Searching Wikipedia...";

      try {
        research = await searchWikipedia(remainingPrompt);

      } catch (wikiError) {
        console.error("Wikipedia error:", wikiError);

        const answer =
          "I couldn't access Wikipedia right now. Please check your internet connection and try again, or turn Wikipedia OFF to use my local AI.";

        history.push({
          role: "assistant",
          content: answer
        });

        loadingMessage.textContent = answer;
        return;
      }

      if (!research) {
        const answer =
          "I couldn't find a suitable Wikipedia article for that topic. Try rephrasing your question.";

        history.push({
          role: "assistant",
          content: answer
        });

        loadingMessage.textContent = answer;
        return;
      }

      loadingMessage.textContent =
        "📚 Found " + research.title + ". Preparing an answer...";
    }

    // 6. Main brain: local AI.
    const aiPrompt = remainingPrompt || prompt;

    if (!research) {
      loadingMessage.textContent = "Thinking...";
    }

    let answer = await askLocalAI(aiPrompt, research);

    if (mathAnswer) {
      answer = mathAnswer + "\n\n" + answer;
    }

    history.push({
      role: "assistant",
      content: answer
    });

    loadingMessage.textContent = answer;

  } catch (error) {
    console.error("Astra AI error:", error);

    loadingMessage.textContent =
      "Error: " + (error.message || String(error));

    if (history[history.length - 1]?.role === "user") {
      history.pop();
    }

  } finally {
    isGenerating = false;
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage();
});
