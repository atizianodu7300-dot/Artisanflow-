{
const $ = (id) => document.getElementById(id);
const sb = window.supabase.createClient(window.AF_CONFIG.supabaseUrl, window.AF_CONFIG.supabaseKey);

const TRADES = ["Multi-services", "Électricien", "Plombier", "Chauffagiste", "Maçon", "Peintre", "Plaquiste",
  "Carreleur", "Menuisier", "Couvreur", "Charpentier", "Façadier", "Paysagiste", "Serrurier", "Autre"];
$("co-trade").innerHTML = '<option value="">Choisir…</option>' + TRADES.map((t) => `<option>${t}</option>`).join("");

let user = null, company = null, recovering = false, entering = null;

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
    recovering = false; company = null; toast("Mot de passe modifié");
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
    user = null; company = null; entering = null; show("v-auth");
    if ($("f-login").classList.contains("hide")) authForm("login");
    return;
  }
  if (entering === session.user.id) return; // évite deux chargements simultanés
  if (company && user && user.id === session.user.id) return;
  entering = session.user.id;
  user = session.user;
  show("boot");
  try {
    await loadCompany();
  } catch (err) {
    entering = null;
    show("v-auth"); authForm("login");
    msg($("auth-msg"), "Impossible de charger ton espace : " + fr(err), "err");
    return;
  }
  entering = null;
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
$("b-logout2").onclick = logout;

