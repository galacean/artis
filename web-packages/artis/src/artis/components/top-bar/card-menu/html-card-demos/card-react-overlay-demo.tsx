import { useState } from 'react';

export function CardReactOverlayDemo () {
  const [count, setCount] = useState(0);
  const [name, setName] = useState('Card user');

  return (
    <div style={{
      boxSizing: 'border-box',
      width: '100%',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      gap: 10,
      padding: 18,
      background: 'linear-gradient(135deg,#ffffff 0%,#eef6ff 100%)',
      fontFamily: 'sans-serif',
      color: '#102039',
    }}>
      <div style={{ fontSize: 22, fontWeight: 700 }}>React Card</div>
      <div style={{ fontSize: 14, lineHeight: 1.5 }}>这个组件由 React 挂载到 CardItem 的 DOM overlay 上。</div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setCount(count + 1)}
          style={{ border: 0, borderRadius: 6, padding: '8px 12px', color: '#fff', background: '#1677ff', cursor: 'pointer' }}
        >
          点击 {count}
        </button>
        <input
          value={name}
          onChange={event => setName(event.target.value)}
          style={{ minWidth: 0, flex: '1 1 120px', border: '1px solid #a8c7fa', borderRadius: 6, padding: '8px 10px' }}
        />
      </div>
      <select
        defaultValue="preview"
        style={{ width: '100%', border: '1px solid #a8c7fa', borderRadius: 6, padding: '8px 10px', background: '#fff' }}
      >
        <option value="preview">预览模式</option>
        <option value="edit">编辑模式</option>
      </select>
    </div>
  );
}
