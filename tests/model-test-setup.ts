import "./setup.ts";

// Only suites with local stub providers import this before backend modules.
process.env.MODEL_CALLS_ENABLED = "true";
