/**
 * A way to reach another player in the room, whichever way the server was set up to
 * provide: straight to them over WebRTC, or passed along by the server itself.
 * Everything a session says goes through here as text.
 */
export interface Link {
  /** Starts reaching `peer`. `onOpen` is called once messages can flow. */
  connect(peer: string): void;
  /** Sends to a peer that is open. Anyone else is not there to hear it. */
  send(peer: string, text: string): void;
  /** Takes in whatever the server forwarded from another player. */
  receive(message: { type: string; from?: string; data?: unknown }): void;
  /** Drops every connection. The link can be used again. */
  close(): void;
}

interface Handlers {
  toServer: (message: object) => void;
  onOpen: (peer: string) => void;
  onData: (peer: string, text: string) => void;
}

export interface LinkMode {
  /** True when the server forwards everything. */
  relay: boolean;
  /** STUN servers, for peer to peer. */
  ice: string[];
}

export function createLink(mode: LinkMode, handlers: Handlers): Link {
  return mode.relay ? relayLink(handlers) : peerLink(mode.ice, handlers);
}

function relayLink({ toServer, onOpen, onData }: Handlers): Link {
  return {
    connect: (peer) => queueMicrotask(() => onOpen(peer)),
    send: (peer, text) => toServer({ type: "relay", to: peer, data: text }),
    receive: (m) => { if (m.type === "relay" && m.from) onData(m.from, String(m.data)); },
    close: () => {},
  };
}

/** A data channel message may be limited to 16 KB, so a long text goes in pieces. */
const CHUNK = 8000;
const MORE = "+";
const LAST = "=";

interface Peer {
  pc: RTCPeerConnection;
  channel?: RTCDataChannel;
  inbox: string;
  /** Signals are handled one at a time, in the order they came. */
  work: Promise<unknown>;
}

interface Signal { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }

function peerLink(ice: string[], { toServer, onOpen, onData }: Handlers): Link {
  const peers = new Map<string, Peer>();
  const signal = (to: string, data: Signal) => toServer({ type: "signal", to, data });

  const adopt = (id: string, peer: Peer, channel: RTCDataChannel) => {
    peer.channel = channel;
    channel.onopen = () => onOpen(id);
    channel.onmessage = (e) => {
      const frame = String(e.data);
      peer.inbox += frame.slice(1);
      if (frame[0] !== LAST) return;
      const text = peer.inbox;
      peer.inbox = "";
      onData(id, text);
    };
  };

  const open = (id: string): Peer => {
    const pc = new RTCPeerConnection({ iceServers: ice.length ? [{ urls: ice }] : [] });
    const peer: Peer = { pc, inbox: "", work: Promise.resolve() };
    pc.onicecandidate = (e) => { if (e.candidate) signal(id, { candidate: e.candidate.toJSON() }); };
    pc.ondatachannel = (e) => adopt(id, peer, e.channel);
    peers.set(id, peer);
    return peer;
  };

  return {
    connect(id) {
      const peer = open(id);
      adopt(id, peer, peer.pc.createDataChannel("game"));
      peer.work = peer.pc.createOffer()
        .then((offer) => peer.pc.setLocalDescription(offer))
        .then(() => signal(id, { description: peer.pc.localDescription!.toJSON() }))
        .catch((err) => console.error("Could not reach the other player:", err));
    },

    receive(m) {
      if (m.type !== "signal" || !m.from) return;
      const id = m.from;
      const data = m.data as Signal;
      // A new offer is a player starting over, so what we held of them is stale.
      if (data.description?.type === "offer") peers.get(id)?.pc.close();
      const peer = data.description?.type === "offer" ? open(id) : peers.get(id) ?? open(id);
      peer.work = peer.work.then(async () => {
        if (data.description) {
          await peer.pc.setRemoteDescription(data.description);
          if (data.description.type === "offer") {
            await peer.pc.setLocalDescription();
            signal(id, { description: peer.pc.localDescription!.toJSON() });
          }
        } else if (data.candidate) {
          await peer.pc.addIceCandidate(data.candidate);
        }
      }).catch((err) => console.error("Could not reach the other player:", err));
    },

    send(id, text) {
      const channel = peers.get(id)?.channel;
      if (channel?.readyState !== "open") return;
      for (let at = 0; at < text.length; at += CHUNK) {
        channel.send((at + CHUNK >= text.length ? LAST : MORE) + text.slice(at, at + CHUNK));
      }
    },

    close() {
      peers.forEach((p) => p.pc.close());
      peers.clear();
    },
  };
}
