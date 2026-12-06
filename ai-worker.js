
import { pipeline, env } from "@huggingface/transformers";

const MODEL = "onnx-community/SmolLM2-360M-Instruct-ONNX";

let generator = null;
let loadingPromise = null;

async function loadModel() {
  if (generator) return generator;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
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

    return generator;
  })();

  try {
    return await loadingPromise;
  } catch (error) {
    loadingPromise = null;
    throw error;
  }
}

self.addEventListener("message", async (event) => {
  const { id, messages } = event.data;

  try {
    self.postMessage({
      id,
      type: "status",
      message: "Loading Astra AI..."
    });

    const model = await loadModel();

    self.postMessage({
      id,
      type: "status",
      message: "Generating response..."
    });

    const result = await model(messages, {
      max_new_tokens: 48,
      temperature: 0.5,
      do_sample: true
    });

    const generated = result[0].generated_text;

    const answer = Array.isArray(generated)
      ? generated[generated.length - 1].content
      : generated;

    if (!answer || typeof answer !== "string") {
      throw new Error("Could not read the AI response.");
    }

    self.postMessage({
      id,
      type: "result",
      answer: answer.trim()
    });

  } catch (error) {
    self.postMessage({
      id,
      type: "error",
      error: error.message || String(error)
    });
  }
});
