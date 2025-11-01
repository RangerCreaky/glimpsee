import { MessageType } from "../lib/messages.js";
import { DEFAULT_PREFERENCES } from "../lib/storage.js";
import { SUPPORTED_LANGUAGES } from "../lib/languages.js";

const form = document.querySelector("#preferences-form");
const statusEl = document.querySelector("[data-status]");
const languageSelect = document.querySelector("#targetLanguage");
const resetButton = document.querySelector("#resetButton");

const clone = (value) => (typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value)));

let currentPreferences = clone(DEFAULT_PREFERENCES);

populateLanguageOptions();
loadPreferences();

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const preferences = serializeForm();
  const response = await chrome.runtime.sendMessage({
    type: MessageType.SAVE_PREFERENCES,
    payload: preferences
  });

  if (response?.ok) {
    currentPreferences = preferences;
    showStatus("Preferences saved.");
  } else {
    showStatus(response?.error?.message || "Failed to save preferences.", true);
  }
});

resetButton.addEventListener("click", () => {
  currentPreferences = clone(DEFAULT_PREFERENCES);
  applyPreferences(currentPreferences);
  showStatus("Reverted to defaults.");
});

async function loadPreferences() {
  const response = await chrome.runtime.sendMessage({ type: MessageType.GET_PREFERENCES }).catch(() => null);
  if (response?.ok) {
    currentPreferences = { ...clone(DEFAULT_PREFERENCES), ...response.preferences };
  }
  applyPreferences(currentPreferences);
}

function populateLanguageOptions() {
  for (const { code, label } of SUPPORTED_LANGUAGES) {
    const option = document.createElement("option");
    option.value = code;
    option.textContent = label;
    languageSelect.append(option);
  }
}

function applyPreferences(prefs) {
  const target = prefs.targetLanguage || "en";
  if (!SUPPORTED_LANGUAGES.some((lang) => lang.code === target)) {
    const option = document.createElement("option");
    option.value = target;
    option.textContent = target.toUpperCase();
    option.selected = true;
    languageSelect.append(option);
  }
  languageSelect.value = target;
  document.querySelector("#defaultStyle").value = prefs.preferLiteral ? "literal" : "localized";
  document.querySelector("#autoProofread").checked = Boolean(prefs.autoProofread);
  document.querySelector("#autoSummarize").checked = Boolean(prefs.autoSummarize);
  document.querySelector("#hybridMode").checked = Boolean(prefs.hybridMode);

  const typography = prefs.typography || DEFAULT_PREFERENCES.typography;
  document.querySelector("#fontFamily").value = typography.fontFamily;
  document.querySelector("#minFontSize").value = typography.minFontSize;
  document.querySelector("#maxFontSize").value = typography.maxFontSize;
  document.querySelector("#lineHeight").value = typography.lineHeight;
}

function serializeForm() {
  const formData = new FormData(form);
  const typography = {
    fontFamily: (formData.get("fontFamily") || DEFAULT_PREFERENCES.typography.fontFamily)
      .toString()
      .trim(),
    minFontSize: clampNumber(Number(formData.get("minFontSize")), 8, 48, DEFAULT_PREFERENCES.typography.minFontSize),
    maxFontSize: clampNumber(Number(formData.get("maxFontSize")), 12, 96, DEFAULT_PREFERENCES.typography.maxFontSize),
    lineHeight: clampNumber(Number(formData.get("lineHeight")), 1, 2, DEFAULT_PREFERENCES.typography.lineHeight)
  };

  if (typography.minFontSize > typography.maxFontSize) {
    typography.maxFontSize = typography.minFontSize + 8;
  }

  return {
    targetLanguage: formData.get("targetLanguage") || DEFAULT_PREFERENCES.targetLanguage,
    preferLiteral: formData.get("defaultStyle") === "literal",
    autoProofread: Boolean(form.querySelector("#autoProofread").checked),
    autoSummarize: Boolean(form.querySelector("#autoSummarize").checked),
    hybridMode: Boolean(form.querySelector("#hybridMode").checked),
    typography
  };
}

function clampNumber(value, min, max, fallback) {
  if (Number.isFinite(value)) {
    return Math.min(max, Math.max(min, value));
  }
  return fallback;
}

function showStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.style.color = isError ? "#c92a2a" : "rgba(26, 18, 49, 0.7)";
  if (message) {
    setTimeout(() => {
      statusEl.textContent = "";
    }, 2500);
  }
}
