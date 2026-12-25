import { useRef } from 'react';

export type CreateElementType = 'image' | 'text' | 'richtext' | 'video' | 'group' | 'generator' | 'effects' | 'frame' | 'card'

const ELEMENT_TYPES: readonly { type: CreateElementType; label: string }[] = [
  { type: 'richtext', label: 'RichText' },
  { type: 'image', label: 'Image' },
  { type: 'text', label: 'Text' },
  { type: 'video', label: 'Video' },
  { type: 'group', label: 'Group' },
  { type: 'generator', label: 'Generator' },
  { type: 'effects', label: 'Effects' },
  { type: 'frame', label: 'Frame' },
  { type: 'card', label: 'Card' },
];

export type CreationModuleProps = {
  active: boolean;
  onAddElement: (type: CreateElementType) => void;
  onBatchCreateImages: () => void;
  onCreateDebuggerSortElements: () => void;
  onCreateCenteredImage: () => void;
  onCreateUploadedImageWithInitPosition: (files: File[]) => void;
  onChangeSelectedImage: () => void;
  onBatchCreateNestedTopo: () => void;
  onTestResourceErrorRecovery: (type: 'image' | 'video' | 'effects') => void;
  /** 加载 items.json 元素数据；仅编辑器模式提供。 */
  onLoadItemsJson?: () => void;
  artisDataFile?: { name: string; itemCount: number };
  onLoadArtisDataFile: (file: File) => void;
  /** 用导出数据走 Artis.run 初始化场景；仅编辑器模式提供。 */
  onInitSceneFromArtisData?: () => void;
  /** 通过 item.create 命令创建导出数据中的元素。 */
  onCreateItemsFromArtisData: () => void;
}

