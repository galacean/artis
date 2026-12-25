import { useRef } from 'react';
import type { ChangeEvent } from 'react';
import { GeneratorType } from '@galacean/artis';
import { EFFECT_FIXTURES, IMAGE_FIXTURES, VIDEO_FIXTURES } from '../dev-fixtures';

export type ResourceKind = 'image' | 'video' | 'effects'
export type GeneratorResourceKind = 'image' | 'video'

export type ResourcesModuleProps = {
  active: boolean;
  replaceImageUrl: string;
  onReplaceImageUrlChange: (value: string) => void;
  onLocalImagePicked: (event: ChangeEvent<HTMLInputElement>) => void;
  onLocalVideoPicked: (event: ChangeEvent<HTMLInputElement>) => void;
  onCreateEmptyVideoThenReplace: () => void;
  onCreateEmptyVideoThenSetSource: () => void;
  onCreateEmptySpriteThenReplace: () => void;
  onInspectSelectedPreviewResource: () => void;
  onCreateEmptyEffectsThenReplace: () => void;
  onSwitchSelectedImageHistoried: () => void;
  onSwitchSelectedResource: (kind: ResourceKind, url: string, label: string) => void;
  onCreateEffectsFromFixture: (url: string, label: string) => void;
  onAddGenerator: (type: GeneratorType) => void;
  onSetGeneratorResource: (kind: GeneratorResourceKind, url: string, label: string) => void;
}

