// Unit tests for Hugging Face security scan telemetry. Run: node scripts/test-security.ts
import {
  buildSecuritySummary,
  issueSeverity,
  parseSecurityRepoStatus,
} from "../src/lib/hfSecurity.ts";

let fails = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!cond) fails++;
}

console.log("--- parseSecurityRepoStatus ---");
check("null → undefined", parseSecurityRepoStatus(null) === undefined);
check("missing scansDone → undefined", parseSecurityRepoStatus({ filesWithIssues: [] }) === undefined);
const parsedClean = parseSecurityRepoStatus({ scansDone: true, filesWithIssues: [] });
check("clean repo parses", parsedClean?.scansDone === true && parsedClean.filesWithIssues.length === 0);
const parsedIssues = parseSecurityRepoStatus({
  scansDone: true,
  filesWithIssues: [
    { path: "weights.pt", level: "danger" },
    { path: "model.bin", level: "warning" },
    { path: "", level: "danger" },
    null,
  ],
});
check(
  "malformed entries filtered, valid kept",
  parsedIssues?.filesWithIssues.length === 2 &&
    parsedIssues.filesWithIssues[0].path === "weights.pt" &&
    parsedIssues.filesWithIssues[1].level === "warning",
);

console.log("\n--- issueSeverity ---");
check("warning → warn", issueSeverity({ path: "a", level: "warning" }) === "warn");
check("caution → warn", issueSeverity({ path: "a", level: "caution" }) === "warn");
check("unscanned → warn", issueSeverity({ path: "a", level: "unscanned" }) === "warn");
check("danger → danger", issueSeverity({ path: "a", level: "danger" }) === "danger");
check("missing level → conservative danger", issueSeverity({ path: "a" }) === "danger");

console.log("\n--- buildSecuritySummary scenarios ---");
const qwen = buildSecuritySummary({
  repoStatus: { scansDone: true, filesWithIssues: [] },
  files: [
    "config.json",
    "model-00001-of-00004.safetensors",
    "model-00002-of-00004.safetensors",
    "model-00003-of-00004.safetensors",
    "model-00004-of-00004.safetensors",
  ],
  cfg: { model_type: "qwen2" },
  gated: false,
});
check(
  "Qwen2.5-7B: pure safetensors + scansDone → safe",
  qwen.tone === "safe" && qwen.weightFormat === "safetensors" && qwen.safetensorsCount === 4 && !qwen.hasAutoMap,
);

const opt = buildSecuritySummary({
  repoStatus: { scansDone: true, filesWithIssues: [] },
  files: ["config.json", "pytorch_model.bin", "tf_model.h5"],
  cfg: { model_type: "opt" },
  gated: false,
});
check(
  "OPT-125M: pickle-only weights → warn",
  opt.tone === "warn" && opt.weightFormat === "pickle" && opt.pickleFiles.length === 1,
);

const bert = buildSecuritySummary({
  repoStatus: { scansDone: true, filesWithIssues: [] },
  files: ["config.json", "model.safetensors", "pytorch_model.bin"],
  cfg: { model_type: "bert" },
  gated: false,
});
check(
  "BERT: safetensors + legacy .bin → mixed & overall safe",
  bert.tone === "safe" && bert.weightFormat === "mixed" && bert.safetensorsCount === 1 && bert.pickleFiles.length === 1,
);

const gguf = buildSecuritySummary({
  repoStatus: { scansDone: true, filesWithIssues: [] },
  files: ["README.md", "model-Q4_K_M.gguf"],
  cfg: null,
  gated: false,
});
check("GGUF repo → safe & gguf", gguf.tone === "safe" && gguf.weightFormat === "gguf" && gguf.ggufCount === 1);

const chatglm = buildSecuritySummary({
  repoStatus: { scansDone: false, filesWithIssues: [] },
  files: ["config.json", "configuration_chatglm.py", "modeling_chatglm.py", "model-00001-of-00007.safetensors"],
  cfg: { auto_map: { AutoModel: "modeling_chatglm.ChatGLMForConditionalGeneration" } },
  gated: false,
});
check(
  "ChatGLM3: scansDone false + custom .py → pending + autoMap detected",
  chatglm.tone === "pending" && chatglm.hasAutoMap && chatglm.pythonFiles.length === 2,
);

const customCodeCleanScan = buildSecuritySummary({
  repoStatus: { scansDone: true, filesWithIssues: [] },
  files: ["config.json", "modeling_custom.py", "model.safetensors"],
  cfg: { auto_map: { AutoModelForCausalLM: "modeling_custom.CustomLM" } },
  gated: false,
});
check("Custom Python + clean scan → warn", customCodeCleanScan.tone === "warn" && customCodeCleanScan.hasAutoMap);

const flaggedDanger = buildSecuritySummary({
  repoStatus: { scansDone: true, filesWithIssues: [{ path: "weights.pt", level: "danger" }] },
  files: ["config.json", "weights.pt"],
  cfg: {},
  gated: false,
});
check("HF filesWithIssues danger → danger", flaggedDanger.tone === "danger");

const flaggedWarn = buildSecuritySummary({
  repoStatus: { scansDone: true, filesWithIssues: [{ path: "model.bin", level: "warning" }] },
  files: ["config.json", "model.bin"],
  cfg: {},
  gated: false,
});
check("HF filesWithIssues warning → warn", flaggedWarn.tone === "warn");

const gatedClean = buildSecuritySummary({
  repoStatus: { scansDone: true, filesWithIssues: [] },
  files: ["model-00001-of-00030.safetensors"],
  cfg: null,
  gated: true,
});
check("Gated Llama with clean scan → safe & gated=true", gatedClean.tone === "safe" && gatedClean.gated);

const unavailable = buildSecuritySummary({
  repoStatus: undefined,
  files: ["config.json", "model.safetensors"],
  cfg: {},
  gated: false,
});
check("Missing securityRepoStatus → pending", unavailable.tone === "pending" && unavailable.repoStatus === undefined);

console.log(fails === 0 ? "\nALL PASS ✅" : `\n${fails} FAILURE(S) ❌`);
process.exit(fails === 0 ? 0 : 1);
