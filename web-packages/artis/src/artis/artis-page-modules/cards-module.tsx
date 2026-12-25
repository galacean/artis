import type { DesignSystemUiLanguage } from '@galacean/design-system-ui';
import type { Artis } from '@galacean/artis';
import { HtmlElementTargetingDemo } from '@/artis/components/html-element-targeting-demo';
import { DESIGN_SYSTEM_DEMO_SCENARIO_GROUPS } from '@/ui-design-system/design-system-menu';
import type { DesignSystemDemoScenario } from '@/ui-design-system/design-system-menu';
import { DesignSystemLanguageControl } from '@/ui-design-system/design-system-language-control';
import { HTML_CARD_SCENARIO_GROUPS } from '../artis-html-card-scenarios';
import type { HtmlCardScenario } from '../artis-html-card-scenarios';

export type CardsModuleProps = {
  active: boolean;
  htmlCard?: Artis['htmlCard'];
  selectedItemId?: string;
  designSystemSelected: boolean;
  language: DesignSystemUiLanguage;
  onLanguageChange: (language: DesignSystemUiLanguage) => void;
  onRunDesignSystemScenario: (scenario: DesignSystemDemoScenario) => void;
  onAddHtmlCardScenario: (scenario: HtmlCardScenario) => void;
  onCaptureSelectedCardCover: () => void;
}

export function CardsModule ({
  active,
  htmlCard,
  selectedItemId,
  designSystemSelected,
  language,
  onLanguageChange,
  onRunDesignSystemScenario,
  onAddHtmlCardScenario,
  onCaptureSelectedCardCover,
}: CardsModuleProps) {
  if (!active) {
    return null;
  }

  return (
    <div>
      <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 6 }}>DesignSystem / HTML Card 示例</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {!designSystemSelected && <DesignSystemLanguageControl language={language} onChange={onLanguageChange} />}
        {DESIGN_SYSTEM_DEMO_SCENARIO_GROUPS.map(group => (
          <div key={group.key}>
            <div style={{ marginBottom: 4, fontSize: 11, color: '#9ca3af' }}>{group.label}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {group.scenarios.map(scenario => (
                <button
                  key={scenario.key}
                  onClick={() => onRunDesignSystemScenario(scenario)}
                  style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #1457ff', borderRadius: 4, cursor: 'pointer', background: '#eef3ff', color: '#1457ff' }}
                >
                  {scenario.label}
                </button>
              ))}
              {group.key === 'selected-html-actions' ? (
                <>
                  <button
                    onClick={onCaptureSelectedCardCover}
                    style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #1457ff', borderRadius: 4, cursor: 'pointer', background: '#eef3ff', color: '#1457ff' }}
                  >
                    生成选中 HTML 卡片封面
                  </button>
                  <HtmlElementTargetingDemo
                    htmlCard={htmlCard}
                    selectedItemId={selectedItemId}
                  />
                </>
              ) : null}
            </div>
          </div>
        ))}
        {HTML_CARD_SCENARIO_GROUPS.map(group => (
          <div key={group.key}>
            <div style={{ marginBottom: 4, fontSize: 11, color: '#9ca3af' }}>{group.label}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {group.scenarios.map(scenario => (
                <button
                  key={scenario.key}
                  onClick={() => onAddHtmlCardScenario(scenario)}
                  style={{ padding: '6px 8px', fontSize: 12, border: '1px solid #7c3aed', borderRadius: 4, cursor: 'pointer', background: '#f5f3ff', color: '#5b21b6' }}
                >
                  {scenario.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
