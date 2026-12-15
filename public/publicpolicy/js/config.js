/* Runtime config. Frontend never holds model/GitHub keys. */
window.PP_CONFIG = {
  base: "./",
  qaEndpoint: "api/ask",
  contributeEndpoint: "api/contribute",
  mock: false,
  qaMaxChars: 800,
  maxUploadMb: 10,
  allowedExt: ["doc", "docx", "xlsx", "xls", "pdf", "md", "txt", "csv"],
  // Optional shared gate (not a model key). Leave empty if PP_ACCESS_TOKEN is unused.
  accessToken: "",
};