export function ResourcesModule ({
  active,
  replaceImageUrl,
  onReplaceImageUrlChange,
  onLocalImagePicked,
  onLocalVideoPicked,
  onCreateEmptyVideoThenReplace,
  onCreateEmptyVideoThenSetSource,
  onCreateEmptySpriteThenReplace,
  onInspectSelectedPreviewResource,
  onCreateEmptyEffectsThenReplace,
  onSwitchSelectedImageHistoried,
  onSwitchSelectedResource,
  onCreateEffectsFromFixture,
  onAddGenerator,
  onSetGeneratorResource,
}: ResourcesModuleProps) {
  const localImageInputRef = useRef<HTMLInputElement | null>(null);
  const localVideoInputRef = useRef<HTMLInputElement | null>(null);

  if (!active) {
    return null;
  }

  return (
    <>
      <div>
        <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>
          本地文件创建 + 3s 换源（图片走 base64 · 视频走 blob URL）
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <input ref={localImageInputRef} type='file' accept='image/*' style={{ display: 'none' }} onChange={onLocalImagePicked} />
          <input ref={localVideoInputRef} type='file' accept='video/*' style={{ display: 'none' }} onChange={onLocalVideoPicked} />
          <button
            onClick={() => localImageInputRef.current?.click()}
            style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #10b981', borderRadius: 4, cursor: 'pointer', background: '#ecfdf5' }}
            title='选本地图片 → base64 创建 sprite → 3s 后自动换为下方网络地址（先建纹理再 setTexture，删旧 base64 纹理）'
          >
            本地图片创建→3s换源
          </button>
          <button
            onClick={() => localVideoInputRef.current?.click()}
            style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #6366f1', borderRadius: 4, cursor: 'pointer', background: '#eef2ff' }}
            title='选本地视频 → blob URL 创建 video 元素'
          >
            本地视频创建
          </button>
          <button
            onClick={onCreateEmptyVideoThenReplace}
            style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #6366f1', borderRadius: 4, cursor: 'pointer', background: '#eef2ff' }}
            title='先建 url 为空的 video 占位元素（显示“视频加载中”、不 fetch），5s 后 item.replaceSource 命中 pending 走 loading 闭环换为在线视频（就绪/失败都关 loading）'
          >
            空 url 视频→5s 换源
          </button>
          <button
            onClick={onCreateEmptyVideoThenSetSource}
            style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #10b981', borderRadius: 4, cursor: 'pointer', background: '#ecfdf5' }}
            title='先建 url 为空的 video 占位元素（显示“视频加载中”、不 fetch），5s 后用 video.setSource 命令（带 loading·入史，对称 sprite.setSource）设为在线视频——与左侧 item.replaceSource(静默不入史) 对照，验证 pending 占位经入史换源路径也能退 loading + 清标记'
          >
            空 url 视频→5s 设源(video.setSource)
          </button>
          <button
            onClick={onCreateEmptySpriteThenReplace}
            style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #6366f1', borderRadius: 4, cursor: 'pointer', background: '#eef2ff' }}
            title='先建 url 为空的 sprite 占位元素（显示“图片加载中”、不 fetch，不再空白留白），5s 后 item.replaceSource 命中 pending 走 loading 闭环换为在线图片（就绪/失败都关 loading）'
          >
            空 url 图片→5s 换源
          </button>
          <button
            onClick={onInspectSelectedPreviewResource}
            style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #0ea5e9', borderRadius: 4, cursor: 'pointer', background: '#f0f9ff' }}
            title='读取当前选中图片元素的预览资源地址（artis.element.getPreviewResource）'
          >
            查看选中图片预览地址
          </button>
          <button
            onClick={onCreateEmptyEffectsThenReplace}
            style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #6366f1', borderRadius: 4, cursor: 'pointer', background: '#eef2ff' }}
            title='先建 url 为空的 effects 占位元素（显示“动效加载中”、不 fetch，不再抛错），5s 后 item.replaceSource 命中 pending 走 loading 闭环换为在线动效（换源内 dispose 旧子合成 + loadEffectsAsset 建新子合成，就绪/失败都关 loading）'
          >
            空 url 动效→5s 换源
          </button>
          <button
            onClick={onSwitchSelectedImageHistoried}
            style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #f59e0b', borderRadius: 4, cursor: 'pointer', background: '#fffbeb' }}
            title='在线地址 → 在线地址：先后台预加载新纹理(不进 loading)，就绪后 setTexture 替换并入 History，可 undo/redo'
          >
            在线换源(入史·无loading)
          </button>
          <input
            type='text'
            value={replaceImageUrl}
            onChange={event => onReplaceImageUrlChange(event.target.value)}
            placeholder='换源网络地址'
            style={{ flex: 1, minWidth: 160, padding: '6px 8px', fontSize: 11, border: '1px solid #d1d5db', borderRadius: 4 }}
          />
        </div>
        <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 4, lineHeight: 1.5 }}>
          两种换源都不进 loading。<b>本地→在线</b>(3s 自动)不入史——资源回流续作；
          <b>在线→在线</b>(「在线换源」按钮)入史、可 undo/redo——用户编辑操作。
        </div>
      </div>

      <div>
        <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>切换选中元素资源 · 从 fixtures 选择（image/video/effects）</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: '#9ca3af', width: 36 }}>贴图</span>
            {IMAGE_FIXTURES.filter(fixture => fixture.url).map((fixture, index) => (
              <button key={`sw-image-${index}`} onClick={() => onSwitchSelectedResource('image', fixture.url, fixture.label)} style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #f59e0b', borderRadius: 4, cursor: 'pointer', background: '#fffbeb' }}>{fixture.label}</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: '#9ca3af', width: 36 }}>视频</span>
            {VIDEO_FIXTURES.filter(fixture => fixture.url).map((fixture, index) => (
              <button key={`sw-video-${index}`} onClick={() => onSwitchSelectedResource('video', fixture.url, fixture.label)} style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #f59e0b', borderRadius: 4, cursor: 'pointer', background: '#fffbeb' }}>{fixture.label}</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: '#9ca3af', width: 36 }}>动效</span>
            {EFFECT_FIXTURES.filter(fixture => fixture.url).map((fixture, index) => (
              <button key={`sw-effects-${index}`} onClick={() => onSwitchSelectedResource('effects', fixture.url, fixture.label)} style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #f59e0b', borderRadius: 4, cursor: 'pointer', background: '#fffbeb' }}>{fixture.label}</button>
            ))}
          </div>
        </div>
        <div style={{ fontSize: 12, color: '#6b7280', marginTop: 8, marginBottom: 4 }}>创建动效元素 · 从 fixtures 选择一个</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {EFFECT_FIXTURES.filter(fixture => fixture.url).map((fixture, index) => (
            <button key={`cr-effects-${index}`} onClick={() => onCreateEffectsFromFixture(fixture.url, fixture.label)} style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #10b981', borderRadius: 4, cursor: 'pointer', background: '#ecfdf5' }}>创建: {fixture.label}</button>
          ))}
        </div>
      </div>

      <div>
        <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>设置生成器资源 · 从 fixtures 选择（图片/视频生成器 → 转 sprite/video 元素）</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
          <button onClick={() => onAddGenerator(GeneratorType.IMAGE)} style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #10b981', borderRadius: 4, cursor: 'pointer', background: '#ecfdf5' }}>创建图片生成器</button>
          <button onClick={() => onAddGenerator(GeneratorType.VIDEO)} style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #10b981', borderRadius: 4, cursor: 'pointer', background: '#ecfdf5' }}>创建视频生成器</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: '#9ca3af', width: 36 }}>图片</span>
            {IMAGE_FIXTURES.filter(fixture => fixture.url).map((fixture, index) => (
              <button key={`sg-image-${index}`} onClick={() => onSetGeneratorResource('image', fixture.url, fixture.label)} style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #f59e0b', borderRadius: 4, cursor: 'pointer', background: '#fffbeb' }}>设图片资源: {fixture.label}</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: '#9ca3af', width: 36 }}>视频</span>
            {VIDEO_FIXTURES.filter(fixture => fixture.url).map((fixture, index) => (
              <button key={`sg-video-${index}`} onClick={() => onSetGeneratorResource('video', fixture.url, fixture.label)} style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #f59e0b', borderRadius: 4, cursor: 'pointer', background: '#fffbeb' }}>设视频资源: {fixture.label}</button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
