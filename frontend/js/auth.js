// ==================== PERSISTENSI SESI & KONTROL SATU DEVICE (CONCURRENCY) ====================
const STORAGE_KEY_USER = "omnifarm_logged_in_user_id";
const STORAGE_KEY_SESSION_TOKEN = "omnifarm_session_token";
const STORAGE_KEY_USERS_LIST = "omnifarm_users_list";
const STORAGE_KEY_REMEMBER_ME = "omnifarm_remember_me";
const STORAGE_KEY_REMEMBERED_USERNAME = "omnifarm_remembered_username";

function getActiveSessionToken() {
  return localStorage.getItem(STORAGE_KEY_SESSION_TOKEN) || sessionStorage.getItem(STORAGE_KEY_SESSION_TOKEN) || "";
}

function clearActiveSession() {
  localStorage.removeItem(STORAGE_KEY_SESSION_TOKEN);
  sessionStorage.removeItem(STORAGE_KEY_SESSION_TOKEN);
  localStorage.removeItem(STORAGE_KEY_USER);
  sessionStorage.removeItem(STORAGE_KEY_USER);
}

function initRememberMeUI() {
  const rememberCheckbox = document.getElementById("page-login-remember");
  const usernameInput = document.getElementById("page-login-username");
  const isRemembered = localStorage.getItem(STORAGE_KEY_REMEMBER_ME) === "true";
  const savedUsername = localStorage.getItem(STORAGE_KEY_REMEMBERED_USERNAME) || "";

  if (rememberCheckbox) {
    rememberCheckbox.checked = isRemembered;
  }
  if (isRemembered && savedUsername && usernameInput && !usernameInput.value) {
    usernameInput.value = savedUsername;
  }
}

// Batas waktu inaktivitas tanpa aksi pergerakan: 15 menit (900.000 ms)
const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
let lastUserActionTimestamp = Date.now();
let idleCheckInterval = null;
let heartbeatTimer = null;

// Deteksi tipe peramban dan sistem operasi perangkat klien
function getClientDeviceInfo() {
  const ua = navigator.userAgent || "";
  let browser = "Browser";
  if (ua.indexOf("Firefox") > -1) browser = "Firefox";
  else if (ua.indexOf("SamsungBrowser") > -1) browser = "Samsung Internet";
  else if (ua.indexOf("Opera") > -1 || ua.indexOf("OPR") > -1) browser = "Opera";
  else if (ua.indexOf("Edge") > -1 || ua.indexOf("Edg") > -1) browser = "Edge";
  else if (ua.indexOf("Chrome") > -1) browser = "Chrome";
  else if (ua.indexOf("Safari") > -1) browser = "Safari";

  let os = "Device";
  if (ua.indexOf("Windows") > -1) os = "Windows";
  else if (ua.indexOf("Android") > -1) os = "Android";
  else if (ua.indexOf("iPhone") > -1 || ua.indexOf("iPad") > -1) os = "iOS";
  else if (ua.indexOf("Mac") > -1) os = "macOS";
  else if (ua.indexOf("Linux") > -1) os = "Linux";

  return `${browser} (${os})`;
}

// ==================== PELACAK INAKTIVITAS (AUTO-LOGOUT 15 MENIT) ====================
function resetUserInactivityTimer() {
  lastUserActionTimestamp = Date.now();
}

function startInactivityTracker() {
  stopInactivityTracker();
  lastUserActionTimestamp = Date.now();

  const activityEvents = ["mousemove", "mousedown", "keydown", "touchstart", "touchmove", "scroll", "click", "focus", "visibilitychange"];
  activityEvents.forEach((evt) => {
    window.addEventListener(evt, resetUserInactivityTimer, { passive: true });
  });

  // Periksa setiap 10 detik apakah pengguna sudah tidak melakukan aksi pergerakan selama 15 menit
  idleCheckInterval = setInterval(async () => {
    if (!currentUser) {
      stopInactivityTracker();
      return;
    }

    const elapsed = Date.now() - lastUserActionTimestamp;
    if (elapsed >= IDLE_TIMEOUT_MS) {
      console.warn("Auto-logout dijalankan: Tidak ada pergerakan/aksi selama 15 menit.");
      stopInactivityTracker();
      await logoutToLoginPage(true); // true = dipicu oleh inaktivitas 15 menit
    }
  }, 10000);
}

function stopInactivityTracker() {
  if (idleCheckInterval) {
    clearInterval(idleCheckInterval);
    idleCheckInterval = null;
  }
  const activityEvents = ["mousemove", "mousedown", "keydown", "touchstart", "touchmove", "scroll", "click", "focus", "visibilitychange"];
  activityEvents.forEach((evt) => {
    window.removeEventListener(evt, resetUserInactivityTimer);
  });
}

// ==================== HEARTBEAT SESI AKTIF ====================
let consecutiveHeartbeatFailures = 0;

function startSessionHeartbeat() {
  stopSessionHeartbeat();
  consecutiveHeartbeatFailures = 0;
  heartbeatTimer = setInterval(async () => {
    const token = getActiveSessionToken();
    if (!token || !currentUser) {
      stopSessionHeartbeat();
      return;
    }
    try {
      const res = await fetch("/api/auth/heartbeat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_token: token })
      });
      if (res.ok) {
        consecutiveHeartbeatFailures = 0;
      } else if (res.status === 401) {
        // Sesi sudah kedaluwarsa atau diputus server
        stopSessionHeartbeat();
        stopInactivityTracker();
        await logoutToLoginPage("session_expired");
      } else {
        // Status HTTP error 500/502/503/504 (problem backend sementara atau Cloudflare)
        consecutiveHeartbeatFailures++;
        console.warn(`[AUTH] Heartbeat server response: ${res.status}`);
      }
    } catch (e) {
      // Masalah jaringan sementara atau tab sedang berada di background: jangan logout!
      consecutiveHeartbeatFailures++;
      console.warn(`[AUTH] Heartbeat tertunda (${consecutiveHeartbeatFailures}):`, e);
    }
  }, 15000);
}

function stopSessionHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

// Kirim heartbeat segera (misal saat tab kembali aktif/fokus setelah ganti tab)
async function sendImmediateHeartbeat() {
  const token = getActiveSessionToken();
  if (!token || !currentUser) return;
  try {
    const res = await fetch("/api/auth/heartbeat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_token: token })
    });
    if (res.status === 401) {
      stopSessionHeartbeat();
      stopInactivityTracker();
      await logoutToLoginPage("session_expired");
    } else if (res.ok) {
      consecutiveHeartbeatFailures = 0;
    }
  } catch (e) {
    // Abaikan error jaringan sementara saat tab baru aktif kembali
  }
}

async function syncUsersToStorage() {
  try {
    if (currentUser && currentUser.id) {
      if (localStorage.getItem(STORAGE_KEY_REMEMBER_ME) === "true") {
        localStorage.setItem(STORAGE_KEY_USER, currentUser.id);
      } else {
        sessionStorage.setItem(STORAGE_KEY_USER, currentUser.id);
      }
    } else {
      localStorage.removeItem(STORAGE_KEY_USER);
      sessionStorage.removeItem(STORAGE_KEY_USER);
    }
    if (typeof usersList !== "undefined") {
      localStorage.setItem(STORAGE_KEY_USERS_LIST, JSON.stringify(usersList));
      const res = await fetch("/api/state/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ users: usersList })
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.users) && data.users.length > 0) {
          usersList.splice(0, usersList.length, ...data.users);
          localStorage.setItem(STORAGE_KEY_USERS_LIST, JSON.stringify(usersList));
          renderAdminUsersTable();
        }
      }
    }
  } catch (e) {
    console.warn("Gagal sinkronisasi data akun ke backend:", e);
  }
}

