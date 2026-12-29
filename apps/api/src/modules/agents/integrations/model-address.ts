import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { assertPublicHttpUrl, pinnedFetch, UrlNotAllowedError } from '@repo/net';
import type { ToolConfig } from '@repo/agent-tools';
import { HttpError } from '#shared/lib';
import type { RunBudget } from '../core/run-budget';
import { modelBaseUrl } from './provider-check';

// Whether a team's model must be on the public internet. Off in the core, where a model on
// the operator's machine or network is a normal setup. A build whose teams belong to
// strangers turns it on, so none of them reaches the network the instance runs in.
let publicModelsOnly = false;

export function setPublicModelsOnly(on: boolean): void {
  publicModelsOnly = on;
}

export function isPublicModelsOnly(): boolean {
  return publicModelsOnly;
}

// Covers the providers with an address of their own too: LM Studio's is on this machine.
export async function assertModelAddress(provider: string, config: ToolConfig): Promise<void> {
  const baseUrl = modelBaseUrl(provider, config);
  if (!publicModelsOnly || !baseUrl) return;
  try {
    await assertPublicHttpUrl(baseUrl, { publicOnly: true });
  } catch (err) {
    if (!(err instanceof UrlNotAllowedError)) throw err;
    throw new HttpError(400, "The model's address must be on the public internet");
  }
}

// How long a model may stay silent, as with the runtime's own fetch.
const MODEL_IDLE_MS = 300_000;

// Let the run's own timer report an exhausted wait before the socket times out.
export function modelIdleTimeout(waitMs: number) {
  return Math.max(MODEL_IDLE_MS, waitMs + 1_000);
}

// Checks the address again on each request and follows no redirect: a name that passed
// assertModelAddress can answer with a private address later.
export function publicModelFetch(
  url: string | URL,
  init: RequestInit = {},
  timeoutMs = MODEL_IDLE_MS,
): Promise<Response> {
  return pinnedFetch(String(url), {
    method: init.method,
    headers: init.headers as Record<string, string>,
    body: init.body as string,
    signal: init.signal ?? undefined,
    timeoutMs,
    publicOnly: true,
    streamBody: true,
  });
}

interface ModelAddress {
  providerId: string;
  modelId: string;
  apiKey: string;
  url: string;
}

// The model Mastra makes from the same config, with the fetch it calls the model through,
// which that config has no field for.
export function modelCalledWith(
  fetch: typeof publicModelFetch,
  { providerId, modelId, apiKey, url }: ModelAddress,
  includeUsage = false,
) {
  const model = createOpenAICompatible({
    name: providerId,
    apiKey,
    baseURL: url,
    supportsStructuredOutputs: true,
    includeUsage,
    fetch: fetch as typeof globalThis.fetch,
  }).chatModel(modelId);
  // The package names it `<provider>.chat`; traces and model prices are kept by the provider.
  return Object.defineProperty(model, 'provider', { value: providerId });
}

// The model of an agent whose team entered its address, as an Agent takes it.
export function modelAt(address: ModelAddress, budget?: RunBudget) {
  if (!budget) return publicModelsOnly ? modelCalledWith(publicModelFetch, address) : address;
  const timeout = modelIdleTimeout(budget.waitMs);
  const model = modelCalledWith(
    publicModelsOnly
      ? (url, init) => publicModelFetch(url, init, timeout)
      : (url, init) => fetch(url, { ...init, timeout }),
    address,
    true,
  );
  const stream = model.doStream.bind(model);
  model.doStream = async (options) => {
    const endWait = budget.beginWait();
    try {
      const result = await stream(options);
      return {
        ...result,
        stream: trackOutput(result.stream, budget, endWait, options.abortSignal),
      };
    } catch (error) {
      endWait();
      throw error;
    }
  };
  return model;
}

function trackOutput<T extends { type: string; delta?: string }>(
  source: ReadableStream<T>,
  budget: RunBudget,
  endWait: () => void,
  signal?: AbortSignal,
) {
  const { readable, writable } = new TransformStream<T, T>({
    transform(part, controller) {
      // A server can open the stream and send an empty delta while the request is queued.
      if (
        ((part.type === 'text-delta' || part.type === 'reasoning-delta') && part.delta) ||
        part.type === 'tool-input-start' ||
        part.type === 'tool-call' ||
        part.type === 'error' ||
        part.type === 'finish'
      )
        endWait();
      if (part.type === 'tool-call') budget.toolStarted();
      controller.enqueue(part);
    },
  });
  void source.pipeTo(writable, { signal }).then(endWait, endWait);
  return readable;
}
