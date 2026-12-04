{
const $ = (id) => document.getElementById(id);
const sb = window.supabase.createClient(window.AF_CONFIG.supabaseUrl, window.AF_CONFIG.supabaseKey);

const TRADES = ["Multi-services", "Électricien", "Plombier", "Chauffagiste", "Maçon", "Peintre", "Plaquiste",
  "Carreleur", "Menuisier", "Couvreur", "Charpentier", "Façadier", "Paysagiste", "Serrurier", "Autre"];
$("co-trade").innerHTML = '<option value="">Choisir…</option>' + TRADES.map((t) => `<option>${t}</option>`).join("");

let user = null, company = null, recovering = false;

/* ---------- utilitaires ---------- */
function show(id) {
  for (const v of ["boot", "v-auth", "v-app"]) $(v).classList.toggle("hide", v !== id);
}
function msg(el, text, kind) { el.textContent = text || ""; el.className = "msg" + (kind ? " " + kind : ""); }
let toastT;
function toast(text) {
  const t = $("toast"); t.textContent = text; t.classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2600);
}
function fr(err) {
  const m = String((err && (err.message || err.error_description)) || err || "");
  if (/invalid login credentials/i.test(m)) return "E-mail ou mot de passe incorrect.";
  if (/email not confirmed/i.test(m)) return "Confirme d'abord ton e-mail : clique sur le lien reçu par mail.";
  if (/already registered|already exists/i.test(m)) return "Un compte existe déjà avec cet e-mail. Connecte-toi.";
  if (/password.*(at least|characters)/i.test(m)) return "Le mot de passe doit faire au moins 8 caractères.";
  if (/rate limit|too many/i.test(m)) return "Trop d'essais. Patiente quelques minutes puis réessaie.";
  if (/invalid.*email|email.*invalid/i.test(m)) return "Cette adresse e-mail n'est pas valide.";
  if (/failed to fetch|network/i.test(m)) return "Pas de connexion internet. Vérifie ton réseau.";
  return m || "Une erreur est survenue. Réessaie.";
}
async function busy(btn, fn) {
  btn.disabled = true;
  try { await fn(); } finally { btn.disabled = false; }
}
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const redirectUrl = () => location.origin + location.pathname;

/* ---------- onglets connexion ---------- */
function authForm(which) {
  for (const f of ["login", "signup", "forgot", "newpass"]) $("f-" + f).classList.toggle("hide", f !== which);
  $("t-login").setAttribute("aria-selected", which === "login");
  $("t-signup").setAttribute("aria-selected", which === "signup");
  document.querySelector(".seg").classList.toggle("hide", which === "forgot" || which === "newpass");
  msg($("auth-msg"), "");
}
$("t-login").onclick = () => authForm("login");
$("t-signup").onclick = () => authForm("signup");
$("b-forgot").onclick = () => { $("fg-email").value = $("li-email").value; authForm("forgot"); };
$("b-back").onclick = () => authForm("login");

$("f-login").onsubmit = (e) => {
  e.preventDefault();
  const email = $("li-email").value.trim(), password = $("li-pass").value;
  if (!validEmail(email) || !password) return msg($("auth-msg"), "Indique ton e-mail et ton mot de passe.", "err");
  busy(e.submitter || $("f-login").querySelector(".btn"), async () => {
    msg($("auth-msg"), "Connexion…");
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) msg($("auth-msg"), fr(error), "err");
  });
};

