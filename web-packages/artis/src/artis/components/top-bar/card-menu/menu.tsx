import type { MenuProps } from 'antd';
import { message } from '@/ui';
import { generateGUID } from '@galacean/artis';
import type { CardItemSchema , Artis} from '@galacean/artis';
import { ArtisItemType } from '@galacean/artis';
import { isCardItem } from '@galacean/artis';
import { MARKDOWN_DESIGN_PRESETS } from '@/ui-design-system/markdown/markdown-design-presets';
import { getGenericCreateCardTypes } from './card-type-menu-filter';

type SpriteColorAdjustmentHost = Pick<Artis, 'operations' | 'item' | 'container'>

function createCardItem (artis: Artis | null, schema: CardItemSchema): string | undefined {
  return artis?.command.execute('item.create', { schemas: schema }).createdIds[0];
}

/**
 * 请求页面 Shell 打开图片调色独立 DOM 浮层，不创建 CardItem。
 * @returns 是否成功打开面板
 */
export function openSpriteColorAdjustmentPanel (sdk: SpriteColorAdjustmentHost | null, selectedId?: string): boolean {
  if (!sdk) {
    return false;
  }
  const targetId = selectedId ?? sdk.operations.getActiveItemIds()[0];
  const target = targetId ? sdk.item.getArtisItem(targetId) : undefined;

  if (!targetId || target?.type !== ArtisItemType.SPRITE) {
    message.warning('请先选择一个图片元素');

    return false;
  }
  sdk.container.dispatchEvent(new CustomEvent('artis:open-sprite-color-adjustment', {
    detail: { targetId },
  }));
  message.success('图片调色面板已打开');

  return true;
}

const FLOW_CARD_EXAMPLES = [
  { key: 'height-off-scale-on', cardType: 'flowCardHeightOffScaleOn', label: 'autoHeight=false / autoScale=true', position: [520, 420] as [number, number] },
  { key: 'height-off-scale-off', cardType: 'flowCardHeightOffScaleOff', label: 'autoHeight=false / autoScale=false', position: [900, 420] as [number, number] },
  { key: 'height-on-scale-on', cardType: 'flowCardHeightOnScaleOn', label: 'autoHeight=true / autoScale=true', position: [520, 700] as [number, number] },
  { key: 'height-on-scale-off', cardType: 'flowCardHeightOnScaleOff', label: 'autoHeight=true / autoScale=false', position: [900, 700] as [number, number] },
];

