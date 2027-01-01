module.exports = async function () {
  require("dotenv").config({ path: ".env.local" });
  if (!process.env.RACEHOOKS_CLIENT_ID || !process.env.RACEHOOKS_CLIENT_SECRET)
    throw Error("Missing RaceHooks credentials");
  const api = "https://api.racehooks.io/v1";
  const t = await fetch(api + "/oauth", {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.RACEHOOKS_CLIENT_ID,
      client_secret: process.env.RACEHOOKS_CLIENT_SECRET,
      grant_type: "client_credentials",
    }),
  });
  if (!t.ok) throw Error("auth failed");
  const token = (await t.json()).access_token;
  if (!token) throw Error("Missing token");
  const call = async (path, body) => {
    const r = await fetch(api + path, {
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    if (!r.ok) return { error: r.status };
    const data = await r.json();
    return data.data ?? data;
  };
  return { token, call };
};