$("f-signup").onsubmit = (e) => {
  e.preventDefault();
  const name = $("su-company").value.trim(), email = $("su-email").value.trim(), password = $("su-pass").value;
  if (!name) return msg($("auth-msg"), "Indique le nom de ton entreprise.", "err");
  if (!validEmail(email)) return msg($("auth-msg"), "Cette adresse e-mail n'est pas valide.", "err");
  if (password.length < 8) return msg($("auth-msg"), "Le mot de passe doit faire au moins 8 caractères.", "err");
  if (!$("su-cgu").checked) return msg($("auth-msg"), "Coche la case pour accepter les conditions.", "err");
  busy($("f-signup").querySelector(".btn"), async () => {
    msg($("auth-msg"), "Création du compte…");
    const { data, error } = await sb.auth.signUp({
      email, password, options: { data: { company_name: name }, emailRedirectTo: redirectUrl() }
    });
    if (error) return msg($("auth-msg"), fr(error), "err");
    if (!data.session) {
      authForm("login"); $("li-email").value = email;
      msg($("auth-msg"), "Compte créé ! Ouvre l'e-mail reçu et clique sur le lien de confirmation, puis connecte-toi ici.", "ok");
    }
  });
};

$("f-forgot").onsubmit = (e) => {
  e.preventDefault();
  const email = $("fg-email").value.trim();
  if (!validEmail(email)) return msg($("auth-msg"), "Cette adresse e-mail n'est pas valide.", "err");
  busy($("f-forgot").querySelector(".btn"), async () => {
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl() });
    if (error) return msg($("auth-msg"), fr(error), "err");
    msg($("auth-msg"), "Si un compte existe avec cet e-mail, un lien vient de t'être envoyé.", "ok");
  });
};

$("f-newpass").onsubmit = (e) => {
  e.preventDefault();
  const password = $("np-pass").value;
  if (password.length < 8) return msg($("auth-msg"), "Le mot de passe doit faire au moins 8 caractères.", "err");
  busy($("f-newpass").querySelector(".btn"), async () => {
    const { error } = await sb.auth.updateUser({ password });
    if (error) return msg($("auth-msg"), fr(error), "err");
    recovering = false; toast("Mot de passe modifié");
    const { data } = await sb.auth.getSession();
    enter(data.session);
  });
};

/* ---------- session ---------- */
async function loadCompany() {
  const { data: mem, error } = await sb.from("company_members")
    .select("company_id, role").eq("user_id", user.id).order("created_at").limit(1);
  if (error) throw error;
  let cid = mem && mem[0] && mem[0].company_id;
  if (!cid) {
    const name = (user.user_metadata && user.user_metadata.company_name) || "Mon entreprise";
    const r = await sb.rpc("create_company", { p_name: name });
    if (r.error) throw r.error;
    cid = r.data;
  }
  const { data: co, error: e2 } = await sb.from("companies").select("*").eq("id", cid).single();
  if (e2) throw e2;
  company = co;
}

async function enter(session) {
  if (recovering) return;
  if (!session) {
    user = null; company = null; show("v-auth");
    if ($("f-login").classList.contains("hide")) authForm("login");
    return;
  }
  user = session.user;
  show("boot");
  try {
    await loadCompany();
  } catch (err) {
    show("v-auth"); authForm("login");
    msg($("auth-msg"), "Impossible de charger ton espace : " + fr(err), "err");
    return;
  }
  show("v-app"); renderAll(); go(location.hash.slice(1) || "home");
}

sb.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY") {
    recovering = true; show("v-auth"); authForm("newpass"); return;
  }
  if (event === "SIGNED_IN" && user && session && session.user.id === user.id) return;
  if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") return;
  setTimeout(() => enter(session), 0);
});

async function logout() { await sb.auth.signOut(); location.hash = ""; }
$("b-logout").onclick = logout; $("b-logout2").onclick = logout;

/* ---------- navigation ---------- */
const PAGES = ["home", "company", "account"];
function go(p) {
  if (!PAGES.includes(p)) p = "home";
  for (const x of PAGES) $("p-" + x).classList.toggle("hide", x !== p);
  document.querySelectorAll(".tabs button").forEach((b) => {
    if (b.dataset.go === p) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  if (location.hash.slice(1) !== p) history.replaceState(null, "", "#" + p);
  if (p === "home") loadKpis();
  scrollTo(0, 0);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-go]"); if (b) go(b.dataset.go);
});
addEventListener("hashchange", () => { if (company) go(location.hash.slice(1)); });

