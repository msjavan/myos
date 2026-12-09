const vaultId = "dana-mobile-vault";
const legacyId = "dana-mobile-tasks";
const byId = id => document.getElementById(id);
let session;
let record;
let busy = false;
function status(message) { byId("status").textContent = message; }
function readRecord() { return JSON.parse(localStorage.getItem(vaultId) || "null"); }
function showLock() {
  session = undefined;
  byId("work").hidden = true;
  byId("tasks").replaceChildren();
  byId("next").textContent = "";
  byId("capture").reset();
  byId("unlock").reset();
  record = readRecord();
  byId("lock-title").textContent = record ? "باز کردن داده‌ها" : "تنظیم گذرواژهٔ محلی";
  byId("password").minLength = record ? 1 : 12;
  byId("password").autocomplete = record ? "current-password" : "new-password";
  byId("confirm-label").hidden = Boolean(record);
  byId("confirm").required = !record;
  byId("unlock").hidden = false;
}
async function write(tasks, current) {
  const sealed = await DanaVault.seal(tasks,current.key,current.salt);
  localStorage.setItem(vaultId,JSON.stringify(sealed));
  record = sealed;
  current.tasks = tasks;
}
byId("unlock").onsubmit = async event => {
  event.preventDefault();
  if (busy) return;
  busy = true;
  const password = byId("password").value;
  status("");
  try {
    await navigator.locks.request(vaultId, async () => {
      const stored = readRecord();
      if (stored) session = await DanaVault.open(stored,password);
      else {
        if (password.length < 12 || password !== byId("confirm").value) {
          status("گذرواژه باید دست‌کم ۱۲ نویسه باشد و تکرار آن مطابقت داشته باشد.");
          return;
        }
        const salt = DanaVault.random(16);
        const initial = {salt,key:await DanaVault.derive(password,salt)};
        await write(JSON.parse(localStorage.getItem(legacyId) || "[]"),initial);
        session = initial;
      }
      localStorage.removeItem(legacyId);
      record = readRecord();
    });
    if (!session) return;
    byId("unlock").reset();
    byId("unlock").hidden = true;
    byId("work").hidden = false;
    render();
  } catch {
    showLock();
    status("باز کردن داده‌ها ممکن نشد. گذرواژه و فضای ذخیرهٔ مرورگر را بررسی کنید.");
  } finally { busy = false; }
};
async function save(change) {
  if (!session || busy) return false;
  busy = true;
  try {
    await navigator.locks.request(vaultId,async () => {
      if (JSON.stringify(readRecord()) !== JSON.stringify(record)) throw new Error("Vault changed");
      await write(change(session.tasks),session);
    });
    status("");
    render();
    return true;
  } catch {
    status("ذخیره انجام نشد. اگر دانا در تب دیگری باز است، دوباره قفل را باز کنید.");
    return false;
  } finally { busy = false; }
}
function render() {
  const tasks = session.tasks;
  byId("next").textContent = tasks.find(task => !task.done)?.title || "هنوز کاری برای پیگیری ندارید.";
  byId("tasks").replaceChildren(...tasks.map(task => {
    const row = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = task.title;
    const action = document.createElement("button");
    action.type = "button";
    action.textContent = task.done ? "بازگشایی" : "انجام شد";
    action.setAttribute("aria-label", action.textContent + " — " + task.title);
    action.onclick = () => save(items => items.map(item => item.id === task.id ? {...item,done:!item.done} : item));
    row.append(label,action);
    return row;
  }));
}
byId("capture").onsubmit = async event => {
  event.preventDefault();
  const input = byId("title");
  const title = input.value.trim();
  if (title && await save(items => [...items,{id:crypto.randomUUID(),title,done:false}]) && input.value.trim() === title) input.value = "";
};
byId("lock").onclick = () => { if (!busy) { showLock(); status(""); byId("password").focus(); } };
byId("date").textContent = new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"full"}).format();
showLock();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => status("آماده‌سازی استفادهٔ آفلاین انجام نشد."));
