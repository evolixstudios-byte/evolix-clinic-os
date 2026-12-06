export function readConfig(env = process.env) {
  const production = env.NODE_ENV === "production";
  let publicOrigin = env.PUBLIC_ORIGIN || "";
  if (production) {
    if (!publicOrigin) throw Error("PUBLIC_ORIGIN is required in production.");
    let url;
    try {
      url = new URL(publicOrigin);
    } catch {
      throw Error("PUBLIC_ORIGIN must be a valid HTTPS origin.");
    }
    if (
      url.protocol !== "https:" ||
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      url.username ||
      url.password
    )
      throw Error("PUBLIC_ORIGIN must be an HTTPS origin without a path.");
    publicOrigin = url.origin;
    if (!env.SETUP_TOKEN || env.SETUP_TOKEN.length < 32)
      throw Error(
        "SETUP_TOKEN must contain at least 32 characters in production.",
      );
    if (!/^[a-f0-9]{64}$/i.test(env.BACKUP_KEY || ""))
      throw Error(
        "BACKUP_KEY must be a 64-character hexadecimal encryption key in production.",
      );
  }
  return {
    production,
    publicOrigin,
    setupToken: env.SETUP_TOKEN || "",
    backupKey: env.BACKUP_KEY || "",
    backupDirectory: env.BACKUP_DIRECTORY || "./data/backups",
    trustProxy: env.TRUST_PROXY === "1" ? 1 : false,
  };
}
