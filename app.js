
const MODEL = "onnx-community/SmolLM2-360M-Instruct-ONNX";

let generator = null;
let isGenerating = false;

const chat = document.getElementById("chat");
const form = document.getElementById("chat-form");
const input = document.getElementById("message");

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
- Use examples when they help.
- Do not automatically search Wikipedia.
- You are the main AI assistant, not a Wikipedia search engine.
- Never pretend to know something you do not know.
- If you are unsure, say so honestly.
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

// Detect an explicit Wikipedia request.
function shouldSearchWikipedia(prompt) {
  return /^(?:please\s+)?(?:(?:can|could)\s+you\s+)?(?:search|look\s+up|find)\s+(?:on\s+)?wikipedia(?:\s+for)?\b/i
    .test(prompt.trim()) ||
    /^wikipedia\s*:/i.test(prompt.trim());
}

// Extract the topic from the Wikipedia request.
function cleanWikiQuery(prompt) {
  return prompt
    .replace(
      /^(?:please\s+)?(?:(?:can|could)\s+you\s+)?(?:search|look\s+up|find)\s+(?:on\s+)?wikipedia(?:\s+for)?\s*/i,
      ""
    )
    .replace(/^wikipedia\s*:\s*/i, "")
    .replace(/[?!.,]+$/g, "")
    .trim();
}

// Remove source and read-more lines.
function cleanWikipediaText(text) {
  return text
    .replace(/^\s*(source|sources|read more|external links?)\s*:\s*.*$/gim, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Search Wikipedia only when explicitly requested.
async function searchWikipedia(prompt) {
  const query = cleanWikiQuery(prompt);

  if (!query) return null;

  const searchURL = new URL(
    "https://en.wikipedia.org/w/w/api.php"
  );

  searchURL.search = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: query,
    srlimit: "1",
    format: "json",
    origin: "*"
  });

  const searchResponse = await fetch(searchURL);

  if (!searchResponse.ok) {
    throw new Error("Wikipedia search is unavailable.");
  }

  const searchData = await searchResponse.json();
  const firstResult = searchData.query?.search?.[0];

  if (!firstResult) return null;

  const title = firstResult.title;

  const summaryURL =
    "https://en.wikipedia.org/api/rest_v1/page/summary/" +
    encodeURIComponent(title);

  const summaryResponse = await fetch(summaryURL);

  if (!summaryResponse.ok) {
    throw new Error("Could not retrieve the Wikipedia article.");
  }

  const summaryData = await summaryResponse.json();

  if (!summaryData.extract) return null;

  return {
    title: summaryData.title || title,
    extract: cleanWikipediaText(
      summaryData.extract.slice(0, 1800)
    )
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
async function askLocalAI(prompt) {
  await loadModel();

  const recentHistory = [
    history[0],
    ...history.slice(-6)
  ];

  const result = await generator(recentHistory, {
    max_new_tokens: 48,
    temperature: 0.7,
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
        "I'm Astra AI! 🧠 Your personal AI assistant, created by Abhinav Soni. I use my own local AI model to answer questions and can search Wikipedia when you ask me to.";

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

    // 4. Wikipedia: only on explicit request.
    if (shouldSearchWikipedia(prompt)) {
      try {
        const wiki = await searchWikipedia(prompt);

        if (wiki) {
          const answer =
            "📚 " + wiki.title + "\n\n" + wiki.extract;

          history.push({
            role: "assistant",
            content: answer
          });

          loadingMessage.textContent = answer;
          return;
        }

        loadingMessage.textContent =
          "I couldn't find a suitable Wikipedia article. Try another search term.";

        history.push({
          role: "assistant",
          content: loadingMessage.textContent
        });

        return;

      } catch (wikiError) {
        console.warn("Wikipedia error:", wikiError);

        loadingMessage.textContent =
          "Wikipedia search failed. Please check your internet connection and try again.";

        history.push({
          role: "assistant",
          content: loadingMessage.textContent
        });

        return;
      }
    }

    // 5. Maths-only answer.
    if (mathAnswer && !remainingPrompt) {
      history.push({
        role: "assistant",
        content: mathAnswer
      });

      loadingMessage.textContent = mathAnswer;
      return;
    }

    // 6. Main brain: local AI.
    const aiPrompt = math
      ? remainingPrompt
      : prompt;

    let answer = await askLocalAI(aiPrompt);

    // Include the calculator result if the prompt also asked something else.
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