export function createCardMenuItems (sdk: Artis | null): MenuProps['items'] {
  const registeredCardTypes = sdk?.htmlCard.registry.getAll() ?? [];
  const genericCreateCardTypes = getGenericCreateCardTypes(registeredCardTypes);
  const genericCreateMenuItems: MenuProps['items'] = genericCreateCardTypes.length > 0 ? [
    {
      key: 'card-generic-create-label',
      label: '【Card】通用卡片创建',
      disabled: true,
    },
    ...genericCreateCardTypes.map((cardType, index) => ({
      key: `create-card-${cardType.type}`,
      label: `创建${cardType.label}卡片`,
      onClick: () => {
        const cardInfo: CardItemSchema = {
          type: ArtisItemType.CARD,
          id: generateGUID(),
          name: `${cardType.label}卡片`,
          property: {
            cardType: cardType.type,
            width: 220,
            height: 300,
            position: [300 + index * 80, 400],
          },
          extension: { source: 'test' },
        };
        const id = createCardItem(sdk, cardInfo);

        if (id) {
          message.success(`${cardType.label}卡片创建成功: ${id}`);
          console.log('CardItem created:', id, sdk?.item.getArtisItem(id));
        }
      },
    })),
    { type: 'divider' },
  ] : [];

  return [
    ...genericCreateMenuItems,
    {
      key: 'create-card-unregistered',
      label: '创建未注册类型卡片 (应失败)',
      onClick: () => {
        const cardInfo: CardItemSchema = {
          type: ArtisItemType.CARD,
          id: generateGUID(),
          name: '未注册卡片',
          property: {
            cardType: 'unknown-type',
            width: 200,
            height: 300,
            position: [700, 400],
          },
        };
        const id = createCardItem(sdk, cardInfo);

        if (id) {
          message.error('未注册类型卡片创建成功，这不应该发生！');
        } else {
          message.success('未注册类型卡片被正确拦截');
          console.log('未注册 cardType 校验通过：创建被拦截');
        }
      },
    },
    { type: 'divider' },
    {
      key: 'open-sprite-color-adjustment',
      label: '打开图片调色面板',
      onClick: () => {
        openSpriteColorAdjustmentPanel(sdk);
      },
    },
    { type: 'divider' },
    {
      key: 'create-card-html-preview',
      label: '创建 Preview HTML 预览卡片',
      children: [
        {
          key: 'create-card-html-react',
          label: 'React DOM 覆盖卡片 (editable=false)',
          onClick: () => {
            const cardInfo: CardItemSchema = {
              type: ArtisItemType.CARD,
              id: generateGUID(),
              name: 'React HTML 覆盖卡片 readonly',
              property: {
                cardType: 'previewReadonly',
                width: 320,
                height: 180,
                position: [880, 420],
              },
              extension: { cardHTMLVariant: 'react-overlay' },
            };
            const id = createCardItem(sdk, cardInfo);

            if (id) {
              message.success(`React HTML 覆盖卡片创建成功: ${id}`);
              console.log('React HTML CardItem created:', id, sdk?.item.getArtisItem(id));
            }
          },
        },
        {
          key: 'create-card-html-react-editable',
          label: 'React DOM 覆盖卡片 (editable=true)',
          onClick: () => {
            const cardInfo: CardItemSchema = {
              type: ArtisItemType.CARD,
              id: generateGUID(),
              name: 'React HTML 覆盖卡片 editable',
              property: {
                cardType: 'previewEditable',
                width: 320,
                height: 180,
                position: [880, 640],
              },
              extension: { cardHTMLVariant: 'react-overlay' },
            };
            const id = createCardItem(sdk, cardInfo);

            if (id) {
              message.success(`React HTML editable 卡片创建成功: ${id}`);
              console.log('React HTML editable CardItem created:', id, sdk?.item.getArtisItem(id));
            }
          },
        },
        {
          key: 'create-card-html-table-readonly',
          label: 'HTML Table contenteditable (editable=false)',
          onClick: () => {
            const cardInfo: CardItemSchema = {
              type: ArtisItemType.CARD,
              id: generateGUID(),
              name: 'HTML Table contenteditable readonly',
              property: {
                cardType: 'previewReadonly',
                width: 520,
                height: 260,
                position: [880, 860],
              },
              extension: { cardHTMLVariant: 'editable-false-table' },
            };
            const id = createCardItem(sdk, cardInfo);

            if (id) {
              message.success(`HTML Table contenteditable 卡片创建成功: ${id}`);
              console.log('HTML Table contenteditable CardItem created:', id, sdk?.item.getArtisItem(id));
            }
          },
        },
        {
          key: 'create-card-html-react-iframe',
          label: 'React Iframe 覆盖卡片',
          onClick: () => {
            const cardInfo: CardItemSchema = {
              type: ArtisItemType.CARD,
              id: generateGUID(),
              name: 'React Iframe HTML 覆盖卡片',
              property: {
                cardType: 'previewEditable',
                width: 320,
                height: 180,
                position: [1240, 420],
              },
              extension: { cardHTMLVariant: 'react-iframe-overlay' },
            };
            const id = createCardItem(sdk, cardInfo);

            if (id) {
              message.success(`React Iframe HTML 覆盖卡片创建成功: ${id}`);
              console.log('React Iframe HTML CardItem created:', id, sdk?.item.getArtisItem(id));
            }
          },
        },
        {
          key: 'create-card-html-document',
          label: 'Document 覆盖卡片',
          onClick: () => {
            const cardInfo: CardItemSchema = {
              type: ArtisItemType.CARD,
              id: generateGUID(),
              name: 'Document HTML 覆盖卡片',
              property: {
                cardType: 'previewEditable',
                width: 360,
                height: 220,
                position: [1600, 420],
              },
              extension: { cardHTMLVariant: 'document' },
            };
            const id = createCardItem(sdk, cardInfo);

            if (id) {
              message.success(`Document HTML 覆盖卡片创建成功: ${id}`);
              console.log('Document HTML CardItem created:', id, sdk?.item.getArtisItem(id));
            }
          },
        },
      ],
    },
    {
      key: 'create-card-html-flow',
      label: '创建 FlowCard 组合示例',
      children: FLOW_CARD_EXAMPLES.map(example => ({
        key: `create-card-html-flow-${example.key}`,
        label: example.label,
        onClick: () => {
          const cardInfo: CardItemSchema = {
            type: ArtisItemType.CARD,
            id: generateGUID(),
            name: `FlowCard ${example.label}`,
            property: {
              cardType: example.cardType,
              width: 320,
              height: 120,
              position: example.position,
            },
            extension: { flowCardVariant: example.key },
          };
          const id = createCardItem(sdk, cardInfo);

          if (id) {
            message.success(`FlowCard 创建成功: ${id}`);
            console.log('FlowCard created:', id, sdk?.item.getArtisItem(id));
          }
        },
      })),
    },
    {
      key: 'create-card-html-prototype',
      label: '创建 Prototype HTML 卡片',
      children: [
        {
          key: 'create-card-html-mobile-prototype',
          label: 'Mobile Prototype',
          onClick: () => {
            const cardInfo: CardItemSchema = {
              type: ArtisItemType.CARD,
              id: generateGUID(),
              name: 'Mobile Prototype HTML 卡片',
              property: {
                cardType: 'prototype',
                width: 390,
                height: 720,
                position: [520, 720],
              },
              extension: { prototypeVariant: 'mobile' },
            };
            const id = createCardItem(sdk, cardInfo);

            if (id) {
              message.success(`Mobile Prototype HTML 卡片创建成功: ${id}`);
              console.log('Mobile Prototype HTML CardItem created:', id, sdk?.item.getArtisItem(id));
            }
          },
        },
        {
          key: 'create-card-html-desktop-prototype',
          label: 'Desktop Prototype',
          onClick: () => {
            const cardInfo: CardItemSchema = {
              type: ArtisItemType.CARD,
              id: generateGUID(),
              name: 'Desktop Prototype HTML 卡片',
              property: {
                cardType: 'prototype',
                width: 960,
                height: 600,
                position: [1080, 760],
              },
              extension: { prototypeVariant: 'desktop' },
            };
            const id = createCardItem(sdk, cardInfo);

            if (id) {
              message.success(`Desktop Prototype HTML 卡片创建成功: ${id}`);
              console.log('Desktop Prototype HTML CardItem created:', id, sdk?.item.getArtisItem(id));
            }
          },
        },
      ],
    },
    {
      key: 'create-card-html-markdown',
      label: '创建 Markdown 卡片',
      children: [
        ...MARKDOWN_DESIGN_PRESETS.map((preset, index) => ({
          key: `create-card-html-markdown-${preset.key}`,
          label: `${preset.label} - ${preset.description}`,
          onClick: () => {
            const cardInfo: CardItemSchema = {
              type: ArtisItemType.CARD,
              id: generateGUID(),
              name: `${preset.label} Markdown 卡片`,
              property: {
                cardType: 'markdown',
                width: 720,
                height: 560,
                position: [520 + index * 32, 1520 + index * 32],
              },
              extension: {
                markdownPresetKey: preset.key,
                markdown: preset.markdown,
              },
            };
            const id = createCardItem(sdk, cardInfo);

            if (id) {
              message.success(`${preset.label} Markdown 卡片创建成功: ${id}`);
              console.log('Markdown CardItem created:', id, sdk?.item.getArtisItem(id));
            }
          },
        })),
      ],
    },
    { type: 'divider' },
    {
      key: 'card-ops-label',
      label: '【Card】卡片操作',
      disabled: true,
    },
    {
      key: 'card-check-type',
      label: '验证选中元素类型',
      onClick: () => {
        const selectedId = sdk?.operations.getActiveItemIds()[0];

        if (!selectedId) {
          message.warning('请先选择一个卡片元素');

          return;
        }
        const item = sdk?.item.getArtisItem(selectedId);

        if (isCardItem(item)) {
          const cardTypeConfig = sdk?.htmlCard.resolveTypeConfig(item);

          message.success(`是 CardItem，cardType: ${item.cardType}，editable: ${String(cardTypeConfig?.editable === true)}，name: ${item.name}`);
          console.log('CardItem 验证通过:', item);
        } else {
          message.info(`当前元素类型: ${item?.type}，不是 CardItem`);
        }
      },
    },
    {
      key: 'card-switch-type',
      label: '切换卡片类型 (轮换)',
      onClick: () => {
        const selectedId = sdk?.operations.getActiveItemIds()[0];

        if (!selectedId) {
          message.warning('请先选择一个卡片元素');

          return;
        }
        const item = sdk?.item.getArtisItem(selectedId);

        if (!isCardItem(item) || !sdk) {
          message.warning('当前选中元素不是 CardItem');

          return;
        }
        const types = sdk.htmlCard.registry.getAll();

        if (types.length === 0) {
          message.warning('暂无已注册的卡片类型');

          return;
        }
        const currentIdx: number = types.findIndex(t => t.type === item.cardType);
        const nextType = types[(currentIdx + 1) % types.length];

        sdk.operations.setItemProperty({
          itemId: selectedId,
          type: ArtisItemType.CARD,
          propertyName: 'cardType',
          propertyValue: nextType.type,
        });
        message.success(`卡片类型已切换为: ${nextType.label} (${nextType.type})`);
        console.log('CardItem cardType 切换:', item.cardType, '->', nextType.type);
      },
    },
    {
      key: 'card-get-schema',
      label: '获取卡片 Schema',
      onClick: () => {
        const selectedId = sdk?.operations.getActiveItemIds()[0];

        if (!selectedId) {
          message.warning('请先选择一个卡片元素');

          return;
        }
        const schema = sdk?.operations.getItemSchema(selectedId);

        console.log('CardItem Schema:', schema);
        message.success('CardItem Schema 已输出到控制台');
      },
    },
    {
      key: 'card-get-extension',
      label: '获取卡片扩展属性',
      onClick: () => {
        const selectedId = sdk?.operations.getActiveItemIds()[0];

        if (!selectedId) {
          message.warning('请先选择一个卡片元素');

          return;
        }
        const extension = sdk?.operations.getItemExtension(selectedId);

        console.log('CardItem extension:', extension);
        message.info(`扩展属性: ${JSON.stringify(extension)}`);
      },
    },
    { type: 'divider' },
    {
      key: 'card-type-label',
      label: '【Card】类型注册管理',
      disabled: true,
    },
    {
      key: 'card-list-types',
      label: '查看已注册类型',
      onClick: () => {
        const types = sdk?.htmlCard.registry.getAll() ?? [];

        console.log('已注册卡片类型:', types);
        const labels = types.map(t => `${t.label}(${t.type})`).join(', ');

        message.info(`已注册 ${types.length} 个类型: ${labels}`);
      },
    },
    {
      key: 'card-register-custom',
      label: '注册自定义类型 (custom-test)',
      onClick: () => {
        const success = sdk?.htmlCard.registry.register({
          type: 'custom-test',
          label: '自定义测试',
          iconUrl: 'https://mdn.alipayobjects.com/huamei_ixsp8m/afts/img/A*w1fnS4mq0VgAAAAAQCAAAAgAev-aAQ/original',
        });

        if (success) {
          message.success('自定义类型 custom-test 注册成功');
        } else {
          message.warning('类型 custom-test 已存在，注册失败');
        }
        console.log('注册结果:', success, '当前类型:', sdk?.htmlCard.registry.getAll());
      },
    },
    {
      key: 'card-register-duplicate',
      label: '重复注册 prototype (应失败)',
      onClick: () => {
        const success = sdk?.htmlCard.registry.register({
          type: 'prototype',
          label: '原型图重复',
          iconUrl: '',
        });

        if (success) {
          message.error('重复注册成功，这不应该发生！');
        } else {
          message.success('重复注册被正确拦截');
        }
      },
    },
    {
      key: 'card-unregister-custom',
      label: '注销 custom-test',
      onClick: () => {
        const success = sdk?.htmlCard.registry.unregister('custom-test');

        if (success) {
          message.success('custom-test 已注销');
        } else {
          message.warning('custom-test 不存在，注销失败');
        }
        console.log('注销结果:', success, '当前类型:', sdk?.htmlCard.registry.getAll());
      },
    },
    {
      key: 'card-check-registered',
      label: '检查 prototype 是否已注册',
      onClick: () => {
        const exists = sdk?.htmlCard.registry.has('prototype');

        message.info(`prototype 是否已注册: ${exists}`);
      },
    },
    {
      key: 'card-create-after-register',
      label: '注册+创建自定义卡片',
      onClick: () => {
        if (!sdk) {
          return;
        }
        sdk.htmlCard.registry.register({
          type: 'workflow',
          label: '工作流',
          iconUrl: 'https://mdn.alipayobjects.com/huamei_ixsp8m/afts/img/A*RMewR4ruUnYAAAAAQGAAAAgAev-aAQ/original',
        });
        const id = createCardItem(sdk, {
          type: ArtisItemType.CARD,
          id: generateGUID(),
          name: '工作流卡片',
          property: {
            cardType: 'workflow',
            width: 220,
            height: 280,
            position: [400, 300],
          },
        });

        if (id) {
          message.success(`工作流卡片创建成功: ${id}`);
          console.log('动态注册+创建成功:', sdk.item.getArtisItem(id));
        }
      },
    },
  ];
}
