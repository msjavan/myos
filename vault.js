const DanaVault = (() => {
  const utf8 = new TextEncoder();
  const encode = bytes => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
  const decode = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
  const random = size => crypto.getRandomValues(new Uint8Array(size));
  async function derive(password, salt) {
    const material = await crypto.subtle.importKey("raw", utf8.encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({name:"PBKDF2", salt, iterations:600000, hash:"SHA-256"},
      material, {name:"AES-GCM", length:256}, false, ["encrypt","decrypt"]);
  }
  async function seal(tasks, key, salt) {
    const iv = random(12);
    const data = await crypto.subtle.encrypt({name:"AES-GCM",iv}, key, utf8.encode(JSON.stringify(tasks)));
    return {version:1,salt:encode(salt),iv:encode(iv),data:encode(new Uint8Array(data))};
  }
  async function open(record, password) {
    if (record.version !== 1) throw new Error("Unsupported vault version");
    const salt = decode(record.salt);
    const key = await derive(password, salt);
    const data = await crypto.subtle.decrypt({name:"AES-GCM",iv:decode(record.iv)},key,decode(record.data));
    return {key,salt,tasks:JSON.parse(new TextDecoder().decode(data))};
  }
  return {random,derive,seal,open};
})();
