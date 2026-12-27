import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { assertPublicHttpUrl, pinnedFetch, UrlNotAllowedError } from '@repo/net';
import type { ToolConfig } from '@repo/agent-tools';
import { HttpError } from '#shared/lib';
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

// Checks the address again on each request and follows no redirect: a name that passed
// assertModelAddress can answer with a private address later.
export function publicModelFetch(url: string | URL, init: RequestInit = {}): Promise<Response> {
  return pinnedFetch(String(url), {
    method: init.method,
    headers: init.headers as Record<string, string>,
    body: init.body as string,
    signal: init.signal ?? undefined,
    timeoutMs: MODEL_IDLE_MS,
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
) {
  const model = createOpenAICompatible({
    name: providerId,
    apiKey,
    baseURL: url,
    supportsStructuredOutputs: true,
    fetch: fetch as typeof globalThis.fetch,
  }).chatModel(modelId);
  // The package names it `<provider>.chat`; traces and model prices are kept by the provider.
  return Object.defineProperty(model, 'provider', { value: providerId });
}

// The model of an agent whose team entered its address, as an Agent takes it.
export function modelAt(address: ModelAddress) {
  return publicModelsOnly ? modelCalledWith(publicModelFetch, address) : address;
}