// Memulihkan sesi perangkat saat reload / refresh browser
async function restorePersistedSession() {
  initRememberMeUI();
  const token = getActiveSessionToken();
  const loginPage = document.getElementById("auth-login-page");

  if (!token) {
    if (loginPage) loginPage.classList.remove("hidden");
    return false;
  }

  try {
    const res = await fetch("/api/auth/verify-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_token: token })
    });

    if (res.ok) {
      const data = await res.json();
      currentUser = data.user;
      if (localStorage.getItem(STORAGE_KEY_REMEMBER_ME) === "true") {
        localStorage.setItem(STORAGE_KEY_USER, currentUser.id);
      } else {
        sessionStorage.setItem(STORAGE_KEY_USER, currentUser.id);
      }

      startSessionHeartbeat();
      startInactivityTracker();

      if (loginPage) loginPage.classList.add("hidden");
      applyUserRoleAndHeader();
      return true;
    } else {
      // Sesi sudah tidak valid atau telah logout
      clearActiveSession();
      currentUser = null;
      if (loginPage) loginPage.classList.remove("hidden");
      initRememberMeUI();
      return false;
    }
  } catch (e) {
    console.warn("Gagal memverifikasi sesi ke server sementara:", e);
    // Masalah koneksi sementara: jangan hapus token
    return false;
  }
}

// ==================== AUTH LOGIN & MANAJEMEN PROFIL ====================
function togglePagePasswordVisibility() {
  const input = document.getElementById("page-login-password");
  if (!input) return;
  input.type = input.type === "password" ? "text" : "password";
}

// Penanganan proses Login dengan proteksi 1 akun 1 perangkat
function ensureOptimalVideoSource(video, isCompact, type) {
  if (!video) return;
  const desired = isCompact
    ? (type === "outro" ? "/login-outro-mobile.mp4?v=1" : "/login-intro-mobile.mp4?v=1")
    : (type === "outro" ? "/login-outro.mp4?v=1" : "/login-intro.mp4?v=2");
  if (video.getAttribute("src") !== desired) {
    video.setAttribute("src", desired);
    try { video.load(); } catch (e) {}
  }
}

function initMobileTransitionVideos() {
  if (window.innerWidth >= 768) return;
  ensureOptimalVideoSource(document.getElementById("login-intro-video"), true, "intro");
  ensureOptimalVideoSource(document.getElementById("login-outro-video"), true, "outro");
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initMobileTransitionVideos);
} else {
  initMobileTransitionVideos();
}

function prepareInlineVideo(video, rate) {
  if (!video) return;
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute("muted", "");
  video.setAttribute("playsinline", "");
  video.setAttribute("webkit-playsinline", "");
  if (video.readyState === 0) {
    try { video.load(); } catch (e) {}
  }
  try {
    if (video.readyState >= 1) video.currentTime = 0;
  } catch (e) {}
  try {
    video.playbackRate = rate;
  } catch (e) {}
}

async function playTransitionVideoOrFallback(video, fallbackEl, rate, maxDurationMs) {
  if (fallbackEl) {
    fallbackEl.classList.add("hidden");
    fallbackEl.classList.remove("flex", "intro-fallback-active");
  }
  if (!video) {
    if (fallbackEl) {
      fallbackEl.classList.remove("hidden");
      fallbackEl.classList.add("flex", "intro-fallback-active");
      await new Promise((r) => setTimeout(r, 1100));
    }
    return { usedFallback: true, activeEl: fallbackEl };
  }

  video.classList.remove("hidden");
  prepareInlineVideo(video, rate);

  let playRejected = false;
  let playingFired = false;
  const onPlaying = () => { playingFired = true; };
  video.addEventListener("playing", onPlaying, { once: true });

  // Beri waktu cukup bagi HP untuk memuat frame pertama video asli
  // (jangan buru-buru memotong video ke fallback hanya karena buffering 500-700ms).
  try {
    const playPromise = video.play();
    if (playPromise && typeof playPromise.then === "function") {
      await Promise.race([
        playPromise.catch(() => { playRejected = true; }),
        new Promise((r) => setTimeout(r, 2200))
      ]);
    }
  } catch (e) {
    playRejected = true;
  }

  // Fallback hanya dipakai jika browser benar-benar menolak autoplay atau video gagal dimuat
  if (playRejected && !playingFired && video.currentTime <= 0.02) {
    video.removeEventListener("playing", onPlaying);
    try { video.pause(); } catch (e) {}
    video.classList.add("hidden");
    if (fallbackEl) {
      fallbackEl.classList.remove("hidden");
      fallbackEl.classList.add("flex", "intro-fallback-active");
      void fallbackEl.offsetWidth;
    }
    await new Promise((r) => setTimeout(r, 1200));
    return { usedFallback: true, activeEl: fallbackEl };
  }

  await new Promise((resolve) => {
    let done = false;
    let maxTimer = null;
    let stallTimer = null;
    const finish = () => {
      if (done) return;
      done = true;
      if (maxTimer) clearTimeout(maxTimer);
      if (stallTimer) clearTimeout(stallTimer);
      video.removeEventListener("playing", onPlaying);
      resolve();
    };
    video.addEventListener("ended", finish, { once: true });
    video.addEventListener("error", () => {
      if (fallbackEl && !playingFired) {
        video.classList.add("hidden");
        fallbackEl.classList.remove("hidden");
        fallbackEl.classList.add("flex", "intro-fallback-active");
        setTimeout(finish, 1100);
      } else {
        finish();
      }
    }, { once: true });

    // Jika setelah 2.4 detik video tetap tidak mulai sama sekali, baru jalankan fallback
    stallTimer = setTimeout(() => {
      if (!playingFired && video.currentTime <= 0.04 && video.readyState < 2) {
        try { video.pause(); } catch (e) {}
        video.classList.add("hidden");
        if (fallbackEl) {
          fallbackEl.classList.remove("hidden");
          fallbackEl.classList.add("flex", "intro-fallback-active");
          void fallbackEl.offsetWidth;
        }
        setTimeout(finish, 1150);
      }
    }, 2400);

    maxTimer = setTimeout(finish, maxDurationMs);
  });

  try { video.pause(); } catch (e) {}
  video.removeEventListener("playing", onPlaying);
  const usedFallback = !!(fallbackEl && !fallbackEl.classList.contains("hidden"));
  return { usedFallback, activeEl: usedFallback ? fallbackEl : video };
}

function shouldUseAnimatedWebp() {
  const ua = navigator.userAgent || "";
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return window.innerWidth < 768 || isIOS;
}

const _preloadedWebp = {};
function preloadMobileWebpAssets() {
  if (!shouldUseAnimatedWebp()) return;
  ["/login-intro-mobile.webp?v=3", "/login-outro-mobile.webp?v=3"].forEach((url) => {
    if (_preloadedWebp[url]) return;
    const im = new Image();
    im.decoding = "async";
    im.src = url;
    _preloadedWebp[url] = im;
  });
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", preloadMobileWebpAssets);
} else {
  preloadMobileWebpAssets();
}

