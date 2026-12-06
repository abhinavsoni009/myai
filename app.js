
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
- If asked about your creator, provide accurate information.
- Be friendly, helpful, and honest.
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
  const text = prompt.toLowerCase().replace(/[?!.,]/g, " ");

  const creatorPatterns = [
    /\bwho\b.*\b(created|made|built|developed|programmed)\b/,
    /\b(who|what person)\b.*\b(your creator|your developer)\b/,
    /\b(who|what person)\b.*\bbehind\b.*\bastra\b/,
    /\b(your creator|your developer|your founder)\b/,
    /\bwho made you\b/,
    /\bwho built you\b/,
    /\bwho created you\b/,
    /\bwho developed you\b/,
    /\bwho are you created by\b/,
    /\bcreated by whom\b/,
    /\bwho is your owner\b/
  ];

  return creatorPatterns.some(pattern => pattern.test(text));
}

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

    // Handle creator questions directly.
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
