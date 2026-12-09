const DanaVault = (() => {
  const utf8 = new TextEncoder();
  const encode = bytes => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
  const decode = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
  const random = size => crypto.getRandomValues(new Uint8Array(size));
  async function derive(password, salt) {
    const material = await crypto.subtle.importKey("raw", utf8.encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({name:"PBKDF2", salt, iterations:600000, hash:"SHA-256"},
      material, {name:"AES-GCM", length:256}, true, ["encrypt","decrypt"]);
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
    return decrypt(record, key, salt);
  }
  async function decrypt(record, key, salt) {
    const data = await crypto.subtle.decrypt({name:"AES-GCM",iv:decode(record.iv)},key,decode(record.data));
    return {key,salt,tasks:JSON.parse(new TextDecoder().decode(data))};
  }
  const biometricAvailable = () => Boolean(window.PublicKeyCredential && navigator.credentials);
  async function biometricKey(credential, salt, id) {
    const secret = credential?.getClientExtensionResults().prf?.results?.first;
    if (!secret) throw new Error("PRF unavailable");
    if (credential.id !== id) throw new Error("Credential ID mismatch");
    const material = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({
      name: "HKDF", hash: "SHA-256", salt, info: utf8.encode("Dana biometric key wrapping v1")
    }, material, {name:"AES-GCM", length:256}, false, ["wrapKey","unwrapKey"]);
  }
  function requestCredential(id, salt) {
    return navigator.credentials.get({publicKey:{
      challenge: random(32),
      allowCredentials: [{type:"public-key", id:decode(id)}],
      userVerification: "required",
      extensions: {prf:{eval:{first:salt}}}
    }});
  }
  async function enroll(key) {
    const salt = random(32);
    const created = await navigator.credentials.create({publicKey:{
      challenge: random(32),
      rp: {name:"Dana"},
      user: {id:random(32), name:"dana-local", displayName:"Dana"},
      pubKeyCredParams: [{type:"public-key", alg:-7}, {type:"public-key", alg:-257}],
      authenticatorSelection: {authenticatorAttachment:"platform", userVerification:"required"},
      extensions: {prf:{eval:{first:salt}}}
    }});
    const prf = created?.getClientExtensionResults().prf;
    if (!created) throw new Error("Credential creation failed");
    const id = encode(new Uint8Array(created.rawId));
    const credential = prf?.results?.first ? created : await requestCredential(id, salt);
    const wrappingKey = await biometricKey(credential, salt, created.id);
    const iv = random(12);
    const wrapped = await crypto.subtle.wrapKey("raw", key, wrappingKey, {name:"AES-GCM", iv});
    return {id, salt:encode(salt), iv:encode(iv), key:encode(new Uint8Array(wrapped))};
  }
  async function openBiometric(record) {
    const biometric = record.biometric;
    const salt = decode(biometric.salt);
    const credential = await requestCredential(biometric.id, salt);
    // WebAuthn returns its credential ID in base64url, while vault bytes use base64.
    const id = biometric.id.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const wrappingKey = await biometricKey(credential, salt, id);
    const key = await crypto.subtle.unwrapKey("raw", decode(biometric.key), wrappingKey,
      {name:"AES-GCM", iv:decode(biometric.iv)}, "AES-GCM", true, ["encrypt","decrypt"]);
    return decrypt(record, key, decode(record.salt));
  }
  return {random,derive,seal,open,biometricAvailable,enroll,openBiometric};
})();
