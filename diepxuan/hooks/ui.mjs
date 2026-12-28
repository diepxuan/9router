// DiepXuan fork — overlay hooks: dashboard UI + app API routes.
//
// These are the only base files the fork changes for product behaviour (as
// opposed to the engine hooks in registry/core/translator). Every anchor is
// fail-loud: a missed anchor aborts the build.

export default [
  {
    "file": "src/shared/components/Header.js",
    "edits": [
      {
        "find": "import DonateModal from \"@/shared/components/DonateModal\";\n",
        "mode": "replace",
        "insert": ""
      },
      {
        "find": "  const [donateOpen, setDonateOpen] = useState(false);\n",
        "mode": "replace",
        "insert": ""
      },
      {
        "find": "        <button\n          type=\"button\"\n          onClick={() => setDonateOpen(true)}\n          className=\"hidden sm:flex h-9 items-center gap-1.5 px-3.5 rounded-full lg-inset text-sm font-medium text-text-muted transition-colors hover:text-text-main\"\n          aria-label=\"Donate\"\n        >\n          <span aria-hidden=\"true\" className=\"material-symbols-outlined text-brand-500\" style={{ fontSize: \"18px\" }}>volunteer_activism</span>\n          <span className=\"hidden sm:inline\">Donate</span>\n        </button>\n",
        "mode": "replace",
        "insert": ""
      },
      {
        "find": "      <DonateModal isOpen={donateOpen} onClose={() => setDonateOpen(false)} />\n",
        "mode": "replace",
        "insert": ""
      }
    ]
  },
  {
    "file": "src/app/(dashboard)/dashboard/cli-tools/components/BaseUrlSelect.js",
    "edits": [
      {
        "find": "import { readPresets, deletePreset, subscribePresets, stripSlash } from \"./cliEndpointPresets\";\n",
        "mode": "after",
        "insert": "import { getCurrentBrowserOrigin } from \"@/diepxuan/app/dashboard/cli-tools/baseUrl\";\n"
      },
      {
        "find": "const buildOptions = ({ requiresExternalUrl, tunnelEnabled, tunnelPublicUrl, tailscaleEnabled, tailscaleUrl, cloudEnabled, cloudUrl, savedPresets, withV1 }) => {\n  const opts = [];\n  const wrap = (url) => normalizeUrl(url, withV1);\n  if (!requiresExternalUrl) {\n    const localUrl = wrap(`http://127.0.0.1:${UPDATER_CONFIG.appPort}`);\n    opts.push({ value: \"local\", label: localUrl, url: localUrl });\n  }\n",
        "mode": "replace",
        "insert": "const buildOptions = ({ requiresExternalUrl, currentOrigin, tunnelEnabled, tunnelPublicUrl, tailscaleEnabled, tailscaleUrl, cloudEnabled, cloudUrl, savedPresets, withV1 }) => {\n  const opts = [];\n  const wrap = (url) => normalizeUrl(url, withV1);\n  if (!requiresExternalUrl) {\n    // diepxuan: default to the origin the dashboard is served from, not 127.0.0.1.\n    const currentUrl = wrap(currentOrigin);\n    if (currentUrl) opts.push({ value: \"current\", label: currentUrl, url: currentUrl });\n  }\n"
      },
      {
        "find": "  const [savedPresets, setSavedPresets] = useState([]);\n  const [pickerOpen, setPickerOpen] = useState(false);\n  const [draftUrl, setDraftUrl] = useState(\"\");\n  const appliedCurrentUrlRef = useRef(\"\");\n\n  useEffect(() => {\n    const sync = () => setSavedPresets(readPresets());\n    sync();\n    return subscribePresets(sync);\n  }, []);\n",
        "mode": "replace",
        "insert": "  const [savedPresets, setSavedPresets] = useState([]);\n  const [currentOrigin, setCurrentOrigin] = useState(\"\");\n  const [pickerOpen, setPickerOpen] = useState(false);\n  const [draftUrl, setDraftUrl] = useState(\"\");\n  const appliedCurrentUrlRef = useRef(\"\");\n\n  useEffect(() => {\n    const sync = () => setSavedPresets(readPresets());\n    sync();\n    setCurrentOrigin(getCurrentBrowserOrigin());\n    return subscribePresets(sync);\n  }, []);\n"
      },
      {
        "find": "    () => buildOptions({ requiresExternalUrl, tunnelEnabled, tunnelPublicUrl, tailscaleEnabled, tailscaleUrl, cloudEnabled, cloudUrl, savedPresets, withV1 }),\n    [requiresExternalUrl, tunnelEnabled, tunnelPublicUrl, tailscaleEnabled, tailscaleUrl, cloudEnabled, cloudUrl, savedPresets, withV1]\n",
        "mode": "replace",
        "insert": "    () => buildOptions({ requiresExternalUrl, currentOrigin, tunnelEnabled, tunnelPublicUrl, tailscaleEnabled, tailscaleUrl, cloudEnabled, cloudUrl, savedPresets, withV1 }),\n    [requiresExternalUrl, currentOrigin, tunnelEnabled, tunnelPublicUrl, tailscaleEnabled, tailscaleUrl, cloudEnabled, cloudUrl, savedPresets, withV1]\n"
      }
    ]
  },
  {
    "file": "src/app/(dashboard)/dashboard/cli-tools/components/GrokBuildToolCard.js",
    "edits": [
      {
        "find": "import { matchKnownEndpoint } from \"./cliEndpointMatch\";\n",
        "mode": "after",
        "insert": "import { getCliToolBaseUrl } from \"@/diepxuan/app/dashboard/cli-tools/baseUrl\";\n"
      },
      {
        "find": "  const getEffectiveBaseUrl = () => {\n    const url = customBaseUrl || (typeof window !== \"undefined\"\n      ? window.location.origin.replace(\"://localhost\", \"://127.0.0.1\")\n      : \"http://127.0.0.1:20128\");\n    return url.endsWith(\"/v1\") ? url : `${url}/v1`;\n  };\n",
        "mode": "replace",
        "insert": "  const getEffectiveBaseUrl = () => {\n    const url = customBaseUrl || getCliToolBaseUrl({ fallback: \"http://127.0.0.1:20128\" });\n    return url.endsWith(\"/v1\") ? url : `${url}/v1`;\n  };\n"
      }
    ]
  },
  {
    "file": "src/app/(dashboard)/dashboard/cli-tools/components/HermesToolCard.js",
    "edits": [
      {
        "find": "import { CLI_TOOLS } from \"@/shared/constants/cliTools\";\n",
        "mode": "after",
        "insert": "import { getCliToolBaseUrl } from \"@/diepxuan/app/dashboard/cli-tools/baseUrl\";\n"
      },
      {
        "find": "  const normalizeLocalhost = (url) => url.replace(\"://localhost\", \"://127.0.0.1\");\n\n  const getLocalBaseUrl = () => {\n    if (typeof window !== \"undefined\") {\n      return normalizeLocalhost(window.location.origin);\n    }\n    return \"http://127.0.0.1:20128\";\n  };\n",
        "mode": "replace",
        "insert": "  const getLocalBaseUrl = () => {\n    return getCliToolBaseUrl({ baseUrl });\n  };\n"
      }
    ]
  },
  {
    "file": "src/app/(dashboard)/dashboard/combos/page.js",
    "edits": [
      {
        "find": "const VALID_NAME_REGEX = /^[a-zA-Z0-9_.\\-]+$/;\n",
        "mode": "after",
        "insert": "\nconst DEFAULT_COMBO_NAME = \"default\";\n"
      },
      {
        "find": "      // Only LLM combos here - webSearch/webFetch combos belong to media-providers/web\n      if (combosRes.ok) setCombos((combosData.combos || []).filter(c => !c.kind || c.kind === \"llm\"));\n",
        "mode": "replace",
        "insert": "      // Only LLM combos here - webSearch/webFetch combos belong to media-providers/web\n      if (combosRes.ok) {\n        const llmCombos = (combosData.combos || []).filter(c => !c.kind || c.kind === \"llm\");\n        setCombos([\n          ...llmCombos.filter(c => c.name === DEFAULT_COMBO_NAME),\n          ...llmCombos.filter(c => c.name !== DEFAULT_COMBO_NAME).sort((a, b) => (a.name || \"\").localeCompare(b.name || \"\")),\n        ]);\n      }\n"
      },
      {
        "find": "                  onDelete={() => handleDelete(combo.id)}\n",
        "mode": "replace",
        "insert": "                  onDelete={combo.name === DEFAULT_COMBO_NAME ? undefined : () => handleDelete(combo.id)}\n"
      },
      {
        "find": "function ComboCard({ combo, getCaps, comboByName = {}, activeProviders = [], copied, onCopy, onEdit, onDelete, strategy = {}, onSetStrategy, selected = false, onToggleSelect }) {\n  const [showJudgeSelect, setShowJudgeSelect] = useState(false);\n",
        "mode": "replace",
        "insert": "function ComboCard({ combo, getCaps, comboByName = {}, activeProviders = [], copied, onCopy, onEdit, onDelete, strategy = {}, onSetStrategy, selected = false, onToggleSelect }) {\n  const isDefault = combo.name === DEFAULT_COMBO_NAME;\n  const [showJudgeSelect, setShowJudgeSelect] = useState(false);\n"
      },
      {
        "find": "            <code className=\"block truncate font-mono text-sm font-medium\">{combo.name}</code>\n",
        "mode": "replace",
        "insert": "            <div className=\"flex min-w-0 items-center gap-2\">\n              <code className=\"block truncate font-mono text-sm font-medium\">{combo.name}</code>\n              {isDefault && <span className=\"shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary\">Default</span>}\n            </div>\n"
      },
      {
        "find": "            <button\n              onClick={onDelete}\n              className=\"flex flex-col items-center rounded px-2 py-1 text-red-500 transition-colors hover:bg-red-500/10\"\n              title=\"Delete\"\n            >\n              <span className=\"material-symbols-outlined text-[18px]\">delete</span>\n              <span className=\"text-[10px] leading-tight\">Delete</span>\n            </button>\n",
        "mode": "replace",
        "insert": "            {!isDefault && (\n              <button\n                onClick={onDelete}\n                className=\"flex flex-col items-center rounded px-2 py-1 text-red-500 transition-colors hover:bg-red-500/10\"\n                title=\"Delete\"\n              >\n                <span className=\"material-symbols-outlined text-[18px]\">delete</span>\n                <span className=\"text-[10px] leading-tight\">Delete</span>\n              </button>\n            )}\n"
      },
      {
        "find": "  const isEdit = !!combo;\n\n  return (\n",
        "mode": "replace",
        "insert": "  const isEdit = !!combo;\n  const isDefault = combo?.name === DEFAULT_COMBO_NAME;\n\n  return (\n"
      },
      {
        "find": "              value={name}\n              onChange={handleNameChange}\n              placeholder=\"my-combo\"\n              error={nameError}\n            />\n",
        "mode": "replace",
        "insert": "              value={name}\n              onChange={isDefault ? undefined : handleNameChange}\n              placeholder=\"my-combo\"\n              error={nameError}\n              disabled={isDefault}\n            />\n"
      }
    ]
  },
  {
    "file": "src/app/api/v1/models/route.js",
    "edits": [
      {
        "find": "import { getProviderConnections, getCombos, getCustomModels, getModelAliases } from \"@/lib/localDb\";\n",
        "mode": "after",
        "insert": "import { ensureDefaultCombo } from \"@/diepxuan/lib/defaultCombo.js\";\n"
      },
      {
        "find": "  let combos = [];\n  try {\n    combos = await getCombos();\n  } catch (e) {\n    console.log(\"Could not fetch combos\");\n  }\n",
        "mode": "replace",
        "insert": "  let combos = [];\n  try {\n    await ensureDefaultCombo();\n    combos = await getCombos();\n  } catch (e) {\n    console.log(\"Could not fetch combos\");\n  }\n"
      }
    ]
  }
];
