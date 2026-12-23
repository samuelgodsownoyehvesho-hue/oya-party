import './ui/styles.css';
import { assets } from './core/assets';
import { sfx } from './core/audio';
import { InputController } from './core/input';
import { net, type RoomSnapshot } from './core/net';
import type { PlayerSlot } from './core/character';
import {
  BOT_NAMES,
  CHARACTERS,
  MINIGAMES,
  getCharacterById,
  getMinigameById,
  type GameCategory,
  type MinigameDef,
  type MinigameId,
} from './core/roster';
import { WorldScene } from './core/scene';
import { LobbyStage } from './games/lobbyStage';
import { PodiumStage } from './games/podiumStage';
import { MINIGAME_REGISTRY } from './games/registry';
import type { MinigameInstance } from './games/types';

type Screen = 'boot' | 'title' | 'lobby' | 'intro' | 'playing' | 'standings' | 'podium';
type PartyLength = 5 | 10 | 20;

const CATEGORIES: Array<'All' | GameCategory> = [
  'All',
  'Street',
  'Sports',
  'Territory',
  'Hustle',
  'Chaos',
  'Brain',
];

class OyaPartyApp {
  private world: WorldScene;
  private input = new InputController();
  private uiRoot = document.getElementById('ui-root')!;

  private screen: Screen = 'boot';
  private lobbyStage: LobbyStage | null = null;
  private podiumStage: PodiumStage | null = null;
  private currentGame: MinigameInstance | null = null;

  private playerName = localStorage.getItem('oya_name') || 'Player 1';
  private selectedCharId = localStorage.getItem('oya_char') || CHARACTERS[0].id;
  private partyLength: PartyLength = 5;
  private pickerCat: 'All' | GameCategory = 'All';
  private playlist: MinigameId[] = [];
  private players: PlayerSlot[] = [];
  private roomSnapshot: RoomSnapshot | null = null;

  private roundIndex = 0;
  private countdown = 3;
  private countdownAcc = 0;
  private timeLeft = 32;
  private standingsTimer = 0;
  private calloutText = '';
  private calloutTimer = 0;

  private bootBarEl!: HTMLDivElement;
  private bootLabelEl!: HTMLDivElement;
  private bootEl!: HTMLDivElement;
  private layerEl!: HTMLDivElement;
  private bannerEl!: HTMLDivElement;
  private calloutEl!: HTMLDivElement;
  private modalEl!: HTMLDivElement;
  private hudTimerEl: HTMLElement | null = null;
  private hudScoresEl: HTMLElement | null = null;
  private touchLayerEl!: HTMLDivElement;

  private lastFrame = performance.now();

  constructor() {
    const canvasRoot = document.getElementById('canvas-root')!;
    this.world = new WorldScene(canvasRoot);
    this.buildShell();
    this.setupNetwork();
    this.boot();
    requestAnimationFrame(this.loop);
  }

  private buildShell() {
    this.uiRoot.innerHTML = `
      <div class="boot-screen" id="boot-screen">
        <div class="boot-mark">OYA! PARTY</div>
        <div class="boot-bar-wrap"><div class="boot-bar" id="boot-bar"></div></div>
        <div class="boot-label" id="boot-label">Loading 3D cast & Lagos courtyard…</div>
      </div>
      <div class="top-tools" id="top-tools" style="display:none;">
        <button class="icon-pill" id="btn-mute" title="Toggle Sound">🔊 Sound</button>
        <button class="icon-pill" id="btn-home" style="display:none;" title="Back to Title">Home</button>
      </div>
      <div id="screen-layer"></div>
      <div class="banner-slot" id="banner-slot"></div>
      <div id="callout-slot"></div>
      <div id="modal-slot"></div>
      <div class="touch-controls" id="touch-controls">
        <div class="touch-stick" id="touch-stick"><div class="touch-knob" id="touch-knob"></div></div>
        <button class="touch-action-btn" id="touch-action">ACTION</button>
      </div>
    `;

    this.bootEl = document.getElementById('boot-screen') as HTMLDivElement;
    this.bootBarEl = document.getElementById('boot-bar') as HTMLDivElement;
    this.bootLabelEl = document.getElementById('boot-label') as HTMLDivElement;
    this.layerEl = document.getElementById('screen-layer') as HTMLDivElement;
    this.bannerEl = document.getElementById('banner-slot') as HTMLDivElement;
    this.calloutEl = document.getElementById('callout-slot') as HTMLDivElement;
    this.modalEl = document.getElementById('modal-slot') as HTMLDivElement;
    this.touchLayerEl = document.getElementById('touch-controls') as HTMLDivElement;

    const btnMute = document.getElementById('btn-mute')!;
    btnMute.addEventListener('click', () => {
      sfx.unlock();
      const muted = sfx.toggleMute();
      btnMute.textContent = muted ? '🔇 Muted' : '🔊 Sound';
      if (!muted) sfx.click();
    });

    document.getElementById('btn-home')!.addEventListener('click', () => {
      sfx.click();
      this.returnToTitle();
    });

    this.bindTouchControls();
  }