function startMobileAnimatedWebpLoad(type) {
  const animImg = document.getElementById("login-mobile-anim");
  const introVideo = document.getElementById("login-intro-video");
  const outroVideo = document.getElementById("login-outro-video");
  const fallbackEl = document.getElementById("login-intro-fallback");

  if (introVideo) {
    try { introVideo.pause(); } catch (e) {}
    introVideo.classList.add("hidden");
  }
  if (outroVideo) {
    try { outroVideo.pause(); } catch (e) {}
    outroVideo.classList.add("hidden");
  }
  if (fallbackEl) {
    fallbackEl.classList.add("hidden");
    fallbackEl.classList.remove("flex", "intro-fallback-active");
  }
  if (!animImg) return Promise.resolve(null);

  const base = type === "outro" ? "/login-outro-mobile.webp" : "/login-intro-mobile.webp";
  animImg.classList.remove("hidden");

  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve(animImg);
    };
    const timer = setTimeout(done, 1500);
    animImg.onload = () => { clearTimeout(timer); done(); };
    animImg.onerror = () => { clearTimeout(timer); done(); };
    animImg.src = `${base}?v=3&t=${Date.now()}`;
  });
}

async function playMobileAnimatedWebp(type, durationMs = 2450) {
  const animImg = await startMobileAnimatedWebpLoad(type);
  if (!animImg) return null;
  await new Promise((r) => setTimeout(r, durationMs));
  return animImg;
}

