(() => {
  "use strict";

  const config = window.BLOG_CONFIG || {};
  const configured = Boolean(config.supabaseUrl && config.supabasePublishableKey);
  const memoryStorage = new Map();
  let storagePersistent = true;
  const authStorage = {
    getItem(key) {
      try {
        const value = window.localStorage.getItem(key);
        if (value !== null) memoryStorage.set(key, value);
        return value;
      } catch {
        storagePersistent = false;
        return memoryStorage.get(key) ?? null;
      }
    },
    setItem(key, value) {
      const normalized = String(value);
      memoryStorage.set(key, normalized);
      try {
        window.localStorage.setItem(key, normalized);
      } catch {
        storagePersistent = false;
      }
    },
    removeItem(key) {
      memoryStorage.delete(key);
      try {
        window.localStorage.removeItem(key);
      } catch {
        storagePersistent = false;
      }
    }
  };
  const client = configured && window.supabase
    ? window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: "pkce",
          storage: authStorage
        }
      })
    : null;
  const $ = selector => document.querySelector(selector);
  let user = null;
  let profile = null;
  let mode = "login";
  let recovering = false;
  let initialized = false;
  let authEventSequence = 0;
  let lastAuthEvent = "BOOTSTRAP";
  let profileRequest = 0;
  let announcementProfileId = null;
  let announcementDraftId = null;
  let announcementDraftBaseline = "";
  let announcementWriteVersion = 0;
  let announcementSubmission = null;
  let governanceRequest = 0;
  let directMessageChannel = null;
  let groupMessageChannel = null;
  let notificationChannel = null;
  let pendingEmail = authStorage.getItem("yu-pending-email") || "";
  const captchaSiteKey = String(config.turnstileSiteKey || "").trim();
  const captchaRequiredForAuth = config.captchaRequiredForAuth ?? (config.captchaRequiredForSignup !== false);
  const captchaRequiredForSignup = config.captchaRequiredForSignup ?? captchaRequiredForAuth;
  const captchaRequiredForLogin = config.captchaRequiredForLogin === true;
  let loginCaptchaDemanded = false;
  let authCaptchaPurpose = "";
  let authRequestInFlight = false;
  let captchaToken = "";
  let captchaWidgetId = null;
  let captchaApiPromise = null;
  let captchaRenderRequest = 0;
  let captchaSolvedAt = 0;
  const captchaMaxAge = 4 * 60 * 1000;
  let adminCaptchaToken = "";
  let adminCaptchaSolvedAt = 0;
  let adminCaptchaWidgetId = null;
  let adminCaptchaRenderRequest = 0;
  let lastAdminPostsError = "";

  const messages = [
    [/invalid login credentials/i, "邮箱或密码不正确"],
    [/email not confirmed/i, "请先点击验证邮件中的链接，再登录"],
    [/user already registered/i, "这个邮箱已经注册，请直接登录"],
    [/password should be at least|weak password/i, "密码强度不足，请至少使用 8 个字符"],
    [/email rate limit|rate limit/i, "操作太频繁，请稍后再试"],
    [/unable to validate email/i, "邮箱格式不正确"],
    [/failed to fetch|network/i, "网络连接失败，请检查网络后重试"],
    [/signup is disabled/i, "网站暂时关闭了新用户注册"],
    [/captcha protection: request disallowed|no captcha_token found|captcha verification process failed|captcha.*(?:failed|invalid)|invalid captcha/i, "人机验证未通过或未随请求提交，请重新完成验证后再试"],
    [/same password/i, "新密码不能与当前密码相同"],
    [/session.*missing|refresh token/i, "登录状态已过期，请重新登录"]
    ,[/ACCOUNT_RESTRICTED/i, "当前账号暂时不能发言"]
    ,[/ALREADY_REPORTED/i, "你已经举报过这条内容"]
    ,[/ADMIN_REQUIRED/i, "当前账号没有审核权限"]
    ,[/CANNOT_BAN_ADMIN/i, "不能限制其他管理员账号"]
    ,[/AUTH_REQUIRED/i, "请先登录后再点赞"]
    ,[/INVALID_REPLY_PARENT/i, "回复目标已不存在，请刷新后重试"]
    ,[/MUTUAL_FOLLOW_REQUIRED/i, "只有互相关注后才能私聊"]
    ,[/CANNOT_FOLLOW_SELF/i, "不能关注自己"]
    ,[/CANNOT_MESSAGE_SELF/i, "不能给自己发私信"]
    ,[/INVALID_MESSAGE_IMAGE|INVALID_MESSAGE_MEDIA/i, "聊天媒体无效或尚未完成上传，请重新选择后发送"]
    ,[/send_direct_message.*message_image_path|send_group_chat_message.*p_media_path/i, "聊天媒体功能尚未启用：请先执行 media-upgrade.sql"]
    ,[/CANNOT_DEMOTE_LAST_ADMIN/i, "不能移除最后一名管理员"]
    ,[/CANNOT_CHANGE_SELF_ROLE/i, "不能在这里修改自己的管理员身份"]
    ,[/OWNER_PROTECTED|OWNER_FIELD_LOCKED/i, "永久站长账号受数据库保护，不能降级、删除或由其他管理员修改"]
    ,[/CASE_ALREADY_REVIEWED/i, "这条举报已经处理，请刷新列表"]
    ,[/REVIEW_NOTE_REQUIRED/i, "请填写完整的复核备注"]
    ,[/APPEAL_ALREADY_PENDING/i, "你已有一条待处理申诉，请耐心等待"]
    ,[/NO_ACTIVE_RESTRICTION/i, "当前账号没有可申诉的有效限制"]
    ,[/APPEAL_ALREADY_REVIEWED/i, "这条申诉已经复核，请刷新列表"]
    ,[/INVALID_ROLE_ACTION/i, "管理员角色操作无效"]
    ,[/INVALID_APPEAL_REASON/i, "申诉说明需要 10–500 个字符"]
    ,[/APPEAL_SUPERSEDED/i, "该申诉对应的处罚已被更新，请按当前处罚重新申诉"]
    ,[/TITLE_LOCKED/i, "该头衔由站长设置，如需修改请联系管理员"]
    ,[/PROTECTED_PROFILE_FIELD/i, "不能修改受保护的账号身份字段"]
    ,[/CANNOT_BAN_SELF/i, "不能限制自己的账号"]
    ,[/USER_NOT_FOUND/i, "找不到该用户，请刷新后重试"]
    ,[/INVALID_CATEGORY/i, "请选择有效的违规类型"]
    ,[/INVALID_DURATION/i, "请选择有效的限制时长"]
    ,[/INVALID_TOPIC_TYPE/i, "请选择有效的帖子类型"]
    ,[/GROUP_MEMBER_REQUIRED/i, "创建群聊时请至少选择一位好友"]
    ,[/GROUP_MEMBER_LIMIT/i, "每个群聊最多可容纳 50 人"]
    ,[/GROUP_MEMBERSHIP_REQUIRED/i, "你已不在这个群聊中"]
    ,[/GROUP_ADMIN_REQUIRED/i, "只有群主或管理员可以进行此操作"]
    ,[/CANNOT_REMOVE_GROUP_ADMIN/i, "不能移除群主；管理员只能由群主移除"]
    ,[/USE_LEAVE_GROUP/i, "请使用退出群聊功能"]
    ,[/INVALID_GROUP_NAME/i, "群名称需要包含 2–40 个字符"]
    ,[/INVALID_GROUP_DESCRIPTION/i, "群简介不能超过 200 个字符"]
    ,[/INVALID_GROUP_AVATAR/i, "群头像地址无效"]
    ,[/CANNOT_REVOKE_OTHER/i, "只能撤回自己发送的消息"]
    ,[/REVOKE_WINDOW_EXPIRED/i, "发送超过 2 分钟的消息不能撤回"]
    ,[/MESSAGE_NOT_FOUND/i, "这条消息不存在或已被删除"]
  ];

  function friendlyError(error, fallback = "操作失败，请稍后重试") {
    if (!error) return fallback;
    const raw = error.message || String(error);
    return messages.find(([pattern]) => pattern.test(raw))?.[1] || raw || fallback;
  }

  function notify(message) {
    if (window.toast) window.toast(message);
    else console.info(message);
  }

  function isCaptchaVerificationError(error) {
    const raw = error?.message || String(error || "");
    return error?.code === "captcha_failed" || /captcha protection: request disallowed|no captcha_token found|captcha verification process failed|captcha.*(?:failed|invalid)|invalid captcha/i.test(raw);
  }

  function authNeedsCaptcha(purpose) {
    if (purpose === "login") return captchaRequiredForLogin || loginCaptchaDemanded;
    return purpose === "signup" ? captchaRequiredForSignup : captchaRequiredForAuth;
  }

  function setAuthCaptchaPurpose(purpose) {
    const field = $("#authCaptchaField");
    if (!field) return;
    if (authCaptchaPurpose !== purpose) {
      authCaptchaPurpose = purpose;
      clearCaptchaWidget();
      field.hidden = !purpose;
      if (purpose) void prepareAuthCaptcha();
    } else field.hidden = !purpose;
    syncCaptchaSubmitState();
  }

  function freshAuthCaptchaToken(purpose, action) {
    if (!authNeedsCaptcha(purpose)) return undefined;
    setAuthCaptchaPurpose(purpose);
    if (!captchaSiteKey) {
      setMessage($("#authError"), "人机验证暂时不可用，请稍后重试。");
      return null;
    }
    if (!captchaToken) {
      setMessage($("#authError"), `请先完成人机验证，再${action}`);
      return null;
    }
    if (!captchaSolvedAt || Date.now() - captchaSolvedAt > captchaMaxAge) {
      resetAuthCaptcha("验证令牌已经过期，请重新完成验证。", "error");
      setMessage($("#authError"), `人机验证已超过有效时间，请重新验证后再${action}`);
      return null;
    }
    return captchaToken;
  }

  function isMissingRpc(error) {
    return Boolean(error && (/PGRST202|schema cache|Could not find the function/i.test(error.message || String(error))));
  }

  function authRedirectUrl() {
    const fallback = new URL(location.pathname, location.origin).href;
    try {
      return new URL(config.siteUrl || fallback).href;
    } catch {
      return fallback;
    }
  }

  function clearAuthTokensFromUrl() {
    if (!/access_token=|refresh_token=|error_description=|type=/.test(location.hash) && !/[?&]code=/.test(location.search)) return;
    history.replaceState(null, document.title, location.pathname);
  }

  function callbackError() {
    const hash = new URLSearchParams(location.hash.slice(1));
    const query = new URLSearchParams(location.search);
    const message = hash.get("error_description") || query.get("error_description");
    return message ? message.replace(/\+/g, " ") : "";
  }

  function withTimeout(promise, milliseconds = 15000) {
    return Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error("network timeout")), milliseconds))
    ]);
  }

  function setMessage(target, message = "", kind = "error") {
    target.textContent = message;
    target.hidden = !message;
    target.classList.toggle("error", kind === "error");
    target.classList.toggle("success", kind === "success");
  }

  function setBusy(button, busy, busyText, normalText) {
    button.disabled = busy;
    button.setAttribute("aria-busy", String(busy));
    button.textContent = busy ? busyText : normalText;
  }

  function setCaptchaStatus(message, state = "waiting") {
    const field = $("#authCaptchaField");
    const status = $("#captchaStatus");
    const badge = $("#captchaStateBadge");
    if (!field || !status || !badge) return;
    field.dataset.state = state;
    status.textContent = message;
    const labels = { waiting: "等待验证", loading: "正在加载", success: "验证通过", error: "需要处理", missing: "尚未配置" };
    badge.textContent = labels[state] || labels.waiting;
  }

  function syncCaptchaSubmitState() {
    const button = $("#authSubmit");
    if (!button || button.getAttribute("aria-busy") === "true") return;
    const blocked = authRequestInFlight || (authNeedsCaptcha(mode) && authCaptchaPurpose === mode && (!captchaSiteKey || !captchaToken));
    button.disabled = blocked;
    button.setAttribute("aria-disabled", String(blocked));
  }

  function lockAuthRequest(locked) {
    authRequestInFlight = locked;
    document.querySelectorAll("[data-auth-tab]").forEach(button => { button.disabled = locked; });
    syncCaptchaSubmitState();
  }

  function ensureTurnstileApi() {
    if (window.turnstile?.render) return Promise.resolve(window.turnstile);
    if (captchaApiPromise) return captchaApiPromise;
    captchaApiPromise = new Promise((resolve, reject) => {
      document.querySelector('script[data-blog-turnstile]')?.remove();
      const script = document.createElement("script");
      let settled = false;
      let timeout = 0;
      const finish = (callback, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        callback(value);
      };
      timeout = setTimeout(() => {
        script.remove();
        finish(reject, new Error("Turnstile load timeout"));
      }, 15000);
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.dataset.blogTurnstile = "true";
      script.onload = () => window.turnstile?.render
        ? finish(resolve, window.turnstile)
        : finish(reject, new Error("Turnstile API unavailable"));
      script.onerror = () => {
        script.remove();
        finish(reject, new Error("Turnstile network error"));
      };
      document.head.append(script);
    }).catch(error => {
      captchaApiPromise = null;
      throw error;
    });
    return captchaApiPromise;
  }

  function clearCaptchaWidget() {
    captchaRenderRequest++;
    captchaToken = "";
    captchaSolvedAt = 0;
    if (captchaWidgetId !== null && window.turnstile?.remove) {
      try { window.turnstile.remove(captchaWidgetId); } catch {}
    }
    captchaWidgetId = null;
    $("#turnstileWidget")?.replaceChildren();
    syncCaptchaSubmitState();
  }

  function resetAuthCaptcha(message = "请完成人机验证", state = "waiting") {
    captchaToken = "";
    captchaSolvedAt = 0;
    if (captchaWidgetId !== null && window.turnstile?.reset) {
      try { window.turnstile.reset(captchaWidgetId); } catch { clearCaptchaWidget(); }
    }
    setCaptchaStatus(message, state);
    syncCaptchaSubmitState();
  }

  async function prepareAuthCaptcha({ force = false } = {}) {
    if (!authCaptchaPurpose) return;
    const field = $("#authCaptchaField");
    const retry = $("#captchaRetryBtn");
    field.hidden = false;
    retry.hidden = true;
    captchaToken = "";
    captchaSolvedAt = 0;
    syncCaptchaSubmitState();
    if (!captchaSiteKey) {
      setCaptchaStatus("人机验证暂时不可用，请稍后重试。", "missing");
      return;
    }
    if (force) clearCaptchaWidget();
    if (captchaWidgetId !== null && window.turnstile?.reset) {
      resetAuthCaptcha();
      return;
    }
    const request = ++captchaRenderRequest;
    const active = () => request === captchaRenderRequest && Boolean(authCaptchaPurpose);
    setCaptchaStatus("正在载入安全验证…", "loading");
    try {
      const turnstile = await ensureTurnstileApi();
      if (!active()) return;
      const container = $("#turnstileWidget");
      container.replaceChildren();
      setCaptchaStatus("请完成下方人机验证。", "waiting");
      captchaWidgetId = turnstile.render(container, {
        sitekey: captchaSiteKey,
        action: "auth",
        theme: "auto",
        size: "flexible",
        appearance: "always",
        retry: "auto",
        "retry-interval": 8000,
        callback: token => {
          if (!active()) return;
          captchaToken = String(token || "");
          captchaSolvedAt = captchaToken ? Date.now() : 0;
          if (!captchaToken) {
            setCaptchaStatus("没有取得有效验证令牌，请重新完成验证。", "error");
            syncCaptchaSubmitState();
            return;
          }
          setCaptchaStatus("验证完成，可以继续操作。", "success");
          retry.hidden = true;
          syncCaptchaSubmitState();
        },
        "expired-callback": () => { if (active()) resetAuthCaptcha("验证已过期，请重新完成验证。"); },
        "timeout-callback": () => { if (active()) resetAuthCaptcha("验证等待超时，请重新完成验证。"); },
        "error-callback": code => {
          if (!active()) return true;
          captchaToken = "";
          captchaSolvedAt = 0;
          const domainError = String(code || "").startsWith("1102");
          setCaptchaStatus(domainError ? "当前访问域名尚未被 Turnstile 授权，请联系管理员。" : "人机验证暂时不可用，请检查网络后重试。", "error");
          console.warn("Turnstile client error", code || "unknown");
          retry.hidden = false;
          syncCaptchaSubmitState();
          return true;
        }
      });
    } catch (error) {
      console.warn("Turnstile unavailable", error);
      if (!active()) return;
      setCaptchaStatus("人机验证暂时不可用，请检查网络后重试。", "error");
      retry.hidden = false;
      syncCaptchaSubmitState();
    }
  }

  function setAdminCaptchaStatus(message, state = "waiting") {
    const field = $("#adminCaptchaField");
    const status = $("#adminCaptchaStatus");
    const badge = $("#adminCaptchaStateBadge");
    if (!field || !status || !badge) return;
    field.dataset.state = state;
    status.textContent = message;
    const labels = { waiting: "等待验证", loading: "正在加载", success: "验证通过", error: "需要处理", missing: "尚未配置" };
    badge.textContent = labels[state] || labels.waiting;
  }

  function resetAdminCaptcha(message = "请完成人机验证", state = "waiting") {
    adminCaptchaToken = "";
    adminCaptchaSolvedAt = 0;
    if (adminCaptchaWidgetId !== null && window.turnstile?.reset) {
      try { window.turnstile.reset(adminCaptchaWidgetId); } catch {}
    }
    setAdminCaptchaStatus(message, state);
  }

  async function prepareAdminCaptcha({ force = false } = {}) {
    const field = $("#adminCaptchaField");
    const retry = $("#adminCaptchaRetryBtn");
    if (!field || !retry) return;
    field.hidden = !captchaRequiredForAuth;
    if (!captchaRequiredForAuth) return;
    retry.hidden = true;
    adminCaptchaToken = "";
    adminCaptchaSolvedAt = 0;
    if (!captchaSiteKey) {
      setAdminCaptchaStatus("站长尚未填写 Turnstile Site Key。", "missing");
      return;
    }
    if (force && adminCaptchaWidgetId !== null && window.turnstile?.remove) {
      try { window.turnstile.remove(adminCaptchaWidgetId); } catch {}
      adminCaptchaWidgetId = null;
      $("#adminTurnstileWidget")?.replaceChildren();
    }
    if (adminCaptchaWidgetId !== null && window.turnstile?.reset) {
      resetAdminCaptcha();
      return;
    }
    const request = ++adminCaptchaRenderRequest;
    setAdminCaptchaStatus("正在载入安全验证…", "loading");
    try {
      const turnstile = await ensureTurnstileApi();
      if (request !== adminCaptchaRenderRequest) return;
      const container = $("#adminTurnstileWidget");
      container.replaceChildren();
      setAdminCaptchaStatus("请完成下方人机验证。", "waiting");
      adminCaptchaWidgetId = turnstile.render(container, {
        sitekey: captchaSiteKey,
        action: "admin_reauth",
        theme: "auto",
        size: "flexible",
        appearance: "always",
        retry: "auto",
        "retry-interval": 8000,
        callback: token => {
          adminCaptchaToken = String(token || "");
          adminCaptchaSolvedAt = adminCaptchaToken ? Date.now() : 0;
          setAdminCaptchaStatus(adminCaptchaToken ? "验证完成，可以执行管理员操作。" : "没有取得有效验证令牌，请重试。", adminCaptchaToken ? "success" : "error");
          retry.hidden = Boolean(adminCaptchaToken);
        },
        "expired-callback": () => resetAdminCaptcha("验证已过期，请重新完成验证。"),
        "timeout-callback": () => resetAdminCaptcha("验证等待超时，请重新完成验证。"),
        "error-callback": code => {
          adminCaptchaToken = "";
          adminCaptchaSolvedAt = 0;
          setAdminCaptchaStatus(String(code || "").startsWith("1102") ? "当前域名尚未获得 Turnstile 授权。" : "安全验证加载失败，请重新加载。", "error");
          retry.hidden = false;
          console.warn("Admin Turnstile client error", code || "unknown");
          return true;
        }
      });
    } catch (error) {
      console.warn("Admin Turnstile unavailable", error);
      if (request !== adminCaptchaRenderRequest) return;
      setAdminCaptchaStatus("无法连接安全验证服务，请重新加载。", "error");
      retry.hidden = false;
    }
  }

  function freshAdminCaptchaToken() {
    if (!captchaRequiredForAuth) return undefined;
    if (!adminCaptchaToken || !adminCaptchaSolvedAt || Date.now() - adminCaptchaSolvedAt > captchaMaxAge) {
      resetAdminCaptcha("请先完成管理员人机验证。", "error");
      return null;
    }
    return adminCaptchaToken;
  }

  function setMode(nextMode) {
    mode = nextMode;
    loginCaptchaDemanded = false;
    const signup = mode === "signup";
    document.querySelectorAll("[data-auth-tab]").forEach(button => {
      button.classList.toggle("active", button.dataset.authTab === mode);
      button.setAttribute("aria-selected", String(button.dataset.authTab === mode));
    });
    $("#usernameField").hidden = !signup;
    $("#usernameField input").required = signup;
    $("#confirmPasswordField").hidden = !signup;
    $("#confirmPasswordField input").required = signup;
    $("#passwordStrength").hidden = !signup;
    $("#authTitle").textContent = signup ? "创建账户" : "登录";
    $("#authModeLead").textContent = signup ? "加入统一社区" : "欢迎回来";
    $("#authModeDescription").textContent = signup ? "设置昵称并完成安全验证，即可发帖、关注和私聊。" : "登录后继续参与社区讨论和好友私聊。";
    $("#authSubmit").textContent = signup ? "注册" : "登录";
    $("#authForm input[name=password]").autocomplete = signup ? "new-password" : "current-password";
    $("#resetPasswordBtn").hidden = signup;
    if (!signup) $("#resendEmailBtn").hidden = !pendingEmail;
    setAuthCaptchaPurpose(authNeedsCaptcha(mode) ? mode : "");
    updatePasswordStrength();
    setMessage($("#authError"));
    syncCaptchaSubmitState();
  }

  function updateAuthUI() {
    const signedIn = Boolean(user);
    const authGuest = $("#authGuest");
    const authRecovery = $("#authRecovery");
    const authUser = $("#authUser");
    const authButton = $("#authBtn");
    if (authGuest) authGuest.hidden = signedIn || recovering;
    if (authRecovery) authRecovery.hidden = !recovering;
    if (authUser) authUser.hidden = !signedIn || recovering;
    if ($("#drawerLoginBtn")) $("#drawerLoginBtn").hidden = signedIn || recovering;
    authButton?.classList.toggle("logged-in", signedIn);
    const buttonLabel = signedIn ? (profile?.username || user?.user_metadata?.username || "账户") : "登录";
    const buttonText = authButton?.querySelector("em");
    const legacyAvatar = authButton?.querySelector(":scope > span");
    if (buttonText) buttonText.textContent = buttonLabel;
    if (legacyAvatar) legacyAvatar.textContent = signedIn ? displayName().charAt(0).toUpperCase() : "♙";
    authButton?.setAttribute("aria-label", signedIn ? `打开 ${buttonLabel} 的账户` : "登录或注册");
    authButton?.setAttribute("title", signedIn ? `账户：${buttonLabel}` : "登录或注册");
    document.documentElement.dataset.authState = !initialized && client ? "restoring" : signedIn ? "signed-in" : "guest";
    $(".comments")?.classList.toggle("login-required", configured && !signedIn);
    if ($("#commentLoginTip")) $("#commentLoginTip").hidden = !configured || signedIn;
    if (signedIn) {
      const userAvatar = $("#userAvatar");
      if ($("#userName")) $("#userName").textContent = displayName();
      if ($("#userEmail")) $("#userEmail").textContent = user.email || "";
      if ($("#userUid")) $("#userUid").textContent = profile?.user_uid || "待分配";
      if (userAvatar) {
        userAvatar.textContent = displayName().charAt(0).toUpperCase();
        userAvatar.style.backgroundImage = profile?.avatar_url ? `url("${profile.avatar_url.replace(/["\\]/g, "")}")` : "";
        userAvatar.classList.toggle("has-image", Boolean(profile?.avatar_url));
      }
      if ($("#userRole")) $("#userRole").textContent = profile?.is_owner ? "永久站长 · 邮箱已验证" : profile?.is_admin ? "管理员 · 邮箱已验证" : "邮箱已验证";
      fillProfileForm($("#profileForm"));
    }
    updateProfilePage(signedIn);
  }

  function displayName() {
    return profile?.username || user?.user_metadata?.username || user?.email?.split("@")[0] || "用户";
  }

  function applyAvatar(target, name, avatarUrl) {
    if (!target) return;
    target.textContent = String(name || "用").charAt(0).toUpperCase();
    target.style.backgroundImage = avatarUrl ? `url("${avatarUrl.replace(/["\\]/g, "")}")` : "";
    target.classList.toggle("has-image", Boolean(avatarUrl));
  }

  function fillProfileForm(form) {
    if (!form || form.contains(document.activeElement)) return;
    if (form.elements.username) form.elements.username.value = displayName();
    if (form.elements.avatar_url) form.elements.avatar_url.value = profile?.avatar_url || "";
    if (!form.elements.display_title) return;
    form.elements.display_title.value = profile?.display_title || "社区成员";
    const locked = Boolean(profile?.title_locked && !profile?.is_admin);
    form.elements.display_title.readOnly = locked;
    form.elements.display_title.classList.toggle("title-locked", locked);
    form.elements.display_title.title = locked ? "该头衔由站长设置" : "";
  }

  let profileTarget = null;
  let publicProfileLookup = null;

  function memberRoute() {
    if (location.hash !== "#profile") return null;
    const raw = new URLSearchParams(location.search).get("member");
    if (raw === null) return null;
    return /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(raw) ? raw.toLowerCase() : false;
  }

  function setProfileTarget(target) {
    const own = target?.own === true;
    const changed = profileTarget?.id !== target?.id || profileTarget?.own !== target?.own;
    profileTarget = target;
    for (const selector of ["#profilePageEdit", "#profileTabBookmarks", "#profileTabSettings", "[data-profile-private]"]) {
      document.querySelectorAll(selector).forEach(node => { node.hidden = !own; });
    }
    const returnLink = $("#profilePageBackToMine");
    if (returnLink) returnLink.hidden = own;
    if ($("#profilePageEmail")) $("#profilePageEmail").textContent = own ? user?.email || "" : "";
    if (changed) {
      $("#profilePageUser")?.querySelectorAll("[data-profile-feed]").forEach(node => node.replaceChildren());
      selectProfileTab($("#profileTabOverview"));
    }
  }

  function fillProfileIdentity(record, name) {
    if ($("#profilePageName")) $("#profilePageName").textContent = name;
    if ($("#profilePageHandle")) $("#profilePageHandle").textContent = `@${name.replace(/\s+/g, "_")}`;
    if ($("#profilePageTitle")) $("#profilePageTitle").textContent = record?.display_title || "社区成员";
    if ($("#profilePageUid")) $("#profilePageUid").textContent = record?.user_uid || "待分配";
    if ($("#profilePageAdminBadge")) {
      $("#profilePageAdminBadge").hidden = !record?.is_admin && !record?.is_owner;
      $("#profilePageAdminBadge").textContent = record?.is_owner ? "永久站长" : "管理员";
      $("#profilePageAdminBadge").classList.toggle("is-owner", Boolean(record?.is_owner));
    }
    applyAvatar($("#profilePageAvatar"), name, record?.avatar_url || "");
  }

  function updateProfilePage(signedIn = Boolean(user)) {
    const guest = $("#profilePageGuest");
    const account = $("#profilePageUser");
    const state = $("#profilePageState");
    if (!guest || !account) return;
    const route = memberRoute();
    if (route !== null && route !== user?.id && state) {
      guest.hidden = true;
      governanceRequest++;
      if (publicProfileLookup?.id !== route) {
        const request = { id: route, pending: Boolean(route), record: null };
        publicProfileLookup = request;
        if (route) getPublicProfile(route).then(record => {
          if (record?.id === route) request.record = record;
        }, () => {}).finally(() => {
          request.pending = false;
          if (publicProfileLookup === request && memberRoute() === route && user?.id !== route) updateProfilePage();
        });
      }
      const { record, pending } = publicProfileLookup;
      account.hidden = !record;
      state.hidden = Boolean(record);
      setProfileTarget(record ? { ...record, own: false } : null);
      syncOwnAnnouncement();
      if (!record) {
        $("#profilePageStateTitle").textContent = pending ? "正在加载个人主页…" : "无法查看此主页";
        $("#profilePageStateCopy").textContent = pending ? "正在读取公开资料。" : "这个用户不存在，或暂时无法访问。";
        return;
      }
      fillProfileIdentity(record, record.username || "社区用户");
      displayProfileAnnouncement(record.announcement, false);
      renderProfileFeed();
      return;
    }
    publicProfileLookup = null;
    if (state) state.hidden = true;
    guest.hidden = signedIn;
    account.hidden = !signedIn;
    const record = announcementProfileId === user?.id ? profile : null;
    setProfileTarget(signedIn && user ? { ...record, id: user.id, own: true } : null);
    syncOwnAnnouncement();
    if (!signedIn) {
      governanceRequest++;
      return;
    }

    fillProfileIdentity(record, record?.username || user?.user_metadata?.username || user?.email?.split("@")[0] || "用户");
    fillProfileForm($("#profilePageForm"));
    const writeArticle = $("#profileWriteArticle");
    const createHint = $("#profileCreateHint");
    if (writeArticle) writeArticle.hidden = !profile?.is_admin;
    if (createHint) createHint.textContent = profile?.is_admin ? "管理文章与草稿，或去社区分享近况。" : "你可以发布社区动态；博客文章由管理员发布。";
    renderProfileFeed();
    syncOwnGovernanceStatus();
  }

  const announcementLimit = 120;
  const emptyAnnouncement = "还没写公告，去设置里写一句";
  function displayProfileAnnouncement(value, own) {
    const text = String(value ?? "").trim();
    const display = $("#profileAnnouncement");
    if (!display) return;
    display.textContent = text || (own ? emptyAnnouncement : "暂未发布个人公告。");
    display.classList.toggle("is-empty", !text);
  }
  function updateAnnouncementCount() {
    const form = $("#profileAnnouncementForm");
    const count = $("#profileAnnouncementCount");
    if (form && count) count.textContent = `${form.elements.announcement.value.length} / ${announcementLimit}`;
  }

  function syncOwnAnnouncement() {
    const form = $("#profileAnnouncementForm");
    if (!form) return;
    const id = user?.id || null;
    const previousAccount = announcementDraftId !== id;
    const loaded = id !== null && announcementProfileId === id;
    const hasAnnouncement = loaded && Object.prototype.hasOwnProperty.call(profile || {}, "announcement");
    const available = hasAnnouncement && profileTarget?.own === true;
    const value = hasAnnouncement ? String(profile.announcement ?? "") : "";
    const textarea = form.elements.announcement;
    if (previousAccount) {
      announcementDraftId = id;
      announcementSubmission = null;
      setMessage($("#profileAnnouncementMessage"));
    }
    if (previousAccount || textarea.value === announcementDraftBaseline) textarea.value = value;
    announcementDraftBaseline = value;
    textarea.disabled = !available;
    setBusy(form.querySelector('button[type="submit"]'), Boolean(announcementSubmission), "保存中…", "保存公告");
    form.querySelector('button[type="submit"]').disabled ||= !available;
    $("#profileAnnouncementHint").textContent = available || !id
      ? "公告会显示在个人主页和公开资料卡中。"
      : loaded ? "公告功能尚未启用或暂不可用。" : "正在加载公告…";
    if (profileTarget?.own) displayProfileAnnouncement(value, true);
    updateAnnouncementCount();
  }

  function optionalAnnouncementError(error) {
    if (!error) return false;
    const description = String(error.message || "") + " " + String(error.details || "");
    return error.code === "42501" ||
      (/\bannouncement\b/i.test(description) && /42703|PGRST204|column|schema cache/i.test(`${error.code} ${description}`));
  }

  async function readProfileWithAnnouncement(columns, id) {
    const read = fields => client.from("profiles").select(fields).eq("id", id).maybeSingle();
    const result = await read(columns + ",announcement");
    return optionalAnnouncementError(result.error) ? read(columns) : result;
  }

  async function saveAnnouncement(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const textarea = form.elements.announcement;
    const message = $("#profileAnnouncementMessage");
    const id = user?.id;
    if (!client || !id || announcementProfileId !== id || !profileTarget?.own || announcementSubmission || textarea.disabled) return;
    const draft = textarea.value;
    if (draft.length > announcementLimit) {
      setMessage(message, "公告最多 120 字。");
      return;
    }
    const submission = { id };
    announcementSubmission = submission;
    setMessage(message);
    syncOwnAnnouncement();
    try {
      const { data, error } = await client.from("profiles")
        .update({ announcement: draft.trim() || null }).eq("id", id)
        .select("announcement").maybeSingle();
      if (announcementSubmission !== submission || user?.id !== id) return;
      if (error) {
        setMessage(message, optionalAnnouncementError(error) ? "公告暂无法保存，请联系站长检查公告权限或数据库配置。" : friendlyError(error));
        return;
      }
      if (!data) {
        setMessage(message, "没有可更新的个人资料。请重新登录后再试。");
        return;
      }
      profile = { ...profile, announcement: data.announcement };
      announcementWriteVersion++;
      if (textarea.value === draft) textarea.value = data.announcement ?? "";
      setMessage(message, "已保存", "success");
      notify("公告已保存");
    } catch (error) {
      if (announcementSubmission === submission && user?.id === id) setMessage(message, friendlyError(error));
    } finally {
      if (announcementSubmission === submission) {
        announcementSubmission = null;
        syncOwnAnnouncement();
      }
    }
  }

  const profileShortDate = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit"
  });
  const profileDay = date => Number.isFinite(date.getTime()) ? profileShortDate.format(date) : "";

  function renderProfileFeed() {
    const account = $("#profilePageUser");
    const count = $("#profileArticleCount");
    const target = profileTarget;
    if (!target || !account || account.hidden || !count) return;
    const { articles = [], logs = [] } = window.blogArticles?.profileFeed(target) || {};
    if ($("#profile.active")) void window.loadForumProfileFeed?.(target.id);
    const { ownThreads, bookmarks, pending } = window.getForumProfileFeed?.(target.id, target.own ? user?.id : null) || {};
    count.textContent = articles.length;
    const activityCount = $("#profileActivityCount");
    if (activityCount) activityCount.textContent = ownThreads && !pending ? logs.length + ownThreads.length : "—";
    const panel = account.querySelector('[role="tabpanel"]:not([hidden]) [data-profile-feed]');
    if (!panel) return;
    const links = window.blogContentLinks;
    const kind = panel.dataset.profileFeed;
    const publication = post => ({
      title: post.title, summary: post.desc, date: post.date, category: post.type || "文章", href: links.article(post)
    });
    const topic = post => ({
      title: post.title || `收藏的帖子 #${post.id}`,
      summary: post.content ? window.forumThreadExcerpt?.(post.content) : "",
      date: post.created_at, category: "帖子", href: links.thread(post.id)
    });
    const newest = entries => entries.sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
    const topics = newest((ownThreads || []).map(topic));
    const allArticles = articles.map(publication);
    const mixed = newest([...allArticles.slice(0, topics.length ? 5 : 6), ...topics.slice(0, allArticles.length ? 5 : 6)]).slice(0, 6);
    const emptyRecent = pending ? "正在加载近期内容…" : "暂未发布内容。";
    const feeds = {
      overview: { rows: mixed, empty: emptyRecent },
      activity: { rows: newest([...logs.map(publication), ...topics]), empty: emptyRecent },
      articles: { rows: allArticles, empty: "还没有发布过文章。" },
      threads: { rows: topics, empty: pending ? "正在加载帖子…" : ownThreads ? "还没有近期帖子。" : "暂时无法读取近期帖子，请稍后再看。" },
      bookmarks: { rows: (bookmarks || []).map(topic), empty: bookmarks ? "你还没有收藏社区帖子。" : "暂时无法读取收藏，请稍后再看。" }
    };
    const { rows, empty } = feeds[kind];
    if (!rows.length) {
      const notice = document.createElement("p");
      notice.className = "profile-feed-empty";
      notice.textContent = empty;
      panel.replaceChildren(notice);
      return;
    }

    // Keep an active card focused through a refresh of the shared feed.
    const focusHref = panel.contains(document.activeElement) ? document.activeElement.href : "";
    const fragment = document.createDocumentFragment();
    rows.forEach(row => {
      const card = document.createElement("a");
      card.className = "post-card profile-content-card";
      card.href = row.href;
      const meta = document.createElement("span");
      const category = document.createElement("span");
      const date = document.createElement("time");
      const heading = document.createElement("h3");
      const dateValue = new Date(row.date ?? NaN);
      category.textContent = row.category;
      date.textContent = profileDay(dateValue);
      if (date.textContent) date.dateTime = dateValue.toISOString();
      meta.className = "profile-content-meta";
      meta.append(category, date);
      heading.textContent = row.title;
      card.append(meta, heading);
      if (row.summary) {
        const summary = document.createElement("p");
        summary.textContent = row.summary;
        card.append(summary);
      }
      fragment.append(card);
    });
    panel.replaceChildren(fragment);
    if (focusHref) Array.from(panel.children).find(card => card.href === focusHref)?.focus({ preventScroll: true });
  }

  function syncProfileIndicator(tab = $(".profile-tab-list [aria-selected='true']")) {
    const track = $(".profile-tab-list");
    if (!track || !tab?.offsetWidth) return;
    track.style.setProperty("--profile-tab-x", `${tab.offsetLeft + (tab.offsetWidth - 28) / 2}px`);
  }

  function selectProfileTab(tab, { focus = false } = {}) {
    if (!tab || tab.hidden) return;
    const track = tab.parentElement;
    track.querySelectorAll('[role="tab"]').forEach(button => {
      const active = button === tab;
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
      document.getElementById(button.getAttribute("aria-controls")).hidden = !active;
    });
    syncProfileIndicator(tab);
    if (focus) {
      tab.focus({ preventScroll: true });
      const scroller = track.parentElement;
      if (tab.offsetLeft < scroller.scrollLeft) scroller.scrollLeft = tab.offsetLeft;
      const right = tab.offsetLeft + tab.offsetWidth - scroller.clientWidth;
      if (right > scroller.scrollLeft) scroller.scrollLeft = right;
    }
    renderProfileFeed();
  }

  function initProfileTabs() {
    const track = $(".profile-tab-list");
    if (!track) return;
    track.addEventListener("click", event => selectProfileTab(event.target.closest('[role="tab"]'), { focus: true }));
    track.addEventListener("keydown", event => {
      const tabs = Array.from(track.querySelectorAll('[role="tab"]:not([hidden])'));
      const index = tabs.indexOf(event.target);
      if (index < 0) return;
      const targets = { ArrowRight: tabs[(index + 1) % tabs.length], ArrowLeft: tabs[(index + tabs.length - 1) % tabs.length], Home: tabs[0], End: tabs[tabs.length - 1] };
      if (!targets[event.key]) return;
      event.preventDefault();
      selectProfileTab(targets[event.key], { focus: true });
    });
    $("#profilePageEdit").addEventListener("click", () => selectProfileTab($("#profileTabSettings"), { focus: true }));
    $("#profileWriteActivity").addEventListener("click", () => {
      if (window.blogUI) window.blogUI.navigate("forum", { animate: false, restoreScroll: false });
      else window.showPage?.("forum", true);
      $("#newThreadBtn")?.click();
    });
    if (window.ResizeObserver) new ResizeObserver(() => syncProfileIndicator()).observe(track);
    else window.addEventListener("resize", () => syncProfileIndicator());
    const count = $("#postStat");
    if (count) new MutationObserver(renderProfileFeed).observe(count, { childList: true });
    window.addEventListener("blog-profile-feed-change", renderProfileFeed);
    const syncRoute = () => { if (location.hash === "#profile" || profileTarget?.own === false) updateProfilePage(); };
    window.addEventListener("popstate", syncRoute);
    window.addEventListener("hashchange", syncRoute);
    window.addEventListener("blog-page-change", syncRoute);
  }

  async function syncOwnGovernanceStatus() {
    const copy = $("#profileModerationCopy");
    const badge = $("#profileModerationStatus");
    const appeal = $("#profileAppealBtn");
    if (!copy || !badge || !appeal || !user) return;
    const request = ++governanceRequest;
    const activeUser = user.id;
    const status = await getMyGovernanceStatus();
    if (request !== governanceRequest || user?.id !== activeUser) return;
    const restricted = Boolean(status?.restricted ?? status?.banned);
    badge.textContent = restricted ? "受限" : "正常";
    badge.classList.toggle("restricted", restricted);
    badge.classList.toggle("normal", !restricted);
    if (!restricted) {
      copy.textContent = "账号状态正常，可以参与博客评论、社区发帖与回复。";
      appeal.hidden = true;
      return;
    }
    const until = status.restricted_until || status.banned_until;
    const limit = until ? `限制至 ${new Date(until).toLocaleString("zh-CN", { hour12: false })}` : "永久限制";
    copy.textContent = `${limit}。原因：${status.restriction_reason || status.reason || "违反社区规范"}${status.pending_appeal ? "。申诉正在处理中" : ""}`;
    appeal.hidden = Boolean(status.pending_appeal);
    appeal.textContent = status.pending_appeal ? "申诉处理中" : "提交申诉";
  }

  async function refreshProfile() {
    const request = ++profileRequest;
    if (!client || !user) {
      profile = null;
      announcementProfileId = null;
      updateAuthUI();
      window.dispatchEvent(new CustomEvent("blog-auth-change", { detail: { user, profile } }));
      return;
    }
    const id = user.id;
    const writeVersion = announcementWriteVersion;
    const fields = "user_uid,username,avatar_url,display_title,title_locked,is_admin,is_owner";
    let result = await readProfileWithAnnouncement(fields, id);
    if (result.error) {
      await new Promise(resolve => setTimeout(resolve, 350));
      if (request !== profileRequest || user?.id !== id) return;
      result = await readProfileWithAnnouncement(fields, id);
    }
    if (result.error && /is_owner/i.test(result.error.message || "")) {
      result = await readProfileWithAnnouncement("user_uid,username,avatar_url,display_title,title_locked,is_admin", id);
    }
    if (result.error && /title_locked|column.*profiles/i.test(result.error.message || "")) {
      result = await readProfileWithAnnouncement("user_uid,username,avatar_url,display_title,is_admin", id);
    }
    if (request !== profileRequest || user?.id !== id) return;
    if (result.error) notify("用户资料读取失败，请稍后重试");
    const newerAnnouncement = announcementProfileId === id && writeVersion !== announcementWriteVersion
      ? { announcement: profile.announcement } : {};
    profile = result.data || { username: user.user_metadata?.username, is_admin: false };
    Object.assign(profile, newerAnnouncement);
    announcementProfileId = id;
    updateAuthUI();
    window.dispatchEvent(new CustomEvent("blog-auth-change", { detail: { user, profile } }));
  }

  function openAuth(nextMode = "login") {
    if (!configured) return notify("登录服务尚未配置");
    if (!client) return notify("登录组件加载失败，请刷新页面后重试");
    if (user && !recovering && window.matchMedia("(min-width: 1024px)").matches && window.blogUI?.navigate) {
      window.blogUI.navigate("profile", { focus: true });
      return;
    }
    if (!user && !recovering && !authRequestInFlight) setMode(nextMode);
    updateAuthUI();
    const dialog = $("#authDialog");
    if (window.blogUI?.openDialog) window.blogUI.openDialog(dialog);
    else if (!dialog?.open) dialog?.showModal();
  }

  function applySession(session, event = "SESSION_RESTORED") {
    lastAuthEvent = event;
    user = session?.user || null;
    if (session?.access_token) client?.realtime?.setAuth?.(session.access_token);
    if (event === "SIGNED_IN" || event === "PASSWORD_RECOVERY") clearAuthTokensFromUrl();
    if (event === "PASSWORD_RECOVERY") {
      recovering = true;
      if ($("#authTitle")) $("#authTitle").textContent = "设置新密码";
      openAuth();
    } else if (event === "SIGNED_OUT") {
      recovering = false;
    }
    updateAuthUI();
  }

  async function init() {
    bindEvents();
    updateAuthUI();
    if (!client) {
      initialized = true;
      return;
    }

    const returnError = callbackError();
    if (returnError) {
      clearAuthTokensFromUrl();
      setMode("login");
      setMessage($("#authError"), friendlyError(returnError));
      openAuth();
    }

    client.auth.onAuthStateChange((event, session) => {
      authEventSequence++;
      if (event === "INITIAL_SESSION") initialized = true;
      applySession(session, event);
      setTimeout(async () => {
        await refreshProfile();
        if (window.renderComments && window.currentPost) window.renderComments();
      }, 0);
    });

    const sequenceBeforeRestore = authEventSequence;
    try {
      const { data, error } = await withTimeout(client.auth.getSession());
      if (error) notify(friendlyError(error, "登录状态读取失败"));
      if (authEventSequence === sequenceBeforeRestore) applySession(data?.session || null);
    } catch (error) {
      notify(friendlyError(error, "登录状态读取超时，请检查网络"));
    }
    initialized = true;
    updateAuthUI();
    if (!storagePersistent) notify("浏览器阻止了本地存储，刷新页面后可能需要重新登录");
    await refreshProfile();
  }

  function navigateToLogin(mode) {
    const root = window.blogContentLinks?.rootUrl() || new URL("./", location.href);
    const login = new URL("login.html", root);
    const path = location.pathname.startsWith(root.pathname) ? location.pathname.slice(root.pathname.length) : "";
    const params = new URLSearchParams(location.search);
    const key = params.get("key") || "", threadId = params.get("id") || "";
    let readingPath = "";
    if (document.body.dataset.readerKind) {
      if (/^(?:articles\/[a-z\d-]+|threads\/\d+)\.html$/.test(path)) readingPath = path;
      else if (path === "article.html" && /^[a-z\d-]+$/.test(key)) readingPath = path + "?key=" + key;
      else if (path === "thread.html" && /^\d+$/.test(threadId)) readingPath = path + "?id=" + threadId;
    }
    const hash = /^#(?:home|forum|messages|notifications|profile|projects|friends|about|admin)$/.test(location.hash) ? location.hash : "#home";
    login.searchParams.set("next", readingPath || hash);
    if (mode === "signup") login.searchParams.set("mode", "signup");
    location.assign(login.href);
  }

  function bindEvents() {
    $("#authBtn")?.addEventListener("click", event => {
      if (!user || recovering) {
        if (!recovering && event.currentTarget.hasAttribute("data-login-entry")) navigateToLogin("login");
        else openAuth("login");
        return;
      }
      if (window.matchMedia("(min-width: 1024px)").matches && window.blogUI?.navigate) {
        window.blogUI.navigate("profile", { focus: true });
        return;
      }
      openAuth();
    });
    document.addEventListener("click", event => {
      const authTrigger = event.target.closest("[data-open-auth]");
      if (authTrigger) {
        const mode = authTrigger.dataset.authMode || "login";
        if (!user && !recovering && authTrigger.hasAttribute("data-login-entry")) navigateToLogin(mode);
        else openAuth(mode);
      }
      const toggle = event.target.closest("[data-toggle-password]");
      if (toggle) togglePassword(toggle);
    });
    $(".auth-tabs").addEventListener("click", event => {
      const tab = event.target.closest("[data-auth-tab]");
      if (tab && !authRequestInFlight && tab.dataset.authTab !== mode) setMode(tab.dataset.authTab);
    });
    $("#authForm").addEventListener("submit", handleAuth);
    $("#newPasswordForm").addEventListener("submit", updatePassword);
    $("#profileForm").addEventListener("submit", updateProfile);
    $("#accountPasswordForm").addEventListener("submit", updateAccountPassword);
    $("#profilePageForm")?.addEventListener("submit", updateProfile);
    $("#profileAnnouncementForm")?.addEventListener("input", updateAnnouncementCount);
    $("#profileAnnouncementForm")?.addEventListener("submit", saveAnnouncement);
    initProfileTabs();
    $("#profilePagePasswordForm")?.addEventListener("submit", updateAccountPassword);
    $("#resetPasswordBtn").addEventListener("click", resetPassword);
    $("#resendEmailBtn").addEventListener("click", resendVerification);
    $("#captchaRetryBtn").addEventListener("click", () => prepareAuthCaptcha({ force: true }));
    $("#adminCaptchaRetryBtn")?.addEventListener("click", () => prepareAdminCaptcha({ force: true }));
    $("#logoutBtn").addEventListener("click", () => logout("local"));
    $("#logoutAllBtn").addEventListener("click", () => logout("global"));
    $("#profilePageLogoutBtn")?.addEventListener("click", event => logout("local", event.currentTarget));
    $("#profilePageLogoutAllBtn")?.addEventListener("click", event => logout("global", event.currentTarget));
    $("#authForm input[name=password]").addEventListener("input", updatePasswordStrength);
    $("#authDialog").addEventListener("click", event => {
      if (event.target === $("#authDialog")) {
        if (window.closeDialog) window.closeDialog($("#authDialog")); else $("#authDialog").close();
      }
    });
    $("#authDialog").addEventListener("close", () => {
      if ($("#authDialog").open) return;
      loginCaptchaDemanded = false;
      setAuthCaptchaPurpose("");
    });
  }

  function togglePassword(button) {
    const input = button.parentElement.querySelector("input");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    button.textContent = show ? "隐藏" : "显示";
    button.setAttribute("aria-label", show ? "隐藏密码" : "显示密码");
  }

  async function handleAuth(event) {
    event.preventDefault();
    if (!client || authRequestInFlight) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email")).trim().toLowerCase();
    const password = String(data.get("password"));
    const confirmation = String(data.get("confirmPassword") || "");
    const username = String(data.get("username") || "").trim();

    setMessage($("#authError"));
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }
    if (mode === "signup" && (username.length < 2 || username.length > 20)) {
      return setMessage($("#authError"), "昵称需要包含 2–20 个字符");
    }
    if (mode === "signup" && password !== confirmation) {
      return setMessage($("#authError"), "两次输入的密码不一致");
    }
    const submittedMode = mode;
    const submittedCaptchaToken = freshAuthCaptchaToken(submittedMode, submittedMode === "signup" ? "注册" : "登录");
    if (submittedCaptchaToken === null) return;
    if (!authNeedsCaptcha(submittedMode)) setAuthCaptchaPurpose("");

    const button = $("#authSubmit");
    let captchaResetMessage = "验证已刷新，请重新完成验证。";
    let captchaResetState = "waiting";
    setBusy(button, true, "请稍候…", mode === "signup" ? "注册" : "登录");
    lockAuthRequest(true);
    const handleCaptchaRejection = (error) => {
      if (!isCaptchaVerificationError(error)) return false;
      if (submittedMode === "login" && !submittedCaptchaToken) {
        if ($("#authDialog").open) {
          loginCaptchaDemanded = true;
          setAuthCaptchaPurpose("login");
          setMessage($("#authError"), "需要完成人机验证才能登录。请验证后再试。");
        }
      } else {
        captchaResetMessage = "服务端未接受此次验证，组件已刷新，请重新验证。";
        captchaResetState = "error";
        setMessage($("#authError"), "服务器没有接受这次验证，请重新完成人机验证后再试。");
      }
      return true;
    };
    try {
      const result = submittedMode === "signup"
        ? await withTimeout(client.auth.signUp({
            email, password,
            options: {
              data: { username },
              emailRedirectTo: authRedirectUrl(),
              captchaToken: submittedCaptchaToken
            }
          }))
        : await withTimeout(client.auth.signInWithPassword({
            email, password,
            ...(submittedCaptchaToken ? { options: { captchaToken: submittedCaptchaToken } } : {})
          }));

      if (result.error) {
        if (handleCaptchaRejection(result.error)) return;
        if (/email not confirmed/i.test(result.error.message || "")) {
          pendingEmail = email;
          authStorage.setItem("yu-pending-email", email);
          $("#resendEmailBtn").hidden = false;
        }
        return setMessage($("#authError"), friendlyError(result.error));
      }
      if (submittedMode === "signup" && !result.data.session) {
        pendingEmail = email;
        authStorage.setItem("yu-pending-email", email);
        $("#resendEmailBtn").hidden = false;
        setMessage($("#authError"), "验证邮件已发送，请打开邮箱完成验证后再登录", "success");
      } else {
        pendingEmail = "";
        authStorage.removeItem("yu-pending-email");
        form.reset();
        if (window.closeDialog) window.closeDialog($("#authDialog")); else $("#authDialog").close();
        notify(submittedMode === "signup" ? "账户创建成功" : "登录成功");
      }
    } catch (error) {
      setMessage($("#authError"), friendlyError(error));
    } finally {
      setBusy(button, false, "", mode === "signup" ? "注册" : "登录");
      if (submittedCaptchaToken && authCaptchaPurpose === submittedMode && $("#authDialog").open) resetAuthCaptcha(captchaResetMessage, captchaResetState);
      lockAuthRequest(false);
    }
  }

  async function resendVerification() {
    if (!client || authRequestInFlight) return;
    const email = $("#authForm input[name=email]").value.trim().toLowerCase() || pendingEmail;
    if (!email) return setMessage($("#authError"), "请先填写注册邮箱");
    const submittedCaptchaToken = freshAuthCaptchaToken("resend", "重新发送验证邮件");
    if (submittedCaptchaToken === null) return;
    const button = $("#resendEmailBtn");
    let captchaResetMessage = "验证已刷新，请重新完成验证。";
    let captchaResetState = "waiting";
    setBusy(button, true, "正在发送…", "重新发送验证邮件");
    lockAuthRequest(true);
    try {
      const { error } = await withTimeout(client.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: authRedirectUrl(), captchaToken: submittedCaptchaToken }
      }));
      if (isCaptchaVerificationError(error)) {
        captchaResetMessage = "服务端未接受此次验证，组件已刷新，请重新验证。";
        captchaResetState = "error";
        return setMessage($("#authError"), "验证令牌未被服务器接受，请重新完成人机验证后再试");
      }
      if (error) return setMessage($("#authError"), friendlyError(error));
      setMessage($("#authError"), "验证邮件已重新发送，请检查收件箱和垃圾邮件", "success");
    } catch (error) {
      setMessage($("#authError"), friendlyError(error));
    } finally {
      setBusy(button, false, "", "重新发送验证邮件");
      if (submittedCaptchaToken && authCaptchaPurpose === "resend") resetAuthCaptcha(captchaResetMessage, captchaResetState);
      lockAuthRequest(false);
    }
  }

  async function resetPassword() {
    if (!client || authRequestInFlight) return;
    const emailInput = $("#authForm input[name=email]");
    const email = emailInput.value.trim().toLowerCase();
    setMessage($("#authError"));
    if (!email || !emailInput.checkValidity()) {
      emailInput.reportValidity();
      return setMessage($("#authError"), "请先填写正确的邮箱地址");
    }
    const submittedCaptchaToken = freshAuthCaptchaToken("reset", "发送重置邮件");
    if (submittedCaptchaToken === null) return;
    let captchaResetMessage = "验证已刷新，请重新完成验证。";
    let captchaResetState = "waiting";
    $("#resetPasswordBtn").disabled = true;
    $("#resetPasswordBtn").textContent = "正在发送…";
    lockAuthRequest(true);
    try {
      const { error } = await withTimeout(client.auth.resetPasswordForEmail(email, {
        redirectTo: authRedirectUrl(),
        captchaToken: submittedCaptchaToken
      }));
      if (isCaptchaVerificationError(error)) {
        captchaResetMessage = "服务端未接受此次验证，组件已刷新，请重新验证。";
        captchaResetState = "error";
        return setMessage($("#authError"), "验证令牌未被服务器接受，请重新完成人机验证后再试");
      }
      if (error) return setMessage($("#authError"), friendlyError(error));
      setMessage($("#authError"), "重置邮件已发送，请检查收件箱和垃圾邮件", "success");
    } catch (error) {
      setMessage($("#authError"), friendlyError(error));
    } finally {
      $("#resetPasswordBtn").disabled = false;
      $("#resetPasswordBtn").textContent = "忘记密码？";
      if (submittedCaptchaToken && authCaptchaPurpose === "reset") resetAuthCaptcha(captchaResetMessage, captchaResetState);
      lockAuthRequest(false);
    }
  }

  async function updatePassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get("password"));
    const confirmation = String(data.get("confirmPassword"));
    setMessage($("#recoveryError"));
    if (!form.checkValidity()) return form.reportValidity();
    if (password !== confirmation) {
      return setMessage($("#recoveryError"), "两次输入的密码不一致");
    }
    const button = form.querySelector(".primary-btn");
    setBusy(button, true, "正在更新…", "更新密码");
    try {
      const { error } = await withTimeout(client.auth.updateUser({ password }));
      if (error) return setMessage($("#recoveryError"), friendlyError(error));
      recovering = false;
      form.reset();
      updateAuthUI();
      if (window.closeDialog) window.closeDialog($("#authDialog")); else $("#authDialog").close();
      notify("密码已更新，请妥善保管");
    } catch (error) {
      setMessage($("#recoveryError"), friendlyError(error));
    } finally {
      setBusy(button, false, "", "更新密码");
    }
  }

  async function logout(scope = "local", sourceButton = null) {
    const button = sourceButton || (scope === "global" ? $("#logoutAllBtn") : $("#logoutBtn"));
    button.disabled = true;
    try {
      const { error } = await withTimeout(client.auth.signOut({ scope }));
      if (error) return notify(friendlyError(error, "退出失败"));
      if ($("#authDialog").open) {
        if (window.closeDialog) window.closeDialog($("#authDialog")); else $("#authDialog").close();
      }
      notify("已退出登录");
    } finally {
      button.disabled = false;
    }
  }

  async function listComments(postId) {
    if (!client) return null;
    const { data, error } = await client.from("comments")
      .select("id,content,likes,created_at,author_id,profiles(username)")
      .eq("post_id", postId)
      .order("created_at", { ascending: false });
    if (error) {
      notify("评论加载失败：" + friendlyError(error));
      return [];
    }
    return (data || []).map(comment => ({
      id: comment.id,
      name: comment.profiles?.username || "博客读者",
      text: comment.content,
      time: new Date(comment.created_at).toLocaleString("zh-CN", { hour12: false }),
      likes: comment.likes,
      own: user?.id === comment.author_id
    }));
  }

  async function addComment(postId, content) {
    if (!client || !user) {
      openAuth();
      return false;
    }
    const cleanContent = String(content).trim();
    if (!cleanContent || cleanContent.length > 500) return false;
    const { error } = await client.from("comments").insert({
      post_id: postId, author_id: user.id, content: cleanContent
    });
    if (error) notify("评论发表失败：" + friendlyError(error));
    return !error;
  }

  async function likeComment(id) {
    if (!client || !user) {
      openAuth();
      return false;
    }
    const { error } = await client.rpc("increment_comment_likes", { comment_id: id });
    if (error) notify("点赞失败：" + friendlyError(error));
    return !error;
  }

  async function deleteComment(id) {
    if (!client || !user) return false;
    const { error } = await client.from("comments").delete().eq("id", id);
    if (error) notify("删除失败：" + friendlyError(error));
    return !error;
  }

  async function updateProfile(event) {
    event.preventDefault();
    if (!client || !user) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const username = String(data.get("username") || "").trim();
    const avatarUrl = String(data.get("avatar_url") || "").trim();
    const displayTitle = String(data.get("display_title") || "社区成员");
    const message = form.id === "profilePageForm" ? $("#profilePageError") : $("#profileError");
    setMessage(message);
    if (!form.checkValidity()) return form.reportValidity();
    if (username.length < 2 || username.length > 20) {
      return setMessage(message, "昵称需要包含 2–20 个字符");
    }
    if (displayTitle.length < 1 || displayTitle.length > 30) {
      return setMessage(message, "社区称号长度需为 1–30 个字符");
    }
    if (avatarUrl) {
      try {
        if (!/^https?:$/.test(new URL(avatarUrl).protocol)) throw new Error();
      } catch {
        return setMessage(message, "头像地址必须是有效的 HTTP 或 HTTPS 图片链接");
      }
    }
    const button = form.querySelector(".primary-btn");
    setBusy(button, true, "正在保存…", "保存个人资料");
    try {
      const updates = { username, avatar_url: avatarUrl || null };
      if (!profile?.title_locked || profile?.is_admin) updates.display_title = displayTitle;
      const { error } = await client.from("profiles")
        .update(updates)
        .eq("id", user.id);
      if (error) return setMessage(message, friendlyError(error));
      await client.auth.updateUser({ data: { username } });
      await refreshProfile();
      setMessage(message, "个人资料已保存", "success");
    } catch (error) {
      setMessage(message, friendlyError(error));
    } finally {
      setBusy(button, false, "", "保存个人资料");
    }
  }

  async function updateAccountPassword(event) {
    event.preventDefault();
    if (!client || !user) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get("password") || "");
    const confirmation = String(data.get("confirmPassword") || "");
    const message = form.id === "profilePagePasswordForm" ? $("#profilePagePasswordError") : $("#accountPasswordError");
    setMessage(message);
    if (!form.checkValidity()) return form.reportValidity();
    if (password !== confirmation) {
      return setMessage(message, "两次输入的密码不一致");
    }
    const button = form.querySelector(".primary-btn");
    setBusy(button, true, "正在更新…", "更新密码");
    try {
      const { error } = await withTimeout(client.auth.updateUser({ password }));
      if (error) return setMessage(message, friendlyError(error));
      form.reset();
      setMessage(message, "密码已更新，请使用新密码登录", "success");
    } catch (error) {
      setMessage(message, friendlyError(error));
    } finally {
      setBusy(button, false, "", "更新密码");
    }
  }

  function updatePasswordStrength() {
    const meter = $("#passwordStrength");
    if (!meter || mode !== "signup") return;
    const password = $("#authForm input[name=password]").value;
    let score = 0;
    if (password.length >= 8) score++;
    if (password.length >= 12) score++;
    if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
    if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score++;
    const levels = [
      ["0%", "#bd3f49", "请输入密码"],
      ["25%", "#d85f4b", "较弱"],
      ["50%", "#d39a35", "一般"],
      ["75%", "#5d9f66", "良好"],
      ["100%", "#2f9f65", "很强"]
    ];
    meter.style.setProperty("--strength", levels[score][0]);
    meter.style.setProperty("--strength-color", levels[score][1]);
    meter.querySelector("em").textContent = levels[score][2];
  }

  async function readPublicPosts(id = null) {
    if (!configured) return { rows: null, error: "文章服务未配置，请联系站长。" };
    if (id !== null && (!Number.isSafeInteger(Number(id)) || Number(id) < 1)) return { rows: null, error: "文章编号无效。" };
    const controller = new AbortController();
    let timer;
    try {
      const url = new URL("/rest/v1/posts", config.supabaseUrl);
      const feedFields = "id,title,description,type,tags,read_time,published_at";
      url.search = new URLSearchParams({
        select: id === null ? feedFields : `${feedFields},lead,body`,
        status: "eq.published",
        ...(id === null ? { order: "published_at.desc" } : { id: `eq.${Number(id)}`, limit: "1" })
      });
      // Published content is public. Never make it wait for session recovery,
      // an auth lock, or the publisher's local credentials. RLS still applies.
      const request = (async () => {
        const response = await fetch(url, {
          headers: { apikey: config.supabasePublishableKey, Accept: "application/json" },
          credentials: "omit", cache: "no-store", signal: controller.signal
        });
        if (!response.ok) return { rows: null, error: response.status === 401 || response.status === 403
          ? "暂时没有公开读取权限，请联系站长检查文章访问设置。"
          : "文章服务暂时不可用，请稍后重试。" };
        const rows = await response.json();
        if (!Array.isArray(rows)) return { rows: null, error: "文章服务返回异常，请稍后重试。" };
        return { rows, error: "" };
      })();
      const timeout = new Promise(resolve => {
        timer = setTimeout(() => {
          resolve({ rows: null, error: "连接文章服务超时，请检查网络后重新加载。" });
          controller.abort();
        }, 12000);
      });
      return await Promise.race([request, timeout]);
    } catch {
      return { rows: null, error: "无法连接文章服务，请检查网络后重新加载。" };
    } finally {
      clearTimeout(timer);
    }
  }

  async function listPublishedPosts() {
    const result = await readPublicPosts();
    return result.rows;
  }

  async function listAllPosts() {
    lastAdminPostsError = "";
    if (!client || !profile?.is_admin) {
      lastAdminPostsError = "文章服务尚未就绪或管理员权限未确认";
      return [];
    }
    const { data, error } = await client.from("posts")
      .select("id,title,description,type,tags,read_time,lead,body,status,published_at,updated_at")
      .order("updated_at", { ascending: false });
    if (error) {
      lastAdminPostsError = friendlyError(error);
      notify("文章加载失败：" + lastAdminPostsError);
      return [];
    }
    return data || [];
  }

  async function getPublishedPost(id) {
    const result = await readPublicPosts(id);
    return { row: result.rows?.[0] || null, error: result.error };
  }

  async function savePost(post, id = null) {
    if (!client || !user || !profile?.is_admin) {
      notify("只有管理员可以保存文章");
      return null;
    }
    const payload = { ...post, author_id: user.id, updated_at: new Date().toISOString() };
    const query = id
      ? client.from("posts").update(payload).eq("id", id)
      : client.from("posts").insert(payload);
    const { data, error } = await query.select().single();
    if (error) {
      notify("保存失败：" + friendlyError(error));
      return null;
    }
    return data;
  }

  async function importPosts(posts) {
    if (!client || !user || !profile?.is_admin || !Array.isArray(posts) || !posts.length) {
      notify("没有可导入的文章，或当前账号没有管理员权限");
      return null;
    }
    const updatedAt = new Date().toISOString();
    const payload = posts.map(post => ({
      title: post.title,
      description: post.description,
      type: post.type,
      tags: post.tags,
      read_time: post.read_time,
      lead: post.lead,
      body: post.body,
      status: post.status,
      published_at: post.published_at,
      author_id: user.id,
      updated_at: updatedAt
    }));
    const { data, error } = await client.from("posts").insert(payload).select();
    if (error) {
      notify("批量导入失败：" + friendlyError(error));
      return null;
    }
    return data || [];
  }

  async function deletePost(id) {
    if (!client || !profile?.is_admin) return false;
    const { error } = await client.from("posts").delete().eq("id", id);
    if (error) notify("删除失败：" + friendlyError(error));
    return !error;
  }

  async function listForumThreads({ authorId } = {}) {
    if (!client) return null;
    const read = fields => {
      let request = client.from("forum_posts").select(fields);
      if (authorId) request = request.eq("author_id", authorId);
      return request.order(authorId ? "created_at" : "updated_at", { ascending: false }).limit(100);
    };
    let upgraded = true;
    let { data, error } = await read("id,title,content,topic_type,is_pinned,is_featured,view_count,likes,created_at,updated_at,author_id,profiles!forum_posts_author_id_fkey(user_uid,username,avatar_url,display_title,created_at,is_admin),forum_replies(count)");
    if (error && /topic_type|is_pinned|is_featured|view_count|column.*forum_posts/i.test(error.message || "")) {
      upgraded = false;
      ({ data, error } = await read("id,title,content,likes,created_at,updated_at,author_id,profiles!forum_posts_author_id_fkey(user_uid,username,avatar_url,display_title,created_at,is_admin),forum_replies(count)"));
    }
    if (error) return { error: friendlyError(error), code: error.code || "", rows: [] };
    return { rows: (data || []).map(row => ({
      topic_type: "discussion", is_pinned: false, is_featured: false, view_count: 0, ...row
    })), upgraded };
  }

  async function saveForumThread(thread, id = null) {
    if (!client || !user) {
      openAuth();
      return null;
    }
    const payload = {
      title: String(thread.title || "").trim(),
      content: String(thread.content || "").trim(),
      topic_type: String(thread.topic_type || "discussion"),
      updated_at: new Date().toISOString()
    };
    if (!id) payload.author_id = user.id;
    const execute = values => (id
      ? client.from("forum_posts").update(values).eq("id", id)
      : client.from("forum_posts").insert(values)).select().single();
    let { data, error } = await execute(payload);
    if (error && /topic_type|column.*forum_posts/i.test(error.message || "")) {
      delete payload.topic_type;
      ({ data, error } = await execute(payload));
    }
    if (error) {
      notify("话题保存失败：" + friendlyError(error));
      return null;
    }
    return data;
  }

  async function getForumThread(id) {
    if (!client) return { row: null, error: "社区服务尚未连接，请刷新后重试。" };
    const base = "id,title,content,likes,created_at,updated_at,author_id,profiles!forum_posts_author_id_fkey(user_uid,username,avatar_url,display_title,created_at,is_admin),forum_replies(count)";
    let { data, error } = await client.from("forum_posts").select(`${base},topic_type,is_pinned,is_featured,view_count`).eq("id", id).maybeSingle();
    if (error && /topic_type|is_pinned|is_featured|view_count/i.test(error.message || "")) {
      ({ data, error } = await client.from("forum_posts").select(base).eq("id", id).maybeSingle());
    }
    return { row: data ? { topic_type: "discussion", is_pinned: false, is_featured: false, view_count: 0, ...data } : null,
      error: error ? "帖子暂时无法加载，请检查网络后重试。" : "" };
  }

  function makeStorageObjectId() {
    const cryptoApi = globalThis.crypto;
    if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();
    const values = new Uint32Array(2);
    if (typeof cryptoApi?.getRandomValues === "function") cryptoApi.getRandomValues(values);
    else {
      values[0] = Math.floor(Math.random() * 0xffffffff);
      values[1] = Math.floor(Math.random() * 0xffffffff);
    }
    return `${values[0].toString(36)}${values[1].toString(36)}`;
  }

  function communityUploadError(error) {
    const raw = String(error?.message || error?.error || error || "");
    if (/bucket not found|nosuchbucket/i.test(raw)) {
      return "媒体上传尚未启用：请先在 Supabase SQL Editor 执行仓库中的 media-upgrade.sql。";
    }
    if (/row-level security|new row violates|permission denied|not authorized/i.test(raw)) {
      return "媒体上传权限尚未配置：请重新执行 media-upgrade.sql 后重试。";
    }
    if (/failed to fetch|network|timeout/i.test(raw)) {
      return "媒体上传网络连接失败，请检查网络后重试。";
    }
    return `媒体上传失败：${friendlyError(error)}`;
  }

  async function uploadCommunityImage(file) {
    if (!client || !user || !file) {
      notify("请先登录后再上传媒体。");
      return null;
    }
    const extensions = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/gif": "gif",
      "image/webp": "webp",
      "image/avif": "avif",
      "video/mp4": "mp4",
      "video/webm": "webm",
      "video/quicktime": "mov"
    };
    const extension = extensions[file.type];
    const sizeLimit = file.type.startsWith("video/") ? 30 * 1024 * 1024 : 10 * 1024 * 1024;
    if (!extension || file.size > sizeLimit) {
      notify("请选择 JPG、PNG、GIF、WebP、AVIF、MP4、WebM 或 MOV；图片/GIF 不超过 10MB，视频不超过 30MB。");
      return null;
    }

    const path = `${user.id}/${Date.now()}-${makeStorageObjectId()}.${extension}`;
    try {
      const { error } = await client.storage.from("community-media").upload(path, file, {
        cacheControl: "31536000",
        upsert: false,
        contentType: file.type
      });
      if (error) {
        notify(communityUploadError(error));
        return null;
      }
      const publicUrl = client.storage.from("community-media").getPublicUrl(path).data.publicUrl;
      if (!publicUrl) {
        notify("媒体已上传，但公开地址未生成；请确认 community-media 桶设为公开。");
        return null;
      }
      return publicUrl;
    } catch (error) {
      notify(communityUploadError(error));
      return null;
    }
  }

  const directMessageImageTypes = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/avif": "avif",
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov"
  };

  function directMessageImageUploadError(error) {
    const raw = String(error?.message || error?.error || error || "");
    if (/bucket not found|nosuchbucket/i.test(raw)) {
      return "聊天媒体服务尚未启用：请先在 Supabase SQL Editor 执行 media-upgrade.sql。";
    }
    if (/row-level security|new row violates|permission denied|not authorized/i.test(raw)) {
      return "聊天媒体权限尚未配置：请重新执行 media-upgrade.sql 后重试。";
    }
    if (/failed to fetch|network|timeout/i.test(raw)) {
      return "聊天媒体上传网络连接失败，请检查网络后重试。";
    }
    return `聊天媒体上传失败：${friendlyError(error)}`;
  }

  async function uploadDirectMessageImage(recipient, file) {
    if (!client || !user || !recipient || !file) {
      notify("请先登录并选择一位朋友后再上传媒体。");
      return null;
    }
    const extension = directMessageImageTypes[file.type];
    const sizeLimit = file.type.startsWith("video/") ? 30 * 1024 * 1024 : 10 * 1024 * 1024;
    if (!extension || file.size > sizeLimit) {
      notify("请选择 JPG、PNG、GIF、WebP、AVIF、MP4、WebM 或 MOV；图片/GIF 不超过 10MB，视频不超过 30MB。");
      return null;
    }

    const path = `${user.id}/${recipient}/${Date.now()}-${makeStorageObjectId()}.${extension}`;
    try {
      const { error } = await client.storage.from("direct-message-media").upload(path, file, {
        cacheControl: "31536000",
        upsert: false,
        contentType: file.type
      });
      if (error) {
        notify(directMessageImageUploadError(error));
        return null;
      }
      return path;
    } catch (error) {
      notify(directMessageImageUploadError(error));
      return null;
    }
  }

  async function getDirectMessageImageUrls(paths, expiresIn = 3600) {
    if (!client || !user || !Array.isArray(paths)) return new Map();
    const uniquePaths = [...new Set(paths.map(path => String(path || "").trim()).filter(Boolean))];
    if (!uniquePaths.length) return new Map();
    try {
      const { data, error } = await client.storage.from("direct-message-media")
        .createSignedUrls(uniquePaths, expiresIn);
      if (error) return new Map();
      return new Map((data || [])
        .filter(item => item?.path && item?.signedUrl)
        .map(item => [item.path, item.signedUrl]));
    } catch {
      return new Map();
    }
  }

  async function deleteDirectMessageImage(path) {
    if (!client || !user || !path) return false;
    try {
      const { error } = await client.storage.from("direct-message-media").remove([path]);
      return !error;
    } catch {
      return false;
    }
  }

  async function uploadGroupChatMedia(groupId, file) {
    if (!client || !user || !groupId || !file) {
      notify("请先登录并进入群聊后再上传媒体。");
      return null;
    }
    const extension = directMessageImageTypes[file.type];
    const sizeLimit = file.type.startsWith("video/") ? 30 * 1024 * 1024 : 10 * 1024 * 1024;
    if (!extension || file.size > sizeLimit) {
      notify("请选择 JPG、PNG、GIF、WebP、AVIF、MP4、WebM 或 MOV；图片/GIF 不超过 10MB，视频不超过 30MB。");
      return null;
    }
    const path = `${groupId}/${user.id}/${Date.now()}-${makeStorageObjectId()}.${extension}`;
    try {
      const { error } = await client.storage.from("group-chat-media").upload(path, file, {
        cacheControl: "31536000", upsert: false, contentType: file.type
      });
      if (error) { notify(directMessageImageUploadError(error)); return null; }
      return path;
    } catch (error) {
      notify(directMessageImageUploadError(error));
      return null;
    }
  }

  async function getGroupChatMediaUrls(paths, expiresIn = 3600) {
    if (!client || !user || !Array.isArray(paths)) return new Map();
    const uniquePaths = [...new Set(paths.map(path => String(path || "").trim()).filter(Boolean))];
    if (!uniquePaths.length) return new Map();
    try {
      const { data, error } = await client.storage.from("group-chat-media").createSignedUrls(uniquePaths, expiresIn);
      if (error) return new Map();
      return new Map((data || []).filter(item => item?.path && item?.signedUrl).map(item => [item.path, item.signedUrl]));
    } catch { return new Map(); }
  }

  async function deleteGroupChatMedia(path) {
    if (!client || !user || !path) return false;
    try {
      const { error } = await client.storage.from("group-chat-media").remove([path]);
      return !error;
    } catch { return false; }
  }

  async function deleteForumThread(id) {
    if (!client || !user) return false;
    const { error } = await client.from("forum_posts").delete().eq("id", id);
    if (error) notify("话题删除失败：" + friendlyError(error));
    return !error;
  }

  async function listForumReplies(threadId) {
    if (!client) return [];
    const { data, error } = await client.from("forum_replies")
      .select("id,content,parent_id,likes,floor_number,created_at,author_id,profiles(user_uid,username,avatar_url,display_title,created_at,is_admin)")
      .eq("post_id", threadId)
      .order("created_at", { ascending: true });
    if (error) {
      notify("回复加载失败：" + friendlyError(error));
      return [];
    }
    return data || [];
  }

  async function addForumReply(threadId, content, parentId = null) {
    if (!client || !user) {
      openAuth();
      return false;
    }
    const cleanContent = String(content || "").trim();
    if (cleanContent.length < 1 || cleanContent.length > 2000) return false;
    const { error } = await client.from("forum_replies")
      .insert({ post_id: threadId, author_id: user.id, parent_id: parentId ? Number(parentId) : null, content: cleanContent });
    if (error) notify("回复发表失败：" + friendlyError(error));
    return !error;
  }

  async function deleteForumReply(id) {
    if (!client || !user) return false;
    const { error } = await client.from("forum_replies").delete().eq("id", id);
    if (error) notify("回复删除失败：" + friendlyError(error));
    return !error;
  }

  async function toggleForumLike(targetType, targetId) {
    if (!client || !user) {
      openAuth();
      return null;
    }
    const { data, error } = await client.rpc("toggle_forum_like", {
      p_target_type: targetType,
      p_target_id: Number(targetId)
    });
    if (error) {
      notify("点赞失败：" + friendlyError(error));
      return null;
    }
    return data?.[0] || null;
  }

  async function listForumBookmarks() {
    if (!client || !user) return [];
    const { data, error } = await client.rpc("list_my_forum_bookmarks");
    if (error) return null;
    return data || [];
  }

  async function toggleForumBookmark(postId) {
    if (!client || !user) { openAuth("login"); return null; }
    const { data, error } = await client.rpc("toggle_forum_bookmark", { p_post_id: Number(postId) });
    if (error) {
      notify("收藏操作失败：" + (isMissingRpc(error) ? "请先执行 forum-upgrade.sql" : friendlyError(error)));
      return null;
    }
    return Boolean(data);
  }

  async function recordForumView(postId, viewerKey) {
    if (!client) return null;
    const { data, error } = await client.rpc("record_forum_view", {
      p_post_id: Number(postId), p_viewer_key: String(viewerKey || "")
    });
    return error ? null : Number(data || 0);
  }

  async function getForumThreadState(postId) {
    if (!client) return null;
    const { data, error } = await client.rpc("get_forum_thread_state", { p_post_id: Number(postId) });
    if (error) return null;
    return data?.[0] || { bookmarked: false, post_liked: false, liked_reply_ids: [] };
  }

  async function adminSetForumPostStatus(postId, pinned, featured) {
    if (!client || !profile?.is_admin) return false;
    const { data, error } = await client.rpc("admin_set_forum_post_status", {
      p_post_id: Number(postId), p_is_pinned: Boolean(pinned), p_is_featured: Boolean(featured)
    });
    if (error) {
      notify("帖子管理失败：" + (isMissingRpc(error) ? "请先执行 forum-upgrade.sql" : friendlyError(error)));
      return false;
    }
    return Boolean(data);
  }

  async function getFollowState(targetUser) {
    if (!client || !user || targetUser === user.id) return { following: false, followed_back: false, mutual: false };
    const { data, error } = await client.rpc("get_follow_state", { target_user: targetUser });
    if (error) return null;
    return data?.[0] || { following: false, followed_back: false, mutual: false };
  }

  async function toggleFollow(targetUser) {
    if (!client || !user) { openAuth(); return null; }
    const { data, error } = await client.rpc("toggle_follow", { target_user: targetUser });
    if (error) { notify("关注操作失败：" + friendlyError(error)); return null; }
    return data?.[0] || null;
  }

  async function listDirectMessages(otherUser) {
    if (!client || !user) return null;
    const { data, error } = await client.rpc("list_direct_messages", { other_user: otherUser });
    if (error) { notify("私信加载失败：" + friendlyError(error)); return null; }
    return data || [];
  }

  async function sendDirectMessage(recipient, content, imagePath = null, replyToId = null) {
    if (!client || !user) { openAuth(); return false; }
    const cleanContent = String(content || "").trim();
    const cleanImagePath = String(imagePath || "").trim() || null;
    const cleanReplyToId = Number(replyToId) || null;
    if ((!cleanContent && !cleanImagePath) || cleanContent.length > 2000) return false;
    const payload = {
      recipient_user: recipient,
      message_content: cleanContent
    };
    // 仅在真的携带图片时传第三个 RPC 参数，未执行迁移时文字私信仍可继续使用。
    if (cleanImagePath) payload.message_image_path = cleanImagePath;
    if (cleanReplyToId) payload.p_reply_to_id = cleanReplyToId;
    const { error } = await client.rpc("send_direct_message", payload);
    if (error) {
      const missingHint = isMissingRpc(error)
        ? (cleanImagePath
          ? "聊天媒体功能尚未启用：请先执行 media-upgrade.sql"
          : cleanReplyToId
            ? "消息引用功能尚未启用：请先执行 message-revoke.sql"
            : "请先执行 private-chat.sql")
        : friendlyError(error);
      notify("私信发送失败：" + missingHint);
      return false;
    }
    return true;
  }

  function subscribeDirectMessages(otherUser, onMessage, onStatus) {
    if (!client || !user || !otherUser) return () => {};
    if (directMessageChannel) client.removeChannel(directMessageChannel);
    const currentUserId = user.id;
    const channel = client.channel(`direct-messages-${currentUserId}-${otherUser}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "direct_messages", filter: `recipient_id=eq.${currentUserId}` }, payload => {
        const row = payload.new;
        if (payload.eventType === "INSERT" && row.sender_id === otherUser && row.recipient_id === currentUserId) onMessage?.(row);
        if (payload.eventType === "UPDATE" && (row.sender_id === otherUser || row.recipient_id === otherUser) && row.revoked_at) onMessage?.(row);
      }).subscribe((status, error) => onStatus?.(status, error));
    directMessageChannel = channel;
    return () => {
      client.removeChannel(channel);
      if (directMessageChannel === channel) directMessageChannel = null;
    };
  }

  async function listGroupChats() {
    if (!client || !user) return [];
    const { data, error } = await client.rpc("list_my_group_chats");
    if (error) return isMissingRpc(error) ? null : [];
    return data || [];
  }

  async function createGroupChat(name, description, avatarUrl, memberIds) {
    if (!client || !user) { openAuth("login"); return null; }
    const { data, error } = await client.rpc("create_group_chat", {
      p_name: String(name || "").trim(),
      p_description: String(description || "").trim(),
      p_avatar_url: String(avatarUrl || "").trim() || null,
      p_member_ids: Array.isArray(memberIds) ? memberIds : []
    });
    if (error) {
      notify("群聊创建失败：" + (isMissingRpc(error) ? "请先执行 group-chat.sql" : friendlyError(error)));
      return null;
    }
    return data || null;
  }

  async function listGroupChatMessages(groupId, limit = 120) {
    if (!client || !user || !groupId) return null;
    const { data, error } = await client.rpc("list_group_chat_messages", {
      p_group_id: groupId,
      p_limit: Math.min(Math.max(Number(limit) || 120, 1), 200)
    });
    if (error) {
      notify("群消息加载失败：" + (isMissingRpc(error) ? "请先执行 group-chat.sql" : friendlyError(error)));
      return null;
    }
    return data || [];
  }

  async function sendGroupChatMessage(groupId, content, mediaPath = null, replyToId = null) {
    if (!client || !user) { openAuth("login"); return false; }
    const cleanContent = String(content || "").trim();
    const cleanMediaPath = String(mediaPath || "").trim() || null;
    const cleanReplyToId = Number(replyToId) || null;
    if (!groupId || (!cleanContent && !cleanMediaPath) || cleanContent.length > 2000) return false;
    const payload = {
      p_group_id: groupId,
      p_content: cleanContent
    };
    if (cleanMediaPath) payload.p_media_path = cleanMediaPath;
    if (cleanReplyToId) payload.p_reply_to_id = cleanReplyToId;
    const { error } = await client.rpc("send_group_chat_message", payload);
    if (error) {
      const missingHint = isMissingRpc(error)
        ? (cleanMediaPath
          ? "聊天媒体功能尚未启用：请先执行 media-upgrade.sql"
          : cleanReplyToId
            ? "消息引用功能尚未启用：请先执行 message-revoke.sql"
            : "请先执行 group-chat.sql")
        : friendlyError(error);
      notify("群消息发送失败：" + missingHint);
    }
    return !error;
  }

  async function markGroupChatRead(groupId) {
    if (!client || !user || !groupId) return false;
    const { error } = await client.rpc("mark_group_chat_read", { p_group_id: groupId });
    return !error;
  }

  async function revokeDirectMessage(messageId) {
    if (!client || !user) { openAuth("login"); return false; }
    const { data, error } = await client.rpc("revoke_direct_message", { p_message_id: Number(messageId) });
    if (error) notify("撤回失败：" + friendlyError(error));
    return !error && Boolean(data);
  }

  async function revokeGroupChatMessage(messageId) {
    if (!client || !user) { openAuth("login"); return false; }
    const { data, error } = await client.rpc("revoke_group_chat_message", { p_message_id: Number(messageId) });
    if (error) notify("撤回失败：" + friendlyError(error));
    return !error && Boolean(data);
  }

  async function listGroupChatMembers(groupId) {
    if (!client || !user || !groupId) return [];
    const { data, error } = await client.rpc("list_group_chat_members", { p_group_id: groupId });
    if (error) {
      notify("群成员加载失败：" + friendlyError(error));
      return [];
    }
    return data || [];
  }

  async function updateGroupChat(groupId, name, description, avatarUrl) {
    if (!client || !user || !groupId) return false;
    const { error } = await client.rpc("update_group_chat", {
      p_group_id: groupId,
      p_name: String(name || "").trim(),
      p_description: String(description || "").trim(),
      p_avatar_url: String(avatarUrl || "").trim() || null
    });
    if (error) notify("群资料保存失败：" + friendlyError(error));
    return !error;
  }

  async function addGroupChatMembers(groupId, memberIds) {
    if (!client || !user || !groupId || !Array.isArray(memberIds) || !memberIds.length) return 0;
    const { data, error } = await client.rpc("add_group_chat_members", {
      p_group_id: groupId,
      p_member_ids: memberIds
    });
    if (error) {
      notify("添加群成员失败：" + friendlyError(error));
      return 0;
    }
    return Number(data || 0);
  }

  async function removeGroupChatMember(groupId, memberId) {
    if (!client || !user || !groupId || !memberId) return false;
    const { data, error } = await client.rpc("remove_group_chat_member", {
      p_group_id: groupId,
      p_user_id: memberId
    });
    if (error) notify("移除群成员失败：" + friendlyError(error));
    return !error && Boolean(data);
  }

  async function leaveGroupChat(groupId) {
    if (!client || !user || !groupId) return false;
    const { data, error } = await client.rpc("leave_group_chat", { p_group_id: groupId });
    if (error) notify("退出群聊失败：" + friendlyError(error));
    return !error && Boolean(data);
  }

  function subscribeGroupChatMessages(groupId, onMessage, onStatus) {
    if (!client || !user || !groupId) return () => {};
    if (groupMessageChannel) client.removeChannel(groupMessageChannel);
    const currentUserId = user.id;
    const channel = client.channel(`group-chat-${groupId}-${currentUserId}`)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "group_chat_messages", filter: `group_id=eq.${groupId}`
      }, payload => {
        if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") onMessage?.(payload.new);
      })
      .subscribe((status, error) => onStatus?.(status, error));
    groupMessageChannel = channel;
    return () => {
      client.removeChannel(channel);
      if (groupMessageChannel === channel) groupMessageChannel = null;
    };
  }

  function subscribeNotifications(onNotification, onStatus) {
    if (!client || !user) return () => {};
    if (notificationChannel) client.removeChannel(notificationChannel);
    const currentUserId = user.id;
    const channel = client.channel(`notifications-${currentUserId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_id=eq.${currentUserId}` }, payload => onNotification?.(payload.new))
      .subscribe((status, error) => onStatus?.(status, error));
    notificationChannel = channel;
    return () => {
      client.removeChannel(channel);
      if (notificationChannel === channel) notificationChannel = null;
    };
  }

  async function searchUsers(query) {
    if (!client) return [];
    const clean = String(query || "").trim();
    if (!clean) return [];
    let request = client.from("profiles")
      .select("id,user_uid,username,display_title,avatar_url")
      .limit(8);
    if (/^\d+$/.test(clean)) request = request.eq("user_uid", Number(clean));
    else request = request.ilike("username", `%${clean}%`);
    const { data, error } = await request;
    if (error) return [];
    return data || [];
  }

  async function getPublicProfile(targetUser) {
    if (!client || !targetUser) return null;
    const columns = "id,user_uid,username,avatar_url,display_title,created_at,is_admin";
    let result = await readProfileWithAnnouncement(columns + ",is_owner", targetUser);
    if (result.error && (/\bis_owner\b/i.test(result.error.message || "") || result.error.code === "42501")) {
      result = await readProfileWithAnnouncement(columns, targetUser);
    }
    if (result.error) {
      notify("用户资料加载失败：" + friendlyError(result.error));
      return null;
    }
    return result.data;
  }

  async function adminUpdateMember(targetUser, title, promote) {
    if (!client || !profile?.is_admin) return false;
    const { data, error } = await client.rpc("admin_update_member", { target_user: targetUser, new_title: title, promote: Boolean(promote) });
    if (error) { notify("站长操作失败：" + friendlyError(error)); return false; }
    return Boolean(data);
  }

  async function getAdminMemberByUid(uid) {
    if (!client || !profile?.is_admin) return { member: null, error: "当前账号没有站长权限" };
    let result = await client.rpc("admin_get_member_by_uid_v2", { requested_uid: Number(uid) });
    if (isMissingRpc(result.error)) result = await client.rpc("admin_get_member_by_uid", { requested_uid: Number(uid) });
    if (!result.error) return { member: result.data?.[0] || null, error: "" };
    if (!isMissingRpc(result.error)) return { member: null, error: friendlyError(result.error) };
    const rows = await searchUsers(String(uid));
    const member = rows.find(row => Number(row.user_uid) === Number(uid)) || null;
    return { member, error: member ? "" : "找不到这个 UID 对应的用户" };
  }

  async function adminManageMember(targetUser, title, roleAction = "keep") {
    if (!client || !profile?.is_admin) return false;
    const result = await client.rpc("admin_manage_member", {
      target_user: targetUser,
      new_title: String(title || "").trim(),
      role_action: roleAction
    });
    if (!result.error) return Boolean(result.data);
    if (isMissingRpc(result.error) && roleAction === "promote") return adminUpdateMember(targetUser, title, true);
    notify("站长操作失败：" + (isMissingRpc(result.error)
      ? "请先在 Supabase SQL Editor 执行 governance.sql"
      : friendlyError(result.error)));
    return false;
  }

  async function confirmAdminPassword(password) {
    if (!client || !user?.email || !password) return false;
    const submittedCaptchaToken = freshAdminCaptchaToken();
    if (submittedCaptchaToken === null) {
      notify("请先完成站长面板中的人机验证");
      return false;
    }
    try {
      const { error } = await client.auth.signInWithPassword({
        email: user.email,
        password,
        options: { captchaToken: submittedCaptchaToken }
      });
      if (error) {
        notify(isCaptchaVerificationError(error) ? "管理员人机验证未被服务器接受，请重新验证" : "管理员密码验证失败");
        return false;
      }
      await refreshProfile();
      return Boolean(profile?.is_admin);
    } finally {
      if (captchaRequiredForAuth) resetAdminCaptcha("验证已刷新，下一次操作前请重新完成验证。");
    }
  }

  async function listNotifications() {
    if (!client || !user) return [];
    const { data, error } = await client.rpc("list_notifications", { p_limit: 50 });
    if (error) { notify("通知加载失败：" + friendlyError(error)); return []; }
    return data || [];
  }

  async function markNotificationsRead() {
    if (!client || !user) return false;
    const { error } = await client.rpc("mark_notifications_read");
    if (error) return false;
    return true;
  }

  async function markDirectMessagesRead(senderUser) {
    if (!client || !user || !senderUser) return false;
    const { error } = await client.rpc("mark_direct_messages_read", { sender_user: senderUser });
    if (error) return false;
    return true;
  }

  async function listFriends() {
    if (!client || !user) return [];
    const { data, error } = await client.rpc("list_friends");
    if (error) { notify("好友列表加载失败：" + friendlyError(error)); return []; }
    return data || [];
  }

  async function reportContent(targetType, targetId, reason, category = "other") {
    if (!client || !user) {
      openAuth();
      return false;
    }
    let result = await client.rpc("report_content_v2", {
      report_target_type: targetType,
      report_target_id: Number(targetId),
      report_category: category,
      report_reason: String(reason || "").trim()
    });
    if (isMissingRpc(result.error)) result = await client.rpc("report_content", {
      report_target_type: targetType,
      report_target_id: Number(targetId),
      report_reason: String(reason || "").trim()
    });
    if (result.error) notify("举报提交失败：" + friendlyError(result.error));
    return !result.error;
  }

  async function getMyModeration() {
    if (!client || !user) return null;
    const { data, error } = await client.rpc("get_my_moderation");
    if (error) return null;
    return data?.[0] || { banned: false };
  }

  async function getMyGovernanceStatus() {
    if (!client || !user) return null;
    const result = await client.rpc("get_my_governance_status");
    if (!result.error) return result.data?.[0] || { restricted: false, strike_count: 0, pending_appeal: false };
    return isMissingRpc(result.error) ? getMyModeration() : null;
  }

  async function getGovernanceOverview() {
    if (!client || !profile?.is_admin) return { data: null, error: "当前账号没有管理员权限" };
    const result = await client.rpc("admin_governance_overview");
    if (result.error) return { data: null, error: isMissingRpc(result.error) ? "请执行 governance.sql 启用治理中心 V2" : friendlyError(result.error) };
    return { data: result.data?.[0] || null, error: "" };
  }

  async function listModerationUsers(options = {}) {
    if (!client || !profile?.is_admin) return { rows: null, error: "当前账号不是管理员或登录服务未连接" };
    let { data, error } = await client.rpc("admin_list_moderation_users", {
      status_filter: options.status || "all", search_text: options.search || "", row_limit: options.limit || 100
    });
    if (isMissingRpc(error)) ({ data, error } = await client.rpc("list_moderation_users"));
    if (error) { notify("用户列表加载失败：" + friendlyError(error)); return { rows: null, error: friendlyError(error) }; }
    return { rows: data || [], error: "" };
  }

  async function listModerationReports(options = {}) {
    if (!client || !profile?.is_admin) return { rows: null, error: "当前账号不是管理员或登录服务未连接" };
    let { data, error } = await client.rpc("admin_list_moderation_reports", {
      status_filter: options.status || "all", search_text: options.search || "", row_limit: options.limit || 100
    });
    if (isMissingRpc(error)) ({ data, error } = await client.rpc("list_moderation_reports"));
    if (error) { notify("举报列表加载失败：" + friendlyError(error)); return { rows: null, error: friendlyError(error) }; }
    return { rows: data || [], error: "" };
  }

  async function listModerationActions(options = {}) {
    if (!client || !profile?.is_admin) return { rows: null, error: "当前账号不是管理员或登录服务未连接" };
    let { data, error } = await client.rpc("admin_list_moderation_actions", {
      search_text: options.search || "", row_limit: options.limit || 100
    });
    if (isMissingRpc(error)) ({ data, error } = await client.from("moderation_actions")
      .select("id,action,target_user_id,report_id,details,created_at")
      .order("created_at", { ascending: false }).limit(options.limit || 100));
    if (error) { notify("操作日志加载失败：" + friendlyError(error)); return { rows: null, error: friendlyError(error) }; }
    return { rows: data || [], error: "" };
  }

  async function listModerationAppeals(options = {}) {
    if (!client || !profile?.is_admin) return { rows: null, error: "当前账号没有管理员权限" };
    const { data, error } = await client.rpc("admin_list_moderation_appeals", {
      status_filter: options.status || "all", search_text: options.search || "", row_limit: options.limit || 100
    });
    if (error) return { rows: null, error: isMissingRpc(error) ? "请执行 governance.sql 启用申诉管理" : friendlyError(error) };
    return { rows: data || [], error: "" };
  }

  async function setUserBan(userId, until, reason) {
    if (!client || !profile?.is_admin) return false;
    const { error } = await client.rpc("set_user_ban", {
      target_user: userId, ban_until: until, ban_reason: String(reason || "").trim()
    });
    if (error) notify("限制用户失败：" + friendlyError(error));
    return !error;
  }

  async function setUserRestriction(userId, duration, category, reason) {
    if (!client || !profile?.is_admin) return false;
    const result = await client.rpc("admin_set_user_restriction", {
      target_user: userId,
      duration_code: duration,
      violation_category: category,
      restriction_reason: String(reason || "").trim()
    });
    if (!result.error) return true;
    if (isMissingRpc(result.error)) {
      const days = { "3d": 3, "7d": 7, "30d": 30 }[duration];
      const until = days ? new Date(Date.now() + days * 86400000).toISOString() : null;
      return setUserBan(userId, until, reason);
    }
    notify("限制用户失败：" + friendlyError(result.error));
    return false;
  }

  async function clearUserBan(userId) {
    if (!client || !profile?.is_admin) return false;
    const { error } = await client.rpc("clear_user_ban", { target_user: userId });
    if (error) notify("解除限制失败：" + friendlyError(error));
    return !error;
  }

  async function moderateReport(reportId, decision) {
    if (!client || !profile?.is_admin) return false;
    const { error } = await client.rpc("moderate_report", {
      target_report_id: Number(reportId), decision
    });
    if (error) notify("审核处理失败：" + friendlyError(error));
    return !error;
  }

  async function resolveModerationCase(reportId, decision, category, penalty, note) {
    if (!client || !profile?.is_admin) return false;
    const result = await client.rpc("admin_resolve_report", {
      target_report_id: Number(reportId), review_decision: decision,
      violation_category: category, penalty_code: penalty, moderator_note: String(note || "").trim()
    });
    if (!result.error) return result.data || true;
    if (isMissingRpc(result.error) && ["dismiss", "delete"].includes(decision)) return moderateReport(reportId, decision);
    notify("审核处理失败：" + (isMissingRpc(result.error) ? "请先执行 governance.sql" : friendlyError(result.error)));
    return false;
  }

  async function submitModerationAppeal(reason) {
    if (!client || !user) return false;
    const { error } = await client.rpc("submit_moderation_appeal", { appeal_reason: String(reason || "").trim() });
    if (error) notify("申诉提交失败：" + (isMissingRpc(error) ? "申诉功能尚未启用，请联系站长执行 governance.sql" : friendlyError(error)));
    return !error;
  }

  async function reviewModerationAppeal(appealId, decision, note) {
    if (!client || !profile?.is_admin) return false;
    const { error } = await client.rpc("admin_review_moderation_appeal", {
      target_appeal_id: Number(appealId), review_decision: decision, moderator_note: String(note || "").trim()
    });
    if (error) notify("申诉复核失败：" + friendlyError(error));
    return !error;
  }

  async function runGovernanceMaintenance() {
    if (!client || !profile?.is_admin) return { data: null, error: "当前账号没有管理员权限" };
    const { data, error } = await client.rpc("admin_governance_maintenance");
    if (error) return { data: null, error: isMissingRpc(error) ? "请先执行 governance.sql" : friendlyError(error) };
    return { data: data?.[0] || null, error: "" };
  }

  window.blogAuth = {
    init, configured, openAuth, listComments, addComment, likeComment, deleteComment,
    listPublishedPosts, getPublishedPost, listAllPosts, savePost, importPosts, deletePost, refreshProfile,
    listForumThreads, getForumThread, saveForumThread, uploadCommunityImage, uploadDirectMessageImage, getDirectMessageImageUrls, deleteDirectMessageImage,
    uploadGroupChatMedia, getGroupChatMediaUrls, deleteGroupChatMedia, deleteForumThread,
    listForumReplies, addForumReply, deleteForumReply, toggleForumLike,
    listForumBookmarks, toggleForumBookmark, recordForumView, getForumThreadState, adminSetForumPostStatus,
    getFollowState, toggleFollow, listDirectMessages, sendDirectMessage, subscribeDirectMessages, subscribeNotifications,
    listGroupChats, createGroupChat, listGroupChatMessages, sendGroupChatMessage, markGroupChatRead,
    revokeDirectMessage, revokeGroupChatMessage,
    listGroupChatMembers, updateGroupChat, addGroupChatMembers, removeGroupChatMember, leaveGroupChat, subscribeGroupChatMessages,
    searchUsers, getPublicProfile, adminUpdateMember, getAdminMemberByUid, adminManageMember, prepareAdminCaptcha, confirmAdminPassword, listNotifications, markNotificationsRead, markDirectMessagesRead, listFriends,
    reportContent, getMyModeration, getMyGovernanceStatus, getGovernanceOverview, listModerationUsers, listModerationReports,
    listModerationActions, listModerationAppeals, setUserBan, setUserRestriction, clearUserBan, moderateReport,
    resolveModerationCase, submitModerationAppeal, reviewModerationAppeal, runGovernanceMaintenance,
    get user() { return user; },
    get profile() { return profile; },
    get isAdmin() { return Boolean(profile?.is_admin); },
    get isOwner() { return Boolean(profile?.is_owner); },
    get adminCaptchaReady() { return !captchaRequiredForAuth || Boolean(adminCaptchaToken && adminCaptchaSolvedAt && Date.now() - adminCaptchaSolvedAt <= captchaMaxAge); },
    get initialized() { return initialized; },
    get sessionPersistent() { return storagePersistent; },
    get lastAdminPostsError() { return lastAdminPostsError; },
    get lastAuthEvent() { return lastAuthEvent; }
  };
  document.addEventListener("DOMContentLoaded", init, { once: true });
})();
