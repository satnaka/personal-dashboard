import { createMember, listMembers, ownerUsername, settings } from "../../_accounts";
import { consumeAuthAttempt, getAuthenticatedUser, jsonResponse, type FunctionContext } from "../../_shared";
import { normalizeEmail, validLoginEmail, validName } from "../../../src/lib/userAccess";

export async function onRequest({ request, env }: FunctionContext) {
  const requestId = crypto.randomUUID();
  const headers = { "X-Request-Id": requestId };
  function problem(status: number, detail: string, field?: "name" | "email") {
    return jsonResponse({ status, detail, error: detail, field, requestId }, status, {
      ...headers, ...(status === 429 ? { "Retry-After": "900" } : {})
    });
  }
  try {
    const user = await getAuthenticatedUser(request, env);
    if (!user) return problem(401, "Sign in again to manage users.");
    if (user.username !== ownerUsername) return problem(403, "Only the dashboard owner can manage users.");
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    if ((origin || request.method === "POST") && origin !== url.origin) {
      return problem(403, "Open the dashboard to manage users.");
    }
    const config = settings(env);
    if (!config) return problem(503, "Email sign-in is unavailable.");
    if (request.method === "GET") {
      const page = Number(url.searchParams.get("page") ?? 0);
      if (!Number.isSafeInteger(page) || page < 0 || page > 100000) return problem(400, "Invalid page.");
      return jsonResponse(await listMembers(env, config, page), 200, headers);
    }
    if (request.method !== "POST") return problem(405, "Method not allowed.");
    if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") {
      return problem(415, "Send the name and email as JSON.");
    }
    if (Number(request.headers.get("Content-Length")) > 4096) return problem(413, "Request too large.");
    const input = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!input || typeof input !== "object" || Object.keys(input).some(k => k !== "name" && k !== "email")) {
      return problem(400, "Provide only a name and email.");
    }
    const name = typeof input.name === "string" ? input.name.trim() : "";
    const email = typeof input.email === "string" ? normalizeEmail(input.email) : "";
    if (!validName(name)) return problem(422, "Enter a name of up to 80 characters.", "name");
    if (!validLoginEmail(email)) return problem(422, "Enter a valid email address.", "email");
    if (!await consumeAuthAttempt(env, "add-user:" + user.id)) {
      return problem(429, "Too many requests. Try again in 15 minutes.");
    }
    if (!await createMember(env, config, { name, email })) {
      return problem(409, "This email already has access.", "email");
    }
    return jsonResponse({ created: true }, 201, headers);
  } catch {
    console.error(JSON.stringify({ event: "user_access_failed", requestId }));
    return problem(503, "Unable to manage users right now. Please try again.");
  }
}
