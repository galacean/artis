import { ArtisItemType, SceneArtis, SpriteComponent } from '@galacean/artis';
import type { BaseArtis, SpriteFrameAnimation } from '@galacean/artis';

type PlaybackStatus = 'ready' | 'playing' | 'paused' | 'ended';

class FrameAnimationPlayback {
  status: PlaybackStatus = 'ready';
  private elapsed = 0;
  private startedAt = 0;
  private frame = 0;
  private readonly originalUpdate: SpriteComponent['onUpdate'];

  constructor (
    private readonly artis: BaseArtis,
    readonly component: SpriteComponent,
    readonly animation: SpriteFrameAnimation,
    private readonly notify: () => void,
  ) {
    this.originalUpdate = component.onUpdate;
    component.onUpdate = dt => {
      if (this.followsSceneTimeline()) {
        this.originalUpdate.call(component, dt);

        return;
      }
      // Effects 在更新前写入时间线游标，只在计算这个 Sprite 的帧时使用预览游标。
      const timelineTime = component.time;

      component.time = this.elapsed;
      try {
        this.originalUpdate.call(component, dt);
      } finally {
        component.time = timelineTime;
      }
    };
  }

  toggle (): void {
    if (this.status === 'playing') {
      cancelAnimationFrame(this.frame);
      this.setStatus('paused');

      return;
    }
    if (this.status === 'ended') {
      this.elapsed = 0;
    }
    this.startedAt = performance.now() - this.elapsed * 1000;
    this.setStatus('playing');
    this.frame = requestAnimationFrame(this.advance);
  }

  dispose (): void {
    cancelAnimationFrame(this.frame);
    this.component.onUpdate = this.originalUpdate;
  }

  private followsSceneTimeline (): boolean {
    return this.artis instanceof SceneArtis && this.artis.playing;
  }

  private setStatus (status: PlaybackStatus): void {
    this.status = status;
    this.notify();
  }

  private readonly advance = (now: number): void => {
    if (this.followsSceneTimeline()) {
      this.setStatus('paused');

      return;
    }
    const elapsed = Math.max(0, (now - this.startedAt) / 1000);
    const duration = this.animation.duration ?? 1;
    const loop = this.animation.loop ?? true;

    this.elapsed = loop ? elapsed % duration : Math.min(elapsed, duration);
    if (this.artis.player.paused) {
      this.artis.player.tick(0);
    }
    if (!loop && elapsed >= duration) {
      this.setStatus('ended');

      return;
    }
    this.frame = requestAnimationFrame(this.advance);
  };
}

const playbackStores = new WeakMap<BaseArtis, ReturnType<typeof createPlaybackStore>>();

function createPlaybackStore () {
  const items = new Map<string, FrameAnimationPlayback>();
  const listeners = new Set<() => void>();

  return {
    items,
    notify: () => listeners.forEach(listener => listener()),
    subscribe: (listener: () => void) => {
      listeners.add(listener);

      return () => { listeners.delete(listener); };
    },
  };
}

export function bindFrameAnimationPlayback (artis: BaseArtis): void {
  const store = createPlaybackStore();
  const { items, notify } = store;

  playbackStores.set(artis, store);
  const sync = () => {
    const previous = new Map(items);
    let changed = false;

    for (const item of artis.store.items) {
      if (item.type !== ArtisItemType.SPRITE || !item.property.frameAnimation?.animate) {
        continue;
      }
      const animation = item.property.frameAnimation;
      const component = artis.item.findPlayerItemById(item.id)?.getComponent(SpriteComponent);

      if (!component) { continue; }
      const existing = previous.get(item.id);

      previous.delete(item.id);
      if (existing?.component === component && existing.animation === animation) { continue; }
      existing?.dispose();
      items.set(item.id, new FrameAnimationPlayback(artis, component, animation, notify));
      component.onUpdate(0);
      changed = true;
    }
    for (const [id, playback] of previous) {
      playback.dispose();
      items.delete(id);
      changed = true;
    }
    if (changed) {
      if (artis.player.paused) {
        artis.player.tick(0);
      }
      notify();
    }
  };
  const unsubscribers = [
    artis.on('artis.ready', sync),
    artis.on('scene.loaded', sync),
    artis.on('scene.datachange', sync),
    artis.on('renderer.contextrestored', sync),
  ];

  if (artis instanceof SceneArtis) {
    unsubscribers.push(artis.store.on('activeSceneChange', sync));
  }
  artis.on('artis.dispose', () => {
    unsubscribers.forEach(unsubscribe => unsubscribe());
    items.forEach(playback => playback.dispose());
    items.clear();
    notify();
    playbackStores.delete(artis);
  });
  sync();
}

export function getFrameAnimationPlayback (artis: BaseArtis) {
  return playbackStores.get(artis);
}
