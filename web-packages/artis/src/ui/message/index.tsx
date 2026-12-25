/* eslint-disable react-refresh/only-export-components */
import { useEffect, useState } from 'react';
import type React from 'react';
import ReactDOM from 'react-dom/client';
import { Space } from 'antd';
import { ExclamationCircleOutlined, CheckCircleOutlined, CloseCircleOutlined } from '@ant-design/icons';
import { antdTokens } from '@/theme';
import styles from './index.module.less';

const { colorBgBase, colorTextBase, colorSuccess, colorWarning, colorError, colorInfo } = antdTokens;

const CSS_ANIMATE_TIME = 200;

const MESSAGE_TYPE = {
  success: 'success',
  error: 'error',
  info: 'info',
  warning: 'warning',
} as const;

type StyleConfig = {
  icon: React.ReactNode;
  backgroundColor: string;
}

const DEFAULT_STYLE: StyleConfig = {
  icon: null,
  backgroundColor: colorBgBase,
};

const TYPE_MAP: Record<MessageType, StyleConfig> = {
  [MESSAGE_TYPE.info]: {
    icon: <ExclamationCircleOutlined style={{color: colorInfo}} />,
    backgroundColor: colorBgBase,
  },
  [MESSAGE_TYPE.success]: {
    icon: <CheckCircleOutlined style={{color: colorSuccess}} />,
    backgroundColor: colorBgBase,
  },
  [MESSAGE_TYPE.warning]: {
    icon: <ExclamationCircleOutlined style={{color: colorWarning}} />,
    backgroundColor: colorBgBase,
  },
  [MESSAGE_TYPE.error]: {
    icon: <CloseCircleOutlined style={{color: colorError}} />,
    backgroundColor: colorBgBase,
  },
};

type MessageType = typeof MESSAGE_TYPE[keyof typeof MESSAGE_TYPE];

type MessageItem = {
  id: number;
  type: MessageType;
  content: string;
  duration?: number;
}

// 全局配置
type MessageConfig = {
  top?: number;
  duration?: number;
  getContainer?: () => HTMLElement;
}

let messages: MessageItem[] = [];
let id = 0;
let setMessages: ((msgs: MessageItem[]) => void) | null = null;
let config: MessageConfig = {
  top: 16,
  duration: 3000,
  getContainer: () => {
    const div = document.createElement('div');

    div.className = 'message-container';
    document.body.appendChild(div);

    return div;
  },
};

const MessageContainer: React.FC = () => {
  const [localMessages, setLocal] = useState<MessageItem[]>([]);

  useEffect(() => {
    setMessages = setLocal;
  }, []);

  return (
    <div
      className={styles.container}
      style={{
        top: config.top,
      }}
    >
      {localMessages.map(msg => {
        const typeConfig: StyleConfig = TYPE_MAP[msg.type] ?? DEFAULT_STYLE;
        const { icon, backgroundColor }: StyleConfig = typeConfig;

        return (
          <div
            key={msg.id}
            className={styles.item}
            style={{
              backgroundColor,
              color: colorTextBase,
            }}
          >
            <Space>
              {icon}
              {msg.content}
            </Space>
          </div>
        );
      })}
    </div>
  );
};

let containerMounted = false;
const mount = () => {
  if (containerMounted) {
    return;
  }
  const container = config.getContainer!();
  const root = ReactDOM.createRoot(container);

  root.render(<MessageContainer />);
  containerMounted = true;

  return () => {
    root.unmount();
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
    containerMounted = false;
  };
};

const addMessage = (type: MessageType, content: string, duration?: number) => {
  if (!containerMounted) {
    mount();
  }

  const msgId = id++;
  const msgDuration = (duration ?? config.duration ?? 3000) + CSS_ANIMATE_TIME;

  messages = [...messages, { id: msgId, type, content, duration: msgDuration }];
  if (setMessages) {
    setMessages(messages);
  }

  setTimeout(() => {
    messages = messages.filter(m => m.id !== msgId);
    if (setMessages) {
      setMessages(messages);
    }
  }, msgDuration);
};

mount();

export type MessageProps = {
  success: (content: string, duration?: number) => void;
  error: (content: string, duration?: number) => void;
  info: (content: string, duration?: number) => void;
  warning: (content: string, duration?: number) => void;
  config: (options: MessageConfig) => void;
  clear: () => void;
}

export const message = {
  success: (content: string, duration?: number) => {
    addMessage('success', content, duration);
  },
  error: (content: string, duration?: number) => {
    addMessage('error', content, duration);
  },
  info: (content: string, duration?: number) => {
    addMessage('info', content, duration);
  },
  warning: (content: string, duration?: number) => {
    addMessage('warning', content, duration);
  },
  config: (options: MessageConfig) => {
    config = { ...config, ...options };
    if (containerMounted) {
      console.warn('message.config() after mount may not work. Call before first message.');
    }
  },
  clear: () => {
    if (setMessages) {
      setMessages([]);
    }
    messages = [];
  },
} satisfies MessageProps;