  private bindTouchControls() {
    const stick = document.getElementById('touch-stick')!;
    const knob = document.getElementById('touch-knob')!;
    const actionBtn = document.getElementById('touch-action')!;
    let stickId: number | null = null;
    const maxR = 42;

    const updateStick = (clientX: number, clientY: number) => {
      const rect = stick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.input.setTouchStick(dx / maxR, dy / maxR);
    };

    stick.addEventListener('pointerdown', (e) => {
      stickId = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    stick.addEventListener('pointermove', (e) => {
      if (e.pointerId === stickId) updateStick(e.clientX, e.clientY);
    });
    const endStick = (e: PointerEvent) => {
      if (e.pointerId === stickId) {
        stickId = null;
        knob.style.transform = 'translate(0px, 0px)';
        this.input.setTouchStick(0, 0);
      }
    };
    stick.addEventListener('pointerup', endStick);
    stick.addEventListener('pointercancel', endStick);

    actionBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.input.setTouchAction(true);
    });
    const endAction = () => this.input.setTouchAction(false);
    actionBtn.addEventListener('pointerup', endAction);
    actionBtn.addEventListener('pointercancel', endAction);
  }

  private setupNetwork() {
    net.bind({
      onRoomUpdate: (room) => {
        this.roomSnapshot = room;
        this.rebuildPlayersFromLobby();
        if (this.screen === 'lobby') this.renderLobby();
      },
      onStartParty: (seed, playlist) => {
        const list = (playlist?.length ? playlist : this.buildPlaylist(this.partyLength, seed)) as MinigameId[];
        this.beginPartySequence(list);
      },
    });
  }

  private buildPlaylist(length: number, seed: number): MinigameId[] {
    const ids = MINIGAMES.map((m) => m.id);
    let s = Math.abs(seed) % 2147483647 || 1337;
    const rand = () => {
      s = (s * 48271) % 2147483647;
      return (s - 1) / 2147483646;
    };
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return ids.slice(0, Math.min(length, ids.length));
  }

  private async boot() {
    try {
      await assets.preloadCore((ratio, label) => {
        this.bootBarEl.style.width = `${Math.round(ratio * 100)}%`;
        this.bootLabelEl.textContent = label;
      });
    } catch (err) {
      console.error('Asset preload error:', err);
    }

    this.lobbyStage = new LobbyStage(this.world);
    this.bootEl.classList.add('hidden');
    document.getElementById('top-tools')!.style.display = 'flex';

    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('room');
    if (inviteCode) {
      this.enterLobby(inviteCode.trim().toUpperCase());
    } else {
      this.showTitle();
    }
  }

