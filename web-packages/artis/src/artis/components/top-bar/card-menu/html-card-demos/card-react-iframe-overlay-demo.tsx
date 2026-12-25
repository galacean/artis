import { useState } from 'react';

export function CardReactIframeOverlayDemo () {
  const [count, setCount] = useState(0);
  const [title, setTitle] = useState('Iframe content');

  return (
    <div style={{
      boxSizing: 'border-box',
      width: '100%',
      height: '100%',
      display: 'grid',
      alignContent: 'center',
      gap: 10,
      padding: 20,
      background: 'linear-gradient(135deg,#f8f5ff 0%,#ffffff 55%,#eefdf4 100%)',
      fontFamily: 'sans-serif',
      color: '#24143f',
    }}>
      <div style={{ fontSize: 22, fontWeight: 700 }}>React Iframe Card</div>
      <div style={{ fontSize: 14, lineHeight: 1.5 }}>这个组件由 React 挂载到 iframe 内部的 DOM 上。</div>
      <button
        type="button"
        onClick={() => setCount(count + 1)}
        style={{ width: 'max-content', border: 0, borderRadius: 6, padding: '8px 12px', color: '#fff', background: '#7c3aed', cursor: 'pointer' }}
      >
        Iframe 点击 {count}
      </button>
      <input
        value={title}
        onChange={event => setTitle(event.target.value)}
        style={{ width: '100%', border: '1px solid #c4b5fd', borderRadius: 6, padding: '8px 10px' }}
      />
    </div>
  );
}