/* ---------- navigation ---------- */
const PAGES = ["home", "quotes", "invoices", "quote", "clients", "client", "projects", "project", "company"];
const TAB_OF = { quote: "quotes", client: "clients", project: "projects" };
function go(p) {
  if (!PAGES.includes(p)) p = "home";
  if (p === "quote") TAB_OF.quote = kind === "invoice" ? "invoices" : "quotes";
  if (TAB_OF[p] && !openedDetail) p = TAB_OF[p];
  openedDetail = false;
  for (const x of PAGES) $("p-" + x).classList.toggle("hide", x !== p);
  const tab = TAB_OF[p] || p;
  document.querySelectorAll(".tabs button").forEach((b) => {
    if (b.dataset.go === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  if (location.hash.slice(1) !== tab) history.replaceState(null, "", "#" + tab);
  if (p === "home") loadKpis();
  if (p === "clients") loadClients();
  if (p === "quotes") loadQuotes();
  if (p === "invoices") loadInvoices();
  if (p === "projects") loadProjects();
  scrollTo(0, 0);
}
let openedDetail = false;
function goDetail(p) { openedDetail = true; go(p); }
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
  const [a, c, d, inv] = await Promise.all([
    count("documents", (q) => q.eq("document_type", "quote").eq("status", "sent")),
    count("clients", (q) => q),
    count("projects", (q) => q.eq("status", "in_progress")),
    sb.from("documents").select("id, document_type, status, due_date, total, subtotal")
      .eq("company_id", company.id).eq("document_type", "invoice").in("status", ["unpaid", "overdue"])
  ]);
  $("k-quotes").textContent = a; $("k-clients").textContent = c; $("k-projects").textContent = d;
  const open = inv.error ? null : (inv.data || []);
  $("k-unpaid").textContent = open ? eur(open.reduce((s, x) => s + amount(x), 0)) : "–";
  const late = open ? open.filter(isLate) : [];
  $("late").classList.toggle("hide", !late.length);
  if (late.length) {
    $("late").replaceChildren(document.createTextNode(`${late.length} facture${late.length > 1 ? "s" : ""} en retard de paiement (${eur(late.reduce((s, x) => s + amount(x), 0))}).`));
    const b = el("button", null, "Voir et relancer"); b.type = "button";
    b.onclick = () => { filters.invoice = "late"; $("i-filter").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.f === "late")); go("invoices"); };
    $("late").append(b);
  }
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

/* ---------- outils communs ---------- */
const eur = (n) => (Math.round((+n || 0) * 100) / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const num = (v) => { const x = parseFloat(String(v).replace(/\s/g, "").replace(",", ".")); return isFinite(x) ? x : 0; };
const frNum = (n) => String(n).replace(".", ",");
const dateFr = (d) => d ? new Date(d + (String(d).length === 10 ? "T12:00:00" : "")).toLocaleDateString("fr-FR") : "";
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function ask(title, text, okLabel) {
  return new Promise((res) => {
    $("dlg-t").textContent = title; $("dlg-p").textContent = text; $("dlg-ok").textContent = okLabel || "Confirmer";
    $("dlg").classList.remove("hide"); $("dlg-ok").focus();
    const done = (v) => { $("dlg").classList.add("hide"); $("dlg-ok").onclick = $("dlg-no").onclick = null; res(v); };
    $("dlg-ok").onclick = () => done(true); $("dlg-no").onclick = () => done(false);
  });
}
const STATUS = { draft: "Brouillon", sent: "Envoyé", accepted: "Accepté", rejected: "Refusé", cancelled: "Annulé",
  unpaid: "À payer", overdue: "En retard", paid: "Payée" };
function badge(node, s) { node.textContent = STATUS[s] || s || ""; node.className = "badge st-" + s; }

/* ---------- clients ---------- */
let clients = [], curClient = null;
async function fetchClients() {
  const { data, error } = await sb.from("clients").select("*").eq("company_id", company.id).order("name");
  if (error) throw error;
  clients = data || [];
}
async function loadClients() {
  const ul = $("cl-list"); ul.replaceChildren(el("li", "muted", "Chargement…"));
  try { await fetchClients(); } catch (e) { ul.replaceChildren(el("li", "msg err", fr(e))); return; }
  renderClients();
}
function renderClients() {
  const ul = $("cl-list"), s = $("cl-search").value.trim().toLowerCase();
  const rows = clients.filter((c) => !s || [c.name, c.company_name, c.phone, c.email, c.billing_address]
    .some((v) => v && v.toLowerCase().includes(s)));
  ul.replaceChildren();
  if (!clients.length) { ul.append(el("li", "empty", "Aucun client pour l'instant. Ajoute ton premier client avec « + Nouveau ».")); return; }
  if (!rows.length) { ul.append(el("li", "empty", "Aucun client ne correspond à ta recherche.")); return; }
  for (const c of rows) {
    const li = el("li"), b = el("button"), l = el("div");
    b.type = "button";
    l.append(el("span", "t", c.name), el("span", "s", [c.company_name, c.phone, c.billing_address].filter(Boolean).join(" · ") || "Pas de coordonnées"));
    b.append(l, el("span", "r muted", "›"));
    b.onclick = () => openClient(c);
    li.append(b); ul.append(li);
  }
}
$("cl-search").oninput = renderClients;

const CF = { name: "cf-name", company_name: "cf-company", phone: "cf-phone", email: "cf-email", billing_address: "cf-address", notes: "cf-notes" };
let afterClientSave = null;
function openClient(c, then) {
  curClient = c || null; afterClientSave = then || null;
  $("cf-title").textContent = c ? c.name : "Nouveau client";
  for (const [k, id] of Object.entries(CF)) $(id).value = (c && c[k]) || "";
  $("cf-del").classList.toggle("hide", !c); $("cf-quote").classList.toggle("hide", !c);
  msg($("cf-msg"), "");
  goDetail("client");
  if (!c) $("cf-name").focus();
}
$("b-new-client").onclick = () => openClient(null);
$("b-home-client").onclick = () => openClient(null);
$("f-client").onsubmit = (e) => {
  e.preventDefault();
  const v = {};
  for (const [k, id] of Object.entries(CF)) v[k] = $(id).value.trim() || null;
  if (!v.name) return msg($("cf-msg"), "Indique au moins le nom du client.", "err");
  if (v.email && !validEmail(v.email)) return msg($("cf-msg"), "L'e-mail du client n'est pas valide.", "err");
  busy($("f-client").querySelector(".btn"), async () => {
    let r;
    if (curClient) r = await sb.from("clients").update({ ...v, updated_at: new Date().toISOString() }).eq("id", curClient.id).select().single();
    else r = await sb.from("clients").insert({ ...v, company_id: company.id }).select().single();
    if (r.error) return msg($("cf-msg"), fr(r.error), "err");
    toast(curClient ? "Client modifié" : "Client ajouté");
    const saved = r.data;
    if (afterClientSave) { const f = afterClientSave; afterClientSave = null; await fetchClients(); f(saved); return; }
    go("clients");
  });
};
$("cf-del").onclick = async () => {
  if (!curClient || !(await ask("Supprimer ce client ?", `${curClient.name} sera retiré de ta liste.`, "Supprimer"))) return;
  const { error } = await sb.from("clients").delete().eq("id", curClient.id);
  if (error) {
    return msg($("cf-msg"), /foreign key|violates/i.test(error.message)
      ? "Ce client a des devis ou factures : il ne peut pas être supprimé." : fr(error), "err");
  }
  toast("Client supprimé"); go("clients");
};
$("cf-quote").onclick = () => openQuote(null, curClient && curClient.id);

/* ---------- devis et factures (éditeur commun) ---------- */
let docs = { quote: [], invoice: [] }, filters = { quote: "all", invoice: "all" }, cur = null, kind = "quote";
const UNITS = ["u", "m²", "ml", "m³", "h", "jour", "forfait", "kg", "lot"];
const RATES = [20, 10, 5.5, 0];
const exempt = () => !!company.vat_exempt;
const defaultRate = () => exempt() ? 0 : 10;
const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const isLate = (d) => d.document_type === "invoice" && (d.status === "overdue" || (d.status === "unpaid" && d.due_date && d.due_date < today()));
const shownStatus = (d) => isLate(d) ? "overdue" : d.status;
const amount = (d) => exempt() ? +d.subtotal : +d.total;
const WORD = { quote: { one: "devis", One: "Devis", new: "Nouveau devis", list: "quotes" },
  invoice: { one: "facture", One: "Facture", new: "Nouvelle facture", list: "invoices" } };

async function loadDocs(k) {
  const ul = $(k === "quote" ? "q-list" : "i-list"); ul.replaceChildren(el("li", "muted", "Chargement…"));
  const { data, error } = await sb.from("documents")
    .select("id, document_type, document_number, subject, status, total, subtotal, issue_date, due_date, client_id, clients(name)")
    .eq("company_id", company.id).eq("document_type", k).order("created_at", { ascending: false });
  if (error) { ul.replaceChildren(el("li", "msg err", fr(error))); return; }
  docs[k] = data || []; renderDocs(k);
}
const loadQuotes = () => loadDocs("quote");
const loadInvoices = () => loadDocs("invoice");
const MATCH = {
  all: () => true, draft: (d) => d.status === "draft", sent: (d) => d.status === "sent", accepted: (d) => d.status === "accepted",
  todo: (d) => d.status === "unpaid" || d.status === "overdue", late: isLate, paid: (d) => d.status === "paid"
};
function renderDocs(k) {
  const ul = $(k === "quote" ? "q-list" : "i-list"); ul.replaceChildren();
  const rows = docs[k].filter(MATCH[filters[k]]);
  if (!docs[k].length) {
    ul.append(el("li", "empty", k === "quote" ? "Aucun devis pour l'instant. Crée ton premier devis avec « + Nouveau »."
      : "Aucune facture pour l'instant. Crée-la depuis un devis accepté, ou avec « + Nouvelle »."));
    return;
  }
  if (!rows.length) { ul.append(el("li", "empty", "Rien dans cette catégorie.")); return; }
  for (const d of rows) {
    const li = el("li"), b = el("button"), l = el("div"), r = el("div", "r"), bd = el("span");
    b.type = "button";
    l.append(el("span", "t", (d.clients && d.clients.name) || "Sans client"), el("span", "s", `${d.document_number} · ${d.subject}`));
    badge(bd, shownStatus(d));
    r.append(el("span", "amt", eur(amount(d))), bd);
    b.append(l, r); b.onclick = () => openDoc(d.id);
    li.append(b); ul.append(li);
  }
}
function chipFilter(boxId, k, render) {
  $(boxId).onclick = (e) => {
    const b = e.target.closest("button[data-f]"); if (!b) return;
    filters[k] = b.dataset.f;
    $(boxId).querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    render();
  };
}
chipFilter("q-filter", "quote", () => renderDocs("quote"));
chipFilter("i-filter", "invoice", () => renderDocs("invoice"));

function fillClientSelect(sel, selected, withNew) {
  const s = $(sel); s.replaceChildren();
  const o0 = el("option", null, "Choisir un client…"); o0.value = ""; s.append(o0);
  for (const c of clients) { const o = el("option", null, c.name); o.value = c.id; s.append(o); }
  if (withNew) { const on = el("option", null, "+ Ajouter un nouveau client"); on.value = "__new"; s.append(on); }
  s.value = selected || "";
}
$("qe-client").onchange = () => {
  if ($("qe-client").value !== "__new") return;
  const keep = cur; keep.subject = $("qe-subject").value; keep.notes = $("qe-notes").value;
  openClient(null, (c) => { cur = keep; cur.client_id = c.id; showDoc(); goDetail("quote"); });
};

async function openDoc(id, k, clientId) {
  try { await fetchClients(); } catch (e) { toast(fr(e)); return; }
  if (!id) {
    kind = k;
    cur = { id: null, document_type: k, status: "draft", client_id: clientId || "", subject: "", notes: "",
      lines: [{ description: "", quantity: 1, unit: "u", unit_price: 0, tax_rate: defaultRate() }] };
  } else {
    const [d, it] = await Promise.all([
      sb.from("documents").select("*").eq("id", id).single(),
      sb.from("document_items").select("*").eq("document_id", id).order("created_at")
    ]);
    if (d.error || it.error) { toast(fr(d.error || it.error)); return; }
    kind = d.data.document_type;
    cur = { ...d.data, lines: (it.data || []).map((l) => ({ description: l.description, quantity: +l.quantity,
      unit: l.unit, unit_price: +l.unit_price, tax_rate: +l.tax_rate })) };
  }
  showDoc(); goDetail("quote");
}
const openQuote = (id, clientId) => openDoc(id, "quote", clientId);
$("b-new-quote").onclick = () => openDoc(null, "quote");
$("b-home-quote").onclick = () => openDoc(null, "quote");
$("b-new-invoice").onclick = () => openDoc(null, "invoice");
$("b-home-invoice").onclick = () => openDoc(null, "invoice");
$("qe-back").onclick = () => go(WORD[kind].list);

function showDoc() {
  const draft = cur.status === "draft", inv = kind === "invoice", st = shownStatus(cur);
  const unpaid = inv && (cur.status === "unpaid" || cur.status === "overdue");
  $("qe-back").textContent = "‹ " + (inv ? "Factures" : "Devis");
  $("qe-title").textContent = cur.id ? (cur.document_number + (draft ? " (brouillon)" : "")) : WORD[kind].new;
  badge($("qe-status"), cur.id ? st : "");
  $("qe-lines-t").textContent = inv ? "Lignes de la facture" : "Lignes du devis";
  fillClientSelect("qe-client", cur.client_id, draft);
  $("qe-subject").value = cur.subject || ""; $("qe-notes").value = cur.notes || "";
  $("qe-notes").placeholder = inv ? "Ex : Acompte de 600 € déjà versé le 02/12" : "Ex : Acompte de 30 % à la signature";
  $("f-quote").classList.toggle("locked", !draft);
  for (const id of ["qe-client", "qe-subject", "qe-notes"]) $(id).disabled = !draft;
  const vis = (id, on) => $(id).classList.toggle("hide", !on);
  vis("qe-add", draft); vis("qe-save", draft);
  vis("qe-issue", draft && cur.id); vis("qe-del", draft && cur.id && !inv);
  vis("qe-pdf", !!cur.id);
  vis("qe-accept", !inv && cur.status === "sent"); vis("qe-refuse", !inv && cur.status === "sent");
  vis("qe-invoice", !inv && (cur.status === "sent" || cur.status === "accepted"));
  vis("qe-paid", unpaid); vis("qe-remind", unpaid);
  vis("qe-open-src", inv && !!cur.source_quote_id);
  $("qe-issue").textContent = inv ? "Valider la facture" : "Valider et envoyer";
  $("qe-pdf").textContent = draft ? "Aperçu PDF (brouillon)" : "Télécharger le PDF";
  let info = "";
  if (draft && cur.id) info = inv ? "Brouillon de facture. Vérifie-le puis valide-le : une facture validée ne peut plus être modifiée ni supprimée."
    : "Brouillon enregistré. Quand il est prêt, valide-le : il ne sera plus modifiable et tu pourras l'envoyer.";
  else if (unpaid) info = (isLate(cur) ? "En retard : échéance dépassée le " : "À payer avant le ") + dateFr(cur.due_date) +
    (cur.reminder_count ? ` · ${cur.reminder_count} relance${cur.reminder_count > 1 ? "s" : ""} (dernière le ${dateFr(String(cur.last_reminder_at).slice(0, 10))})` : "");
  else if (cur.status === "paid" && cur.paid_at) info = "Payée le " + dateFr(String(cur.paid_at).slice(0, 10)) + ".";
  msg($("qe-msg"), info, unpaid && isLate(cur) ? "err" : "");
  renderLines();
}

function renderLines() {
  const box = $("qe-lines"), draft = cur.status === "draft"; box.replaceChildren();
  cur.lines.forEach((l, i) => {
    const d = el("div", "ln");
    const mk = (lab, input, key) => { const w = el("div"); const lb = el("label", null, lab); input.id = `ln${i}-${key}`; lb.htmlFor = input.id; w.append(lb, input); return w; };
    const desc = el("textarea"); desc.rows = 2; desc.value = l.description; desc.placeholder = "Ex : Pose de carrelage sol 60x60";
    const qty = el("input"); qty.inputMode = "decimal"; qty.value = frNum(l.quantity);
    const unit = el("select"); for (const u of new Set([...UNITS, l.unit])) unit.append(el("option", null, u)); unit.value = l.unit;
    const pu = el("input"); pu.inputMode = "decimal"; pu.value = frNum(l.unit_price);
    const g = el("div", "ln-g" + (exempt() ? "" : " tva"));
    g.append(mk("Quantité", qty, "q"), mk("Unité", unit, "u"), mk("Prix unit. HT", pu, "p"));
    let rate = null;
    if (!exempt()) {
      rate = el("select");
      for (const r of new Set([...RATES, l.tax_rate])) { const o = el("option", null, frNum(r) + " %"); o.value = r; rate.append(o); }
      rate.value = l.tax_rate; g.append(mk("TVA", rate, "t"));
    }
    const foot = el("div", "ln-f"), tot = el("b");
    const del = el("button", "ln-del", "Supprimer"); del.type = "button";
    del.onclick = () => { cur.lines.splice(i, 1); renderLines(); };
    if (draft && cur.lines.length > 1) foot.append(del); else foot.append(el("span"));
    foot.append(tot);
    const upd = () => {
      l.description = desc.value; l.quantity = num(qty.value); l.unit = unit.value; l.unit_price = num(pu.value);
      if (rate) l.tax_rate = +rate.value;
      tot.textContent = eur(l.quantity * l.unit_price) + " HT"; totals();
    };
    for (const x of [desc, qty, unit, pu, rate]) if (x) { x.oninput = upd; x.disabled = !draft; }
    d.append(mk("Désignation", desc, "d"), g, foot); box.append(d); upd();
  });
  totals();
}
function calc() {
  let ht = 0, tva = 0;
  for (const l of cur.lines) {
    const lt = Math.round(l.quantity * l.unit_price * 100) / 100;
    ht += lt; tva += Math.round(lt * (exempt() ? 0 : l.tax_rate)) / 100;
  }
  return { ht, tva, ttc: ht + tva };
}
function totals() {
  const t = calc();
  $("qe-ht").textContent = eur(t.ht); $("qe-tva").textContent = eur(t.tva); $("qe-ttc").textContent = eur(t.ttc);
  $("qe-tva-row").classList.toggle("hide", exempt());
  $("qe-ttc-l").textContent = exempt() ? "Total à payer" : "Total TTC";
}
$("qe-add").onclick = () => {
  cur.lines.push({ description: "", quantity: 1, unit: "u", unit_price: 0, tax_rate: defaultRate() });
  renderLines(); const t = $("qe-lines").querySelectorAll("textarea"); t[t.length - 1].focus();
};

function validDoc() {
  cur.client_id = $("qe-client").value === "__new" ? "" : $("qe-client").value;
  cur.subject = $("qe-subject").value.trim(); cur.notes = $("qe-notes").value.trim();
  if (!cur.subject) return "Indique l'objet des travaux.";
  const lines = cur.lines.filter((l) => l.description.trim() || l.unit_price);
  if (!lines.length) return "Ajoute au moins une ligne avec une désignation.";
  for (const l of lines) {
    if (!l.description.trim()) return "Chaque ligne doit avoir une désignation.";
    if (!(l.quantity > 0)) return "La quantité doit être supérieure à 0.";
    if (l.unit_price < 0) return "Le prix ne peut pas être négatif.";
  }
  cur.lines = lines; return null;
}
const itemsJson = () => cur.lines.map((l) => ({ description: l.description.trim(), quantity: l.quantity, unit: l.unit,
  unit_price: l.unit_price, tax_rate: exempt() ? 0 : l.tax_rate }));
async function reloadCur() {
  const d = await sb.from("documents").select("*").eq("id", cur.id).single();
  if (!d.error) cur = { ...d.data, lines: cur.lines };
}

async function saveDoc() {
  const err = validDoc(); if (err) { msg($("qe-msg"), err, "err"); return false; }
  const client = cur.client_id || null;
  if (!cur.id) {
    const r = await sb.rpc("create_document", { p_company: company.id, p_type: kind, p_client: client, p_subject: cur.subject, p_items: itemsJson() });
    if (r.error) { msg($("qe-msg"), fr(r.error), "err"); return false; }
    cur.id = r.data;
    if (cur.notes) await sb.rpc("update_document", { p_doc: cur.id, p_client: client, p_subject: cur.subject, p_items: itemsJson(), p_notes: cur.notes });
  } else {
    const r = await sb.rpc("update_document", { p_doc: cur.id, p_client: client, p_subject: cur.subject, p_items: itemsJson(), p_notes: cur.notes || null });
    if (r.error) { msg($("qe-msg"), fr(r.error), "err"); return false; }
  }
  await reloadCur(); return true;
}
$("f-quote").onsubmit = (e) => {
  e.preventDefault();
  busy($("qe-save"), async () => { if (await saveDoc()) { toast("Brouillon enregistré"); showDoc(); } });
};
$("qe-issue").onclick = async () => {
  const inv = kind === "invoice";
  if (!$("qe-client").value || $("qe-client").value === "__new") return msg($("qe-msg"), `Choisis un client avant de valider ${inv ? "la facture" : "le devis"}.`, "err");
  if (inv && !company.siret) return msg($("qe-msg"), "Ajoute ton SIRET dans « Mon entreprise » (roue en haut à droite) : il est obligatoire sur une facture.", "err");
  const ok = await ask(inv ? "Valider cette facture ?" : "Valider ce devis ?",
    inv ? "Une facture validée ne peut plus être modifiée ni supprimée (obligation légale). En cas d'erreur, il faudra faire un avoir. Vérifie bien les montants."
      : "Il ne pourra plus être modifié ensuite (c'est la règle pour les documents envoyés). Vérifie bien les montants.",
    inv ? "Valider la facture" : "Valider le devis");
  if (!ok) return;
  busy($("qe-issue"), async () => {
    if (!(await saveDoc())) return;
    const r = await sb.rpc("issue_document", { p_doc: cur.id });
    if (r.error) return msg($("qe-msg"), fr(r.error), "err");
    await reloadCur(); toast(inv ? "Facture validée" : "Devis validé"); showDoc();
    msg($("qe-msg"), inv ? `Facture validée, à payer avant le ${dateFr(cur.due_date)}. Télécharge le PDF et envoie-le à ton client.`
      : "Devis validé. Télécharge le PDF et envoie-le à ton client.", "ok");
  });
};
async function setStatus(s, label) {
  const { error } = await sb.from("documents").update({ status: s, updated_at: new Date().toISOString() }).eq("id", cur.id);
  if (error) return msg($("qe-msg"), fr(error), "err");
  await reloadCur(); toast(label); showDoc();
}
$("qe-accept").onclick = () => setStatus("accepted", "Devis marqué comme accepté");
$("qe-refuse").onclick = async () => { if (await ask("Le client a refusé ?", "Le devis sera classé comme refusé.", "Oui, refusé")) setStatus("rejected", "Devis marqué comme refusé"); };
$("qe-paid").onclick = async () => { if (await ask("Facture payée ?", `Tu confirmes avoir reçu ${eur(amount(cur))} de ton client.`, "Oui, payée")) setStatus("paid", "Facture marquée comme payée"); };
$("qe-del").onclick = async () => {
  if (!(await ask("Supprimer ce brouillon ?", "Il sera définitivement effacé.", "Supprimer"))) return;
  const r = await sb.rpc("delete_draft_quote", { p_doc: cur.id });
  if (r.error) return msg($("qe-msg"), fr(r.error), "err");
  toast("Brouillon supprimé"); go("quotes");
};
$("qe-invoice").onclick = () => busy($("qe-invoice"), async () => {
  const r = await sb.rpc("quote_to_invoice", { p_quote: cur.id });
  if (r.error) return msg($("qe-msg"), fr(r.error), "err");
  toast("Facture créée à partir du devis"); openDoc(r.data);
});
$("qe-open-src").onclick = () => openDoc(cur.source_quote_id);

/* Relance : message prêt à envoyer par e-mail ou SMS */
$("qe-remind").onclick = async () => {
  const c = clients.find((x) => x.id === cur.client_id) || {};
  const late = isLate(cur);
  const text = `Bonjour ${c.name || ""},\n\n` +
    (late ? `Sauf erreur de ma part, la facture ${cur.document_number} d'un montant de ${eur(amount(cur))}, arrivée à échéance le ${dateFr(cur.due_date)}, n'a pas encore été réglée.`
      : `Je me permets de vous rappeler que la facture ${cur.document_number} d'un montant de ${eur(amount(cur))} est à régler avant le ${dateFr(cur.due_date)}.`) +
    (company.iban ? `\n\nVous pouvez effectuer le virement sur l'IBAN : ${company.iban}` : "") +
    `\n\nMerci d'avance,\n${company.name}${company.phone ? "\n" + company.phone : ""}`;
  const ok = await ask("Relancer le client", text, c.email ? "Envoyer par e-mail" : (c.phone ? "Envoyer par SMS" : "Copier le message"));
  if (!ok) return;
  await sb.rpc("log_reminder", { p_doc: cur.id });
  const subj = encodeURIComponent(`Facture ${cur.document_number}`), body = encodeURIComponent(text);
  if (c.email) location.href = `mailto:${encodeURIComponent(c.email)}?subject=${subj}&body=${body}`;
  else if (c.phone) location.href = `sms:${c.phone.replace(/[^\d+]/g, "")}&body=${body}`;
  else { try { await navigator.clipboard.writeText(text); toast("Message copié"); } catch (e) { toast("Copie impossible"); } }
  await reloadCur(); showDoc();
};

/* ---------- PDF ---------- */
function mentions() {
  const m = [], inv = kind === "invoice";
  if (inv) {
    if (cur.due_date) m.push(`Date d'échéance : ${dateFr(cur.due_date)}. Paiement par virement${company.iban ? " (IBAN : " + company.iban + ")" : ""}.`);
    m.push("En cas de retard de paiement, des pénalités au taux de trois fois le taux d'intérêt légal sont exigibles, ainsi qu'une indemnité forfaitaire de 40 € pour frais de recouvrement (clients professionnels). Pas d'escompte pour paiement anticipé.");
    if (cur.source_quote_id) { const q = docs.quote.find((x) => x.id === cur.source_quote_id); if (q) m.push("Selon devis " + q.document_number + "."); }
  } else {
    m.push(`Devis valable ${company.quote_validity_days || 30} jours à compter de sa date d'émission. Devis gratuit.`);
  }
  if (exempt()) m.push("TVA non applicable, art. 293 B du CGI.");
  else if (cur.lines.some((l) => l.tax_rate === 10 || l.tax_rate === 5.5))
    m.push("Taux réduit de TVA applicable aux travaux dans un logement achevé depuis plus de deux ans, sous réserve des conditions prévues par la loi.");
  if (company.insurance) m.push("Assurance décennale : " + company.insurance + ".");
  if (cur.notes) m.push(cur.notes);
  return m;
}
$("qe-pdf").onclick = () => {
  if (!window.jspdf) return msg($("qe-msg"), "Le module PDF n'a pas pu se charger. Vérifie ta connexion.", "err");
  const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: "mm", format: "a4" });
  const B = [29, 78, 216], t = calc(), draft = cur.status === "draft", inv = kind === "invoice";
  const TITLE = inv ? "FACTURE" : "DEVIS";
  const c = clients.find((x) => x.id === cur.client_id);
  const clean = (s) => String(s || "").replace(/[  ]/g, " ");
  const E = (n) => clean(eur(n));
  if (draft) { doc.setTextColor(232); doc.setFont("helvetica", "bold"); doc.setFontSize(60); doc.text("BROUILLON", 105, 200, { align: "center", angle: 30 }); doc.setTextColor(0); }
  let y = 18;
  doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text(clean(company.name), 15, y);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  const co = [company.address, company.city, company.phone, company.email,
    company.siret && "SIRET " + company.siret, !exempt() && company.vat_number && "TVA " + company.vat_number].filter(Boolean);
  co.forEach((s, i) => doc.text(clean(s), 15, y + 6 + i * 4.5));
  doc.setFontSize(16); doc.setTextColor(...B); doc.setFont("helvetica", "bold");
  doc.text(draft ? TITLE + " (brouillon)" : TITLE + " " + cur.document_number, 195, y, { align: "right" });
  doc.setTextColor(0); doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  doc.text("Date : " + dateFr(cur.issue_date || today()), 195, y + 6, { align: "right" });
  if (cur.due_date) doc.text((inv ? "Échéance : " : "Valable jusqu'au : ") + dateFr(cur.due_date), 195, y + 10.5, { align: "right" });
  y = Math.max(52, y + 10 + co.length * 4.5);
  doc.setFillColor(232, 240, 255); doc.rect(110, y - 5, 85, 24, "F");
  doc.setFont("helvetica", "bold"); doc.text("Client", 113, y); doc.setFont("helvetica", "normal");
  doc.text(doc.splitTextToSize(clean(c ? [c.name, c.company_name, c.billing_address].filter(Boolean).join("\n") : "Client non renseigné"), 78), 113, y + 5);
  y += 30; doc.setFont("helvetica", "bold"); doc.setFontSize(11);
  doc.text(doc.splitTextToSize("Objet : " + clean(cur.subject), 180), 15, y);
  y += 10; doc.setFillColor(...B); doc.rect(15, y - 5, 180, 8, "F"); doc.setTextColor(255); doc.setFontSize(9);
  doc.text("Désignation", 17, y); doc.text("Qté", 118, y, { align: "right" }); doc.text("Unité", 121, y);
  doc.text("P.U. HT", 152, y, { align: "right" });
  if (!exempt()) doc.text("TVA", 164, y, { align: "right" });
  doc.text("Total HT", 193, y, { align: "right" });
  doc.setTextColor(0); doc.setFont("helvetica", "normal"); y += 8;
  for (const l of cur.lines) {
    const w = doc.splitTextToSize(clean(l.description), 92);
    if (y + w.length * 4.5 > 270) { doc.addPage(); y = 20; }
    doc.text(w, 17, y); doc.text(frNum(l.quantity), 118, y, { align: "right" }); doc.text(clean(l.unit), 121, y);
    doc.text(E(l.unit_price), 152, y, { align: "right" });
    if (!exempt()) doc.text(frNum(l.tax_rate) + "%", 164, y, { align: "right" });
    doc.text(E(l.quantity * l.unit_price), 193, y, { align: "right" });
    y += w.length * 4.5 + 2; doc.setDrawColor(226, 232, 240); doc.line(15, y - 2, 195, y - 2); y += 2;
  }
  if (y > 235) { doc.addPage(); y = 20; }
  y += 4; doc.setFontSize(10);
  const row = (a, b, bold) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.text(a, 135, y); doc.text(b, 193, y, { align: "right" }); y += 6; };
  row("Total HT", E(t.ht));
  if (!exempt()) row("TVA", E(t.tva));
  doc.setTextColor(...B); row(exempt() ? "Total à payer" : "Total TTC", E(t.ttc), true); doc.setTextColor(0);
  y += 6; doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
  const m = doc.splitTextToSize(clean(mentions().join("\n")), 180);
  if (y + m.length * 4 + 30 > 285) { doc.addPage(); y = 20; }
  doc.text(m, 15, y); y += m.length * 4 + 8;
  if (!inv) { doc.setFontSize(9); doc.text("Bon pour accord - date et signature du client :", 15, y); doc.setDrawColor(150); doc.rect(15, y + 3, 80, 25); }
  if (inv && cur.status === "paid") { doc.setTextColor(21, 128, 61); doc.setFontSize(40); doc.text("PAYÉE", 105, 150, { align: "center", angle: 20 }); doc.setTextColor(0); }
  doc.save((draft ? TITLE.charAt(0) + TITLE.slice(1).toLowerCase() + " brouillon" : (inv ? "Facture " : "Devis ") + cur.document_number) + ".pdf");
};

