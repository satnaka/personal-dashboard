import {
  authAttemptKey,
  clearAuthAttempts,
  clearedSessionCookie,
  consumeAuthAttempt,
  createStoredSession,
  deleteRequestSession,
  getAuthenticatedUser,
  hashPassword,
  isValidDisplayName,
  isValidPassword,
  isValidUsername,
  jsonResponse,
  normalizeUsername,
  publicUser,
  sessionCookie,
  verifyPassword,
  type FunctionContext
} from "../_shared";

interface AuthBody {
  mode?: unknown;
  username?: unknown;
  displayName?: unknown;
  password?: unknown;
}

interface UserRow {
  id: number;
  username: string;
  display_name: string;
  password_salt: string;
  password_hash: string;
}

function authResponse(
  user: { username: string; displayName: string },
  token: string
) {
  return jsonResponse(
    { authenticated: true, user: publicUser(user) },
    200,
    { "Set-Cookie": sessionCookie(token) }
  );
}

export async function onRequestGet({ request, env }: FunctionContext) {
  const user = await getAuthenticatedUser(request, env);
  return jsonResponse({
    authenticated: Boolean(user),
    user: user ? publicUser(user) : null
  });
}

export async function onRequestPost({ request, env }: FunctionContext) {
  let body: AuthBody;
  try {
    body = (await request.json()) as AuthBody;
  } catch {
    return jsonResponse({ error: "Invalid request" }, 400);
  }

  const mode = body.mode === "register" ? "register" : "login";
  const username = normalizeUsername(
    typeof body.username === "string" ? body.username : ""
  );
  const password = typeof body.password === "string" ? body.password : "";
  if (!isValidUsername(username)) {
    return jsonResponse(
      { error: "Use 3–40 letters, numbers, dots, dashes, or underscores." },
      400
    );
  }
  if (!isValidPassword(password)) {
    return jsonResponse({ error: "Password must be 10–128 characters." }, 400);
  }

  const attemptKey = await authAttemptKey(
    request,
    mode === "register" ? "" : username
  );
  if (!(await consumeAuthAttempt(env, attemptKey))) {
    return jsonResponse(
      { error: "Too many attempts. Try again in 15 minutes." },
      429,
      { "Retry-After": "900" }
    );
  }

  if (mode === "register") {
    const displayName =
      typeof body.displayName === "string" ? body.displayName.trim() : "";
    if (!isValidDisplayName(displayName)) {
      return jsonResponse({ error: "Enter a name up to 60 characters." }, 400);
    }

    const credentials = await hashPassword(password);
    const createdAt = new Date().toISOString();
    try {
      await env.DB.prepare(
        `INSERT INTO users
          (username, display_name, password_salt, password_hash, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)`
      )
        .bind(
          username,
          displayName,
          credentials.salt,
          credentials.hash,
          createdAt
        )
        .run();
    } catch {
      return jsonResponse({ error: "That username is already in use." }, 409);
    }

    const user = await env.DB.prepare(
      `SELECT id, username, display_name, password_salt, password_hash
       FROM users WHERE username = ?1`
    )
      .bind(username)
      .first<UserRow>();
    if (!user) {
      return jsonResponse({ error: "Account could not be created." }, 500);
    }

    await clearAuthAttempts(env, attemptKey);
    const token = await createStoredSession(env, user.id);
    return authResponse(
      { username: user.username, displayName: user.display_name },
      token
    );
  }

  const user = await env.DB.prepare(
    `SELECT id, username, display_name, password_salt, password_hash
     FROM users WHERE username = ?1`
  )
    .bind(username)
    .first<UserRow>();
  if (
    !user ||
    !(await verifyPassword(password, user.password_salt, user.password_hash))
  ) {
    return jsonResponse({ error: "Username or password is incorrect." }, 401);
  }

  await clearAuthAttempts(env, attemptKey);
  const token = await createStoredSession(env, user.id);
  return authResponse(
    { username: user.username, displayName: user.display_name },
    token
  );
}

export async function onRequestDelete({ request, env }: FunctionContext) {
  await deleteRequestSession(request, env);
  return jsonResponse(
    { authenticated: false, user: null },
    200,
    { "Set-Cookie": clearedSessionCookie() }
  );
}
