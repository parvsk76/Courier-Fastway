/* Email + password sign-in, sign-up and forgot-password form, shared by the website and the admin panel. */
export function mountAuth(host, post, done) {
  let mode = "login", sent = false, email = "";
  const field = (id, label, type, extra = "") => `<label style="display:block;text-align:left;font-weight:600;margin-top:10px">${label}<input id="${id}" type="${type}" ${extra} style="display:block;width:100%;box-sizing:border-box;padding:11px 12px;margin-top:4px;border:1px solid #d9dbe9;border-radius:12px;font:inherit"></label>`;
  const link = (m, text) => `<button type="button" data-m="${m}" style="border:0;background:none;color:#5b3df5;cursor:pointer;font:inherit;text-decoration:underline;padding:4px">${text}</button>`;
  function draw(msg = "", good = false) {
    const title = { login: "Log in with email", signup: "Create an account", reset: "Forgot / set password" }[mode];
    let body = "", btn = "";
    if (mode === "login") {
      body = field("au-e", "Email", "email", 'autocomplete="username" required') + field("au-p", "Password", "password", 'autocomplete="current-password" required'); btn = "Log in";
    } else if (!sent) {
      body = field("au-e", "Email", "email", 'autocomplete="username" required'); btn = "Email me a code";
    } else {
      body = field("au-c", "6-digit code from your email", "text", 'inputmode="numeric" maxlength="6" autocomplete="one-time-code" required') + (mode === "signup" ? field("au-n", "Your name", "text", 'autocomplete="name" required') : "") +
        field("au-p", "New password (at least 8 characters)", "password", 'autocomplete="new-password" minlength="8" required'); btn = mode === "signup" ? "Create account" : "Save new password";
    }
    host.innerHTML = `<form novalidate><p style="font-weight:700;margin:6px 0 0">${title}</p>${body}
      <p role="status" style="min-height:1.2em;margin:8px 0;color:${good ? "#0a7d4b" : "#c0262d"}">${msg}</p>
      <button type="submit" class="btn primary" style="width:100%">${btn}</button>
      <p style="margin:8px 0 0;font-size:.9rem">${mode === "login" ? link("signup", "Sign up") + " &middot; " + link("reset", "Forgot password?") : link("login", "Back to log in") + (sent ? " &middot; " + link(mode, "Send code again") : "")}</p></form>`;
    const q = (id) => host.querySelector(id);
    if (email && q("#au-e")) q("#au-e").value = email;
    host.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => { if (q("#au-e")) email = q("#au-e").value; mode = b.dataset.m; sent = false; draw(); }));
    host.querySelector("form").onsubmit = async (ev) => {
      ev.preventDefault();
      const submit = host.querySelector('[type="submit"]'), say = (t) => { q('[role="status"]').style.color = "#c0262d"; q('[role="status"]').textContent = t; submit.disabled = false; };
      if (q("#au-e")) email = q("#au-e").value.trim();
      submit.disabled = true;
      try {
        if (mode === "login") { const j = await post("/api/auth/login", { email, password: q("#au-p").value }); return j.ok ? done() : say(j.error || "Log in failed"); }
        if (!sent) { const j = await post("/api/auth/code", { email }); if (!j.ok) return say(j.error || "Could not send the code"); sent = true; return draw("Code sent. Check your inbox and spam folder. It is valid for 10 minutes.", true); }
        const j = await post("/api/auth/set-password", { email, code: q("#au-c").value.trim(), password: q("#au-p").value, name: q("#au-n") ? q("#au-n").value.trim() : "" });
        return j.ok ? done() : say(j.error || "Could not save");
      } catch { say("No connection. Please try again."); }
    };
  }
  draw();
}