/* ---------- chantiers ---------- */
let projects = [], pFilter = "all", curProject = null;
const PSTATUS = { planned: "Prévu", in_progress: "En cours", completed: "Terminé", cancelled: "Annulé" };
async function loadProjects() {
  const ul = $("p-list"); ul.replaceChildren(el("li", "muted", "Chargement…"));
  const { data, error } = await sb.from("projects").select("*, clients(name)").eq("company_id", company.id).order("created_at", { ascending: false });
  if (error) { ul.replaceChildren(el("li", "msg err", fr(error))); return; }
  projects = data || []; renderProjects();
}
function renderProjects() {
  const ul = $("p-list"); ul.replaceChildren();
  const rows = projects.filter((p) => pFilter === "all" || p.status === pFilter);
  if (!projects.length) { ul.append(el("li", "empty", "Aucun chantier pour l'instant. Ajoute-le avec « + Nouveau ».")); return; }
  if (!rows.length) { ul.append(el("li", "empty", "Rien dans cette catégorie.")); return; }
  for (const p of rows) {
    const li = el("li"), b = el("button"), l = el("div"), r = el("div", "r"), bd = el("span");
    b.type = "button";
    l.append(el("span", "t", p.name), el("span", "s", [(p.clients && p.clients.name), p.start_date && "dès le " + dateFr(p.start_date), p.address].filter(Boolean).join(" · ") || "—"));
    bd.textContent = PSTATUS[p.status]; bd.className = "badge st-" + p.status; r.append(bd);
    b.append(l, r); b.onclick = () => openProject(p);
    li.append(b); ul.append(li);
  }
}
$("p-filter").onclick = (e) => {
  const b = e.target.closest("button[data-f]"); if (!b) return;
  pFilter = b.dataset.f; $("p-filter").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
  renderProjects();
};
const PF = { name: "pf-name", client_id: "pf-client", address: "pf-address", status: "pf-status", start_date: "pf-start", end_date: "pf-end", description: "pf-desc" };
async function openProject(p) {
  try { await fetchClients(); } catch (e) { toast(fr(e)); return; }
  curProject = p || null;
  fillClientSelect("pf-client", p && p.client_id, false);
  for (const [k, id] of Object.entries(PF)) if (k !== "client_id") $(id).value = (p && p[k]) || (k === "status" ? "planned" : "");
  $("pf-title").textContent = p ? p.name : "Nouveau chantier";
  $("pf-del").classList.toggle("hide", !p); msg($("pf-msg"), "");
  goDetail("project");
}
$("b-new-project").onclick = () => openProject(null);
$("b-home-project").onclick = () => openProject(null);
$("pf-client").onchange = () => {
  const c = clients.find((x) => x.id === $("pf-client").value);
  if (c && c.billing_address && !$("pf-address").value) $("pf-address").value = c.billing_address;
};
$("f-project").onsubmit = (e) => {
  e.preventDefault();
  const v = {};
  for (const [k, id] of Object.entries(PF)) v[k] = $(id).value.trim() || null;
  if (!v.name) return msg($("pf-msg"), "Donne un nom au chantier.", "err");
  if (v.start_date && v.end_date && v.end_date < v.start_date) return msg($("pf-msg"), "La date de fin est avant la date de début.", "err");
  busy($("f-project").querySelector(".btn"), async () => {
    const r = curProject
      ? await sb.from("projects").update({ ...v, updated_at: new Date().toISOString() }).eq("id", curProject.id).select().single()
      : await sb.from("projects").insert({ ...v, company_id: company.id }).select().single();
    if (r.error) return msg($("pf-msg"), fr(r.error), "err");
    toast(curProject ? "Chantier modifié" : "Chantier ajouté"); go("projects");
  });
};
$("pf-del").onclick = async () => {
  if (!curProject || !(await ask("Supprimer ce chantier ?", `« ${curProject.name} » sera effacé.`, "Supprimer"))) return;
  const { error } = await sb.from("projects").delete().eq("id", curProject.id);
  if (error) return msg($("pf-msg"), /foreign key|violates/i.test(error.message) ? "Ce chantier est lié à des devis ou factures : passe-le plutôt en « Annulé »." : fr(error), "err");
  toast("Chantier supprimé"); go("projects");
};

/* Démarrage : onAuthStateChange envoie INITIAL_SESSION au chargement. */
}
