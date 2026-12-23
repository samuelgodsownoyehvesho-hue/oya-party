import type { AnimName } from './character';

export interface RemotePlayerMeta {
  id: string;
  name: string;
  charId: string;
  isHost: boolean;
}

export interface RemotePlayerState {
  id: string;
  x: number;
  y: number;
  z: number;
  facing: number;
  anim: AnimName;
  roundScore: number;
}

export interface RoomSnapshot {
  code: string;
  hostId: string;
  players: RemotePlayerMeta[];
  phase: 'lobby' | 'playing';
  roundIndex: number;
}

type NetCallbacks = {
  onRoomUpdate?: (room: RoomSnapshot, selfId: string) => void;
  onStartParty?: (seed: number, playlist?: string[]) => void;
  onRemoteState?: (state: RemotePlayerState) => void;
  onStatus?: (msg: string) => void;
};

export class NetClient {
  private ws: WebSocket | null = null;
  public selfId = 'local';
  public roomCode = '';
  public isHost = true;
  public connected = false;
  public remoteStates = new Map<string, RemotePlayerState>();
  private callbacks: NetCallbacks = {};
  private lastSend = 0;

  public bind(callbacks: NetCallbacks) {
    this.callbacks = callbacks;
  }

  public connect(roomCode: string | null, playerName: string, charId: string): Promise<boolean> {
    return new Promise((resolve) => {
      try {
        const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
        const url = `${proto}//${location.host}/ws`;
        const ws = new WebSocket(url);
        let settled = false;

        const timeout = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            ws.close();
            resolve(false);
          }
        }, 1800);

        ws.onopen = () => {
          this.ws = ws;
          this.connected = true;
          ws.send(
            JSON.stringify({
              type: 'join',
              roomCode: roomCode?.toUpperCase() || '',
              name: playerName,
              charId,
            })
          );
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            resolve(true);
          }
        };

        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data as string);
            if (msg.type === 'welcome') {
              this.selfId = msg.selfId;
              this.roomCode = msg.room.code;
              this.isHost = msg.room.hostId === this.selfId;
              this.callbacks.onRoomUpdate?.(msg.room, this.selfId);
            } else if (msg.type === 'room') {
              this.roomCode = msg.room.code;
              this.isHost = msg.room.hostId === this.selfId;
              this.callbacks.onRoomUpdate?.(msg.room, this.selfId);
            } else if (msg.type === 'start') {
              this.callbacks.onStartParty?.(msg.seed || Date.now(), msg.playlist);
            } else if (msg.type === 'state' && msg.id !== this.selfId) {
              this.remoteStates.set(msg.id, msg as RemotePlayerState);
              this.callbacks.onRemoteState?.(msg as RemotePlayerState);
            }
          } catch {
            // ignore malformed packet
          }
        };

        ws.onerror = () => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            resolve(false);
          }
        };

        ws.onclose = () => {
          this.connected = false;
          this.ws = null;
        };
      } catch {
        resolve(false);
      }
    });
  }

  public updateProfile(name: string, charId: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'profile', name, charId }));
  }

  public startParty(seed: number, playlist?: string[]) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'start', seed, playlist }));
  }

  public sendState(x: number, y: number, z: number, facing: number, anim: AnimName, roundScore: number) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (now - this.lastSend < 48) return; // ~20Hz
    this.lastSend = now;
    this.ws.send(
      JSON.stringify({
        type: 'state',
        x: Math.round(x * 100) / 100,
        y: Math.round(y * 100) / 100,
        z: Math.round(z * 100) / 100,
        facing: Math.round(facing * 100) / 100,
        anim,
        roundScore,
      })
    );
  }

  public disconnect() {
    this.ws?.close();
    this.ws = null;
    this.connected = false;
    this.remoteStates.clear();
  }
}

export const net = new NetClient();
