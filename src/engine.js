// Fodinha — regras do jogo (funções puras, sem rede nem tela)
(function (root) {
  const RANKS = ['4', '5', '6', '7', 'Q', 'J', 'K', 'A', '2', '3'];
  const SUITS = ['o', 'e', 'c', 'p']; // ouros < espadas < copas < paus (manilhas)
  const SUIT_SYM = { o: '♦', e: '♠', c: '♥', p: '♣' };
  const SUIT_NAME = { o: 'ouros', e: 'espadas', c: 'copas', p: 'paus' };

  const DEFAULTS = { lives: 5, maxCards: 0, blindOne: true, dealerRestrict: true };

  function newDeck() {
    const d = [];
    for (const r of RANKS) for (const s of SUITS) d.push(r + s);
    return d;
  }
  function shuffle(a, rnd = Math.random) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const rankOf = (c) => c.slice(0, -1);
  const suitOf = (c) => c.slice(-1);
  const manilhaOf = (vira) => RANKS[(RANKS.indexOf(rankOf(vira)) + 1) % RANKS.length];

  function power(card, manilha) {
    if (rankOf(card) === manilha) return 100 + SUITS.indexOf(suitOf(card));
    return RANKS.indexOf(rankOf(card));
  }

  // Quem leva a vaza: cartas iguais (mesmo valor, não manilha) se anulam.
  function trickWinner(trick, manilha) {
    let rest = trick.slice();
    while (rest.length) {
      const top = Math.max(...rest.map((t) => power(t.card, manilha)));
      const best = rest.filter((t) => power(t.card, manilha) === top);
      if (best.length === 1) return best[0].pid;
      rest = rest.filter((t) => power(t.card, manilha) !== top);
    }
    return null; // tudo empatou: ninguém leva
  }

  function alive(s) {
    return s.players.filter((p) => p.lives > 0);
  }
  function maxFor(s) {
    const n = alive(s).length;
    const cap = Math.floor(39 / n);
    return s.opts.maxCards > 0 ? Math.min(cap, s.opts.maxCards) : cap;
  }
  function nextAlive(s, pid) {
    const ids = s.players.map((p) => p.id);
    let i = ids.indexOf(pid);
    for (let k = 0; k < ids.length; k++) {
      i = (i + 1) % ids.length;
      if (s.players[i].lives > 0) return s.players[i].id;
    }
    return pid;
  }

  function createGame(players, opts = {}) {
    const o = Object.assign({}, DEFAULTS, opts);
    const s = {
      phase: 'lobby',
      opts: o,
      players: players.map((p) => ({ id: p.id, name: p.name, bot: !!p.bot, lives: o.lives })),
      dealer: players[players.length - 1].id,
      cards: 0,
      dir: 1,
      round: 0,
      hands: {},
      bids: {},
      taken: {},
      trick: [],
      lastTrick: null,
      turn: null,
      leader: null,
      vira: null,
      manilha: null,
      history: [],
      winners: null,
      log: [],
    };
    return s;
  }

  function nextCards(s) {
    const max = maxFor(s);
    let c = s.cards + s.dir;
    let dir = s.dir;
    if (s.cards === 0) { c = 1; dir = 1; }
    if (c > max) { dir = -1; c = Math.max(1, max - 1); }
    if (c < 1) { dir = 1; c = Math.min(2, max); }
    return { c: Math.min(c, max), dir };
  }

  function startRound(s, rnd = Math.random) {
    const { c, dir } = nextCards(s);
    s.cards = c;
    s.dir = dir;
    s.round += 1;
    s.dealer = s.round === 1 ? s.dealer : nextAlive(s, s.dealer);
    if (s.players.find((p) => p.id === s.dealer).lives <= 0) s.dealer = nextAlive(s, s.dealer);
    const deck = shuffle(newDeck(), rnd);
    s.hands = {};
    s.bids = {};
    s.taken = {};
    const order = [];
    let p = s.dealer;
    for (let i = 0; i < alive(s).length; i++) { p = nextAlive(s, p); order.push(p); }
    for (const id of order) { s.hands[id] = deck.splice(0, c); s.taken[id] = 0; }
    s.vira = deck.shift();
    s.manilha = manilhaOf(s.vira);
    s.trick = [];
    s.lastTrick = null;
    s.leader = order[0];
    s.turn = order[0];
    s.phase = 'bid';
    s.log.push(`Rodada ${s.round}: ${c} carta${c > 1 ? 's' : ''}. Vira ${s.vira}.`);
    return s;
  }

  function forbiddenBid(s, pid) {
    if (!s.opts.dealerRestrict || pid !== s.dealer) return null;
    const sum = Object.values(s.bids).reduce((a, b) => a + b, 0);
    const f = s.cards - sum;
    return f >= 0 && f <= s.cards ? f : null;
  }

  function bid(s, pid, n) {
    if (s.phase !== 'bid') throw new Error('Não é hora de apostar');
    if (s.turn !== pid) throw new Error('Não é sua vez');
    n = Number(n);
    if (!Number.isInteger(n) || n < 0 || n > s.cards) throw new Error('Aposta inválida');
    if (forbiddenBid(s, pid) === n) throw new Error(`O último não pode pedir ${n}`);
    s.bids[pid] = n;
    if (pid === s.dealer) { s.phase = 'play'; s.turn = s.leader; }
    else s.turn = nextAlive(s, pid);
    return s;
  }

  function play(s, pid, card) {
    if (s.phase !== 'play') throw new Error('Não é hora de jogar');
    if (s.turn !== pid) throw new Error('Não é sua vez');
    const h = s.hands[pid];
    if (card === '?' && h.length === 1) card = h[0]; // rodada às cegas
    const i = h.indexOf(card);
    if (i < 0) throw new Error('Carta não está na mão');
    h.splice(i, 1);
    s.trick.push({ pid, card });
    if (s.trick.length === alive(s).length) {
      s.phase = 'trick';
      s.turn = null;
    } else s.turn = nextAlive(s, pid);
    return s;
  }

  // Fecha a vaza (o host chama depois de mostrar as cartas por um instante)
  function closeTrick(s) {
    if (s.phase !== 'trick') return s;
    const w = trickWinner(s.trick, s.manilha);
    if (w) s.taken[w] += 1;
    s.lastTrick = { cards: s.trick, winner: w };
    const leader = w || s.leader;
    s.trick = [];
    s.leader = leader;
    if (s.hands[leader].length === 0) return endRound(s);
    s.turn = leader;
    s.phase = 'play';
    return s;
  }

  function endRound(s) {
    const row = { round: s.round, cards: s.cards, vira: s.vira, res: {} };
    for (const p of alive(s)) {
      const b = s.bids[p.id], t = s.taken[p.id];
      const lost = Math.abs(b - t);
      p.lives -= lost;
      row.res[p.id] = { bid: b, took: t, lost };
    }
    s.history.push(row);
    s.phase = 'roundEnd';
    s.turn = null;
    const left = alive(s);
    if (left.length <= 1) {
      s.phase = 'over';
      if (left.length === 1) s.winners = [left[0].id];
      else {
        // todos morreram juntos: ganha quem ficou com mais vida
        const best = Math.max(...s.players.map((p) => p.lives));
        s.winners = s.players.filter((p) => p.lives === best).map((p) => p.id);
      }
    }
    return s;
  }

  // O que cada jogador pode ver (esconde a mão dos outros; na rodada de 1 carta, esconde a própria)
  function viewFor(s, pid) {
    const v = JSON.parse(JSON.stringify(s));
    const blind = s.opts.blindOne && s.cards === 1 && (s.phase === 'bid' || s.phase === 'play');
    v.handCounts = {};
    for (const id of Object.keys(s.hands)) {
      v.handCounts[id] = s.hands[id].length;
      const own = id === pid;
      if (blind ? own : !own) v.hands[id] = null;
    }
    v.me = pid;
    v.blind = blind;
    v.forbidden = s.phase === 'bid' && s.turn === pid ? forbiddenBid(s, pid) : null;
    return v;
  }

  // Robô simples para completar mesa / testes
  function botAction(s, pid) {
    const m = s.manilha;
    if (s.phase === 'bid') {
      let est;
      if (s.cards === 1 && s.opts.blindOne) {
        const seen = Object.entries(s.hands).filter(([id]) => id !== pid).map(([, h]) => power(h[0], m));
        const myGuess = 5; // média
        est = seen.every((p) => p < myGuess) ? 1 : 0;
      } else {
        est = s.hands[pid].filter((c) => power(c, m) >= 8).length;
      }
      est = Math.max(0, Math.min(s.cards, est));
      if (forbiddenBid(s, pid) === est) est = est > 0 ? est - 1 : est + 1;
      return { type: 'bid', n: est };
    }
    if (s.phase === 'play') {
      const h = s.hands[pid].slice().sort((a, b) => power(a, m) - power(b, m));
      const need = s.bids[pid] - s.taken[pid];
      return { type: 'play', card: need > 0 ? h[h.length - 1] : h[0] };
    }
    return null;
  }

  function apply(s, pid, a) {
    if (a.type === 'bid') return bid(s, pid, a.n);
    if (a.type === 'play') return play(s, pid, a.card);
    throw new Error('Ação desconhecida');
  }

  const api = { RANKS, SUITS, SUIT_SYM, SUIT_NAME, DEFAULTS, newDeck, shuffle, rankOf, suitOf, manilhaOf, power,
    trickWinner, createGame, startRound, bid, play, closeTrick, viewFor, botAction, apply, alive, maxFor, forbiddenBid, nextAlive };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Fodinha = api;
})(this);