async function playLoginIntroTransition() {
  const overlay = document.getElementById("login-intro-overlay");
  const stage = document.getElementById("login-intro-stage");
  const introVideo = document.getElementById("login-intro-video");
  const outroVideo = document.getElementById("login-outro-video");
  const fallbackEl = document.getElementById("login-intro-fallback");
  const animImg = document.getElementById("login-mobile-anim");
  const video = introVideo;
  const flyLogo = document.getElementById("login-intro-fly-logo");
  const loginPage = document.getElementById("auth-login-page");
  if (!overlay || !stage) return;

  const useWebp = shouldUseAnimatedWebp();
  if (outroVideo) outroVideo.classList.add("hidden");
  if (animImg && !useWebp) animImg.classList.add("hidden");
  if (fallbackEl) {
    fallbackEl.classList.add("hidden");
    fallbackEl.classList.remove("flex", "intro-fallback-active");
  }
  if (introVideo && !useWebp) introVideo.classList.remove("hidden");
  else if (introVideo) introVideo.classList.add("hidden");

  // PENTING: jangan pasang transform/filter pada #login-intro-overlay karena
  // akan merusak containing block position:fixed milik #login-intro-fly-logo.
  overlay.style.transition = "none";
  overlay.style.backgroundColor = "rgba(253, 253, 253, 0)";
  overlay.style.opacity = "1";
  overlay.style.filter = "";
  overlay.style.transform = "";
  overlay.classList.remove("hidden", "pointer-events-none");
  overlay.classList.add("flex");

  const isCompact = window.innerWidth < 768;
  const stageBlur = isCompact ? "blur(10px)" : "blur(16px)";
  const pageBlur = isCompact ? "blur(10px)" : "blur(14px)";
  ensureOptimalVideoSource(introVideo, isCompact, "intro");
  const playbackRate = isCompact ? 1.0 : 3.0;
  const maxDurationMs = isCompact ? 3400 : 2500;

  stage.style.transition = "none";
  stage.style.opacity = "0";
  stage.style.transform = "scale(1.24)";
  stage.style.filter = stageBlur;
  void overlay.offsetWidth;

  // Transisi zoom-in blur halus dari halaman login menuju logo yang mulai terbentuk
  if (loginPage) {
    loginPage.style.transition = "filter 0.56s cubic-bezier(0.22, 1, 0.36, 1), transform 0.56s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.48s ease";
    loginPage.style.filter = pageBlur;
    loginPage.style.transform = "scale(1.10)";
    loginPage.style.opacity = "0";
  }

  overlay.style.transition = "background-color 0.44s ease, opacity 0.35s ease";
  overlay.style.backgroundColor = "rgba(253, 253, 253, 1)";
  stage.style.transition = "opacity 0.64s cubic-bezier(0.16, 1, 0.3, 1), transform 0.68s cubic-bezier(0.16, 1, 0.3, 1), filter 0.64s cubic-bezier(0.16, 1, 0.3, 1)";
  stage.style.opacity = "1";
  stage.style.transform = "scale(1)";
  stage.style.filter = "blur(0px)";

  let usedFallback = false;
  let activeEl = video;
  if (useWebp) {
    activeEl = await playMobileAnimatedWebp("intro", 2450);
  } else {
    const res = await playTransitionVideoOrFallback(video, fallbackEl, playbackRate, maxDurationMs);
    usedFallback = res.usedFallback;
    activeEl = res.activeEl;
  }

  // Bersihkan filter/transform stage agar tidak mengganggu ukuran & render
  stage.style.filter = "";
  stage.style.transform = "";

  // Hitung posisi tengah logo di video/fallback & posisi logo kecil di header atas
  const targetLogo = document.getElementById("header-brand-logo");
  const sourceEl = activeEl || video;
  const sourceRect = sourceEl.getBoundingClientRect();
  const targetRect = targetLogo ? targetLogo.getBoundingClientRect() : null;

  if (flyLogo && targetRect && targetRect.width > 0 && sourceRect.width > 0) {
    const startSize = usedFallback
      ? Math.max(68, Math.min(96, Math.round(targetRect.width * 2.5)))
      : Math.max(64, Math.min(130, Math.round(Math.min(sourceRect.width, sourceRect.height) * 0.30)));
    const startLeft = sourceRect.left + sourceRect.width / 2 - startSize / 2;
    const startTop = usedFallback
      ? sourceRect.top + sourceRect.height * 0.38 - startSize / 2
      : sourceRect.top + sourceRect.height * 0.40 - startSize / 2;

    targetLogo.style.transition = "opacity 0.18s ease";
    targetLogo.style.opacity = "0";

    flyLogo.style.transition = "none";
    flyLogo.style.left = `${startLeft.toFixed(1)}px`;
    flyLogo.style.top = `${startTop.toFixed(1)}px`;
    flyLogo.style.width = `${startSize}px`;
    flyLogo.style.height = `${startSize}px`;
    flyLogo.style.transform = "translate3d(0px, 0px, 0) scale(1) rotate(0deg)";
    flyLogo.style.opacity = "1";
    flyLogo.classList.remove("hidden");
    void flyLogo.offsetWidth;

    const startCx = startLeft + startSize / 2;
    const startCy = startTop + startSize / 2;
    const targetCx = targetRect.left + targetRect.width / 2;
    const targetCy = targetRect.top + targetRect.height / 2;
    const dx = targetCx - startCx;
    const dy = targetCy - startCy;
    const scale = targetRect.width / startSize;

    // Crossfade latar putih + video ke transparan sambil menerbangkan logo ke header
    overlay.style.transition = "background-color 0.55s ease, opacity 0.45s ease";
    overlay.style.backgroundColor = "rgba(253, 253, 253, 0)";
    overlay.classList.add("pointer-events-none");
    stage.style.transition = "opacity 0.28s ease";
    stage.style.opacity = "0";

    flyLogo.style.transition = "transform 0.72s cubic-bezier(0.22, 1, 0.36, 1)";
    flyLogo.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scale.toFixed(4)}) rotate(360deg)`;

    await new Promise((r) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        r();
      };
      flyLogo.addEventListener("transitionend", done, { once: true });
      setTimeout(done, 760);
    });

    targetLogo.style.opacity = "1";
    flyLogo.style.transition = "opacity 0.2s ease";
    flyLogo.style.opacity = "0";
    await new Promise((r) => setTimeout(r, 220));
    flyLogo.classList.add("hidden");
    flyLogo.style.transform = "translate3d(0px, 0px, 0) scale(1)";
  } else {
    overlay.style.transition = "opacity 0.35s ease";
    overlay.style.opacity = "0";
    await new Promise((r) => setTimeout(r, 370));
  }

  overlay.classList.add("hidden");
  overlay.classList.remove("flex", "pointer-events-none");
  if (fallbackEl) {
    fallbackEl.classList.add("hidden");
    fallbackEl.classList.remove("flex", "intro-fallback-active");
  }
  stage.style.opacity = "1";
  stage.style.filter = "";
  stage.style.transform = "";
  overlay.style.backgroundColor = "#fdfdfd";
  overlay.style.opacity = "0";
  if (loginPage) {
    loginPage.style.transition = "";
    loginPage.style.filter = "";
    loginPage.style.transform = "";
    loginPage.style.opacity = "";
  }
}

async function playLogoutOutroTransition(onCovered) {
  const overlay = document.getElementById("login-intro-overlay");
  const stage = document.getElementById("login-intro-stage");
  const introVideo = document.getElementById("login-intro-video");
  const outroVideo = document.getElementById("login-outro-video");
  const fallbackEl = document.getElementById("login-intro-fallback");
  const flyLogo = document.getElementById("login-intro-fly-logo");
  const targetLogo = document.getElementById("header-brand-logo");
  const loginPage = document.getElementById("auth-login-page");

  if (!overlay || !stage || !outroVideo) {
    if (typeof onCovered === "function") onCovered();
    return;
  }

  const animImg = document.getElementById("login-mobile-anim");
  const useWebpOut = shouldUseAnimatedWebp();
  if (introVideo) {
    try { introVideo.pause(); } catch (e) {}
    introVideo.classList.add("hidden");
  }
  if (animImg && !useWebpOut) animImg.classList.add("hidden");
  if (fallbackEl) {
    fallbackEl.classList.add("hidden");
    fallbackEl.classList.remove("flex", "intro-fallback-active");
  }
  if (!useWebpOut) outroVideo.classList.remove("hidden");
  else outroVideo.classList.add("hidden");
  const isCompactOut = window.innerWidth < 768;
  const outBlur = isCompactOut ? "blur(4px)" : "blur(12px)";
  ensureOptimalVideoSource(outroVideo, isCompactOut, "outro");
  const outRate = isCompactOut ? 1.0 : 3.0;
  const outMaxMs = isCompactOut ? 3400 : 2500;
  if (!useWebpOut) prepareInlineVideo(outroVideo, outRate);

  // PENTING: overlay tetap tanpa transform/filter agar koordinat fixed logo akurat 100%
  stage.style.transition = "none";
  stage.style.opacity = "0";
  stage.style.transform = "scale(1)";
  stage.style.filter = "blur(0px)";
  overlay.style.transition = "none";
  overlay.style.backgroundColor = "rgba(253, 253, 253, 0)";
  overlay.style.opacity = "1";
  overlay.style.filter = "";
  overlay.style.transform = "";
  overlay.classList.remove("hidden", "pointer-events-none");
  overlay.classList.add("flex");
  void overlay.offsetWidth;

  let videoRect;
  if (useWebpOut && animImg) {
    const maxW = Math.min(
      window.innerWidth - 16,
      window.innerWidth * 0.98,
      window.innerWidth >= 768 ? 740 : (window.innerWidth >= 640 ? 600 : window.innerWidth)
    );
    const maxH = window.innerHeight * 0.82;
    let w = maxW;
    let h = w * (9 / 16);
    if (h > maxH) {
      h = maxH;
      w = h * (16 / 9);
    }
    videoRect = {
      left: (window.innerWidth - w) / 2,
      top: (window.innerHeight - h) / 2,
      width: w,
      height: h
    };
  } else {
    videoRect = outroVideo.getBoundingClientRect();
  }
  const targetRect = targetLogo ? targetLogo.getBoundingClientRect() : null;

  // Mulai preload WebP outro secara paralel saat logo mulai terbang agar ZERO jeda saat tiba di tengah
  const outroWebpReady = useWebpOut ? startMobileAnimatedWebpLoad("outro") : null;

  // Langkah 1: Terbangkan logo dari header kembali ke tengah sambil berputar balik halus
  if (flyLogo && targetRect && targetRect.width > 0 && videoRect.width > 0) {
    const endSize = Math.max(64, Math.min(130, Math.round(Math.min(videoRect.width, videoRect.height) * 0.30)));
    const endLeft = videoRect.left + videoRect.width / 2 - endSize / 2;
    const endTop = videoRect.top + videoRect.height * 0.40 - endSize / 2;

    const endCx = endLeft + endSize / 2;
    const endCy = endTop + endSize / 2;
    const startCx = targetRect.left + targetRect.width / 2;
    const startCy = targetRect.top + targetRect.height / 2;
    const dx = startCx - endCx;
    const dy = startCy - endCy;
    const scale = targetRect.width / endSize;

    targetLogo.style.transition = "opacity 0.18s ease";
    targetLogo.style.opacity = "0";

    flyLogo.style.transition = "none";
    flyLogo.style.left = `${endLeft.toFixed(1)}px`;
    flyLogo.style.top = `${endTop.toFixed(1)}px`;
    flyLogo.style.width = `${endSize}px`;
    flyLogo.style.height = `${endSize}px`;
    flyLogo.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scale.toFixed(4)}) rotate(0deg)`;
    flyLogo.style.opacity = "1";
    flyLogo.classList.remove("hidden");
    void flyLogo.offsetWidth;

    overlay.style.transition = "background-color 0.52s cubic-bezier(0.22, 1, 0.36, 1)";
    overlay.style.backgroundColor = "rgba(253, 253, 253, 1)";
    flyLogo.style.transition = "transform 0.68s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.24s ease";
    flyLogo.style.transform = "translate3d(0px, 0px, 0) scale(1) rotate(-360deg)";

    // Overlapping: mulai crossfade sebelum logo benar-benar berhenti total agar mulus tanpa jeda
    await new Promise((r) => setTimeout(r, 520));
  } else {
    overlay.style.transition = "background-color 0.42s ease";
    overlay.style.backgroundColor = "rgba(253, 253, 253, 1)";
    await new Promise((r) => setTimeout(r, 420));
  }

  // Langkah 2: Layar sudah tertutup putih — tampilkan login page (mulai dari blur lembut)
  if (loginPage) {
    loginPage.style.transition = "none";
    loginPage.style.filter = outBlur;
    loginPage.style.transform = "scale(1.03)";
    loginPage.style.opacity = "1";
  }
  if (typeof onCovered === "function") onCovered();
  if (targetLogo) targetLogo.style.opacity = "1";

  // Langkah 3: Crossfade mulus tanpa jeda dari logo terbang ke animasi reverse
  if (useWebpOut) {
    await outroWebpReady;
    stage.style.transition = "opacity 0.24s ease";
    stage.style.opacity = "1";
    if (flyLogo) {
      flyLogo.style.transition = "opacity 0.22s ease";
      flyLogo.style.opacity = "0";
    }
    await new Promise((r) => setTimeout(r, 2000));
  } else {
    stage.style.transition = "opacity 0.24s ease";
    stage.style.opacity = "1";
    if (flyLogo) {
      flyLogo.style.transition = "opacity 0.22s ease";
      flyLogo.style.opacity = "0";
    }
    await playTransitionVideoOrFallback(outroVideo, fallbackEl, outRate, outMaxMs);
  }

  if (flyLogo) {
    flyLogo.classList.add("hidden");
    flyLogo.style.opacity = "1";
    flyLogo.style.transform = "translate3d(0px, 0px, 0) scale(1)";
  }

  // Langkah 4: Blur dissolve halus pada stage & login page hingga fokus tajam
  if (loginPage) void loginPage.offsetWidth;
  overlay.classList.add("pointer-events-none");
  stage.style.transition = "opacity 0.55s cubic-bezier(0.22, 1, 0.36, 1), filter 0.55s cubic-bezier(0.22, 1, 0.36, 1), transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)";
  stage.style.filter = outBlur;
  stage.style.transform = "scale(1.04)";
  stage.style.opacity = "0";

  overlay.style.transition = "opacity 0.58s cubic-bezier(0.22, 1, 0.36, 1)";
  overlay.style.opacity = "0";

  if (loginPage) {
    loginPage.style.transition = "filter 0.6s cubic-bezier(0.22, 1, 0.36, 1), transform 0.6s cubic-bezier(0.22, 1, 0.36, 1)";
    loginPage.style.filter = "blur(0px)";
    loginPage.style.transform = "scale(1)";
  }

  await new Promise((r) => setTimeout(r, 620));

  overlay.classList.add("hidden");
  overlay.classList.remove("flex", "pointer-events-none");
  outroVideo.classList.add("hidden");
  if (animImg) animImg.classList.add("hidden");
  if (fallbackEl) {
    fallbackEl.classList.add("hidden");
    fallbackEl.classList.remove("flex", "intro-fallback-active");
  }
  if (introVideo) introVideo.classList.remove("hidden");
  stage.style.opacity = "1";
  stage.style.filter = "";
  stage.style.transform = "";
  overlay.style.backgroundColor = "#fdfdfd";
  overlay.style.opacity = "0";
  if (loginPage) {
    loginPage.style.transition = "";
    loginPage.style.filter = "";
    loginPage.style.transform = "";
    loginPage.style.opacity = "";
  }
}