  private showTitle() {
    this.screen = 'title';
    this.input.enabled = false;
    this.touchLayerEl.classList.remove('active');
    this.modalEl.innerHTML = '';
    this.bannerEl.innerHTML = '';
    document.getElementById('btn-home')!.style.display = 'none';
    this.cleanupGame();
    if (!this.lobbyStage) this.lobbyStage = new LobbyStage(this.world);
    this.lobbyStage.setMode('title');

    this.layerEl.innerHTML = `
      <div class="title-overlay">
        <div class="title-header">
          <div class="brand-pill"><span class="brand-dot"></span> ${MINIGAMES.length} Unique 3D Minigames · 2–4 Players</div>
          <h1 class="hero-title">OYA! PARTY</h1>
          <p class="hero-sub">44 distinct Nigerian street, sports, hustle, chaos & brain minigames — zero repeats, real sculpted 3D characters.</p>
        </div>
        <div class="title-footer">
          <div class="title-actions">
            <button class="btn-primary" id="btn-play-now">Play Now</button>
            <div class="join-inline">
              <input id="join-code-input" maxlength="6" placeholder="ROOM CODE" aria-label="Room Code" />
              <button id="btn-join-code">Join</button>
            </div>
          </div>
          <div class="minigame-strip">
            <span class="mini-tag">Street</span>
            <span class="mini-tag">Sports</span>
            <span class="mini-tag">Territory</span>
            <span class="mini-tag">Hustle</span>
            <span class="mini-tag">Chaos</span>
            <span class="mini-tag">Brain</span>
          </div>
        </div>
      </div>
    `;

    document.getElementById('btn-play-now')!.addEventListener('click', () => {
      sfx.unlock();
      sfx.click();
      sfx.startGroove();
      this.enterLobby(null);
    });

    const joinInput = document.getElementById('join-code-input') as HTMLInputElement;
    document.getElementById('btn-join-code')!.addEventListener('click', () => {
      sfx.unlock();
      sfx.click();
      sfx.startGroove();
      this.enterLobby(joinInput.value.trim().toUpperCase() || null);
    });
  }

  private async enterLobby(joinCode: string | null) {
    this.screen = 'lobby';
    this.input.enabled = false;
    this.touchLayerEl.classList.remove('active');
    this.modalEl.innerHTML = '';
    this.bannerEl.innerHTML = '';
    document.getElementById('btn-home')!.style.display = 'inline-flex';
    this.cleanupGame();
    if (!this.lobbyStage) this.lobbyStage = new LobbyStage(this.world);
    this.lobbyStage.setMode('lobby', this.selectedCharId);

    this.roomSnapshot = null;
    this.rebuildPlayersFromLobby();
    this.renderLobby();

    const connected = await net.connect(joinCode, this.playerName, this.selectedCharId);
    if (!connected) {
      this.rebuildPlayersFromLobby();
      if (this.screen === 'lobby') this.renderLobby();
    }
  }

  private rebuildPlayersFromLobby() {
    const slots: PlayerSlot[] = [];
    const usedChars = new Set<string>();

    if (this.roomSnapshot && net.connected) {
      for (const rp of this.roomSnapshot.players) {
        const def = getCharacterById(rp.charId);
        usedChars.add(def.id);
        slots.push({
          id: rp.id,
          name: rp.name,
          charId: def.id,
          isHuman: true,
          isLocal: rp.id === net.selfId,
          color: def.color,
          colorHex: def.accentHex,
          totalScore: 0,
          roundScore: 0,
        });
      }
    } else {
      const def = getCharacterById(this.selectedCharId);
      usedChars.add(def.id);
      slots.push({
        id: 'local',
        name: this.playerName || 'Player 1',
        charId: def.id,
        isHuman: true,
        isLocal: true,
        color: def.color,
        colorHex: def.accentHex,
        totalScore: 0,
        roundScore: 0,
      });
    }

    let botIdx = 0;
    for (const c of CHARACTERS) {
      if (slots.length >= 4) break;
      if (usedChars.has(c.id)) continue;
      usedChars.add(c.id);
      slots.push({
        id: `bot-${botIdx}`,
        name: `${BOT_NAMES[botIdx % BOT_NAMES.length]} (AI)`,
        charId: c.id,
        isHuman: false,
        isLocal: false,
        color: c.color,
        colorHex: c.accentHex,
        totalScore: 0,
        roundScore: 0,
      });
      botIdx++;
    }

    this.players = slots;
  }