export function CreationModule ({
  active,
  onAddElement,
  onBatchCreateImages,
  onCreateDebuggerSortElements,
  onCreateCenteredImage,
  onCreateUploadedImageWithInitPosition,
  onChangeSelectedImage,
  onBatchCreateNestedTopo,
  onTestResourceErrorRecovery,
  onLoadItemsJson,
  artisDataFile,
  onLoadArtisDataFile,
  onInitSceneFromArtisData,
  onCreateItemsFromArtisData,
}: CreationModuleProps) {
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const artisDataInputRef = useRef<HTMLInputElement>(null);
  const dataButtonStyle = {
    padding: '6px 8px', fontSize: 12, borderRadius: 4, border: '1px solid #0d9488',
    cursor: artisDataFile ? 'pointer' : 'not-allowed', background: artisDataFile ? '#f0fdfa' : '#f9fafb',
  };

  /** 触发图片资源错误加载与重复恢复案例。 */
  const handleTestImageErrorRecovery = (): void => {
    onTestResourceErrorRecovery('image');
  };

  /** 触发视频资源错误加载与重复恢复案例。 */
  const handleTestVideoErrorRecovery = (): void => {
    onTestResourceErrorRecovery('video');
  };

  /** 触发动效资源错误加载与重复恢复案例。 */
  const handleTestEffectsErrorRecovery = (): void => {
    onTestResourceErrorRecovery('effects');
  };

  if (!active) {
    return null;
  }

  return (
    <>
      <div>
        <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>Add Element</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {ELEMENT_TYPES.map(({ type, label }) => (
            <button
              key={type}
              type='button'
              onClick={() => onAddElement(type)}
              style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #d1d5db', borderRadius: 4, cursor: 'pointer', background: '#fff' }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>批量操作</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button onClick={onBatchCreateImages} style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #10b981', borderRadius: 4, cursor: 'pointer', background: '#ecfdf5' }}>创建3张图片</button>
          <button
            onClick={onCreateDebuggerSortElements}
            style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #6366f1', borderRadius: 4, cursor: 'pointer', background: '#eef2ff' }}
            title='基于 desktop/debugger-sort.json 创建 4 个视频和 2 个图片元素，保留原始顺序与位置'
          >
            调试排序案例
          </button>
          <button onClick={onCreateCenteredImage} style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #3b82f6', borderRadius: 4, cursor: 'pointer', background: '#eff6ff' }}>创建居中图片(1080×1920)</button>
          <input
            ref={uploadInputRef}
            type='file'
            accept='image/*'
            multiple
            style={{ display: 'none' }}
            onChange={event => {
              const files = Array.from(event.target.files ?? []);

              if (files.length > 0) {
                onCreateUploadedImageWithInitPosition(files);
              }
              event.target.value = '';
            }}
          />
          <button
            onClick={() => uploadInputRef.current?.click()}
            style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #0ea5e9', borderRadius: 4, cursor: 'pointer', background: '#f0f9ff' }}
            title='多选上传图片 → 读取 base64 和原图尺寸 → 一次调用 getInitPosition 获取位置 → 批量创建图片元素'
          >
            多选图片→getInitPosition批量创建
          </button>
          <button onClick={onChangeSelectedImage} style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #f59e0b', borderRadius: 4, cursor: 'pointer', background: '#fffbeb' }}>修改选中贴图</button>
          <button
            onClick={onBatchCreateNestedTopo}
            style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #8b5cf6', borderRadius: 4, cursor: 'pointer', background: '#f5f3ff' }}
            title='故意乱序传入嵌套 frame→group→2图片，验证命令层按先子后父拓扑序创建。预期执行序：topo-leaf-a → topo-leaf-b → topo-group → topo-frame'
          >
            批量拓扑创建(嵌套·乱序)
          </button>
        </div>
      </div>
      {onLoadItemsJson && (
        <div>
          <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>测试数据</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              onClick={onLoadItemsJson}
              style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #0d9488', borderRadius: 4, cursor: 'pointer', background: '#f0fdfa' }}
              title='在编辑器场景中批量创建 items.json 的元素：image 为空时用 loadError.resourceUrl 回填，已存在的 ID 跳过'
            >
              加载 items.json
            </button>
          </div>
        </div>
      )}
      <div>
        <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>Artis 数据</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            ref={artisDataInputRef}
            type='file'
            accept='.json,application/json'
            hidden
            onChange={({ currentTarget }) => {
              const file = currentTarget.files?.[0];

              currentTarget.value = '';
              if (file) {
                onLoadArtisDataFile(file);
              }
            }}
          />
          <button
            type='button'
            onClick={() => artisDataInputRef.current?.click()}
            style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #0891b2', borderRadius: 4, cursor: 'pointer', background: '#ecfeff' }}
            title='选择 artis.store.toArtisData() 导出的 JSON 文件'
          >
            加载场景
          </button>
          <span style={{ fontSize: 12, color: '#6b7280', overflowWrap: 'anywhere' }}>
            {artisDataFile ? `${artisDataFile.name}（${artisDataFile.itemCount} 个元素）` : '未加载'}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
          {onInitSceneFromArtisData && (
            <button
              type='button'
              disabled={!artisDataFile}
              onClick={onInitSceneFromArtisData}
              style={dataButtonStyle}
              title='用导出的 JSON 初始化场景，加载成功后替换当前画布'
            >
              初始化场景
            </button>
          )}
          <button
            type='button'
            disabled={!artisDataFile}
            onClick={onCreateItemsFromArtisData}
            style={dataButtonStyle}
            title='在当前画布上通过 item.create 命令创建导出数据中的全部元素'
          >
            创建数据
          </button>
        </div>
      </div>
      <div>
        <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>资源错误加载与重复恢复</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            onClick={handleTestImageErrorRecovery}
            style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #ef4444', borderRadius: 4, cursor: 'pointer', background: '#fef2f2' }}
            title='创建错误图片，失败后重复加载错误地址，再加载有效地址恢复'
          >
            图片错误→重复加载恢复
          </button>
          <button
            onClick={handleTestVideoErrorRecovery}
            style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #ef4444', borderRadius: 4, cursor: 'pointer', background: '#fef2f2' }}
            title='创建错误视频，失败后重复加载错误地址，再加载有效地址恢复'
          >
            视频错误→重复加载恢复
          </button>
          <button
            onClick={handleTestEffectsErrorRecovery}
            style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #ef4444', borderRadius: 4, cursor: 'pointer', background: '#fef2f2' }}
            title='创建错误动效，失败后重复加载错误地址，再加载有效地址恢复'
          >
            动效错误→重复加载恢复
          </button>
        </div>
      </div>
    </>
  );
}