async function handleFullPageLogin(event) {
  event.preventDefault();
  const usernameInput = document.getElementById("page-login-username").value.trim();
  const passwordInput = document.getElementById("page-login-password").value;
  const errorBox = document.getElementById("page-login-error");
  const submitBtn = event.target ? event.target.querySelector('button[type="submit"]') : null;

  if (!usernameInput || !passwordInput) {
    if (errorBox) {
      errorBox.innerHTML = "Harap isi username dan password.";
      errorBox.className = "rounded-xl bg-[#fee2e2] border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-[#dc2626]";
      errorBox.classList.remove("hidden");
    }
    return;
  }

  const existingToken = getActiveSessionToken();
  const deviceInfo = getClientDeviceInfo();

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "Memeriksa akses...";
  }

  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: usernameInput,
        password: passwordInput,
        device_info: deviceInfo,
        session_token: existingToken
      })
    });

    let data = {};
    try {
      data = await res.json();
    } catch (e) {
      data = {};
    }

    if (!res.ok) {
      // 1. KASUS 409: AKUN SUDAH LOGIN DI PERANGKAT LAIN
      if (res.status === 409 || data.code === "ACCOUNT_ALREADY_LOGGED_IN") {
        const detailMsg = (data.detail && typeof data.detail === "object")
          ? data.detail.message
          : (data.detail || "Akun ini sudah login di perangkat lain. Sistem hanya mengizinkan 1 perangkat aktif dalam satu waktu.");

        if (errorBox) {
          errorBox.innerHTML = `
            <div class="flex items-start gap-2.5 text-left">
                        <span class="w-5 h-5 shrink-0 text-amber-600 mt-0.5"><svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.1" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><line x1="5.6" y1="5.6" x2="18.4" y2="18.4"/></svg></span>
              <div class="space-y-1">
                <strong class="font-extrabold text-amber-950 block text-xs tracking-tight">Akun Sedang Digunakan di Perangkat Lain</strong>
                <p class="text-[11px] leading-relaxed text-amber-900 font-medium">${detailMsg}</p>
                <div class="pt-1.5 border-t border-amber-200/80 text-[10px] text-amber-800 font-semibold">
                  Satu akun hanya dapat aktif di 1 perangkat. Silakan tunggu pengguna di perangkat tersebut logout terlebih dahulu.
                </div>
              </div>
            </div>
          `;
          errorBox.className = "rounded-xl bg-amber-50 border border-amber-300 p-3.5 text-xs text-amber-900 shadow-xs";
          errorBox.classList.remove("hidden");
        }
        showToast("Akun sudah login di perangkat lain. Harap tunggu logout terlebih dahulu.", "error");
        return;
      }

      // 2. KASUS 404 (JIKA SERVER BELUM DIRESTART): JANGAN TAMPILKAN "NOT FOUND"!
      // Jangan menyamarkan kegagalan backend/database sebagai password salah.
      if (res.status >= 500) {
        const serverMsg = "Server autentikasi sedang bermasalah. Muat ulang halaman; jika tetap terjadi, restart backend dan periksa database.";
        if (errorBox) {
          errorBox.textContent = serverMsg;
          errorBox.className = "rounded-xl bg-[#fee2e2] border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-[#dc2626]";
          errorBox.classList.remove("hidden");
        }
        showToast("Server autentikasi sedang bermasalah.", "error");
        return;
      }

      if (res.status === 404) {
        // Cek fallback apakah user sudah terdaftar dan apakah sesi aktif tercatat di central state
        const matched = (typeof usersList !== "undefined")
          ? usersList.find((u) => u.username.toLowerCase() === usernameInput.toLowerCase())
          : null;

        const activeSessions = (typeof latestActiveSessions !== "undefined") ? latestActiveSessions : {};
        if (matched && activeSessions[matched.id]) {
          const sess = activeSessions[matched.id];
          const devName = sess.device_info || "perangkat lain";
          const logTime = sess.login_time || "sebelumnya";
          if (errorBox) {
            errorBox.innerHTML = `
              <div class="flex items-start gap-2.5 text-left">
                          <span class="w-5 h-5 shrink-0 text-amber-600 mt-0.5"><svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.1" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><line x1="5.6" y1="5.6" x2="18.4" y2="18.4"/></svg></span>
                <div class="space-y-1">
                  <strong class="font-extrabold text-amber-950 block text-xs tracking-tight">Akun Sedang Digunakan di Perangkat Lain</strong>
                  <p class="text-[11px] leading-relaxed text-amber-900 font-medium">Akun '${matched.username}' saat ini sudah login di ${devName} (sejak ${logTime}). Sistem membatasi hanya 1 perangkat dalam satu waktu.</p>
                  <div class="pt-1.5 border-t border-amber-200/80 text-[10px] text-amber-800 font-semibold">
                    Silakan tunggu pengguna di perangkat tersebut logout terlebih dahulu.
                  </div>
                </div>
              </div>
            `;
            errorBox.className = "rounded-xl bg-amber-50 border border-amber-300 p-3.5 text-xs text-amber-900 shadow-xs";
            errorBox.classList.remove("hidden");
          }
          showToast("Akun sudah login di perangkat lain. Harap tunggu logout terlebih dahulu.", "error");
          return;
        }

        if (errorBox) {
          errorBox.innerHTML = `
            <div class="space-y-1">
              <strong class="block font-bold">Layanan Autentikasi Belum Aktif</strong>
              <p class="text-[11px]">Server backend perlu di-restart untuk memuat modul keamanan akun. Jalankan ulang server (<code>python3 main.py</code>).</p>
            </div>
          `;
          errorBox.className = "rounded-xl bg-[#fee2e2] border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-[#dc2626]";
          errorBox.classList.remove("hidden");
        }
        showToast("Layanan autentikasi server belum aktif. Harap restart server backend.", "error");
        return;
      }

      // 3. KREDENSIAL SALAH / ERROR LAIN
      const msg = (typeof data.detail === "string" && data.detail.toLowerCase() !== "not found")
        ? data.detail
        : "Username atau kata sandi tidak sesuai. Silakan periksa kembali.";

      if (errorBox) {
        errorBox.innerHTML = msg;
        errorBox.className = "rounded-xl bg-[#fee2e2] border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-[#dc2626]";
        errorBox.classList.remove("hidden");
      }
      showToast("Username atau password tidak sesuai.", "error");
      return;
    }

    // Login Sukses
    if (errorBox) errorBox.classList.add("hidden");
    currentUser = data.user;

    const rememberCb = document.getElementById("page-login-remember");
    const isRemember = rememberCb ? rememberCb.checked : false;

    if (isRemember) {
      localStorage.setItem(STORAGE_KEY_SESSION_TOKEN, data.session_token);
      localStorage.setItem(STORAGE_KEY_USER, data.user.id);
      localStorage.setItem(STORAGE_KEY_REMEMBER_ME, "true");
      localStorage.setItem(STORAGE_KEY_REMEMBERED_USERNAME, usernameInput);
      sessionStorage.removeItem(STORAGE_KEY_SESSION_TOKEN);
      sessionStorage.removeItem(STORAGE_KEY_USER);
    } else {
      sessionStorage.setItem(STORAGE_KEY_SESSION_TOKEN, data.session_token);
      sessionStorage.setItem(STORAGE_KEY_USER, data.user.id);
      localStorage.removeItem(STORAGE_KEY_SESSION_TOKEN);
      localStorage.removeItem(STORAGE_KEY_USER);
      localStorage.removeItem(STORAGE_KEY_REMEMBER_ME);
      localStorage.removeItem(STORAGE_KEY_REMEMBERED_USERNAME);
    }

    startSessionHeartbeat();
    startInactivityTracker();

    const introPromise = playLoginIntroTransition();
    setTimeout(() => {
      document.getElementById("auth-login-page").classList.add("hidden");
      applyUserRoleAndHeader();
      if (typeof loadCentralStateFromBackend === "function") loadCentralStateFromBackend();
      if (typeof renderIntervalOptions === "function") renderIntervalOptions();
      switchMenu("dashboard");
      window.scrollTo({ top: 0, behavior: "auto" });
    }, 650);
    await introPromise;
    showToast(`Selamat datang kembali, ${currentUser.name}!`, "success");

  } catch (err) {
    console.error("Error login:", err);
    if (errorBox) {
      errorBox.innerHTML = "Terjadi kesalahan koneksi ke server. Silakan coba lagi.";
      errorBox.className = "rounded-xl bg-[#fee2e2] border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-[#dc2626]";
      errorBox.classList.remove("hidden");
    }
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Masuk";
    }
  }
}

