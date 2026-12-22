// DiepXuan fork — overlay hooks: dashboard UI + app API routes.
//
// These are the only base files the fork changes for product behaviour (as
// opposed to the engine hooks in registry/core/translator). Every anchor is
// fail-loud: a missed anchor aborts the build.

export default [
  // ── Header: drop Donate button/modal (fork custom header) ─────────────
  {
    file: "src/shared/components/Header.js",
    edits: [
      {
        find: 'import DonateModal from "@/shared/components/DonateModal";\n',
        mode: "replace",
        insert: "",
      },
      {
        find: "  const [donateOpen, setDonateOpen] = useState(false);\n",
        mode: "replace",
        insert: "",
      },
      {
        find: "        <button\n          type=\"button\"\n          onClick={() => setDonateOpen(true)}\n          className=\"hidden sm:flex h-9 items-center gap-1.5 px-3.5 rounded-full lg-inset text-sm font-medium text-text-muted transition-colors hover:text-text-main\"\n          aria-label=\"Donate\"\n        >\n          <span aria-hidden=\"true\" className=\"material-symbols-outlined text-brand-500\" style={{ fontSize: \"18px\" }}>volunteer_activism</span>\n          <span className=\"hidden sm:inline\">Donate</span>\n        </button>\n",
        mode: "replace",
        insert: "",
      },
      {
        find: "      <DonateModal isOpen={donateOpen} onClose={() => setDonateOpen(false)} />\n",
        mode: "replace",
        insert: "",
      },
    ],
  },

  // ── ModelRow: free badge + context length ─────────────────────────────
  {
    file: "src/app/(dashboard)/dashboard/providers/[id]/ModelRow.js",
    edits: [
      {
        find: 'import { CapacityBadges } from "@/shared/components";\n\nexport default function ModelRow(',
        mode: "replace",
        insert: [
          'import { CapacityBadges } from "@/shared/components";',
          'import ModelFreeBadge from "@/diepxuan/app/dashboard/providers/ModelFreeBadge";',
          "",
          "function formatCtx(n) {",
          "  if (!Number.isFinite(n) || n <= 0) return \"\";",
          "  if (n >= 1048576) return `${(n / 1048576).toFixed(0)}M`;",
          "  if (n >= 1024) return `${Math.round(n / 1024)}K`;",
          "  return `${n}`;",
          "}",
          "",
          "export default function ModelRow(",
        ].join("\n"),
      },
      {
        find: "export default function ModelRow({ model, fullModel, alias, copied, onCopy, testStatus, isCustom, isFree, onDeleteAlias, onTest, isTesting, onDisable, caps, thinkingSuffix }) {",
        mode: "replace",
        insert: "export default function ModelRow({ model, fullModel, alias, copied, onCopy, testStatus, isCustom, isFree, onDeleteAlias, onTest, isTesting, onDisable, caps, contextLength, thinkingSuffix }) {",
      },
      {
        find: "            <CapacityBadges caps={caps} colorOverride=\"text-text-muted/70\" size={12} />\n          </span>\n",
        mode: "replace",
        insert: [
          "            <CapacityBadges caps={caps} colorOverride=\"text-text-muted/70\" size={12} />",
          "            {formatCtx(contextLength || caps?.contextWindow) ? <span className=\"truncate text-[9px] text-text-muted/70\">{formatCtx(contextLength || caps?.contextWindow)}</span> : null}",
          "          </span>",
          "",
        ].join("\n"),
      },
      {
        find: "        <div className=\"flex shrink-0 items-center gap-0.5 sm:gap-1\">\n          {onTest && (\n",
        mode: "replace",
        insert: "        <div className=\"flex shrink-0 items-center gap-0.5 sm:gap-1\">\n          <ModelFreeBadge free={isFree} />\n          {onTest && (\n",
      },
      {
        find: "  caps: PropTypes.object,\n  thinkingSuffix: PropTypes.string,\n",
        mode: "replace",
        insert: "  caps: PropTypes.object,\n  contextLength: PropTypes.number,\n  thinkingSuffix: PropTypes.string,\n",
      },
    ],
  },

  // ── BaseUrlSelect: default option = current browser origin ────────────
  {
    file: "src/app/(dashboard)/dashboard/cli-tools/components/BaseUrlSelect.js",
    edits: [
      {
        find: 'import { readPresets, deletePreset, subscribePresets, stripSlash } from "./cliEndpointPresets";\n',
        mode: "after",
        insert: 'import { getCurrentBrowserOrigin } from "@/diepxuan/app/dashboard/cli-tools/baseUrl";\n',
      },
      {
        find: "const buildOptions = ({ requiresExternalUrl, tunnelEnabled, tunnelPublicUrl, tailscaleEnabled, tailscaleUrl, cloudEnabled, cloudUrl, savedPresets, withV1 }) => {\n  const opts = [];\n  const wrap = (url) => normalizeUrl(url, withV1);\n  if (!requiresExternalUrl) {\n    const localUrl = wrap(`http://127.0.0.1:${UPDATER_CONFIG.appPort}`);\n    opts.push({ value: \"local\", label: localUrl, url: localUrl });\n  }\n",
        mode: "replace",
        insert: [
          "const buildOptions = ({ requiresExternalUrl, currentOrigin, tunnelEnabled, tunnelPublicUrl, tailscaleEnabled, tailscaleUrl, cloudEnabled, cloudUrl, savedPresets, withV1 }) => {",
          "  const opts = [];",
          "  const wrap = (url) => normalizeUrl(url, withV1);",
          "  if (!requiresExternalUrl) {",
          "    // diepxuan: default to the origin the dashboard is served from, not 127.0.0.1.",
          "    const currentUrl = wrap(currentOrigin);",
          "    if (currentUrl) opts.push({ value: \"current\", label: currentUrl, url: currentUrl });",
          "  }",
          "",
        ].join("\n"),
      },
      {
        find: "  const [savedPresets, setSavedPresets] = useState([]);\n  const [pickerOpen, setPickerOpen] = useState(false);\n  const [draftUrl, setDraftUrl] = useState(\"\");\n  const appliedCurrentUrlRef = useRef(\"\");\n\n  useEffect(() => {\n    const sync = () => setSavedPresets(readPresets());\n    sync();\n    return subscribePresets(sync);\n  }, []);\n",
        mode: "replace",
        insert: [
          "  const [savedPresets, setSavedPresets] = useState([]);",
          "  const [currentOrigin, setCurrentOrigin] = useState(\"\");",
          "  const [pickerOpen, setPickerOpen] = useState(false);",
          "  const [draftUrl, setDraftUrl] = useState(\"\");",
          "  const appliedCurrentUrlRef = useRef(\"\");",
          "",
          "  useEffect(() => {",
          "    const sync = () => setSavedPresets(readPresets());",
          "    sync();",
          "    setCurrentOrigin(getCurrentBrowserOrigin());",
          "    return subscribePresets(sync);",
          "  }, []);",
          "",
        ].join("\n"),
      },
      {
        find: "    () => buildOptions({ requiresExternalUrl, tunnelEnabled, tunnelPublicUrl, tailscaleEnabled, tailscaleUrl, cloudEnabled, cloudUrl, savedPresets, withV1 }),\n    [requiresExternalUrl, tunnelEnabled, tunnelPublicUrl, tailscaleEnabled, tailscaleUrl, cloudEnabled, cloudUrl, savedPresets, withV1]\n",
        mode: "replace",
        insert: "    () => buildOptions({ requiresExternalUrl, currentOrigin, tunnelEnabled, tunnelPublicUrl, tailscaleEnabled, tailscaleUrl, cloudEnabled, cloudUrl, savedPresets, withV1 }),\n    [requiresExternalUrl, currentOrigin, tunnelEnabled, tunnelPublicUrl, tailscaleEnabled, tailscaleUrl, cloudEnabled, cloudUrl, savedPresets, withV1]\n",
      },
    ],
  },

  // ── GrokBuildToolCard: base URL via fork helper ───────────────────────
  {
    file: "src/app/(dashboard)/dashboard/cli-tools/components/GrokBuildToolCard.js",
    edits: [
      {
        find: 'import { matchKnownEndpoint } from "./cliEndpointMatch";\n',
        mode: "after",
        insert: 'import { getCliToolBaseUrl } from "@/diepxuan/app/dashboard/cli-tools/baseUrl";\n',
      },
      {
        find: "  const getEffectiveBaseUrl = () => {\n    const url = customBaseUrl || (typeof window !== \"undefined\"\n      ? window.location.origin.replace(\"://localhost\", \"://127.0.0.1\")\n      : \"http://127.0.0.1:20128\");\n    return url.endsWith(\"/v1\") ? url : `${url}/v1`;\n  };\n",
        mode: "replace",
        insert: "  const getEffectiveBaseUrl = () => {\n    const url = customBaseUrl || getCliToolBaseUrl({ fallback: \"http://127.0.0.1:20128\" });\n    return url.endsWith(\"/v1\") ? url : `${url}/v1`;\n  };\n",
      },
    ],
  },

  // ── HermesToolCard: base URL via fork helper ──────────────────────────
  {
    file: "src/app/(dashboard)/dashboard/cli-tools/components/HermesToolCard.js",
    edits: [
      {
        find: 'import { CLI_TOOLS } from "@/shared/constants/cliTools";\n',
        mode: "after",
        insert: 'import { getCliToolBaseUrl } from "@/diepxuan/app/dashboard/cli-tools/baseUrl";\n',
      },
      {
        find: "  const normalizeLocalhost = (url) => url.replace(\"://localhost\", \"://127.0.0.1\");\n\n  const getLocalBaseUrl = () => {\n    if (typeof window !== \"undefined\") {\n      return normalizeLocalhost(window.location.origin);\n    }\n    return \"http://127.0.0.1:20128\";\n  };\n",
        mode: "replace",
        insert: "  const getLocalBaseUrl = () => {\n    return getCliToolBaseUrl({ baseUrl });\n  };\n",
      },
    ],
  },

  // ── CodexToolCard: [agents.subagent] description ──────────────────────
  {
    file: "src/app/(dashboard)/dashboard/cli-tools/components/CodexToolCard.js",
    edits: [
      {
        find: 'import { getCurrentCodexProviderSettings, deriveProfileNameFromModel } from "./codexConfig";\n',
        mode: "after",
        insert: 'import { CODEX_SUBAGENT_DESCRIPTION } from "@/diepxuan/app/dashboard/cli-tools/codex";\n',
      },
      {
        find: "      // Parse subagent settings\n      const subagentModelMatch = config.match(/^default_subagent_model\\s*=\\s*\"([^\"]+)\"/m);\n",
        mode: "replace",
        insert: [
          "      // Parse subagent settings",
          "      const subagentModelMatch = config.match(/\\[agents\\.subagent\\][^\\n]*\\n\\s*model\\s*=\\s*\"([^\"]+)\"/m)",
          "        || config.match(/^default_subagent_model\\s*=\\s*\"([^\"]+)\"/m);",
          "",
        ].join("\n"),
      },
      {
        find: "[agents]\ndefault_subagent_model = \"${effectiveSubagentModel}\"\n`;\n",
        mode: "replace",
        insert: [
          "[agents.subagent]",
          'description = "${CODEX_SUBAGENT_DESCRIPTION}"',
          'model = "${effectiveSubagentModel}"',
          "`;",
          "",
        ].join("\n"),
      },
    ],
  },

  // ── codex-settings route: write the [agents.subagent] table ──────────
  {
    file: "src/app/api/cli-tools/codex-settings/route.js",
    edits: [
      {
        find: 'import { parseTOML, stringifyTOML } from "confbox";\n',
        mode: "after",
        insert: 'import { extendCodexSubagentConfig } from "@/diepxuan/app/dashboard/cli-tools/codex";\n',
      },
      {
        find: "    // Subagent model is a scalar under [agents]; agents.<role> now means a custom role\n    deleteNestedSection(parsed, \"agents.subagent\");\n    setNestedSection(parsed, \"agents.default_subagent_model\", subagentModel || model);\n",
        mode: "replace",
        insert: [
          "    // Add subagent configuration (fork: [agents.subagent] with a description)",
          "    const effectiveSubagentModel = subagentModel || model;",
          "    deleteNestedSection(parsed, \"agents.default_subagent_model\");",
          "    setNestedSection(parsed, \"agents.subagent\", extendCodexSubagentConfig({",
          "      model: effectiveSubagentModel,",
          "    }));",
          "",
        ].join("\n"),
      },
    ],
  },

  // ── combos page: default combo pinned first, read-only name, ctx badge ─
  {
    file: "src/app/(dashboard)/dashboard/combos/page.js",
    edits: [
      {
        find: 'const VALID_NAME_REGEX = /^[a-zA-Z0-9_.\\-]+$/;\n',
        mode: "after",
        insert: '\nconst DEFAULT_COMBO_NAME = "default";\n',
      },
      {
        find: "      // Only LLM combos here - webSearch/webFetch combos belong to media-providers/web\n      if (combosRes.ok) setCombos((combosData.combos || []).filter(c => !c.kind || c.kind === \"llm\"));\n",
        mode: "replace",
        insert: [
          "      // Only LLM combos here - webSearch/webFetch combos belong to media-providers/web",
          "      if (combosRes.ok) {",
          "        const llmCombos = (combosData.combos || []).filter(c => !c.kind || c.kind === \"llm\");",
          "        setCombos([",
          "          ...llmCombos.filter(c => c.name === DEFAULT_COMBO_NAME),",
          "          ...llmCombos.filter(c => c.name !== DEFAULT_COMBO_NAME).sort((a, b) => (a.name || \"\").localeCompare(b.name || \"\")),",
          "        ]);",
          "      }",
          "",
        ].join("\n"),
      },
      {
        find: "                  onDelete={() => handleDelete(combo.id)}\n",
        mode: "replace",
        insert: "                  onDelete={combo.name === DEFAULT_COMBO_NAME ? undefined : () => handleDelete(combo.id)}\n",
      },
      {
        find: "function ComboCard({ combo, getCaps, comboByName = {}, activeProviders = [], copied, onCopy, onEdit, onDelete, strategy = {}, onSetStrategy, selected = false, onToggleSelect }) {\n  const [showJudgeSelect, setShowJudgeSelect] = useState(false);\n",
        mode: "replace",
        insert: "function ComboCard({ combo, getCaps, comboByName = {}, activeProviders = [], copied, onCopy, onEdit, onDelete, strategy = {}, onSetStrategy, selected = false, onToggleSelect }) {\n  const isDefault = combo.name === DEFAULT_COMBO_NAME;\n  const [showJudgeSelect, setShowJudgeSelect] = useState(false);\n",
      },
      {
        find: "            <code className=\"block truncate font-mono text-sm font-medium\">{combo.name}</code>\n",
        mode: "replace",
        insert: [
          "            <div className=\"flex min-w-0 items-center gap-2\">",
          "              <code className=\"block truncate font-mono text-sm font-medium\">{combo.name}</code>",
          "              {isDefault && <span className=\"shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary\">Default</span>}",
          "            </div>",
          "",
        ].join("\n"),
      },
      {
        find: "                combo.models.slice(0, 3).map((model, index) => (\n                  <code key={index} className=\"inline-flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5 font-mono text-xs text-text-muted dark:bg-white/5\">\n                    <span>{model}</span>\n                    <CapacityBadges caps={\n                      comboByName[model]\n                        ? aggregateComboCapabilities(comboByName[model], comboByName, getCaps)\n                        : getCaps?.(model)\n                    } />\n                  </code>\n                ))\n",
        mode: "replace",
        insert: [
          "                combo.models.slice(0, 3).map((model, index) => {",
          "                  const mc = (combo.modelContexts || []).find(m => m.id === model);",
          "                  const ctxStr = mc?.context_length",
          "                    ? mc.context_length >= 1048576 ? `${(mc.context_length / 1048576).toFixed(0)}M`",
          "                    : mc.context_length >= 1024 ? `${Math.round(mc.context_length / 1024)}K`",
          "                    : String(mc.context_length)",
          "                    : null;",
          "                  return (",
          "                    <code key={index} className=\"inline-flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5 font-mono text-xs text-text-muted dark:bg-white/5\">",
          "                      <span>{model}</span>",
          "                      <CapacityBadges caps={",
          "                        comboByName[model]",
          "                          ? aggregateComboCapabilities(comboByName[model], comboByName, getCaps)",
          "                          : getCaps?.(model)",
          "                      } />",
          "                      {ctxStr ? <span className=\"text-[9px] text-text-muted ml-0.5\">({ctxStr})</span> : null}",
          "                    </code>",
          "                  );",
          "                })",
          "",
        ].join("\n"),
      },
      {
        find: "            <button\n              onClick={onDelete}\n              className=\"flex flex-col items-center rounded px-2 py-1 text-red-500 transition-colors hover:bg-red-500/10\"\n              title=\"Delete\"\n            >\n              <span className=\"material-symbols-outlined text-[18px]\">delete</span>\n              <span className=\"text-[10px] leading-tight\">Delete</span>\n            </button>\n",
        mode: "replace",
        insert: [
          "            {!isDefault && (",
          "              <button",
          "                onClick={onDelete}",
          "                className=\"flex flex-col items-center rounded px-2 py-1 text-red-500 transition-colors hover:bg-red-500/10\"",
          "                title=\"Delete\"",
          "              >",
          "                <span className=\"material-symbols-outlined text-[18px]\">delete</span>",
          "                <span className=\"text-[10px] leading-tight\">Delete</span>",
          "              </button>",
          "            )}",
          "",
        ].join("\n"),
      },
      {
        find: "  const isEdit = !!combo;\n\n  return (\n",
        mode: "replace",
        insert: "  const isEdit = !!combo;\n  const isDefault = combo?.name === DEFAULT_COMBO_NAME;\n\n  return (\n",
      },
      {
        find: "              value={name}\n              onChange={handleNameChange}\n              placeholder=\"my-combo\"\n              error={nameError}\n            />\n",
        mode: "replace",
        insert: "              value={name}\n              onChange={isDefault ? undefined : handleNameChange}\n              placeholder=\"my-combo\"\n              error={nameError}\n              disabled={isDefault}\n            />\n",
      },
      {
        find: "                      <span className=\"truncate\">{model}</span>\n                      <CapacityBadges caps={getCaps?.(model)} />\n",
        mode: "replace",
        insert: "                      <span className=\"truncate\">{model}</span>\n                      <CapacityBadges caps={getCaps?.(model)} />\n                      {(() => {\n                        const mc = (combo.modelContexts || []).find(m => m.id === model);\n                        const ctx = mc?.context_length;\n                        return ctx ? <span className=\"text-[10px] text-text-muted\">({ctx >= 1048576 ? `${(ctx / 1048576).toFixed(0)}M` : ctx >= 1024 ? `${Math.round(ctx / 1024)}K` : ctx})</span> : null;\n                      })()}\n",
      },
    ],
  },

  // ── /api/v1/models: default combo + nvidia live catalog + context ─────
  {
    file: "src/app/api/v1/models/route.js",
    edits: [
      {
        find: 'import { getProviderConnections, getCombos, getCustomModels, getModelAliases } from "@/lib/localDb";\n',
        mode: "after",
        insert: [
          'import { ensureDefaultCombo } from "@/diepxuan/lib/defaultCombo.js";',
          'import { resolveProviderModelsWithContext } from "open-sse/diepxuan/contextLength/modelsApi.js";',
          'import { getContextLengthBatchCached, getStaticContextLength } from "open-sse/diepxuan/contextLength/index.js";',
          "",
        ].join("\n"),
      },
      {
        find: "  commandcode: async () => {\n    const result = await resolveCommandCodeModels();\n    if (!result?.models?.length) return null;\n    return { models: result.models.map(({ id, name }) => ({ id, name })) };\n  },\n};\n",
        mode: "replace",
        insert: [
          "  commandcode: async () => {",
          "    const result = await resolveCommandCodeModels();",
          "    if (!result?.models?.length) return null;",
          "    return { models: result.models.map(({ id, name }) => ({ id, name })) };",
          "  },",
          "  // diepxuan: NVIDIA NIM live catalog with context_length",
          "  nvidia: async (conn) => {",
          "    const result = await resolveProviderModelsWithContext(conn);",
          "    return result?.models?.length ? result : null;",
          "  },",
          "};",
          "",
        ].join("\n"),
      },
      {
        find: "  let combos = [];\n  try {\n    combos = await getCombos();\n  } catch (e) {\n    console.log(\"Could not fetch combos\");\n  }\n",
        mode: "replace",
        insert: [
          "  let combos = [];",
          "  try {",
          "    await ensureDefaultCombo();",
          "    combos = await getCombos();",
          "  } catch (e) {",
          "    console.log(\"Could not fetch combos\");",
          "  }",
          "",
        ].join("\n"),
      },
      {
        find: "  const dedupedModels = [];\n  const seenModelIds = new Set();\n  for (const model of models) {\n    if (!model?.id || seenModelIds.has(model.id)) continue;\n    seenModelIds.add(model.id);\n    dedupedModels.push(model);\n  }\n",
        mode: "replace",
        insert: [
          "  const dedupedModels = [];",
          "  const seenModelIds = new Set();",
          "  // diepxuan: enrich with context_length for LLM models",
          "  const contextLengths = getContextLengthBatchCached(models.map((m) => m?.id).filter(Boolean));",
          "  for (const model of models) {",
          "    if (!model?.id || seenModelIds.has(model.id)) continue;",
          "    seenModelIds.add(model.id);",
          "    if (model.object === \"model\") {",
          "      const cached = contextLengths.get(model.id);",
          "      const contextLength = cached?.contextLength || getStaticContextLength(model.id);",
          "      if (typeof contextLength === \"number\" && contextLength > 0) {",
          "        model.context_length = contextLength;",
          "      }",
          "    }",
          "    dedupedModels.push(model);",
          "  }",
          "",
        ].join("\n"),
      },
    ],
  },
];