/* ---------- accueil ---------- */
function renderAll() {
  $("bar-name").textContent = company.name;
  $("hello").textContent = "Bonjour " + company.name;
  $("acc-email").textContent = user.email;
  const days = Math.ceil((new Date(company.trial_ends_at) - new Date()) / 864e5);
  const t = $("trial");
  if (company.plan === "trial") {
    t.classList.remove("hide"); t.classList.toggle("over", days <= 0);
    t.textContent = days > 0 ? `Essai gratuit : encore ${days} jour${days > 1 ? "s" : ""}` : "Ton essai gratuit est terminé.";
    $("acc-plan").textContent = "Formule : essai gratuit";
  } else {
    t.classList.add("hide");
    $("acc-plan").textContent = "Formule : " + company.plan;
  }
  $("setup").classList.toggle("hide", !!(company.siret && company.address));
  fillCompany();
}

async function count(table, filter) {
  let q = sb.from(table).select("id", { count: "exact", head: true }).eq("company_id", company.id);
  q = filter(q);
  const { count: n, error } = await q;
  return error ? "–" : String(n || 0);
}
async function loadKpis() {
  if (!company) return;
  const [a, b, c, d] = await Promise.all([
    count("documents", (q) => q.eq("document_type", "quote").eq("status", "sent")),
    count("documents", (q) => q.eq("document_type", "invoice").in("status", ["unpaid", "overdue"])),
    count("clients", (q) => q),
    count("projects", (q) => q.eq("status", "in_progress"))
  ]);
  $("k-quotes").textContent = a; $("k-unpaid").textContent = b;
  $("k-clients").textContent = c; $("k-projects").textContent = d;
}

/* ---------- entreprise ---------- */
const FIELDS = { name: "co-name", trade: "co-trade", siret: "co-siret", phone: "co-phone", email: "co-email",
  address: "co-address", city: "co-city", insurance: "co-ins", vat_number: "co-vat", iban: "co-iban",
  quote_validity_days: "co-valid", payment_terms_days: "co-terms" };
function fillCompany() {
  for (const [k, id] of Object.entries(FIELDS)) $(id).value = company[k] ?? "";
  $("co-vatex").checked = !!company.vat_exempt;
  $("vat-wrap").classList.toggle("hide", $("co-vatex").checked);
  msg($("co-msg"), "");
}
$("co-vatex").onchange = () => $("vat-wrap").classList.toggle("hide", $("co-vatex").checked);

$("f-company").onsubmit = (e) => {
  e.preventDefault();
  const v = {};
  for (const [k, id] of Object.entries(FIELDS)) v[k] = $(id).value.trim() || null;
  if (!v.name) return msg($("co-msg"), "Le nom de l'entreprise est obligatoire.", "err");
  if (v.siret) {
    v.siret = v.siret.replace(/\s/g, "");
    if (!/^\d{14}$/.test(v.siret)) return msg($("co-msg"), "Le SIRET doit contenir 14 chiffres.", "err");
  }
  if (v.email && !validEmail(v.email)) return msg($("co-msg"), "L'e-mail professionnel n'est pas valide.", "err");
  if (v.iban) v.iban = v.iban.replace(/\s/g, "").toUpperCase();
  v.vat_exempt = $("co-vatex").checked;
  if (v.vat_exempt) v.vat_number = null;
  v.quote_validity_days = Math.min(365, Math.max(1, parseInt(v.quote_validity_days, 10) || 30));
  v.payment_terms_days = Math.min(60, Math.max(0, parseInt(v.payment_terms_days, 10) || 30));
  busy($("f-company").querySelector(".btn"), async () => {
    const { data, error } = await sb.from("companies").update(v).eq("id", company.id).select().single();
    if (error) return msg($("co-msg"), fr(error), "err");
    company = data; renderAll(); toast("Fiche entreprise enregistrée");
  });
};

/* Démarrage : onAuthStateChange envoie INITIAL_SESSION au chargement. */
}
