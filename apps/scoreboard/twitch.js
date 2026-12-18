// Anonymous read-only Twitch chat client (no OAuth needed, uses a justinfan nick)
class TwitchChat {
  constructor() { this.ws = null; this.active = false; this.timer = null; }

  connect(channel, onMsg, onStatus) {
    this.active = true;
    this.channel = channel;
    this.onMsg = onMsg;
    this.onStatus = onStatus;
    this._open();
  }

  disconnect() {
    this.active = false;
    clearTimeout(this.timer);
    if (this.ws) this.ws.close();
  }

  _open() {
    this.onStatus('Conectando…', true);
    const ws = this.ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    ws.onopen = () => {
      ws.send('PASS SCHMOOPIIE');
      ws.send('NICK justinfan' + Math.floor(10000 + Math.random() * 90000));
      ws.send('JOIN #' + this.channel);
    };
    ws.onmessage = e => e.data.split('\r\n').forEach(l => this._line(l));
    ws.onclose = () => {
      if (this.active) {
        // Auto-reconnect so a network blip does not lose the session
        this.onStatus('Reconectando…', true);
        this.timer = setTimeout(() => this._open(), 3000);
      } else {
        this.onStatus('Desconectado', false);
      }
    };
  }

  _line(l) {
    if (l.startsWith('PING')) { this.ws.send('PONG :tmi.twitch.tv'); return; }
    if (/ JOIN #/.test(l)) { this.onStatus('Conectado a #' + this.channel, true); return; }
    // Format: :user!user@user.tmi.twitch.tv PRIVMSG #channel :message
    const m = l.match(/^:(\w+)!\S+ PRIVMSG #\S+ :(.*)$/);
    if (m) this.onMsg(m[1].toLowerCase(), m[2]);
  }
}
