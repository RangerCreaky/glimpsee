import { MessageType } from "../lib/messages.js";
import { SUPPORTED_LANGUAGES } from "../lib/languages.js";
import { DEFAULT_PREFERENCES } from "../lib/storage.js";

const languageSelect = document.querySelector("#popupLanguage");
const modeButtons = Array.from(document.querySelectorAll(".mode-toggle button"));
const openOptionsButton = document.querySelector("#openOptions");

const clone = (value) => (typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value)));
const state = {
  preferences: clone(DEFAULT_PREFERENCES)
};

populateLanguageOptions();
loadPreferences();

languageSelect.addEventListener("change", () => {
  updatePreferences({ targetLanguage: languageSelect.value });
});

modeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const mode = button.dataset.mode;
    const preferLiteral = mode === "literal";
    updatePreferences({ preferLiteral });
  });
});

openOptionsButton.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === MessageType.PREFS_UPDATED) {
    state.preferences = mergeState(state.preferences, message.payload);
    applyPreferences();
  }
});

async function loadPreferences() {
  const response = await chrome.runtime.sendMessage({ type: MessageType.GET_PREFERENCES }).catch(() => null);
  if (response?.ok) {
    state.preferences = mergeState(state.preferences, response.preferences);
    applyPreferences();
  }
}

async function updatePreferences(partial) {
  const response = await chrome.runtime.sendMessage({
    type: MessageType.SAVE_PREFERENCES,
    payload: partial
  }).catch(() => null);
  if (response?.ok) {
    state.preferences = mergeState(state.preferences, partial);
    applyPreferences();
  }
}

function applyPreferences() {
  const prefs = state.preferences;
  const target = prefs.targetLanguage || "en";
  if (!SUPPORTED_LANGUAGES.some((lang) => lang.code === target)) {
    const option = document.createElement("option");
    option.value = target;
    option.textContent = target.toUpperCase();
    languageSelect.append(option);
  }
  languageSelect.value = target;
  const activeMode = prefs.preferLiteral ? "literal" : "localized";
  modeButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.mode === activeMode));
}

function populateLanguageOptions() {
  for (const { code, label } of SUPPORTED_LANGUAGES) {
    const option = document.createElement("option");
    option.value = code;
    option.textContent = label;
    languageSelect.append(option);
  }
}

function mergeState(prev, next) {
  const merged = { ...prev, ...next };
  merged.typography = { ...prev.typography, ...(next.typography || {}) };
  return merged;
}
