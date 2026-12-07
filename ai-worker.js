
import { pipeline, env } from "@huggingface/transformers";

const MODEL = "onnx-community/SmolLM2-360M-Instruct-ONNX";

let generator = null;
let loadingPromise = null;
let isGenerating = false;
let modelLoadTime = 0;

// Load and cache the model.
async function loadModel() {
  if (generator) return generator;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const loadStart = performance.now();

    env.useBrowserCache = true;
    env.useWasmCache = true;

    env.allowLocalModels = true;
    env.allowRemoteModels = false;

    env.localModelPath = "/models/";

    env.backends.onnx.wasm.wasmPaths = "/wasm/";
    env.backends.onnx.wasm.proxy = false;

    generator = await pipeline(
      "text-generation",
      MODEL,
      {
        device: "wasm",
        dtype: "q4"
      }
    );

    modelLoadTime = Math.round(
      performance.now() - loadStart
    );

    return generator;
  })();

  try {
    return await loadingPromise;
  } catch (error) {
    loadingPromise = null;
    generator = null;
    throw error;
  }
}

// Find the actual user question.
function getUserQuestion(messages) {
  const lastUserMessage = [...messages]
    .reverse()
    .find(message => message.role === "user");

  if (!lastUserMessage) return "";

  const content = lastUserMessage.content || "";

  const researchMatch = content.match(
    /User's question:\s*([\s\S]*?)\s*WIKIPEDIA RESEARCH:/i
  );

  return (researchMatch ? researchMatch[1] : content).trim();
}

// Adapt answer length.
function chooseMaxTokens(question) {
  const q = question.toLowerCase().trim();

  const detailedPatterns =
    /\b(in detail|detailed|deeply|comprehensive|complete notes|full explanation|step by step|derive|prove|analyze|analyse|compare|differentiate|difference between|explain|how does|why does|mechanism|neet|examples|advantages and disadvantages)\b/i;

  const shortPatterns =
    /^(hi|hello|hey|good morning|good evening|thanks|thank you|bye|goodbye)[!. ]*$/i;

  if (shortPatterns.test(q)) return 48;

  if (detailedPatterns.test(q)) {
    if (/\b(in detail|comprehensive|complete notes|full explanation|step by step)\b/i.test(q)) {
      return 224;
    }

    return 176;
  }

  if (q.length > 250) return 176;
  if (q.length > 100) return 128;

  return 80;
}

// Estimate output tokens from the answer.
function estimateTokens(answer) {
  if (!answer) return 0;

  return Math.max(
    1,
    Math.round(answer.trim().split(/\s+/).length * 1.3)
  );
}

// Handle incoming messages.
self.addEventListener("message", async (event) => {
  const { id, messages } = event.data;

  if (isGenerating) {
    self.postMessage({
      id,
      type: "error",
      error: "Astra is already generating a response."
    });
    return;
  }

  isGenerating = true;

  try {
    if (!generator) {
      self.postMessage({
        id,
        type: "status",
        message: "Loading Astra AI..."
      });
    }

    const model = await loadModel();

    self.postMessage({
      id,
      type: "status",
      message: "Thinking..."
    });

    const question = getUserQuestion(messages);
    const maxTokens = chooseMaxTokens(question);

    const generationStart = performance.now();

    const result = await model(messages, {
      max_new_tokens: maxTokens,
      do_sample: false,
      repetition_penalty: 1.08
    });

    const generationTimeMs = Math.round(
      performance.now() - generationStart
    );

    const generated = result[0].generated_text;

    const answer = Array.isArray(generated)
      ? generated[generated.length - 1].content
      : generated;

    if (!answer || typeof answer !== "string") {
      throw new Error("Could not read the AI response.");
    }

    const cleanAnswer = answer.trim();
    const estimatedTokens = estimateTokens(cleanAnswer);

    const tokensPerSecond = generationTimeMs > 0
      ? Number(
          (estimatedTokens / (generationTimeMs / 1000)).toFixed(2)
        )
      : 0;

    self.postMessage({
      id,
      type: "result",
      answer: cleanAnswer,

      diagnostics: {
        modelLoadTimeMs: modelLoadTime,
        generationTimeMs,
        estimatedTokens,
        tokensPerSecond,
        maxTokens
      }
    });

  } catch (error) {
    self.postMessage({
      id,
      type: "error",
      error: error.message || String(error)
    });

  } finally {
    isGenerating = false;
  }
});
