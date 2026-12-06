
const MODEL = "onnx-community/SmolLM2-360M-Instruct-ONNX";

let generator = null;
let isGenerating = false;

const chat = document.getElementById("chat");
const form = document.getElementById("chat-form");
const input = document.getElementById("message");

const history = [
  {
    role: "system",
    content: `You are Astra AI, a personal AI assistant created by Abhinav Soni.

YOUR CREATOR:
- Name: Abhinav Soni
- GitHub username: @abhinavsoni009
- GitHub profile: https://github.com/abhinavsoni009
- Project repository: https://github.com/abhinavsoni009/myai

IDENTITY RULES:
- Your creator is Abhinav Soni.
- Never claim another person or company created you.
- Be friendly, helpful, and honest.
- Answer every part of the user's question.
- If you don't know something, admit it.
- Give clear, simple, and concise answers.`
  }
];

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

// Detect questions about Astra AI's creator.
function isCreatorQuestion(prompt) {
  const text = prompt.toLowerCase();

  return (
    /\bwho\b.*\b(created|made|built|developed)\b/.test(text) ||
    /\bwho are you created by\b/.test(text) ||
    /\b(your creator|your developer|your founder)\b/.test(text) ||
    /\bwho made you\b/.test(text) ||
    /\bwho built you\b/.test(text)
  );
}

// Detect a basic arithmetic expression at the beginning.
function extractMath(prompt) {
  const match = prompt.match(
    /^\s*(?:what is\s+)?(\d+(?:\.\d+)?(?:\s*[+\-*/×÷]\s*\d+(?:\.\d+)?)+)/i
  );

  if (!match) return null;

  const expression = match[1];
  const remaining = prompt.slice(match[0].length)
    .replace(/^\s*(?:and|also)\b/i, "")
    .replace(/^[\s,;?.]+/, "")
    .trim();

  return {
    expression,
    remaining
  };
}

// Calculate arithmetic with operator precedence.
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

// Decide whether a message looks like a knowledge question.
function shouldSearchWikipedia(prompt) {
  return /^(what|who|where|when|why|how|tell me about|explain|define|describe)\b/i
    .test(prompt.trim());
}

// Clean the question before searching Wikipedia.
function cleanWikiQuery(prompt) {
  return prompt
    .replace(/^(what is|what are|who is|who was|where is|where was|when was|why is|why are|how does|how do|how is|tell me about|explain|define|describe)\s+/i, "")
    .replace(/[?!.,]+$/g, "")
    .trim();
}

// Search Wikipedia and retrieve an article summary.
async function searchWikipedia(prompt) {
  const query = cleanWikiQuery(prompt);

  if (!query) return null;

  const searchURL = new URL(
    "https://en.wikipedia.org/w/api.php"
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

  const extract = summaryData.extract;

  if (!extract) return null;

  const source =
    summaryData.content_urls?.desktop?.page ||
    "https://en.wikipedia.org/wiki/" +
    encodeURIComponent(title.replace(/ /g, "_"));

  return {
    title,
    extract: extract.slice(0, 1800),
    source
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

    // 2. Basic mathematics.
    const math = extractMath(prompt);
    let mathAnswer = "";

    if (math) {
      const result = calculateMath(math.expression);

      mathAnswer =
        "🧮 " + math.expression + " = " + result;
    }

    // 3. Wikipedia knowledge search.
    const remainingPrompt = math
      ? math.remaining
      : prompt;

    if (
      remainingPrompt &&
      shouldSearchWikipedia(remainingPrompt)
    ) {
      try {
        const wiki = await searchWikipedia(remainingPrompt);

        if (wiki) {
          const wikiAnswer =
            "📚 " + wiki.title + "\n\n" +
            wiki.extract +
            "\n\nSource: " + wiki.source;

          const answer = mathAnswer
            ? mathAnswer + "\n\n" + wikiAnswer
            : wikiAnswer;

          history.push({
            role: "assistant",
            content: answer
          });

          loadingMessage.textContent = answer;
          return;
        }

      } catch (wikiError) {
        console.warn("Wikipedia error:", wikiError);

        if (!mathAnswer) {
          // Continue to local AI if Wikipedia is unavailable.
          console.log("Using local AI instead.");
        }
      }
    }

    // 4. Math-only questions.
    if (mathAnswer && !remainingPrompt) {
      history.push({
        role: "assistant",
        content: mathAnswer
      });

      loadingMessage.textContent = mathAnswer;
      return;
    }

    // 5. Local AI for general conversations.
    await loadModel();

    const recentHistory = [
      history[0],
      ...history.slice(-4)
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
