// file: elevenlabs-howler.js
/* global Howl, JSZip, createFFmpegCore */

(() => {
  const $ = (id) => document.getElementById(id);

  const els = {
    authSection: $("authSection"),
    authLoggedOut: $("authLoggedOut"),
    authLoggedIn: $("authLoggedIn"),
    protectedContent: $("protectedContent"),
    email: $("email"),
    password: $("password"),
    btnSignIn: $("btnSignIn"),
    btnSignOut: $("btnSignOut"),
    btnTogglePassword: $("btnTogglePassword"),
    authMsg: $("authMsg"),
    userEmail: $("userEmail"),
    btnGitPull: $("btnGitPull"),
    btnGitPullLabel: $("btnGitPullLabel"),
    btnToggleLog: $("btnToggleLog"),
    btnToggleLogLabel: $("btnToggleLogLabel"),
    btnCopyLog: $("btnCopyLog"),
    btnCopyLogLabel: $("btnCopyLogLabel"),
    btnClearLog: $("btnClearLog"),
    logPanel: $("logPanel"),
    log: $("log"),
    voiceId: $("voiceId"),
    text: $("text"),
    modelId: $("modelId"),
    modelListStatus: $("modelListStatus"),
    outputFormat: $("outputFormat"),
    mergeGapMs: $("mergeGapMs"),
    btnVoiceInfo: $("btnVoiceInfo"),
    voiceInfoName: $("voiceInfoName"),
    voiceInfoLanguage: $("voiceInfoLanguage"),
    voiceInfoId: $("voiceInfoId"),
    voiceInfoLink: $("voiceInfoLink"),
    voiceInfoModal: $("voiceInfoModal"),
    btnPlay: $("btnPlay"),
    btnStop: $("btnStop"),
    btnClearText: $("clearTextBtn"), // <-- added
    btnAppendHashPerLine: $("btnAppendHashPerLine"),
    btnDownload: $("btnDownload"),
    btnProduceMergedJwt: $("btnProduceMergedJwt"),
    produceAudioLabel: $("produceAudioLabel"),
    produceAudioStatus: $("produceAudioStatus"),
    btnPlayMerged: $("btnPlayMerged"),
    playAudioLabel: $("playAudioLabel"),
    btnDownloadMergedFile: $("btnDownloadMergedFile"),
    btnDownloadSplitFiles: $("btnDownloadSplitFiles"),
    btnDownloadSplitZip: $("btnDownloadSplitZip"),
    customDownloadFilename: $("customDownloadFilename"),
    chkUseCustomDownloadFilename: $("chkUseCustomDownloadFilename"),
    chkIndexFilenames: $("chkIndexFilenames"),
    downloadStartNumber: $("downloadStartNumber"),
    btnRefreshCredits: $("btnRefreshCredits"),
    creditSummary: $("creditSummary"),
    creditUsed: $("creditUsed"),
    creditRemaining: $("creditRemaining"),
    creditLimit: $("creditLimit"),
    creditTier: $("creditTier"),
    creditMeta: $("creditMeta"),
  };

  let currentHowl = null;
  let currentObjectUrl = null;
  let currentAbort = null;
  let lastAudioBlob = null;
  let lastAudioFilename = null;
  let mergedAudio = null;
  let mergedAudioVersion = "";
  let sb = null;
  let sbConfig = null;
  let savedVoiceIdPref = "";
  let preferredModelId = "";
  const voiceInfoById = new Map();
  const FIXED_OUTPUT_FORMAT = "mp3_44100_128";
  const BRAILLE_AUDIO_BASE_URL = "https://www.tastenbraille.com/braillestudio";
  const MIXED_MERGE_OUTPUT_DIR = "/sounds/nl/out/";
  const MIXED_MERGE_OUTPUT_FILENAME = "merged.mp3";
  const MIXED_MERGE_PARTS_PATH = "sounds/nl/instruction/_parts";
  const SPEECH_BASE_PATH = "/sounds/nl/speech/";
  const GENERAL_BASE_PATH = "/sounds/general/";
  const DOWNLOAD_MERGED_API_URL = "https://www.tastenbraille.com/api/download_merged.php";
  const LOCAL_ELEVENLABS_API_URL = "./elevenlabs_tts.php";
  const LOCAL_AUDIO_PROXY_URL = "./audio_proxy.php";
  const LOCAL_FFMPEG_WASM_URL = "./ffmpeg/ffmpeg-core.wasm";
  const requiresAuth = !!(els.authSection || els.protectedContent);
  let publicMergedObjectUrl = null;
  let productionSoundContext = null;
  let localFfmpegPromise = null;
  const STORAGE = Object.freeze({
    voiceId: "elevenlabs.voiceId",
    voiceName: "elevenlabs.voiceName",
    preferredModelId: "elevenlabs.preferredModelId",
    mergeGapMs: "mixedmerge.gapMs",
  });

  function msg(el, text, ok = true) {
    if (!el) return;
    el.textContent = text || "";
    el.classList.toggle("error", !ok && !!text);
    el.classList.toggle("success", ok && !!text);
  }

  function storageGet(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function storageSet(key, value) {
    try { localStorage.setItem(key, value); } catch {}
  }
  function storageDel(key) {
    try { localStorage.removeItem(key); } catch {}
  }

  async function initSupabaseClient() {
    const CONFIG_URL_LOCAL = "../supabase-config.js";
    const LOCAL_SUPABASE_CONFIG = Object.freeze({
      url: "https://zrcdyzcfsdlmqqwdhctk.supabase.co",
      anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpyY2R5emNmc2RsbXFxd2RoY3RrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjgxOTgyNzUsImV4cCI6MjA4Mzc3NDI3NX0.voT1eh_FbBkrv7ZMN7B8VRRbrab7tyx3eV6JuXy4ySs"
    });
    const CONFIG_URLS_REMOTE = [
      "https://www.tastenbraille.com/braillestudio/api/supabase-config",
    ];
    let cfg = LOCAL_SUPABASE_CONFIG;
    try {
      const mod = await import(CONFIG_URL_LOCAL);
      cfg = mod?.supabaseConfig || mod?.default || LOCAL_SUPABASE_CONFIG;
    } catch {
      cfg = LOCAL_SUPABASE_CONFIG;
    }
    if (!cfg?.url || !cfg?.anonKey) {
      let lastError = null;
      for (const url of CONFIG_URLS_REMOTE) {
        try {
          const res = await fetch(url);
          if (!res.ok) {
            const body = await res.text().catch(() => "");
            throw new Error(`Supabase-configuratie laden vanaf ${url} mislukt (${res.status}). ${body}`.trim());
          }
          const json = await res.json();
          if (json?.url && json?.anonKey) {
            cfg = json;
            break;
          }
          throw new Error(`URL of openbare sleutel ontbreekt in de Supabase-configuratie van ${url}.`);
        } catch (e) {
          lastError = e;
        }
      }
      if (!cfg?.url || !cfg?.anonKey) {
        throw lastError || new Error("URL of openbare sleutel ontbreekt in de Supabase-configuratie.");
      }
    }
    sbConfig = cfg;
    const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm");
    return createClient(cfg.url, cfg.anonKey);
  }

  function setAuthUiVisible(loggedIn, session = null) {
    if (els.authLoggedOut) els.authLoggedOut.hidden = !!loggedIn;
    if (els.authLoggedIn) els.authLoggedIn.hidden = !loggedIn;
    if (els.protectedContent) els.protectedContent.hidden = !loggedIn;
    if (els.userEmail) els.userEmail.textContent = session?.user?.email || "";
  }

  function setSignedOutState() {
    setAuthUiVisible(false);
    if (hasCreditsUi()) {
      setCreditsFields();
      setCreditsSummary("Aanmelden vereist", "Meld u eerst aan om ElevenLabs-credits en audiofuncties te gebruiken.");
    }
    if (els.voiceId) {
      els.voiceId.innerHTML = "<option value=\"\">Meld u eerst aan</option>";
    }
  }

  async function refreshAuthUI(passedSession = null) {
    if (!sb) sb = await initSupabaseClient();
    let session = passedSession;
    if (!session) {
      const { data, error } = await sb.auth.getSession();
      if (error) throw error;
      session = data?.session ?? null;
    }

    const loggedIn = !!session?.user;
    setAuthUiVisible(loggedIn, session);

    if (!loggedIn) {
      setSignedOutState();
      return null;
    }

    msg(els.authMsg, "");
    await loadVoicesFromSupabase();
    await loadElevenLabsCredits();
    return session;
  }

  async function signIn() {
    try {
      if (!sb) sb = await initSupabaseClient();
      msg(els.authMsg, "");
      const email = (els.email?.value || "").trim();
      const password = els.password?.value || "";
      if (!email || !password) {
        throw new Error("Vul e-mail en wachtwoord in.");
      }
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      msg(els.authMsg, "Ingelogd.");
      await refreshAuthUI(data?.session ?? null);
      log(`Ingelogd als ${data?.session?.user?.email || email}.`);
    } catch (e) {
      msg(els.authMsg, e?.message || String(e), false);
      log(`Inloggen mislukt: ${e?.message || e}`);
    }
  }

  async function signOut() {
    try {
      if (!sb) sb = await initSupabaseClient();
      msg(els.authMsg, "");
      await sb.auth.signOut();
      setSignedOutState();
      log("Uitgelogd.");
    } catch (e) {
      msg(els.authMsg, e?.message || String(e), false);
      log(`Uitloggen mislukt: ${e?.message || e}`);
    }
  }

  function wirePasswordToggle() {
    const input = els.password;
    const btn = els.btnTogglePassword;
    if (!input || !btn) return;
    const eye = btn.querySelector(".icon-eye");
    const eyeOff = btn.querySelector(".icon-eye-off");
    const setVisible = (visible) => {
      input.type = visible ? "text" : "password";
      btn.setAttribute("aria-pressed", visible ? "true" : "false");
      btn.setAttribute("aria-label", visible ? "Verberg wachtwoord" : "Toon wachtwoord");
      if (eye) eye.classList.toggle("hidden", visible);
      if (eyeOff) eyeOff.classList.toggle("hidden", !visible);
    };
    setVisible(false);
    btn.addEventListener("click", () => setVisible(input.type === "password"));
  }

  function getSupabaseFunctionUrl(functionName) {
    const baseUrl = (sbConfig?.url || "").trim();
    if (!baseUrl) throw new Error("De URL in de Supabase-configuratie ontbreekt.");
    return `${baseUrl}/functions/v1/${functionName}`;
  }

  async function getFreshSupabaseAccessToken(forceRefresh = false) {
    if (!sb) sb = await initSupabaseClient();
    const { data: sessionData, error: sessionError } = await sb.auth.getSession();
    if (sessionError) throw sessionError;

    let session = sessionData?.session ?? null;
    const expiresAt = Number(session?.expires_at || 0);
    const now = Math.floor(Date.now() / 1000);
    const shouldRefresh = forceRefresh || !session || (expiresAt > 0 && expiresAt - now < 30);

    if (shouldRefresh) {
      const { data: refreshed, error: refreshError } = await sb.auth.refreshSession();
      if (refreshError) throw refreshError;
      session = refreshed?.session ?? session;
    }

    const token = (session?.access_token || "").trim();
    if (!token) throw new Error("Er is geen actieve Supabase-sessie. Meld u eerst aan.");
    return token;
  }

  async function fetchWithJwtRetry(functionName, init) {
    let jwt = await getFreshSupabaseAccessToken(false);
    let res = await fetch(getSupabaseFunctionUrl(functionName), {
      ...init,
      headers: {
        ...(init?.headers || {}),
        Authorization: `Bearer ${jwt}`,
      },
    });

    if (res.status === 401) {
      jwt = await getFreshSupabaseAccessToken(true);
      res = await fetch(getSupabaseFunctionUrl(functionName), {
        ...init,
        headers: {
          ...(init?.headers || {}),
          Authorization: `Bearer ${jwt}`,
        },
      });
    }

    return res;
  }

  function setVoiceOptions(rows) {
    if (!els.voiceId) return;
    voiceInfoById.clear();
    els.voiceId.innerHTML = "";
    if (!rows.length) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "Geen stemmen gevonden";
      els.voiceId.appendChild(option);
      refreshVoiceInfoButton();
      return;
    }
    for (const row of rows) {
      const option = document.createElement("option");
      option.value = (row.voice_id || "").trim();
      const labelName = (row.name || row.voice_id || "").trim();
      const labelLanguage = (row.language || "").trim();
      option.textContent = `${labelName}${labelLanguage ? ` - ${labelLanguage}` : ""}`;
      if (!option.value || !option.textContent) continue;
      const voiceLink = (row.voice_link || "").trim();
      voiceInfoById.set(option.value, {
        name: labelName,
        language: labelLanguage,
        languageCode: row.language_code || "",
        voiceId: option.value,
        link: voiceLink,
      });
      els.voiceId.appendChild(option);
    }
    refreshVoiceInfoButton();
  }

  function applySavedVoiceSelection(defaultVoiceId = "") {
    if (!els.voiceId) return;
    const options = Array.from(els.voiceId.options);
    if (!options.length) return;
    const saved = options.find((option) => option.value === savedVoiceIdPref);
    const configuredDefault = options.find((option) => option.value === defaultVoiceId);
    els.voiceId.value = (saved || configuredDefault || options[0]).value;
    refreshVoiceInfoButton();
  }

  function refreshVoiceInfoButton() {
    if (!els.btnVoiceInfo) return;
    const voiceId = (els.voiceId?.value || "").trim();
    const info = voiceInfoById.get(voiceId) || null;
    els.btnVoiceInfo.disabled = !info;
    els.btnVoiceInfo.title = info ? `Informatie tonen over ${info.name}` : "Geen stem geselecteerd";
  }

  function onVoiceInfoClick() {
    const voiceId = (els.voiceId?.value || "").trim();
    const info = voiceInfoById.get(voiceId);
    if (!info) return;
    if (els.voiceInfoName) els.voiceInfoName.textContent = info.name || "-";
    if (els.voiceInfoLanguage) {
      els.voiceInfoLanguage.textContent = info.languageCode ? `${info.language} (${info.languageCode})` : info.language || "-";
    }
    if (els.voiceInfoId) els.voiceInfoId.textContent = info.voiceId || "-";
    if (els.voiceInfoLink) {
      els.voiceInfoLink.hidden = !info.link;
      els.voiceInfoLink.href = info.link || "#";
    }
    if (els.voiceInfoModal?.showModal) {
      els.voiceInfoModal.showModal();
    }
  }

  async function loadVoicesFromSupabase() {
    if (!els.voiceId) return;
    els.voiceId.innerHTML = "<option value=\"\">Stemmen laden...</option>";
    try {
      if (!sb) sb = await initSupabaseClient();
      const { data, error } = await sb
        .from("voices")
        .select("name, language, voice_id, voice_link")
        .order("name", { ascending: true });
      if (error) throw error;
      const rows = (data || []).filter((r) => (r?.voice_id || "").trim());
      setVoiceOptions(rows);
      applySavedVoiceSelection();
      persistVoiceId();
      log(`${rows.length} stemmen geladen uit Supabase.`);
    } catch (e) {
      els.voiceId.innerHTML = "<option value=\"\">Stemmen konden niet worden geladen</option>";
      refreshVoiceInfoButton();
      const msgParts = [
        e?.message || String(e || "Onbekende fout"),
        e?.code ? `code=${e.code}` : "",
        e?.hint ? `aanwijzing=${e.hint}` : "",
        e?.details ? `details=${e.details}` : "",
      ].filter(Boolean);
      log(`FOUT bij het laden van stemmen: ${msgParts.join(" | ")}`);
    }
  }

  async function loadVoicesFromLocalConfig() {
    if (!els.voiceId) return;
    els.voiceId.innerHTML = "<option value=\"\">Stemmen laden...</option>";
    try {
      const res = await fetch(`${LOCAL_ELEVENLABS_API_URL}?action=voices`, {
        headers: { "Accept": "application/json" },
        cache: "no-store",
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.error || `Lokale stemconfiguratie mislukt (${res.status}).`);
      }
      const rows = (body?.voices || []).filter((r) => (r?.voice_id || "").trim());
      setVoiceOptions(rows);
      applySavedVoiceSelection(body?.default_voice_id);
      persistVoiceId();
      log(`${rows.length} stemmen geladen uit de lokale configuratie.`);
    } catch (e) {
      els.voiceId.innerHTML = "<option value=\"\">Stemmen konden niet worden geladen</option>";
      refreshVoiceInfoButton();
      log(`FOUT bij het laden van lokale stemmen: ${e?.message || e}`);
    }
  }

  async function loadModelOptions() {
    const select = els.modelId;
    if (!select) return;
    try {
      const res = await fetch(`${LOCAL_ELEVENLABS_API_URL}?action=models`, {
        headers: { "Accept": "application/json" },
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { models } = await res.json();
      if (!models.length) throw new Error("Geen tekst-naar-spraakmodellen ontvangen.");

      const available = new Map(models.map(({ id, name }) => [id, name]));
      const options = [];
      for (const option of select.options) {
        if (available.delete(option.value)) options.push(option);
      }
      for (const [id, name] of available) {
        options.push(new Option(name, id));
      }
      select.replaceChildren(...options);
      applyModelPreference();
    } catch (e) {
      if (els.modelListStatus) {
        els.modelListStatus.textContent = "De actuele lijst is niet beschikbaar. Je ziet de standaardlijst.";
      }
      log(`ElevenLabs-modellen ophalen mislukt: ${e?.message || e}`);
    }
  }

  function applyModelPreference() {
    if (!els.modelId) return;
    const options = Array.from(els.modelId.options);
    els.modelId.value = options.find((option) => option.value === preferredModelId)?.value || options[0].value;
  }

  function getSelectedModelId() {
    return els.modelId?.value || els.text?.dataset.defaultModelId || "eleven_v3";
  }

  function persistVoiceId(valueRaw) {
    if (!els.voiceId) return;
    const value = (valueRaw ?? els.voiceId.value ?? "").trim();
    const selectedName = (els.voiceId?.selectedOptions?.[0]?.textContent || "").trim();

    if (!value) {
      storageDel(STORAGE.voiceId);
      storageDel(STORAGE.voiceName);
      return;
    }
    storageSet(STORAGE.voiceId, value);
    if (selectedName) storageSet(STORAGE.voiceName, selectedName);
    else storageDel(STORAGE.voiceName);
  }

  function persistMergeGapMs(valueRaw) {
    if (!els.mergeGapMs) return;
    const raw = (valueRaw ?? els.mergeGapMs.value ?? "").trim();
    const n = Number.parseInt(raw, 10);
    const gap = Number.isFinite(n) ? Math.min(5000, Math.max(0, n)) : 500;
    els.mergeGapMs.value = String(gap);
    storageSet(STORAGE.mergeGapMs, String(gap));
  }

  function loadPrefs() {
    savedVoiceIdPref = (storageGet(STORAGE.voiceId) || "").trim();
    preferredModelId = storageGet(STORAGE.preferredModelId) || "";
    applyModelPreference();

    const savedMergeGapMs = storageGet(STORAGE.mergeGapMs);
    if (els.mergeGapMs) {
      els.mergeGapMs.value = (savedMergeGapMs || "500").trim() || "500";
      persistMergeGapMs(els.mergeGapMs.value);
    }
  }

  function setStatus() {
  }

  function hasCreditsUi() {
    return !!(els.creditSummary || els.creditUsed || els.creditRemaining || els.creditLimit || els.creditTier || els.creditMeta);
  }

  function setCreditsSummary(summary, meta = "") {
    if (els.creditSummary) els.creditSummary.textContent = summary;
    if (els.creditMeta) els.creditMeta.textContent = meta;
  }

  function formatNumber(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "-";
    return new Intl.NumberFormat("nl-NL").format(n);
  }

  function formatUnixDate(unixSeconds) {
    const n = Number(unixSeconds);
    if (!Number.isFinite(n) || n <= 0) return "";
    try {
      return new Intl.DateTimeFormat("nl-NL", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(n * 1000));
    } catch {
      return "";
    }
  }

  function setCreditsFields({ used = "-", remaining = "-", limit = "-", tier = "-" } = {}) {
    if (els.creditUsed) els.creditUsed.textContent = used;
    if (els.creditRemaining) els.creditRemaining.textContent = remaining;
    if (els.creditLimit) els.creditLimit.textContent = limit;
    if (els.creditTier) els.creditTier.textContent = tier;
  }

  async function fetchElevenLabsSubscription() {
    const res = await fetchWithJwtRetry("elevenlabs-subscription", {
      method: "GET",
      headers: {
        "Accept": "application/json",
      },
    });

    const bodyText = await res.text().catch(() => "");
    let body = null;
    try { body = bodyText ? JSON.parse(bodyText) : null; } catch {}

    if (!res.ok) {
      const detail = body?.error || body?.details || bodyText || res.statusText;
      throw new Error(`Ophalen van het ElevenLabs-abonnement mislukt (${res.status}). ${String(detail).trim()}`);
    }

    return body || {};
  }

  async function loadElevenLabsCredits() {
    if (!hasCreditsUi()) return;

    if (els.btnRefreshCredits) els.btnRefreshCredits.disabled = true;
    setCreditsSummary("Credits laden...", "Bezig met ophalen via een beveiligde serveraanroep.");

    try {
      const body = await fetchElevenLabsSubscription();
      const used = Number(body?.character_count || 0);
      const limit = Number(body?.character_limit || 0);
      const remaining = Math.max(0, limit - used);
      const tier = String(body?.tier || body?.status || "-").trim() || "-";
      const resetAt = formatUnixDate(body?.next_character_count_reset_unix);

      setCreditsFields({
        used: formatNumber(used),
        remaining: formatNumber(remaining),
        limit: formatNumber(limit),
        tier,
      });
      setCreditsSummary(
        `${formatNumber(remaining)} credits beschikbaar`,
        resetAt ? `Nieuwe periode op ${resetAt}.` : "Actuele stand opgehaald via een beveiligde serveraanroep."
      );
      log(`ElevenLabs-credits geladen: gebruikt=${used}, resterend=${remaining}, limiet=${limit}, abonnement=${tier}.`);
    } catch (e) {
      setCreditsFields();
      setCreditsSummary("Credits niet beschikbaar", e?.message || String(e));
      log(`FOUT bij het laden van ElevenLabs-credits: ${e?.message || e}`);
    } finally {
      if (els.btnRefreshCredits) els.btnRefreshCredits.disabled = false;
    }
  }

  function safeFilenamePart(s) {
    return String(s || "")
      .trim()
      .replace(/[^a-z0-9._-]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);
  }

  function normalizeMp3Filename(filename) {
    const clean = safeFilenamePart(filename);
    if (!clean) return "";
    return /\.mp3$/i.test(clean) ? clean : `${clean}.mp3`;
  }

  function getCustomMp3DownloadFilename() {
    if (!els.chkUseCustomDownloadFilename?.checked) return "";
    return normalizeMp3Filename(els.customDownloadFilename?.value || "");
  }

  function getPreferredMp3DownloadFilename(fallback) {
    return getCustomMp3DownloadFilename() || fallback || "elevenlabs.mp3";
  }

  function updateCustomDownloadFilenameState({ focus = true } = {}) {
    if (!els.customDownloadFilename) return;
    const enabled = !!els.chkUseCustomDownloadFilename?.checked;
    els.customDownloadFilename.disabled = !enabled;
    if (enabled && focus) els.customDownloadFilename.focus();
  }

  function setLastAudio(blob, { voiceId, modelId } = {}) {
    lastAudioBlob = blob || null;
    if (!lastAudioBlob) {
      lastAudioFilename = null;
      if (els.btnDownload) els.btnDownload.disabled = true;
      return;
    }

    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    const voicePart = safeFilenamePart(voiceId) || "voice";
    const modelPart = safeFilenamePart(modelId) || "model";
    lastAudioFilename = `elevenlabs-${voicePart}-${modelPart}-${ts}.mp3`;
    if (els.btnDownload) els.btnDownload.disabled = false;
  }

  function clearLastAudio() {
    setLastAudio(null);
  }

  function log(msg) {
    if (!els.log) return;
    const ts = new Date().toISOString().slice(11, 19);
    els.log.textContent += `[${ts}] ${msg}\n`;
    els.log.scrollTop = els.log.scrollHeight;
  }

  function cleanupAudio({ abortFetch = true } = {}) {
    try {
      if (abortFetch && currentAbort) currentAbort.abort();
    } catch {}
    if (abortFetch) currentAbort = null;

    try {
      if (currentHowl) {
        currentHowl.stop();
        currentHowl.unload();
      }
    } catch {}
    currentHowl = null;

    if (currentObjectUrl) {
      try { URL.revokeObjectURL(currentObjectUrl); } catch {}
      currentObjectUrl = null;
    }
  }

  function buildAudioUrl(path) {
    const p = String(path || "").trim();
    if (!p) return "";
    if (/^https?:\/\//i.test(p)) return p;
    return `${BRAILLE_AUDIO_BASE_URL}${p.startsWith("/") ? p : `/${p}`}`;
  }

  const digitPronunciations = [
    { code: "nl", languages: ["nederlands", "dutch", "vlaams", "flemish"],
      digits: ["nul", "één", "twee", "drie", "vier", "vijf", "zes", "zeven", "acht", "negen"] },
    { code: "de", languages: ["duits", "deutsch", "german"],
      digits: ["null", "eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun"] },
    { code: "es", languages: ["spaans", "español", "espanol", "spanish", "castellano"],
      digits: ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"] },
    { code: "en", languages: ["engels", "english"],
      digits: ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"] },
    { code: "fr", languages: ["frans", "français", "francais", "french"],
      digits: ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf"] },
    { code: "it", languages: ["italiaans", "italiano", "italian"],
      digits: ["zero", "uno", "due", "tre", "quattro", "cinque", "sei", "sette", "otto", "nove"] },
    { code: "pt", languages: ["portugees", "português", "portugues", "portuguese"],
      digits: ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove"] },
  ];

  async function synthesizeTextToMp3BlobViaTtsProxy({ voiceId, text, modelId, outputFormat }) {
    const payload = { text, voiceId, modelId, outputFormat };
    const voice = voiceInfoById.get(voiceId);
    const [label] = (voice?.language || "").trim().toLowerCase().split(/[\s_(-]/);
    const language = voice?.languageCode || label;
    const match = digitPronunciations.find(({ code, languages }) => code === language || languages.includes(language));
    const code = match?.code;
    if (modelId !== "eleven_multilingual_v2" && ["nl", "de", "es", "en"].includes(code)) {
      payload.language_code = code;
    } else if (match && /^\d$/.test(text)) {
      // Zonder taalcode geven losse cijfers de taalherkenning geen context.
      payload.text = match.digits[Number(text)];
    }
    if (modelId === "eleven_v3") {
      payload.voice_settings = { ttd_stability: 0.5 };
    }

    const res = requiresAuth ? await fetchWithJwtRetry("tts-proxy", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "audio/mpeg",
      },
      body: JSON.stringify(payload),
    }) : await fetch(LOCAL_ELEVENLABS_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "audio/mpeg",
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`TTS-proxy mislukt (${res.status}). ${errText}`.trim());
    }

    return res.blob();
  }

  async function fetchSpeechTokenMp3Blob(token) {
    const normalized = String(token || "").replace(/\.mp3$/i, "").trim();
    if (!normalized) throw new Error("Het spraaklabel is leeg.");
    const relPath = `${SPEECH_BASE_PATH}${normalized}.mp3`;
    const res = await fetchOnlineAudioBlobResponse(relPath);
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Ophalen van spraaklabel mislukt (${res.status}) voor ${relPath}. ${body}`.trim());
    }
    return res.blob();
  }

  async function fetchOnlineAudioBlobResponse(path) {
    if (requiresAuth) {
      return fetch(buildAudioUrl(path), { cache: "no-store" });
    }
    return fetch(`${LOCAL_AUDIO_PROXY_URL}?path=${encodeURIComponent(path)}`, { cache: "no-store" });
  }

  async function fetchGeneralTokenMp3Blob(token) {
    const normalized = String(token || "").replace(/\.mp3$/i, "").trim();
    if (!normalized) throw new Error("Het algemene geluidslabel is leeg.");
    const relPath = `${GENERAL_BASE_PATH}${normalized}.mp3`;
    const res = await fetchOnlineAudioBlobResponse(relPath);
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Ophalen van algemeen geluidslabel mislukt (${res.status}) voor ${relPath}. ${body}`.trim());
    }
    return res.blob();
  }

  async function getLocalFfmpeg() {
    if (localFfmpegPromise) return localFfmpegPromise;
    if (typeof createFFmpegCore !== "function") {
      throw new Error("De lokale ffmpeg-kern is niet geladen.");
    }

    log("Lokale ffmpeg laden...");
    localFfmpegPromise = createFFmpegCore({
      locateFile: (path) => path.endsWith(".wasm") ? LOCAL_FFMPEG_WASM_URL : path,
      logger: ({ type, message }) => {
        if (type === "stderr" && /error|invalid|failed/i.test(message)) log(`ffmpeg: ${message}`);
      },
    }).then((ffmpeg) => {
      log("Lokale ffmpeg geladen.");
      return ffmpeg;
    }).catch((error) => {
      localFfmpegPromise = null;
      throw error;
    });
    return localFfmpegPromise;
  }

  function unlinkFfmpegFile(ffmpeg, filename) {
    try { ffmpeg.FS.unlink(filename); } catch {}
  }

  async function mergeAudioBlobsLocally(blobs) {
    if (!blobs.length) throw new Error("Er zijn geen audiofragmenten om samen te voegen.");
    if (blobs.length === 1) return blobs[0];

    const ffmpeg = await getLocalFfmpeg();
    const runId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const inputNames = [];
    const outputName = `merged-${runId}.mp3`;

    try {
      for (let index = 0; index < blobs.length; index += 1) {
        const inputName = `part-${runId}-${index}.mp3`;
        inputNames.push(inputName);
        ffmpeg.FS.writeFile(inputName, new Uint8Array(await blobs[index].arrayBuffer()));
      }

      const args = [];
      for (const inputName of inputNames) args.push("-i", inputName);

      const filters = [];
      const concatInputs = [];
      const gapSeconds = getMergeGapMs() / 1000;
      for (let index = 0; index < inputNames.length; index += 1) {
        filters.push(`[${index}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=mono[a${index}]`);
        concatInputs.push(`[a${index}]`);
        if (gapSeconds > 0 && index < inputNames.length - 1) {
          filters.push(`aevalsrc=0:d=${gapSeconds}:s=44100,aformat=sample_fmts=fltp:channel_layouts=mono[g${index}]`);
          concatInputs.push(`[g${index}]`);
        }
      }
      filters.push(`${concatInputs.join("")}concat=n=${concatInputs.length}:v=0:a=1[out]`);

      log(`${blobs.length} audiofragmenten lokaal samenvoegen met ffmpeg.`);
      ffmpeg.reset();
      const result = ffmpeg.exec(
        ...args,
        "-filter_complex", filters.join(";"),
        "-map", "[out]",
        "-codec:a", "libmp3lame",
        "-b:a", "128k",
        outputName
      );
      if (result !== 0) throw new Error(`Lokaal samenvoegen met ffmpeg mislukt met afsluitcode ${result}.`);

      const output = ffmpeg.FS.readFile(outputName);
      return new Blob([output.slice().buffer], { type: "audio/mpeg" });
    } finally {
      for (const inputName of inputNames) unlinkFfmpegFile(ffmpeg, inputName);
      unlinkFfmpegFile(ffmpeg, outputName);
    }
  }

  async function buildLocalMixedAudioBlob(segments, { voiceId, modelId, outputFormat }) {
    const blobs = [];
    for (const seg of segments) {
      if (seg.type === "speech") {
        log(`Online spraakbestand gebruiken: ${seg.value}`);
        blobs.push(await fetchSpeechTokenMp3Blob(seg.value));
      } else if (seg.type === "general") {
        log(`Online algemeen geluidsbestand gebruiken: ${seg.value}`);
        blobs.push(await fetchGeneralTokenMp3Blob(seg.value));
      } else {
        log(`ElevenLabs-MP3 maken: ${seg.value}`);
        blobs.push(await synthesizeTextToMp3BlobViaTtsProxy({ voiceId, text: seg.value, modelId, outputFormat }));
      }
    }
    return mergeAudioBlobsLocally(blobs);
  }

  function parseMixedTextSegments(rawInput) {
    const raw = String(rawInput || "").trim();
    if (!raw) throw new Error("De tekst is leeg.");

    const segments = [];
    const re = /<([^>]+)>|\{([^}]+)\}/g;
    let cursor = 0;
    let match;

    while ((match = re.exec(raw)) !== null) {
      const textBefore = raw.slice(cursor, match.index).replace(/\s+/g, " ").trim();
      if (textBefore) segments.push({ type: "tts", value: textBefore });

      const isSpeechToken = typeof match[1] === "string" && match[1] !== "";
      const tokenType = isSpeechToken ? "speech" : "general";
      const tokenRaw = (match[1] || match[2] || "").replace(/\s+/g, " ").trim();
      if (tokenRaw) {
        const tokenParts = tokenRaw.split(",").map((s) => s.trim()).filter(Boolean);
        for (const token of tokenParts) segments.push({ type: tokenType, value: token });
      }
      cursor = re.lastIndex;
    }

    const textAfter = raw.slice(cursor).replace(/\s+/g, " ").trim();
    if (textAfter) segments.push({ type: "tts", value: textAfter });

    if (!segments.length) {
      throw new Error("Geen geldige fragmenten gevonden. Gebruik tekst en eventueel <spraaklabel> of {geluidslabel}.");
    }
    return segments;
  }

  function getMergeGapMs() {
    const raw = (els.mergeGapMs?.value || storageGet(STORAGE.mergeGapMs) || "500").trim();
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n)) return 500;
    return Math.min(5000, Math.max(0, n));
  }

  function parseHashSeparatedGroups(rawInput) {
    const raw = String(rawInput || "");
    const groups = raw
      .split("#")
      .map((part) => part.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    if (!groups.length) {
      throw new Error("Geen fragmenten met # gevonden. Scheid iedere download met #.");
    }
    return groups;
  }

  async function uploadBlobToStoryEndpoint(blob, { path, audiofile }) {
    const form = new FormData();
    form.append("path", path);
    form.append("audiofile", audiofile);
    form.append("file", blob, audiofile);

    const res = await fetchWithJwtRetry("upload-mp3-proxy", {
      method: "POST",
      headers: {
        "Accept": "application/json",
      },
      body: form,
    });

    const body = await res.text().catch(() => "");
    if (!res.ok) throw new Error(`Uploaden van MP3-bestand mislukt (${res.status}). ${body}`.trim());
    try { return JSON.parse(body); } catch { return { ok: true, raw: body }; }
  }

  function isProbablyIOS() {
    const ua = navigator.userAgent || "";
    return /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  async function saveAudioBlobToFiles(blob, filename) {
    // Best UX on iOS: Share Sheet -> "Save to Files"
    try {
      const file = new File([blob], filename, { type: blob.type || "audio/mpeg" });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: filename,
          text: "Audiobestand",
        });
        return { method: "share" };
      }
    } catch {
      // continue to fallback
    }

    // Fallback: classic download link
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "elevenlabs.mp3";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
      try { URL.revokeObjectURL(url); } catch {}
    }, 0);

    return { method: "anchor" };
  }

  function downloadBlobViaAnchor(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "elevenlabs.mp3";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
      try { URL.revokeObjectURL(url); } catch {}
    }, 0);
  }

  function notifyDownloadFinished(filename, destination = "map Downloads") {
    const fileText = filename ? `\nFile: ${filename}` : "";
    window.alert(`Download finished.${fileText}\nFolder: ${destination}`);
  }

  function browserDownloadDestination() {
    return "map Downloads (of de ingestelde downloadmap van de browser)";
  }

  function buildSplitFilename(rawText) {
    const textPart = safeFilenamePart(rawText).slice(0, 40) || "part";
    return `${textPart}.mp3`;
  }

  function updateDownloadStartNumberState() {
    if (!els.downloadStartNumber) return;
    els.downloadStartNumber.disabled = !els.chkIndexFilenames?.checked;
    els.downloadStartNumber.setCustomValidity("");
  }

  function buildIndexedDownloadFilename(item, startNumber) {
    if (startNumber === null) return item.filename;
    const number = startNumber + item.index - 1;
    return `${String(number).padStart(4, "0")}_${item.filename}`;
  }

  async function sleep(ms) {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function fetchAudioBlobViaProxy(url) {
    const res = await fetchWithJwtRetry("audio-download-proxy", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "audio/mpeg",
      },
      body: JSON.stringify({ url }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Downloaden via de audioproxy mislukt (${res.status}). ${body}`.trim());
    }

    return res.blob();
  }

  async function mergeSourcesToBlob(sources, outputFilename) {
    const mergeRes = await fetchWithJwtRetry("merge-proxy", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
      body: JSON.stringify({
        outputDir: MIXED_MERGE_OUTPUT_DIR,
        sources,
        outputFilename,
        gapMs: getMergeGapMs(),
        debug: true,
        tryCopyFirst: false,
      }),
    });

    const mergeBodyText = await mergeRes.text().catch(() => "");
    let mergeBody = null;
    try { mergeBody = mergeBodyText ? JSON.parse(mergeBodyText) : null; } catch {}
    if (!mergeRes.ok || mergeBody?.ok === false) {
      throw new Error(`Samenvoegen van gemengde audio mislukt (${mergeRes.status}). ${mergeBodyText}`.trim());
    }

    const outputUrlRaw = mergeBody?.outputUrl || mergeBody?.url || `${MIXED_MERGE_OUTPUT_DIR}${outputFilename}`;
    const outputUrl = buildAudioUrl(outputUrlRaw);

    let lastError = null;
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      try {
        log(`Poging ${attempt} om het gesplitste, samengevoegde bestand op te halen: ${outputUrl}`);
        const proxiedUrl = `${outputUrl}${outputUrl.includes("?") ? "&" : "?"}t=${Date.now()}`;
        return await fetchAudioBlobViaProxy(proxiedUrl);
      } catch (e) {
        lastError = e;
        if (attempt < 5) {
          await sleep(500 * attempt);
        }
      }
    }

    throw lastError || new Error("Het samengevoegde audiobestand kon niet worden opgehaald.");
  }

  async function buildBlobForMixedGroup(groupText, { voiceId, modelId, outputFormat, stem }) {
    const segments = parseMixedTextSegments(groupText);
    if (!requiresAuth) {
      return {
        kind: "blob",
        value: await buildLocalMixedAudioBlob(segments, { voiceId, modelId, outputFormat }),
      };
    }

    if (segments.length === 1) {
      const seg = segments[0];
      if (seg.type === "speech") {
        log(`Gesplitste groep gebruikt spraaklabel: ${seg.value}`);
        return { kind: "blob", value: await fetchSpeechTokenMp3Blob(seg.value) };
      }
      if (seg.type === "general") {
        log(`Gesplitste groep gebruikt algemeen geluidslabel: ${seg.value}`);
        return { kind: "blob", value: await fetchGeneralTokenMp3Blob(seg.value) };
      }
      return {
        kind: "blob",
        value: await synthesizeTextToMp3BlobViaTtsProxy({ voiceId, text: seg.value, modelId, outputFormat }),
      };
    }

    const sources = [];
    let partNo = 1;
    for (const seg of segments) {
      if (seg.type === "speech") {
        const normalized = seg.value.replace(/\.mp3$/i, "");
        log(`Bron voor gesplitst samenvoegen [spraak]: ${normalized}`);
        sources.push(`${SPEECH_BASE_PATH}${normalized}.mp3`);
        continue;
      }
      if (seg.type === "general") {
        const normalized = seg.value.replace(/\.mp3$/i, "");
        log(`Bron voor gesplitst samenvoegen [algemeen]: ${normalized}`);
        sources.push(`${GENERAL_BASE_PATH}${normalized}.mp3`);
        continue;
      }
      log(`Bron voor gesplitst samenvoegen [tekst-naar-spraak]: ${seg.value}`);
      const blob = await synthesizeTextToMp3BlobViaTtsProxy({ voiceId, text: seg.value, modelId, outputFormat });
      const partFilename = `${stem}-part-${String(partNo).padStart(3, "0")}.mp3`;
      log(`Gesplitst fragment uploaden -> ${MIXED_MERGE_PARTS_PATH}/${partFilename}`);
      await uploadBlobToStoryEndpoint(blob, {
        path: MIXED_MERGE_PARTS_PATH,
        audiofile: partFilename,
      });
      sources.push(`/${MIXED_MERGE_PARTS_PATH}/${partFilename}`);
      partNo += 1;
    }

    log(`Gesplitste samenvoeging met ${sources.length} bronnen -> ${stem}.mp3`);
    return { kind: "blob", value: await mergeSourcesToBlob(sources, `${stem}.mp3`) };
  }

  function setDownloadSplitFilesButtonBusy(busy, label = "MP3-bestanden maken en downloaden") {
    if (!els.btnDownloadSplitFiles) return;
    els.btnDownloadSplitFiles.disabled = !!busy;
    if (busy) els.btnDownloadSplitFiles.textContent = label;
    else els.btnDownloadSplitFiles.innerHTML = '<i class="ti ti-files me-1" aria-hidden="true"></i> Losse MP3\'s downloaden';
  }

  function setDownloadSplitZipButtonBusy(busy, label = "ZIP-bestand maken en downloaden") {
    if (!els.btnDownloadSplitZip) return;
    els.btnDownloadSplitZip.disabled = !!busy;
    if (busy) els.btnDownloadSplitZip.textContent = label;
    else els.btnDownloadSplitZip.innerHTML = '<i class="ti ti-file-zip me-1" aria-hidden="true"></i> ZIP downloaden';
  }

  function onAppendHashPerLine() {
    if (!els.text) return;
    const lines = String(els.text.value || "").split(/\r?\n/);
    const nextValue = lines
      .map((line) => {
        const trimmedRight = line.replace(/\s+$/g, "");
        if (!trimmedRight.trim()) return "";
        return /#\s*$/.test(trimmedRight) ? trimmedRight : `${trimmedRight} #`;
      })
      .join("\n");

    els.text.value = nextValue;
    els.text.focus();
    log("# toegevoegd achter elke gevulde regel.");
  }

  async function buildSplitDownloads({ voiceId, text, modelId, outputFormat }) {
    const groups = parseHashSeparatedGroups(text);
    const startInput = els.downloadStartNumber;
    let startNumber = null;
    if (startInput && els.chkIndexFilenames?.checked) {
      startInput.setCustomValidity("");
      if (!startInput.reportValidity()) return null;
      startNumber = startInput.valueAsNumber;
      const maxStartNumber = 10000 - groups.length;
      if (startNumber > maxStartNumber) {
        const message = maxStartNumber < 1
          ? "Download maximaal 9999 bestanden tegelijk met nummering."
          : `Kies voor ${groups.length} bestanden een startnummer van maximaal ${maxStartNumber}.`;
        startInput.setCustomValidity(message);
        startInput.reportValidity();
        return null;
      }
    }

    log(`${groups.length} gesplitste download${groups.length === 1 ? "" : "s"} voorbereiden op basis van #-scheidingstekens.`);

    const readyDownloads = [];
    let completed = 0;
    let index = 1;
    for (const groupText of groups) {
      try {
        const stem = `split-${Date.now()}-${String(index).padStart(3, "0")}`;
        const filename = buildSplitFilename(groupText);
        const result = await buildBlobForMixedGroup(groupText, { voiceId, modelId, outputFormat, stem });
        readyDownloads.push({ filename, blob: result.value, index });
        log(`Split bestand klaar [deel ${index}]: ${filename}`);
        completed += 1;
      } catch (e) {
        log(`Gesplitste download mislukt [deel ${index}] "${groupText}": ${e?.message || e}`);
      }
      index += 1;
    }

    if (!completed) {
      throw new Error("Geen van de gesplitste downloads is gelukt.");
    }
    return { groups, readyDownloads, completed, startNumber };
  }

  async function onDownloadSplitFiles() {
    const voiceId = (els.voiceId?.value || "").trim();
    const text = (els.text?.value || "").trim();
    const modelId = getSelectedModelId();
    const outputFormat = FIXED_OUTPUT_FORMAT;

    persistVoiceId(voiceId);

    if (!voiceId || !text) {
      log("Verplichte velden ontbreken voor de gesplitste download: stem en tekst zijn verplicht.");
      setStatus("Invoer ontbreekt");
      return;
    }

    setDownloadSplitFilesButtonBusy(true, "MP3-bestanden maken...");
    try {
      setStatus("Gesplitste downloads voorbereiden…");
      const result = await buildSplitDownloads({ voiceId, text, modelId, outputFormat });
      if (!result) return;
      const { groups, readyDownloads, completed, startNumber } = result;
      for (const item of readyDownloads) {
        const filename = buildIndexedDownloadFilename(item, startNumber);
        downloadBlobViaAnchor(item.blob, filename);
        log(`Download gestart [deel ${item.index}]: ${filename}`);
        await sleep(750);
      }
      log(`Gesplitste download gereed: ${completed}/${groups.length} bestanden gestart.`);
      notifyDownloadFinished(
        `${completed}/${groups.length} MP3-bestanden`,
        browserDownloadDestination()
      );
      setStatus("Gereed");
    } catch (e) {
      log(`Gesplitste download mislukt: ${e?.message || e}`);
      setStatus("Fout");
    } finally {
      setDownloadSplitFilesButtonBusy(false);
    }
  }

  async function onDownloadSplitZip() {
    const voiceId = (els.voiceId?.value || "").trim();
    const text = (els.text?.value || "").trim();
    const modelId = getSelectedModelId();
    const outputFormat = FIXED_OUTPUT_FORMAT;

    persistVoiceId(voiceId);

    if (!voiceId || !text) {
      log("Verplichte velden ontbreken voor het ZIP-bestand: stem en tekst zijn verplicht.");
      setStatus("Invoer ontbreekt");
      return;
    }
    if (typeof JSZip === "undefined") {
      log("Maken van ZIP-bestand mislukt: JSZip is niet geladen.");
      setStatus("Fout");
      return;
    }

    setDownloadSplitZipButtonBusy(true, "ZIP-bestand maken...");
    try {
      setStatus("ZIP-bestand voorbereiden…");
      const result = await buildSplitDownloads({ voiceId, text, modelId, outputFormat });
      if (!result) return;
      const { groups, readyDownloads, completed, startNumber } = result;
      const zip = new JSZip();
      for (const item of readyDownloads) {
        const zipEntryFilename = buildIndexedDownloadFilename(item, startNumber);
        zip.file(zipEntryFilename, item.blob);
        if (zipEntryFilename !== item.filename) {
          log(`ZIP-bestandsnaam [deel ${item.index}]: ${zipEntryFilename}`);
        }
      }
      const zipBlob = await zip.generateAsync({ type: "blob" });
      const zipFilename = `elevenlabs-split-${String(groups.length).padStart(3, "0")}-files.zip`;
      downloadBlobViaAnchor(zipBlob, zipFilename);
      log(`ZIP-download gestart: ${zipFilename} (${completed}/${groups.length} bestanden).`);
      notifyDownloadFinished(zipFilename, browserDownloadDestination());
      setStatus("Gereed");
    } catch (e) {
      log(`Maken van ZIP-bestand mislukt: ${e?.message || e}`);
      setStatus("Fout");
    } finally {
      setDownloadSplitZipButtonBusy(false);
    }
  }

  async function onPlay() {
    const voiceId = (els.voiceId?.value || "").trim();
    const text = (els.text?.value || "").trim();
    const modelId = getSelectedModelId();
    const outputFormat = FIXED_OUTPUT_FORMAT;

    persistVoiceId(voiceId);
    clearLastAudio();

    if (!voiceId || !text) {
      log("Verplichte velden ontbreken: stem en tekst zijn verplicht.");
      setStatus("Invoer ontbreekt");
      return;
    }

    // Stop anything currently playing and abort any current fetch
    cleanupAudio({ abortFetch: true });

    // Create controller for this play
    currentAbort = new AbortController();

    els.btnPlay && (els.btnPlay.disabled = true);
    els.btnStop && (els.btnStop.disabled = false);

    try {
      log("Beveiligde TTS-proxy gebruiken voor afspelen.");
      setStatus("Downloaden…");
      const blob = await synthesizeTextToMp3BlobViaTtsProxy({ voiceId, text, modelId, outputFormat });
      setLastAudio(blob, { voiceId, modelId });
      const url = URL.createObjectURL(blob);
      currentObjectUrl = url;
      await new Promise((resolve, reject) => {
        setStatus("Afspelen…");
        currentHowl = new Howl({
          src: [url],
          html5: true,
          format: ["mp3"],
          onplay: () => log("Howler: afspelen"),
          onend: () => {
            log("Howler: einde");
            setStatus("Gereed");
            resolve();
          },
          onloaderror: (_id, err) => reject(new Error(`Howler-laadfout: ${err}`)),
          onplayerror: (_id, err) => reject(new Error(`Howler-afspeelfout: ${err}`)),
        });
        currentHowl.play();
      });
    } catch (e) {
      const msg = e?.message || String(e);
      if (/aborted/i.test(msg) || (e?.name && String(e.name).toLowerCase().includes("abort"))) {
        log("Ophalen afgebroken, waarschijnlijk doordat op Stoppen is gedrukt.");
        setStatus("Gereed");
      } else {
        log(`FOUT: ${msg}`);
        setStatus("Fout");
      }
    } finally {
      els.btnPlay && (els.btnPlay.disabled = false);
      els.btnStop && (els.btnStop.disabled = false);
    }
  }

  function onStop() {
    log("Stoppen ingedrukt.");
    cleanupAudio({ abortFetch: true });
    stopMergedPlayback();
    setStatus("Gereed");
    els.btnPlay && (els.btnPlay.disabled = false);
    els.btnStop && (els.btnStop.disabled = true);
  }

  function onClearText() {
    if (!els.text) return;
    els.text.value = "";
    els.text.focus();
    log("Tekst gewist.");
  }

  function onAudioShortcut(event) {
    if (event.defaultPrevented || event.isComposing || !event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) return;
    if (document.querySelector("dialog[open]")) return;

    // macOS may report an Option-modified character instead of the letter.
    const key = /^[a-z]$/i.test(event.key) ? event.key.toUpperCase() : event.code.slice(3);
    const buttons = { M: els.btnProduceMergedJwt, A: els.btnPlayMerged, W: els.btnClearText };
    const button = buttons[key];
    if (!button) return;

    event.preventDefault();
    if (!event.repeat && !button.disabled) button.click();
  }

  function setLogVisible(visible) {
    if (!els.logPanel) return;
    els.logPanel.hidden = !visible;
    els.btnToggleLog?.setAttribute("aria-expanded", visible ? "true" : "false");
    els.btnToggleLog?.setAttribute("aria-label", visible ? "Logboek verbergen" : "Logboek tonen");
    if (els.btnToggleLogLabel) {
      els.btnToggleLogLabel.textContent = visible ? "Logboek verbergen" : "Logboek tonen";
    }
  }

  function onToggleLog() {
    setLogVisible(!!els.logPanel?.hidden);
  }

  function onClearLog() {
    if (els.log) els.log.textContent = "";
    log("Logboek gewist.");
  }

  function setCopyLogLabel(text) {
    if (els.btnCopyLogLabel) {
      els.btnCopyLogLabel.textContent = text;
    } else if (els.btnCopyLog) {
      els.btnCopyLog.textContent = text;
    }
  }

  async function onCopyLog() {
    if (!els.log) return;
    const text = els.log.textContent || "";
    if (!text.trim()) {
      setCopyLogLabel("Leeg");
      window.setTimeout(() => setCopyLogLabel("Kopiëren"), 1200);
      return;
    }

    try {
      await navigator.clipboard.writeText(text);
      setCopyLogLabel("Gekopieerd");
    } catch (e) {
      log(`Logboek kopiëren mislukt: ${e?.message || e}`);
      setCopyLogLabel("Kopiëren mislukt");
    } finally {
      window.setTimeout(() => setCopyLogLabel("Kopiëren"), 1200);
    }
  }

  function setGitPullLabel(text) {
    if (els.btnGitPullLabel) {
      els.btnGitPullLabel.textContent = text;
    } else if (els.btnGitPull) {
      els.btnGitPull.textContent = text;
    }
  }

  function logGitPullMessage(message, output = "") {
    const cleanOutput = String(output || "").trim();
    log(cleanOutput ? `${message}\n${cleanOutput}` : message);
  }

  async function onGitPull() {
    if (!els.btnGitPull) return;
    els.btnGitPull.disabled = true;
    setGitPullLabel("Bijwerken...");
    logGitPullMessage("Bijwerken via Git gestart.");
    try {
      const res = await fetch("./git_pull.php", {
        method: "POST",
        headers: { "Accept": "application/json" },
      });
      const body = await res.json().catch(() => null);
      const output = String(body?.output || "").trim();
      if (!res.ok || body?.ok === false) {
        const error = body?.error || `Bijwerken via Git mislukt (${res.status}).`;
        logGitPullMessage(error, output);
        throw new Error(output ? `${error}\n${output}` : error);
      }
      logGitPullMessage("Bijwerken via Git voltooid.", output || "Alles was al bijgewerkt.");
      setGitPullLabel("Bijgewerkt");
    } catch (e) {
      const error = e?.message || String(e);
      logGitPullMessage("Bijwerken via Git mislukt.", error);
      setGitPullLabel("Bijwerken mislukt");
    } finally {
      window.setTimeout(() => {
        els.btnGitPull.disabled = false;
        setGitPullLabel("Bijwerken");
      }, 1400);
    }
  }

  async function onDownload() {
    if (!lastAudioBlob) {
      log("Er is nog geen audio beschikbaar om te downloaden.");
      return;
    }

    const filename = getPreferredMp3DownloadFilename(lastAudioFilename);

    try {
      setStatus("Download voorbereiden…");

      const { method } = await saveAudioBlobToFiles(lastAudioBlob, filename);

      if (method === "share") {
        log(`Deelvenster geopend voor: ${filename}. Kies 'Bewaar in Bestanden'.`);
        notifyDownloadFinished(filename, "geselecteerde map in Bewaar in Bestanden");
        setStatus("Gereed");
        return;
      }

      // Anchor fallback
      if (isProbablyIOS()) {
        log(`Downloadlink geactiveerd voor: ${filename}. Als iOS het bestand niet automatisch bewaart, gebruik dan de deelknop en kies 'Bewaar in Bestanden'.`);
      } else {
        log(`Download gestart: ${filename}`);
      }

      notifyDownloadFinished(filename, browserDownloadDestination());
      setStatus("Gereed");
    } catch (e) {
      log(`Download mislukt: ${e?.message || e}`);
      setStatus("Fout");
    }
  }

  function setProduceAudioState(label, message, busy = false) {
    const button = els.btnProduceMergedJwt;
    if (!button) return;
    button.disabled = busy;
    const buttonLabel = els.produceAudioLabel || button;
    buttonLabel.textContent = label;
    button.title = message;
    if (els.produceAudioStatus) els.produceAudioStatus.textContent = message;
    updateProducedAudioButtons(busy);
    updateSplitDownloadButtons(busy);
  }

  function hasProducedAudio() {
    return !!(publicMergedObjectUrl || mergedAudioVersion);
  }

  function updateProducedAudioButtons(isProducing = false) {
    const canUseAudio = hasProducedAudio() && !isProducing;
    if (els.btnPlayMerged) els.btnPlayMerged.disabled = !canUseAudio;
    if (els.btnDownloadMergedFile) els.btnDownloadMergedFile.disabled = !canUseAudio;
  }

  function updateSplitDownloadButtons(isProducing = false) {
    if (els.btnDownloadSplitFiles) els.btnDownloadSplitFiles.disabled = !!isProducing;
    if (els.btnDownloadSplitZip) els.btnDownloadSplitZip.disabled = !!isProducing;
  }

  function clearProducedAudioForNewRun() {
    stopMergedPlayback();
    if (publicMergedObjectUrl) {
      try { URL.revokeObjectURL(publicMergedObjectUrl); } catch {}
      publicMergedObjectUrl = null;
    }
    mergedAudioVersion = "";
    clearLastAudio();
    setMergedPlayButtonText(false);
    updateProducedAudioButtons(true);
  }

  function getMergedAudioUrl() {
    if (publicMergedObjectUrl) return publicMergedObjectUrl;
    const base = buildAudioUrl(`${MIXED_MERGE_OUTPUT_DIR}${MIXED_MERGE_OUTPUT_FILENAME}`);
    if (!mergedAudioVersion) return base;
    return `${base}${base.includes("?") ? "&" : "?"}v=${encodeURIComponent(mergedAudioVersion)}`;
  }

  function setMergedPlayButtonText(isPlaying) {
    const label = els.playAudioLabel || els.btnPlayMerged;
    if (label) label.textContent = isPlaying ? "Pauzeren" : "Afspelen";
  }

  function stopMergedPlayback() {
    if (!mergedAudio) return;
    try { mergedAudio.pause(); } catch {}
    try { mergedAudio.currentTime = 0; } catch {}
    setMergedPlayButtonText(false);
  }

  function ensureMergedAudio() {
    if (mergedAudio) return mergedAudio;
    mergedAudio = new Audio();
    mergedAudio.preload = "none";
    mergedAudio.addEventListener("ended", () => setMergedPlayButtonText(false));
    return mergedAudio;
  }

  function onPlayMerged() {
    const player = ensureMergedAudio();
    const nextUrl = getMergedAudioUrl();
    const currentNoHash = (player.src || "").split("#")[0];
    if (!currentNoHash || currentNoHash !== nextUrl) {
      player.src = nextUrl;
    }
    if (!player.paused) {
      player.pause();
      setMergedPlayButtonText(false);
      return;
    }
    player.play()
      .then(() => setMergedPlayButtonText(true))
      .catch((e) => {
        log(`Afspelen van samengevoegde audio mislukt: ${e?.message || e}`);
        setStatus("Fout");
        setMergedPlayButtonText(false);
      });
  }

  async function onDownloadMergedFile() {
    try {
      const filename = getPreferredMp3DownloadFilename(lastAudioFilename || "merged.mp3");
      if (publicMergedObjectUrl && lastAudioBlob) {
        downloadBlobViaAnchor(lastAudioBlob, filename);
        log(`Download gestart: ${filename}`);
        notifyDownloadFinished(filename, browserDownloadDestination());
        return;
      }
      setStatus("Samengevoegde audio downloaden…");
      if (getCustomMp3DownloadFilename()) {
        const res = await fetchOnlineAudioBlobResponse(`${MIXED_MERGE_OUTPUT_DIR}${MIXED_MERGE_OUTPUT_FILENAME}`);
        if (!res.ok) {
          const body = await res.text().catch(() => "");
          throw new Error(`Samengevoegde audio ophalen mislukt (${res.status}). ${body}`.trim());
        }
        const blob = await res.blob();
        downloadBlobViaAnchor(blob, filename);
        log(`Download gestart: ${filename}`);
        notifyDownloadFinished(filename, browserDownloadDestination());
        setStatus("Gereed");
        return;
      }
      const url = `${DOWNLOAD_MERGED_API_URL}?t=${Date.now()}`;
      window.location.assign(url);
      log(`Download aangevraagd via de API: ${url}`);
      notifyDownloadFinished("merged.mp3", browserDownloadDestination());
      setStatus("Gereed");
    } catch (e) {
      log(`Downloaden van samengevoegde audio mislukt: ${e?.message || e}`);
      setStatus("Fout");
    }
  }

  async function makePartsMergedJwt({ voiceId, text, modelId, outputFormat }) {
    const segments = parseMixedTextSegments(text);
    const sources = [];
    const stem = `merged-${Date.now()}`;
    let partNo = 1;
    for (const seg of segments) {
      if (seg.type === "speech") {
        const normalized = seg.value.replace(/\.mp3$/i, "");
        sources.push(`${SPEECH_BASE_PATH}${normalized}.mp3`);
        continue;
      }
      if (seg.type === "general") {
        const normalized = seg.value.replace(/\.mp3$/i, "");
        sources.push(`${GENERAL_BASE_PATH}${normalized}.mp3`);
        continue;
      }
      const blob = await synthesizeTextToMp3BlobViaTtsProxy({ voiceId, text: seg.value, modelId, outputFormat });
      const partFilename = `${stem}-part-${String(partNo).padStart(3, "0")}.mp3`;
      await uploadBlobToStoryEndpoint(blob, {
        path: MIXED_MERGE_PARTS_PATH,
        audiofile: partFilename,
      });
      sources.push(`/${MIXED_MERGE_PARTS_PATH}/${partFilename}`);
      partNo += 1;
    }

    log(`JWT-fragmenten gereed: ${sources.length} bron${sources.length === 1 ? "" : "nen"}.`);
    return sources;
  }

  async function mergeProducedParts(sources) {
    const mergeRes = await fetchWithJwtRetry("merge-proxy", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
      body: JSON.stringify({
        outputDir: MIXED_MERGE_OUTPUT_DIR,
        sources,
        outputFilename: MIXED_MERGE_OUTPUT_FILENAME,
        gapMs: getMergeGapMs(),
        debug: true,
        tryCopyFirst: false,
      }),
    });

    const mergeBodyText = await mergeRes.text().catch(() => "");
    let mergeBody = null;
    try { mergeBody = mergeBodyText ? JSON.parse(mergeBodyText) : null; } catch {}
    if (!mergeRes.ok || mergeBody?.ok === false) {
      throw new Error(`Samenvoegen van gemengde audio mislukt (${mergeRes.status}). ${mergeBodyText}`.trim());
    }

    const outputUrl = mergeBody?.outputUrl || mergeBody?.url || buildAudioUrl(`${MIXED_MERGE_OUTPUT_DIR}${MIXED_MERGE_OUTPUT_FILENAME}`);
    mergedAudioVersion = String(Date.now());
    stopMergedPlayback();
    log(`Samengevoegd bestand gemaakt: ${outputUrl}`);
  }

  function prepareProductionSound() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    try {
      productionSoundContext ??= new AudioContext();
      // Unlock playback while the click or shortcut is still active.
      if (productionSoundContext.state !== "running") {
        void productionSoundContext.resume().catch(() => {});
      }
    } catch {
      // Audio generation also works without the notification sound.
    }
  }

  function playProductionSound() {
    const context = productionSoundContext;
    if (context?.state !== "running") return;
    try {
      const tone = context.createOscillator();
      const volume = context.createGain();
      const start = context.currentTime;
      const end = start + 0.26;
      tone.frequency.setValueAtTime(660, start);
      tone.frequency.setValueAtTime(880, start + 0.10);
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(0.10, start + 0.02);
      volume.gain.linearRampToValueAtTime(0, end);
      tone.connect(volume).connect(context.destination);
      tone.start(start);
      tone.stop(end);
    } catch {
      // Keep the finished MP3 available if notification playback fails.
    }
  }

  async function onProduceMergedJwt() {
    const voiceId = (els.voiceId?.value || "").trim();
    const text = (els.text?.value || "").trim();
    if (!voiceId || !text) {
      const message = "Kies een stem en vul tekst in.";
      log(message);
      setProduceAudioState("Invoer nodig", message);
      return;
    }

    const modelId = getSelectedModelId();
    const outputFormat = FIXED_OUTPUT_FORMAT;
    clearProducedAudioForNewRun();
    prepareProductionSound();
    setProduceAudioState("Bezig…", "De audio wordt gemaakt.", true);
    try {
      if (requiresAuth) {
        const sources = await makePartsMergedJwt({ voiceId, text, modelId, outputFormat });
        await mergeProducedParts(sources);
      } else {
        await produceLocalTts({ voiceId, text, modelId, outputFormat });
      }
      setProduceAudioState("Klaar", "De audio is klaar. Klik om opnieuw te maken.");
      playProductionSound();
    } catch (e) {
      log(`Maken mislukt: ${e?.message || e}`);
      setProduceAudioState("Mislukt", "Het maken van de audio is mislukt. Klik om opnieuw te proberen.");
    }
  }

  async function produceLocalTts({ voiceId, text, modelId, outputFormat }) {
    persistVoiceId(voiceId);
    const segments = parseMixedTextSegments(text);
    const blob = await buildLocalMixedAudioBlob(segments, { voiceId, modelId, outputFormat });
    setLastAudio(blob, { voiceId, modelId });
    publicMergedObjectUrl = URL.createObjectURL(blob);
    stopMergedPlayback();
    log(`Lokale ElevenLabs-audio gemaakt: ${lastAudioFilename || "elevenlabs.mp3"}`);
  }

  // Wire up
  els.btnPlay?.addEventListener("click", onPlay);
  els.btnStop?.addEventListener("click", onStop);
  els.btnClearText?.addEventListener("click", onClearText);
  els.btnAppendHashPerLine?.addEventListener("click", onAppendHashPerLine);
  els.btnToggleLog?.addEventListener("click", onToggleLog);
  els.btnCopyLog?.addEventListener("click", () => { void onCopyLog(); });
  els.btnClearLog?.addEventListener("click", onClearLog);
  els.btnGitPull?.addEventListener("click", onGitPull);
  els.btnDownload?.addEventListener("click", onDownload);
  els.btnProduceMergedJwt?.addEventListener("click", onProduceMergedJwt);
  els.btnPlayMerged?.addEventListener("click", onPlayMerged);
  if (els.produceAudioLabel) document.addEventListener("keydown", onAudioShortcut);
  els.btnDownloadMergedFile?.addEventListener("click", onDownloadMergedFile);
  els.btnDownloadSplitFiles?.addEventListener("click", onDownloadSplitFiles);
  els.btnDownloadSplitZip?.addEventListener("click", onDownloadSplitZip);
  els.chkUseCustomDownloadFilename?.addEventListener("change", updateCustomDownloadFilenameState);
  els.chkIndexFilenames?.addEventListener("change", updateDownloadStartNumberState);
  els.downloadStartNumber?.addEventListener("input", () => els.downloadStartNumber.setCustomValidity(""));
  els.btnRefreshCredits?.addEventListener("click", () => { void loadElevenLabsCredits(); });
  els.btnVoiceInfo?.addEventListener("click", onVoiceInfoClick);
  els.btnSignIn?.addEventListener("click", () => { void signIn(); });
  els.btnSignOut?.addEventListener("click", () => { void signOut(); });
  els.email?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") void signIn();
  });
  els.password?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") void signIn();
  });
  els.voiceId?.addEventListener("change", () => {
    persistVoiceId();
    refreshVoiceInfoButton();
  });
  els.modelId?.addEventListener("change", () => {
    preferredModelId = els.modelId.value;
    storageSet(STORAGE.preferredModelId, preferredModelId);
  });
  els.mergeGapMs?.addEventListener("change", () => persistMergeGapMs());

  // Init
  if (els.btnStop) els.btnStop.disabled = true;
  if (els.btnDownload) els.btnDownload.disabled = true;
  updateCustomDownloadFilenameState({ focus: false });
  updateDownloadStartNumberState();
  updateProducedAudioButtons(false);

  loadPrefs();
  wirePasswordToggle();
  if (requiresAuth) setSignedOutState();
  setLogVisible(false);

  void (async () => {
    try {
      if (requiresAuth) {
        if (!sb) sb = await initSupabaseClient();
        sb.auth.onAuthStateChange((_event, session) => {
          void refreshAuthUI(session ?? null);
        });
        await refreshAuthUI();
      } else {
        await Promise.all([loadVoicesFromLocalConfig(), loadModelOptions()]);
      }
    } catch (e) {
      const err = e?.message || String(e);
      msg(els.authMsg, err, false);
      log(`Initialisatie van aanmelding mislukt: ${err}`);
      if (requiresAuth) setSignedOutState();
    }
  })();

  setStatus("Gereed");
  log("Gereed.");
})();
