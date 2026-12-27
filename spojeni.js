'use strict';
// Encrypted room link between one TV and its phones. The syntax stays within ES2018,
// because televisions keep the browser they were sold with (webOS 5 has Chromium 68).
const Spojeni = (() => {
  // To run your own MQTT broker, change this one address.
  const BROKER = 'wss://broker.emqx.io:8084/mqtt';
  const enc = new TextEncoder(),
    dec = new TextDecoder();
  const hex = (a) => Array.from(a, (x) => x.toString(16).padStart(2, '0')).join('');
  const randomId = () => hex(crypto.getRandomValues(new Uint8Array(12)));
  const b64 = (bytes) => btoa(String.fromCharCode.apply(null, new Uint8Array(bytes)));
  const raw = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const curve = { name: 'ECDH', namedCurve: 'P-256' };
  const ready = () => !!(window.Paho && window.crypto && crypto.subtle);
  // First digit 5–9 opens a TV room, 1–4 a room run by a phone.
  const tvPin = (s) => /^[5-9]\d{5}$/.test(s);
  const newPin = () => String(500000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 500000));

  async function keys(pin) {
    const secret = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('NaTahu / tv room / v1'), iterations: 210000 },
      secret,
      384
    );
    const bytes = new Uint8Array(bits);
    const key = await crypto.subtle.importKey('raw', bytes.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']);
    return { path: 'ntcz/tv1/' + hex(bytes.slice(0, 16)) + '/', key };
  }

  function open(pin, id, mine, onmessage, onchange) {
    let client = null,
      address = null,
      up = false,
      closed = false,
      retry = 0,
      watchdog = 0;
    const api = { failures: 0, since: 0, connected: () => up, send, close, connect };
    function drop() {
      clearTimeout(retry);
      clearTimeout(watchdog);
      const old = client;
      client = null;
      up = false;
      try {
        if (old && old.isConnected()) old.disconnect();
      } catch (e) {}
    }
    function lost(c) {
      if (closed || c !== client) return;
      drop();
      api.failures++;
      retry = setTimeout(connect, Math.min(10000, 1200 * api.failures));
      onchange();
    }
    function connect() {
      if (closed || !address) return;
      drop();
      const c = new Paho.Client(BROKER, 'nt' + randomId().slice(0, 20));
      client = c;
      const fail = () => lost(c);
      c.onMessageArrived = (m) => receive(m, c);
      c.onConnectionLost = fail;
      watchdog = setTimeout(fail, 23000);
      try {
        c.connect({
          timeout: 15,
          keepAliveInterval: 15,
          cleanSession: true,
          useSSL: BROKER.startsWith('wss'),
          mqttVersion: 4,
          reconnect: false,
          onFailure: fail,
          onSuccess: () => {
            if (client !== c) return c.disconnect();
            c.subscribe(address.path + mine, {
              qos: 0,
              timeout: 7,
              onFailure: fail,
              onSuccess: () => {
                if (client !== c) return;
                clearTimeout(watchdog);
                api.failures = 0;
                api.since = Date.now();
                up = true;
                onchange();
              },
            });
          },
        });
      } catch (e) {
        fail();
      }
    }
    async function receive(msg, c) {
      if (closed || c !== client || msg.retained) return;
      let m;
      try {
        const bytes = new Uint8Array(msg.payloadBytes);
        if (bytes.length < 30 || bytes.length > 36000) return;
        const plain = await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: bytes.slice(0, 12) },
          address.key,
          bytes.slice(12)
        );
        m = JSON.parse(dec.decode(plain));
      } catch (e) {
        return;
      }
      if (closed || !m || !/^[a-f0-9]{24}$/.test(m.from) || m.from === id || (m.to && m.to !== id)) return;
      onmessage(m);
    }
    async function send(packet, channel) {
      const c = client;
      if (!up || !c) return;
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const body = enc.encode(JSON.stringify(Object.assign({ from: id }, packet)));
      try {
        const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, address.key, body);
        if (c !== client || !up) return;
        const bytes = new Uint8Array(12 + cipher.byteLength);
        bytes.set(iv);
        bytes.set(new Uint8Array(cipher), 12);
        c.send(address.path + channel, bytes, 0, false);
      } catch (e) {
        lost(c);
      }
    }
    function close() {
      closed = true;
      drop();
    }
    keys(pin).then(
      (a) => {
        address = a;
        connect();
      },
      () => {
        api.failures = 99;
        onchange();
      }
    );
    return api;
  }

  // Photos get a second layer of encryption for one phone and one TV.
  async function device(jwk) {
    if (jwk && jwk.d)
      return {
        jwk,
        pub: jwk.pub,
        secret: await crypto.subtle.importKey('jwk', Object.assign({}, jwk, { pub: undefined }), curve, false, [
          'deriveKey',
        ]),
      };
    const pair = await crypto.subtle.generateKey(curve, true, ['deriveKey']);
    const pub = b64(await crypto.subtle.exportKey('raw', pair.publicKey));
    const out = await crypto.subtle.exportKey('jwk', pair.privateKey);
    return { jwk: Object.assign({}, out, { pub }), pub, secret: pair.privateKey };
  }
  async function shared(secret, pub) {
    const other = await crypto.subtle.importKey('raw', raw(pub), curve, false, []);
    return crypto.subtle.deriveKey(
      { name: 'ECDH', public: other },
      secret,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }
  async function seal(secret, pub, bytes) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const out = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await shared(secret, pub), bytes);
    return { iv: b64(iv), bytes: b64(out) };
  }
  async function unseal(secret, pub, m) {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: raw(m.iv) },
      await shared(secret, pub),
      raw(m.bytes)
    );
    return new Uint8Array(plain);
  }
  return { ready, open, randomId, newPin, tvPin, device, seal, unseal, b64, raw, BROKER };
})();