// Logout dari akun (manual, auto-logout inaktivitas, atau otomatis logout saat terjadi problem koneksi)
async function logoutToLoginPage(reason = false) {
  toggleAccountDropdown(false);
  closeLogoutConfirmModal();
  stopSessionHeartbeat();
  stopInactivityTracker();

  const token = getActiveSessionToken();
  const logoutReq = token
    ? fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_token: token }),
        keepalive: true
      }).catch((e) => {
        console.warn("Gagal logout di server:", e);
      })
    : Promise.resolve();

  const shouldAnimate = reason === false || reason === "manual";
  const revealLoginPage = () => {
    currentUser = null;
    clearActiveSession();

    const pwdInput = document.getElementById("page-login-password");
    if (pwdInput) pwdInput.value = "";

    const usernameInput = document.getElementById("page-login-username");
    const isRemembered = localStorage.getItem(STORAGE_KEY_REMEMBER_ME) === "true";
    const savedUsername = localStorage.getItem(STORAGE_KEY_REMEMBERED_USERNAME) || "";
    if (usernameInput) {
      usernameInput.value = isRemembered ? savedUsername : "";
    }
    const rememberCb = document.getElementById("page-login-remember");
    if (rememberCb) {
      rememberCb.checked = isRemembered;
    }

    const errorBox = document.getElementById("page-login-error");
    if (errorBox) {
      if (reason === true || reason === "timeout") {
        errorBox.innerHTML = `
          <div class="flex items-center gap-2 text-amber-900 font-semibold text-xs">
            <span class="w-4 h-4 shrink-0 text-amber-700"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.1" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 7v5l3 2"/></svg></span>
            <span>Anda telah otomatis logout karena tidak ada aktivitas/pergerakan selama 15 menit. Silakan masuk kembali.</span>
          </div>
        `;
        errorBox.className = "rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs text-amber-900 shadow-xs";
        errorBox.classList.remove("hidden");
      } else if (reason === "problem") {
        errorBox.innerHTML = `
          <div class="flex items-start gap-2.5 text-left text-red-900">
            <span class="w-5 h-5 shrink-0 text-red-600 mt-0.5"><svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.1" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.5m0 3.5h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/></svg></span>
            <div class="space-y-0.5">
              <strong class="font-extrabold text-red-950 block text-xs tracking-tight">Otomatis Terlogout Karena Gangguan Sistem / Jaringan</strong>
              <p class="text-[11px] leading-relaxed text-red-800 font-medium">Terjadi masalah koneksi atau server terputus. Demi keamanan akun, Anda telah otomatis di-logout. Silakan login kembali.</p>
            </div>
          </div>
        `;
        errorBox.className = "rounded-xl bg-red-50 border border-red-300 p-3 text-xs text-red-900 shadow-xs";
        errorBox.classList.remove("hidden");
      } else if (reason === "session_expired") {
        errorBox.innerHTML = `
          <div class="flex items-center gap-2 text-amber-900 font-semibold text-xs">
            <span class="w-4 h-4 shrink-0 text-amber-700"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.1" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16"/><circle cx="12" cy="8" r="0.8" fill="currentColor"/></svg></span>
            <span>Sesi login Anda telah berakhir atau diputus. Silakan masuk kembali.</span>
          </div>
        `;
        errorBox.className = "rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs text-amber-900 shadow-xs";
        errorBox.classList.remove("hidden");
      } else {
        errorBox.classList.add("hidden");
      }
    }

    const loginPage = document.getElementById("auth-login-page");
    if (loginPage) loginPage.classList.remove("hidden");

    if (typeof loadCentralStateFromBackend === "function") {
      loadCentralStateFromBackend();
    }
  };

  if (shouldAnimate) {
    await Promise.all([logoutReq, playLogoutOutroTransition(revealLoginPage)]);
  } else {
    await logoutReq;
    revealLoginPage();
  }

  if (reason === true || reason === "timeout") {
    showToast("Otomatis logout: Tidak ada aktivitas selama 15 menit.", "info");
  } else if (reason === "problem") {
    showToast("Terjadi gangguan koneksi. Akun otomatis logout.", "error");
  } else if (reason === "session_expired") {
    showToast("Sesi login telah berakhir.", "info");
  } else {
    showToast("Anda telah keluar dari akun.", "success");
  }
}

// Tangani saat pengguna berpindah tab peramban dan kembali lagi ke tab website
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    resetUserInactivityTimer();
    if (currentUser) {
      sendImmediateHeartbeat();
      if (typeof runRealtimeParamTick === "function") {
        runRealtimeParamTick();
      }
    }
  }
});

window.addEventListener("focus", () => {
  resetUserInactivityTimer();
  if (currentUser) {
    sendImmediateHeartbeat();
  }
});

function getInitials(name) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "US";
}

let profilePhotoBust = Date.now();

