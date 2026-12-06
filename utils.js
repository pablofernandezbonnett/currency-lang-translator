// Fall back to chrome for versions that predate the browser namespace.
const extensionApi = globalThis.browser ?? globalThis.chrome;

function getErrorMessage(error) {
  if (!error) return "Unknown error";
  if (typeof error === "string") return error;
  try {
    if (error.message) return String(error.message);
    return String(error);
  } catch {
    return "Unknown error";
  }
}
