import type { DesignSystemUiLanguage } from '@galacean/design-system-ui';

export type DesignSystemLanguageControlProps = {
  language: DesignSystemUiLanguage;
  onChange: (language: DesignSystemUiLanguage) => void;
}

export function DesignSystemLanguageControl ({ language, onChange }: DesignSystemLanguageControlProps) {
  return (
    <div className='artis-page-design-system-language-control'>
      <div className='artis-page-design-system-language-label'>DesignSystem 界面语言</div>
      <div style={{ display: 'flex', gap: 6 }}>
        {(['zh', 'en'] as const).map(option => (
          <button
            key={option}
            onClick={() => onChange(option)}
            style={{
              padding: '6px 8px',
              fontSize: 12,
              border: `1px solid ${language === option ? '#1457ff' : '#d1d5db'}`,
              borderRadius: 4,
              cursor: 'pointer',
              background: language === option ? '#eef3ff' : '#fff',
              color: language === option ? '#1457ff' : '#374151',
            }}
          >
            {option === 'zh' ? '中文' : 'English'}
          </button>
        ))}
      </div>
    </div>
  );
}
