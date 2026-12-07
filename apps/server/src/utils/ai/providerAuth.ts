type ProviderAuth = { apiKey: string; protocol: string; headers?: Record<string, string | null> };

// The SDK requires a constructor key even for a proxy authenticated only by custom headers.
const sdkPlaceholder = "toonflow-sdk-no-api-key";

export function providerRequestHeaders({ apiKey, protocol, headers: customHeaders }: ProviderAuth) {
  const headers = new Headers();
  if (apiKey && apiKey !== sdkPlaceholder) {
    if (protocol === "anthropic-messages" && !apiKey.includes("sk-ant-oat")) headers.set("x-api-key", apiKey);
    else headers.set("authorization", `Bearer ${apiKey}`);
  }
  for (const [name, value] of Object.entries(customHeaders ?? {})) {
    if (value === null) headers.delete(name);
    else headers.set(name, value);
  }
  return headers;
}

export function providerSdkAuth(provider: Pick<ProviderAuth, "apiKey" | "headers">) {
  if (provider.apiKey) return { apiKey: provider.apiKey, headers: provider.headers };
  const headers: Record<string, string | null> = { authorization: null, "x-api-key": null };
  for (const [name, value] of Object.entries(provider.headers ?? {})) headers[name.toLowerCase()] = value;
  return { apiKey: sdkPlaceholder, headers };
}

export function removeSdkPlaceholder(headers: Headers) {
  if (headers.get("authorization") === `Bearer ${sdkPlaceholder}`) headers.delete("authorization");
  if (headers.get("x-api-key") === sdkPlaceholder) headers.delete("x-api-key");
}