  private renderLobby() {
    const selected = getCharacterById(this.selectedCharId);
    const roomCodeText = net.connected && net.roomCode ? `Room ${net.roomCode} · Copy` : 'Solo + 3 AI';
    const canStart = !net.connected || net.isHost;

    this.layerEl.innerHTML = `
      <div class="lobby-char-callout">
        <div class="lobby-char-role">${selected.title}</div>
        <div class="lobby-char-name">${selected.name}</div>
        <div class="lobby-char-quip">${selected.quip}</div>
      </div>
      <div class="lobby-shell">
        <div class="lobby-drawer">
          <div class="drawer-top">
            <h2 class="drawer-title">Pick your star</h2>
            <button class="room-badge" id="btn-copy-room" title="Copy room invite link">${roomCodeText}</button>
          </div>

          <div class="field-group">
            <label class="field-label" for="player-name-input">Your nickname</label>
            <input id="player-name-input" class="text-input" maxlength="12" value="${this.escapeHtml(this.playerName)}" />
          </div>

          <div class="field-group">
            <div class="field-label">Cast (6 rigged 3D characters)</div>
            <div class="char-grid">
              ${CHARACTERS.map(
                (c) => `
                  <button class="char-card ${c.id === this.selectedCharId ? 'selected' : ''}" data-char="${c.id}">
                    <img class="char-thumb" src="${c.portrait}" alt="${c.name}" />
                    <span class="char-card-name">${c.name}</span>
                  </button>
                `
              ).join('')}
            </div>
          </div>

          <div class="field-group">
            <div class="field-label">Party Mode (${MINIGAMES.length} unique minigames)</div>
            <div class="mode-pills">
              <button class="mode-pill ${this.partyLength === 5 ? 'active' : ''}" data-len="5">5 Quick</button>
              <button class="mode-pill ${this.partyLength === 10 ? 'active' : ''}" data-len="10">10 Party</button>
              <button class="mode-pill ${this.partyLength === 20 ? 'active' : ''}" data-len="20">20 Mega</button>
              <button class="mode-pill" id="btn-open-picker">Browse 44</button>
            </div>
          </div>

          <div class="drawer-footer">
            <button class="btn-emerald" id="btn-start-party" ${canStart ? '' : 'disabled'}>
              ${canStart ? `Start ${this.partyLength}-Round Party` : 'Waiting for host…'}
            </button>
          </div>
        </div>
      </div>
    `;

    this.layerEl.querySelectorAll<HTMLButtonElement>('.char-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.char!;
        this.selectedCharId = cid;
        localStorage.setItem('oya_char', cid);
        sfx.selectChar();
        this.lobbyStage?.showCharacter(cid);
        net.updateProfile(this.playerName, cid);
        this.rebuildPlayersFromLobby();
        this.renderLobby();
      });
    });

    this.layerEl.querySelectorAll<HTMLButtonElement>('.mode-pill[data-len]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.click();
        this.partyLength = Number(btn.dataset.len) as PartyLength;
        this.renderLobby();
      });
    });

    document.getElementById('btn-open-picker')!.addEventListener('click', () => {
      sfx.click();
      this.openGamePicker();
    });

    const nameInput = document.getElementById('player-name-input') as HTMLInputElement;
    nameInput.addEventListener('change', () => {
      this.playerName = nameInput.value.trim() || 'Player 1';
      localStorage.setItem('oya_name', this.playerName);
      net.updateProfile(this.playerName, this.selectedCharId);
      this.rebuildPlayersFromLobby();
      this.renderLobby();
    });

    document.getElementById('btn-copy-room')!.addEventListener('click', () => {
      sfx.click();
      if (net.connected && net.roomCode) {
        const link = `${location.origin}/?room=${net.roomCode}`;
        navigator.clipboard?.writeText(link).catch(() => {});
        this.showCallout(`Invite link copied: ${net.roomCode}`, '#0B7A4B');
      } else {
        this.showCallout('Run "npm start" to host live rooms!', '#0B7A4B');
      }
    });

    document.getElementById('btn-start-party')!.addEventListener('click', () => {
      sfx.unlock();
      sfx.click();
      const seed = Date.now();
      const list = this.buildPlaylist(this.partyLength, seed);
      if (net.connected && net.isHost) {
        net.startParty(seed, list);
      } else {
        this.beginPartySequence(list);
      }
    });
  }

  private openGamePicker() {
    const filtered =
      this.pickerCat === 'All'
        ? MINIGAMES
        : MINIGAMES.filter((m) => m.category === this.pickerCat);

    this.modalEl.innerHTML = `
      <div class="picker-overlay" id="picker-backdrop">
        <div class="picker-card">
          <div class="drawer-top">
            <h2 class="drawer-title">All ${MINIGAMES.length} Minigames</h2>
            <div style="display:flex;gap:8px;">
              <button class="icon-pill" id="btn-random-one">🎲 Surprise Me</button>
              <button class="icon-pill" id="btn-close-picker">Close</button>
            </div>
          </div>
          <div class="picker-tabs">
            ${CATEGORIES.map((cat) => {
              const count = cat === 'All' ? MINIGAMES.length : MINIGAMES.filter((m) => m.category === cat).length;
              return `<button class="picker-tab ${this.pickerCat === cat ? 'active' : ''}" data-cat="${cat}">${cat} (${count})</button>`;
            }).join('')}
          </div>
          <div class="picker-grid">
            ${filtered
              .map(
                (g) => `
                  <button class="picker-item" data-gid="${g.id}">
                    <div class="picker-item-sub"><span class="picker-dot" style="background:${g.badgeColor};"></span>${g.category} · ${g.subtitle}</div>
                    <div class="picker-item-title">${g.title}</div>
                    <div class="picker-item-desc">${g.objective}</div>
                  </button>
                `
              )
              .join('')}
          </div>
        </div>
      </div>
    `;

    const close = () => {
      this.modalEl.innerHTML = '';
    };
    const launchSingle = (gid: MinigameId) => {
      sfx.unlock();
      sfx.selectChar();
      close();
      if (net.connected && net.isHost) {
        net.startParty(Date.now(), [gid]);
      } else {
        this.beginPartySequence([gid]);
      }
    };

    document.getElementById('btn-close-picker')!.addEventListener('click', () => {
      sfx.click();
      close();
    });
    document.getElementById('btn-random-one')!.addEventListener('click', () => {
      const pick = MINIGAMES[Math.floor(Math.random() * MINIGAMES.length)].id;
      launchSingle(pick);
    });
    document.getElementById('picker-backdrop')!.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).id === 'picker-backdrop') close();
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('.picker-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.click();
        this.pickerCat = btn.dataset.cat as 'All' | GameCategory;
        this.openGamePicker();
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('.picker-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        launchSingle(btn.dataset.gid as MinigameId);
      });
    });
  }

  private beginPartySequence(list: MinigameId[]) {
    if (this.lobbyStage) {
      this.lobbyStage.dispose();
      this.lobbyStage = null;
    }
    this.playlist = list.length ? list : ['danfo-dash'];
    this.players.forEach((p) => {
      p.totalScore = 0;
      p.roundScore = 0;
    });
    this.roundIndex = 0;
    this.startRound(0);
  }

  private async startRound(index: number) {
    this.cleanupGame();
    this.bannerEl.innerHTML = '';
    this.roundIndex = index;
    const gid = this.playlist[index];
    const def = getMinigameById(gid);
    const entry = MINIGAME_REGISTRY[gid];

    this.showCallout(`Loading ${def.title}…`, '#16231C');
    await assets.preloadProps(entry.props);

    const gameCtx = {
      world: this.world,
      players: this.players,
      net,
      onScoreChange: () => this.refreshHudScores(),
      onCallout: (text: string, color?: string) => this.showCallout(text, color),
      onBanner: (html: string | null) => {
        this.bannerEl.innerHTML = html ?? '';
      },
    };

    this.currentGame = entry.create(gameCtx);
    this.timeLeft = def.duration;
    this.countdown = 3;
    this.countdownAcc = 0;
    this.screen = 'intro';
    this.input.enabled = false;
    this.touchLayerEl.classList.remove('active');

    this.renderGameHud(def, true);
    sfx.tick(false);
  }

  private renderGameHud(def: MinigameDef, showIntro: boolean) {
    this.layerEl.innerHTML = `
      <div class="hud-top">
        <div class="hud-round-pill">
          <div class="hud-round-sub">Round ${this.roundIndex + 1} of ${this.playlist.length} · ${def.subtitle}</div>
          <div class="hud-round-title">${def.title}</div>
        </div>
        <div class="hud-timer" id="hud-timer">${Math.ceil(this.timeLeft)}</div>
        <div class="hud-scores" id="hud-scores"></div>
      </div>
      <div class="hud-hint">${def.controls}</div>
      ${
        showIntro
          ? `
            <div class="center-modal-wrap" id="intro-overlay">
              <div class="intro-card">
                <span class="intro-badge" style="background:${def.badgeColor};">${def.category} · ${def.subtitle}</span>
                <h2 class="intro-title">${def.title}</h2>
                <p class="intro-obj">${def.objective}</p>
                <div class="intro-controls">${def.controls}</div>
                <div class="intro-count" id="intro-count">${this.countdown}</div>
              </div>
            </div>
          `
          : ''
      }
    `;

    this.hudTimerEl = document.getElementById('hud-timer');
    this.hudScoresEl = document.getElementById('hud-scores');
    this.refreshHudScores();
  }

  private refreshHudScores() {
    if (!this.hudScoresEl) return;
    this.hudScoresEl.innerHTML = this.players
      .map((p) => {
        const def = getCharacterById(p.charId);
        return `
          <div class="score-pill ${p.isLocal ? 'local' : ''}" style="border-color:${p.color};">
            <img src="${def.portrait}" alt="${p.name}" />
            <div>
              <div class="score-pill-name">${this.escapeHtml(p.name)}</div>
              <div class="score-pill-val">${p.roundScore}</div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  private finishRound() {
    this.screen = 'standings';
    this.input.enabled = false;
    this.touchLayerEl.classList.remove('active');
    this.bannerEl.innerHTML = '';
    sfx.fanfare();

    const byRound = [...this.players].sort((a, b) => b.roundScore - a.roundScore);
    const rankBonus = [10, 6, 3, 1];
    byRound.forEach((p, i) => {
      p.totalScore += p.roundScore + (rankBonus[i] ?? 0);
    });

    const overall = [...this.players].sort((a, b) => b.totalScore - a.totalScore);
    const isLast = this.roundIndex >= this.playlist.length - 1;
    const nextDef = !isLast ? getMinigameById(this.playlist[this.roundIndex + 1]) : null;
    this.standingsTimer = 5.5;

    this.layerEl.innerHTML = `
      <div class="center-modal-wrap">
        <div class="intro-card">
          <span class="intro-badge" style="background:#0B7A4B;">Round ${this.roundIndex + 1} Complete</span>
          <h2 class="intro-title">Standings</h2>
          <div class="standings-rows">
            ${overall
              .map((p, i) => {
                const def = getCharacterById(p.charId);
                return `
                  <div class="standing-row ${i === 0 ? 'leader' : ''}">
                    <div class="standing-rank">${i + 1}</div>
                    <img src="${def.portrait}" alt="${p.name}" />
                    <div class="standing-meta">
                      <div class="standing-name">${this.escapeHtml(p.name)}</div>
                      <div class="standing-delta">+${p.roundScore} round pts</div>
                    </div>
                    <div class="standing-total">${p.totalScore}</div>
                  </div>
                `;
              })
              .join('')}
          </div>
          <div style="margin-top:18px;">
            <button class="btn-primary" id="btn-next-round" style="width:100%;">
              ${isLast ? 'See Final Podium' : `Next: ${nextDef!.title}`}
            </button>
          </div>
        </div>
      </div>
    `;

    document.getElementById('btn-next-round')!.addEventListener('click', () => {
      sfx.click();
      this.advanceAfterStandings();
    });
  }

  private advanceAfterStandings() {
    if (this.screen !== 'standings') return;
    if (this.roundIndex >= this.playlist.length - 1) {
      this.showPodium();
    } else {
      this.startRound(this.roundIndex + 1);
    }
  }

  private showPodium() {
    this.cleanupGame();
    this.bannerEl.innerHTML = '';
    this.screen = 'podium';
    this.input.enabled = false;
    this.touchLayerEl.classList.remove('active');
    const ranked = [...this.players].sort((a, b) => b.totalScore - a.totalScore);
    this.podiumStage = new PodiumStage(this.world, ranked);
    sfx.fanfare();

    const champ = ranked[0];
    this.layerEl.innerHTML = `
      <div class="podium-overlay">
        <div class="podium-banner">
          <p>OYA! PARTY CHAMPION</p>
          <h1>${this.escapeHtml(champ.name)} · ${champ.totalScore} pts</h1>
        </div>
        <div class="podium-actions">
          <button class="btn-primary" id="btn-play-again">New Party</button>
          <button class="btn-secondary" id="btn-pick-another">Browse 44 Games</button>
          <button class="btn-secondary" id="btn-back-lobby">Lobby</button>
        </div>
      </div>
    `;

    document.getElementById('btn-play-again')!.addEventListener('click', () => {
      sfx.click();
      this.beginPartySequence(this.buildPlaylist(this.partyLength, Date.now()));
    });
    document.getElementById('btn-pick-another')!.addEventListener('click', () => {
      sfx.click();
      this.openGamePicker();
    });
    document.getElementById('btn-back-lobby')!.addEventListener('click', () => {
      sfx.click();
      this.enterLobby(null);
    });
  }

  private returnToTitle() {
    net.disconnect();
    this.cleanupGame();
    this.showTitle();
  }

  private cleanupGame() {
    if (this.currentGame) {
      this.currentGame.dispose();
      this.currentGame = null;
    }
    if (this.podiumStage) {
      this.podiumStage.dispose();
      this.podiumStage = null;
    }
  }

  private showCallout(text: string, color = '#16231C') {
    this.calloutText = text;
    this.calloutTimer = 1.65;
    this.calloutEl.innerHTML = `<div class="callout-toast" style="background:${color};">${this.escapeHtml(text)}</div>`;
  }

  private escapeHtml(str: string): string {
    return str.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
  }

  private loop = (now: number) => {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;

    if (this.calloutTimer > 0) {
      this.calloutTimer -= dt;
      if (this.calloutTimer <= 0 && this.calloutText) {
        this.calloutText = '';
        this.calloutEl.innerHTML = '';
      }
    }

    if (this.screen === 'title' || this.screen === 'lobby') {
      this.lobbyStage?.update(dt);
    } else if (this.screen === 'podium') {
      this.podiumStage?.update(dt);
    } else if (this.screen === 'intro') {
      this.currentGame?.update(dt, this.input.sample(), this.timeLeft, false);
      this.countdownAcc += dt;
      if (this.countdownAcc >= 1) {
        this.countdownAcc -= 1;
        this.countdown--;
        const countEl = document.getElementById('intro-count');
        if (this.countdown > 0) {
          if (countEl) countEl.textContent = String(this.countdown);
          sfx.tick(false);
        } else {
          sfx.tick(true);
          document.getElementById('intro-overlay')?.remove();
          this.screen = 'playing';
          this.input.enabled = true;
          this.touchLayerEl.classList.add('active');
          this.showCallout('OYA! GO!', '#0B7A4B');
        }
      }
    } else if (this.screen === 'playing') {
      const sample = this.input.sample();
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.hudTimerEl) {
        const secs = Math.ceil(this.timeLeft);
        this.hudTimerEl.textContent = String(secs);
        this.hudTimerEl.classList.toggle('urgent', secs <= 6);
      }
      this.currentGame?.update(dt, sample, this.timeLeft, true);
      if (this.timeLeft <= 0) {
        this.finishRound();
      }
    } else if (this.screen === 'standings') {
      this.currentGame?.update(dt, this.input.sample(), 0, false);
      this.standingsTimer -= dt;
      if (this.standingsTimer <= 0) {
        this.advanceAfterStandings();
      }
    }

    this.world.update(dt);
  };
}

new OyaPartyApp();