function applyAvatarPhoto(el, user, baseClass, initials) {
  if (!el || !user) return;
  el.className = baseClass;
  const removeBtn = document.getElementById("prof-photo-remove-btn");
  const url = `/api/profile/photo/${encodeURIComponent(user.id)}?v=${profilePhotoBust}`;
  const img = new Image();
  img.alt = user.name || "Avatar";
  img.className = "w-full h-full object-cover";
  img.onload = () => {
    el.innerHTML = "";
    el.appendChild(img);
    if (el.id === "profile-page-avatar" && removeBtn) {
      removeBtn.classList.remove("hidden");
    }
  };
  img.onerror = () => {
    el.textContent = initials;
    if (el.id === "profile-page-avatar" && removeBtn) {
      removeBtn.classList.add("hidden");
    }
  };
  img.src = url;
}

async function handleProfilePhotoUpload(event) {
  const file = event && event.target && event.target.files && event.target.files[0];
  if (!file) return;
  const token = getActiveSessionToken();
  if (!token) {
    showToast("Sesi tidak valid. Silakan login kembali.", "error");
    return;
  }

  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 512;
          let w = img.naturalWidth || 256;
          let h = img.naturalHeight || 256;
          if (w > maxDim || h > maxDim) {
            const scale = maxDim / Math.max(w, h);
            w = Math.round(w * scale);
            h = Math.round(h * scale);
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.88));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    const res = await fetch("/api/profile/photo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_token: token, image_data_url: dataUrl })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(data.detail || "Gagal mengunggah foto profil.", "error");
      return;
    }
    profilePhotoBust = Date.now();
    applyUserRoleAndHeader();
    showToast("Foto profil berhasil disimpan.", "success");
  } catch (err) {
    showToast("Gagal memproses foto profil.", "error");
  } finally {
    if (event.target) event.target.value = "";
  }
}

async function removeProfilePhoto() {
  const token = getActiveSessionToken();
  if (!token) return;
  try {
    const res = await fetch("/api/profile/photo", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_token: token })
    });
    if (res.ok) {
      profilePhotoBust = Date.now();
      applyUserRoleAndHeader();
      showToast("Foto profil dihapus.", "info");
    }
  } catch (err) {
    showToast("Gagal menghapus foto profil.", "error");
  }
}

window.handleProfilePhotoUpload = handleProfilePhotoUpload;
window.removeProfilePhoto = removeProfilePhoto;

function applyUserRoleAndHeader() {
  if (!currentUser) return;
  const isAdmin = currentUser.role === "admin";
  const initials = getInitials(currentUser.name);

  document.getElementById("header-account-name").textContent = currentUser.name;
  const roleEl = document.getElementById("header-account-role");
  roleEl.textContent = isAdmin ? "ADMIN" : "OPERATOR";
  roleEl.className = `text-[9.5px] font-bold uppercase tracking-wider ${isAdmin ? "text-[#4a6534]" : "text-[#2e659c]"}`;

  const avatarEl = document.getElementById("header-account-avatar");
  applyAvatarPhoto(
    avatarEl,
    currentUser,
    `w-7 h-7 rounded-full text-white font-extrabold text-[11px] flex items-center justify-center shrink-0 overflow-hidden ${
      isAdmin ? "btn-grad-green" : "btn-grad-blue"
    }`,
    initials
  );

  const dropdownAvatarEl = document.getElementById("dropdown-account-avatar");
  applyAvatarPhoto(
    dropdownAvatarEl,
    currentUser,
    `w-8 h-8 rounded-full text-white font-extrabold text-[11px] flex items-center justify-center shrink-0 overflow-hidden ${
      isAdmin ? "btn-grad-green" : "btn-grad-blue"
    }`,
    initials
  );

  const dashAvatarEl = document.getElementById("dash-user-avatar");
  applyAvatarPhoto(
    dashAvatarEl,
    currentUser,
    `w-12 h-12 rounded-2xl frosted-glass-chip text-white font-extrabold text-sm flex items-center justify-center shrink-0 overflow-hidden`,
    initials
  );
  if (dashAvatarEl) {
    dashAvatarEl.style.borderRadius = "16px";
    dashAvatarEl.style.padding = "0";
  }

  document.getElementById("dropdown-account-name").textContent = currentUser.name;
  document.getElementById("dropdown-account-desc").textContent = currentUser.division;

  renderProfilePage();
}

function renderProfilePage() {
  if (!currentUser) return;
  const isAdmin = currentUser.role === "admin";
  const initials = getInitials(currentUser.name);

  const profAvatar = document.getElementById("profile-page-avatar");
  applyAvatarPhoto(
    profAvatar,
    currentUser,
    `w-14 h-14 rounded-2xl text-white font-extrabold text-base flex items-center justify-center shrink-0 overflow-hidden ${
      isAdmin ? "btn-grad-green" : "btn-grad-blue"
    }`,
    initials
  );

  document.getElementById("profile-page-fullname").textContent = currentUser.name;
  const badge = document.getElementById("profile-page-role-badge");
  badge.textContent = isAdmin ? "ADMIN" : "OPERATOR";
  badge.className = `px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
    isAdmin ? "bg-[#f2f7ea] text-[#4a6534] border border-[#c8d8ae]" : "bg-[#e7f1fa] text-[#2e659c] border border-[#c4dcf2]"
  }`;
  document.getElementById("profile-page-unit").textContent = currentUser.division;

  document.getElementById("prof-input-name").value = currentUser.name;
  document.getElementById("prof-input-username").value = currentUser.username;
  document.getElementById("prof-input-email").value = currentUser.email;
  const divInput = document.getElementById("prof-input-division");
  divInput.value = currentUser.division;
  divInput.disabled = !isAdmin;

  const roleSelect = document.getElementById("prof-input-role");
  roleSelect.value = currentUser.role;
  roleSelect.disabled = !isAdmin;

  document.getElementById("prof-input-password").value = "";

  const adminCard = document.getElementById("admin-user-management-card");
  const navMgmt = document.getElementById("nav-manajemen-akun");
  const notice = document.getElementById("profile-role-notice");
  if (adminCard) adminCard.classList.toggle("hidden", !isAdmin);
  if (navMgmt) navMgmt.classList.toggle("hidden", !isAdmin);
  if (notice) notice.classList.toggle("hidden", isAdmin);

  if (!isAdmin && typeof currentMenu !== "undefined" && currentMenu === "manajemen-akun" && typeof switchMenu === "function") {
    switchMenu("dashboard");
  }

  if (isAdmin) {
    renderAdminUsersTable();
  }
}

function saveCurrentProfileInfo(event) {
  event.preventDefault();
  if (!currentUser) return;

  currentUser.name = document.getElementById("prof-input-name").value.trim();
  currentUser.email = document.getElementById("prof-input-email").value.trim();
  if (currentUser.role === "admin") {
    currentUser.division = document.getElementById("prof-input-division").value.trim();
  }
  const newPass = document.getElementById("prof-input-password").value;
  if (newPass && newPass.trim().length > 0) {
    currentUser.password = newPass.trim();
  }

  const userRecord = usersList.find((u) => u.id === currentUser.id);
  if (userRecord) {
    userRecord.name = currentUser.name;
    userRecord.email = currentUser.email;
    userRecord.division = currentUser.division;
    if (newPass && newPass.trim().length > 0) userRecord.password = newPass.trim();
  }

  applyUserRoleAndHeader();
  syncUsersToStorage();
  showToast("Informasi profil pengguna berhasil diperbarui.", "success");
}

function handleSelfRoleChange(newRole) {
  if (!currentUser || currentUser.role !== "admin") return;
  currentUser.role = newRole;
  const userRecord = usersList.find((u) => u.id === currentUser.id);
  if (userRecord) userRecord.role = newRole;
  applyUserRoleAndHeader();
  syncUsersToStorage();
  showToast(`Hak akses diubah menjadi ${newRole.toUpperCase()}.`, "success");
}

