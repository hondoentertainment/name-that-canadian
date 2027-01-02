/* global Peer, RoomLogic, qrcode */
/*
 * Connects phones and far-away displays to the host page over WebRTC. PeerJS's free public server
 * only introduces the browsers to each other; the game itself runs on the host page.
 */
(function () {
  const PREFIX = 'name-that-canadian-';
  const RETRY_MS = 2500;
  const SILENT_MS = 12000;
  const loaded = {};

  function loadScript(src) {
    loaded[src] ||= new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.onload = resolve;
      el.onerror = () => { delete loaded[src]; reject(new Error(`Could not load ${src}`)); };
      document.head.append(el);
    });
    return loaded[src];
  }

  /** Tests set NTC_PEER to use a local introduction server. */
  async function newPeer(id) {
    await loadScript('vendor/peerjs.min.js');
    const options = { debug: 0, ...(window.NTC_PEER || {}) };
    return id ? new Peer(id, options) : new Peer(options);
  }

  function joinUrl(code) {
    return new URL(`join.html?room=${code}`, location.href).href;
  }

  async function drawQr(el, code) {
    if (!el || el.dataset.code === code) return;
    el.dataset.code = code;
    try {
      await loadScript('vendor/qrcode.js');
      const qr = qrcode(0, 'M');
      qr.addData(joinUrl(code));
      qr.make();
      el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
      el.querySelector('svg')?.setAttribute('aria-hidden', 'true');
    } catch {
      delete el.dataset.code;
    }
  }

  /**
   * Host side. `handlers.onMessage(link, message)` gets everything guests send;
   * `handlers.onLeave(link, wasSilent)` runs once when a guest goes; `handlers.onStatus(text)` is one of
   * 'opening', 'open', 'offline' or 'taken'.
   */
  class RoomHost {
    constructor(code, handlers) {
      this.code = code;
      this.handlers = handlers;
      this.links = new Set();
      this.closed = false;
      this.start();
      this.sweeper = setInterval(() => this.sweep(), 4000);
    }

    async start() {
      if (this.closed) return;
      this.handlers.onStatus('opening');
      let peer;
      try {
        peer = await newPeer(PREFIX + this.code);
      } catch {
        this.retry();
        return;
      }
      if (this.closed) { peer.destroy(); return; }
      this.peer = peer;
      peer.on('open', () => this.handlers.onStatus('open'));
      peer.on('connection', conn => this.accept(conn));
      // Losing the introduction server leaves current players connected, so only reconnect to it.
      peer.on('disconnected', () => {
        if (this.closed || peer.destroyed) return;
        this.handlers.onStatus('offline');
        setTimeout(() => { if (!this.closed && !peer.destroyed) peer.reconnect(); }, RETRY_MS);
      });
      peer.on('error', err => {
        if (err.type === 'unavailable-id' || peer.destroyed) {
          // After a refresh the server can hold the old name for a few seconds.
          this.handlers.onStatus(err.type === 'unavailable-id' ? 'taken' : 'offline');
          peer.destroy();
          this.retry();
        }
      });
    }

    retry() {
      if (!this.closed) setTimeout(() => this.start(), RETRY_MS);
    }

    accept(conn) {
      const link = { conn, lastSeen: Date.now(), sent: '' };
      conn.on('open', () => this.links.add(link));
      conn.on('data', message => {
        link.lastSeen = Date.now();
        if (message && typeof message === 'object' && message.type !== 'ping') {
          this.handlers.onMessage(link, message);
        }
      });
      conn.on('close', () => this.drop(link));
      conn.on('error', () => this.drop(link));
    }

    drop(link, wasSilent = false) {
      if (this.closed || !this.links.delete(link)) return;
      link.conn.close();
      this.handlers.onLeave(link, wasSilent);
    }

    /** Phones that lose signal never say goodbye; they just stop pinging. */
    sweep() {
      const cutoff = Date.now() - SILENT_MS;
      [...this.links].filter(l => l.lastSeen < cutoff).forEach(l => this.drop(l, true));
    }

    /** Skips messages identical to the last one, so an idle phone is left alone. */
    send(link, message) {
      const text = JSON.stringify(message);
      if (link.sent === text || !link.conn.open) return;
      link.sent = text;
      link.conn.send(message);
    }

    close() {
      this.closed = true;
      clearInterval(this.sweeper);
      this.links.forEach(l => l.conn.close());
      this.links.clear();
      this.peer?.destroy();
    }
  }

  /**
   * Guest side, for phones and remote displays. Keeps trying to reconnect until closed.
   * `onStatus` gets 'connecting', 'connected', 'missing' (no such room) or 'lost'.
   */
  class RoomGuest {
    constructor(code, { hello, onMessage, onStatus }) {
      Object.assign(this, { code, hello, onMessage, onStatus, closed: false, everConnected: false });
      this.connect();
      this.pinger = setInterval(() => this.send({ type: 'ping' }), 3000);
      // Say goodbye when the page closes, so the host does not wait for the silence to be noticed.
      window.addEventListener('pagehide', () => this.conn?.close());
    }

    async connect() {
      if (this.closed) return;
      this.onStatus(this.everConnected ? 'lost' : 'connecting');
      let peer;
      try {
        peer = await newPeer();
      } catch {
        this.again('lost');
        return;
      }
      if (this.closed) { peer.destroy(); return; }
      this.peer = peer;
      const attempt = setTimeout(() => this.again(this.everConnected ? 'lost' : 'missing'), 10000);
      peer.on('open', () => {
        const conn = peer.connect(PREFIX + this.code, { reliable: true });
        this.conn = conn;
        conn.on('open', () => {
          clearTimeout(attempt);
          this.everConnected = true;
          this.onStatus('connected');
          this.send(this.hello());
        });
        conn.on('data', message => this.onMessage(message));
        conn.on('close', () => this.again('lost'));
        conn.on('error', () => this.again('lost'));
      });
      peer.on('error', err => {
        // Losing the introduction server does not matter once the host is connected.
        if (this.conn?.open) return;
        clearTimeout(attempt);
        this.again(err.type === 'peer-unavailable' && !this.everConnected ? 'missing' : 'lost');
      });
      this.attempt = attempt;
    }

    again(status) {
      if (this.closed || this.waiting) return;
      clearTimeout(this.attempt);
      this.waiting = true;
      this.onStatus(status);
      this.peer?.destroy();
      this.conn = null;
      setTimeout(() => { this.waiting = false; this.connect(); }, RETRY_MS);
    }

    send(message) {
      if (this.conn?.open) this.conn.send(message);
    }

    close() {
      this.closed = true;
      clearInterval(this.pinger);
      clearTimeout(this.attempt);
      this.peer?.destroy();
    }
  }

  window.Room = { RoomHost, RoomGuest, joinUrl, drawQr, cleanCode: RoomLogic.cleanCode };
})();