// Menampilkan tabel daftar user untuk Admin dengan status sesi & tombol reset
function renderAdminUsersTable() {
  const tbody = document.getElementById("admin-users-tbody");
  if (!tbody) return;

  const activeSessions = (typeof latestActiveSessions !== "undefined") ? latestActiveSessions : {};

  tbody.innerHTML = usersList
    .map((u) => {
      const isSelf = currentUser && u.id === currentUser.id;
      const session = activeSessions[u.id];
      const isOnline = !!session;

      const statusBadge = isOnline
        ? `<div class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800" title="${session.device_info || 'Perangkat Aktif'} - Masuk: ${session.login_time || ''}">
             <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
             <span>Aktif</span>
           </div>`
        : `<div class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-500">
             <span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
             <span>Offline</span>
           </div>`;

      const sessionAction = (isOnline && !isSelf)
        ? `<button type="button" onclick="forceLogoutUserByAdmin('${u.id}', '${u.username}')" class="px-2 py-1 rounded-lg text-[10px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition-colors cursor-pointer mr-1" title="Putuskan sesi perangkat aktif pengguna ini agar perangkat lain dapat masuk">Reset Sesi</button>`
        : "";

      return `
        <tr class="hover:bg-slate-50/80 transition-colors">
          <td class="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">${u.name} ${
        isSelf ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-500">Anda</span>' : ""
      }</td>
          <td class="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">${u.username}</td>
          <td class="py-3 px-4 text-slate-600 whitespace-nowrap">${u.email}</td>
          <td class="py-3 px-4 text-slate-600">${u.division}</td>
          <td class="py-3 px-4 whitespace-nowrap">${statusBadge}</td>
          <td class="py-3 px-4 whitespace-nowrap">
            <select onchange="updateUserRoleByAdmin('${u.id}', this.value)" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-none focus:border-[#16a34a] cursor-pointer">
              <option value="admin" ${u.role === "admin" ? "selected" : ""}>Admin</option>
              <option value="operator" ${u.role === "operator" ? "selected" : ""}>Operator</option>
            </select>
          </td>
          <td class="py-3 px-4 text-right whitespace-nowrap">
            ${sessionAction}
            ${
              isSelf
                ? '<span class="text-[11px] font-semibold text-slate-400">Akun Aktif</span>'
                : `<button type="button" onclick="deleteUserAccountByAdmin('${u.id}')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold text-[#dc2626] hover:bg-[#fee2e2] transition-colors cursor-pointer">Hapus</button>`
            }
          </td>
        </tr>
      `;
    })
    .join("");
}

// Reset / logout paksa sesi pengguna oleh Administrator
async function forceLogoutUserByAdmin(userId, username) {
  if (!currentUser || currentUser.role !== "admin") return;
  if (!confirm(`Apakah Anda yakin ingin memutuskan sesi perangkat aktif untuk akun '${username}'?`)) {
    return;
  }
  const adminToken = getActiveSessionToken();
  try {
    const res = await fetch("/api/auth/force-logout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        admin_token: adminToken,
        target_user_id: userId
      })
    });
    const data = await res.json();
    if (res.ok) {
      showToast(`Sesi perangkat untuk akun '${username}' berhasil diputuskan.`, "success");
      if (typeof loadCentralStateFromBackend === "function") {
        await loadCentralStateFromBackend();
      }
    } else {
      showToast(data.detail || "Gagal mereset sesi pengguna.", "error");
    }
  } catch (e) {
    showToast("Terjadi kesalahan koneksi saat mereset sesi.", "error");
  }
}

function updateUserRoleByAdmin(userId, newRole) {
  const target = usersList.find((u) => u.id === userId);
  if (!target) return;
  target.role = newRole;
  if (currentUser && target.id === currentUser.id) {
    applyUserRoleAndHeader();
  } else {
    renderAdminUsersTable();
  }
  syncUsersToStorage();
  showToast(`Role akun ${target.username} diperbarui menjadi ${newRole.toUpperCase()}.`, "success");
}

function createNewUserAccount(event) {
  event.preventDefault();
  if (!currentUser || currentUser.role !== "admin") return;

  const name = document.getElementById("new-user-name").value.trim();
  const username = document.getElementById("new-user-username").value.trim().toLowerCase();
  const email = document.getElementById("new-user-email").value.trim();
  const division = document.getElementById("new-user-division").value.trim();
  const password = document.getElementById("new-user-password").value;
  const role = document.getElementById("new-user-role").value;

  if (usersList.some((u) => u.username.toLowerCase() === username)) {
    showToast("Username sudah digunakan. Gunakan username lain.", "error");
    return;
  }

  usersList.push({
    id: "u-" + Date.now(),
    name,
    username,
    email,
    division,
    password,
    role
  });

  document.getElementById("new-user-name").value = "";
  document.getElementById("new-user-username").value = "";
  document.getElementById("new-user-email").value = "";
  document.getElementById("new-user-division").value = "";
  document.getElementById("new-user-password").value = "";
  document.getElementById("new-user-role").value = "operator";

  renderAdminUsersTable();
  syncUsersToStorage();
  showToast(`Akun baru (${username}) berhasil dibuat.`, "success");
}

async function deleteUserAccountByAdmin(userId) {
  if (!currentUser || currentUser.role !== "admin") {
    showToast("Akses ditolak: Hanya Admin yang dapat menghapus akun.", "error");
    return;
  }
  const idx = usersList.findIndex((u) => u.id === userId);
  if (idx === -1) {
    showToast("Akun pengguna tidak ditemukan.", "error");
    return;
  }
  const removed = usersList[idx];
  usersList.splice(idx, 1);
  localStorage.setItem(STORAGE_KEY_USERS_LIST, JSON.stringify(usersList));
  renderAdminUsersTable();
  await syncUsersToStorage();
  showToast(`Akun ${removed.username} telah dihapus.`, "success");
}

// ==================== MODAL KONFIRMASI LOGOUT ====================
function showLogoutConfirmModal() {
  toggleAccountDropdown(false);
  const modal = document.getElementById("logout-confirm-modal");
  if (modal) {
    modal.classList.remove("hidden");
    modal.classList.add("flex");
  } else {
    logoutToLoginPage();
  }
}

function closeLogoutConfirmModal() {
  const modal = document.getElementById("logout-confirm-modal");
  if (modal) {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }
}

function handleLogoutModalBackdropClick(event) {
  if (event.target && event.target.id === "logout-confirm-modal") {
    closeLogoutConfirmModal();
  }
}

async function confirmLogoutAction() {
  closeLogoutConfirmModal();
  await logoutToLoginPage();
}

// Tutup dialog konfirmasi logout saat tombol Escape ditekan
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeLogoutConfirmModal();
  }
});

// Jalankan inisialisasi Remember Me saat DOM siap
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initRememberMeUI);
} else {
  initRememberMeUI();
}

window.deleteUserAccountByAdmin = deleteUserAccountByAdmin;
window.updateUserRoleByAdmin = updateUserRoleByAdmin;
window.createNewUserAccount = createNewUserAccount;
window.renderAdminUsersTable = renderAdminUsersTable;
window.syncUsersToStorage = syncUsersToStorage;
window.restorePersistedSession = restorePersistedSession;
window.forceLogoutUserByAdmin = forceLogoutUserByAdmin;
window.handleFullPageLogin = handleFullPageLogin;
window.logoutToLoginPage = logoutToLoginPage;
window.showLogoutConfirmModal = showLogoutConfirmModal;
window.closeLogoutConfirmModal = closeLogoutConfirmModal;
window.confirmLogoutAction = confirmLogoutAction;
window.handleLogoutModalBackdropClick = handleLogoutModalBackdropClick;
window.initRememberMeUI = initRememberMeUI;
