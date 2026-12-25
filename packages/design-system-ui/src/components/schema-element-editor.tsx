import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, ConfigProvider, Tooltip } from 'antd';
import { ReloadOutlined, UndoOutlined, RedoOutlined } from '@ant-design/icons';
import { createElementEditorSession, matchesElementEditorSchema } from '@galacean/design-system/element-editor';
import type {
  ElementEditorSchema,
  ElementEditorField,
  ElementEditorValues,
  ElementEditorValue,
  ElementEditorMutation,
  ElementEditorSession,
  ElementEditorFieldHandlers,
  ElementEditorFieldState,
  ElementMutationOptions,
  ElementStyleEditOptions,
} from '@galacean/design-system/element-editor';
import { inspectElementStyleValue } from '@galacean/design-system/element-editor';
import { ElementEditorFieldControl } from './element-editor-field';

/** Specify fields, editing sessions, and host interaction behaviors for the element editing interface. */
export type SchemaElementEditorProps = {
  onSession?: (session: ElementEditorSession) => void;
  onInteractionEnd?: () => void;
  showActions?: boolean;
  renderField?: (
    field: ElementEditorField,
    context: {
      value: ElementEditorValue;
      onChange: (value: ElementEditorValue) => void;
      onInteractionEnd: () => void;
      element: Element;
      state: ElementEditorFieldState;
    }
  ) => ReactNode;
} & (
  | {
      /** A host-owned session keeps history when the form is unmounted or switched. */
      session: ElementEditorSession | null;
      schema?: never;
      element?: never;
      sessionKey?: never;
      transientClasses?: never;
      onMutation?: never;
      handlers?: never;
    }
  | {
      session?: undefined;
      schema: ElementEditorSchema;
      element: Element | null;
      /** Change deliberately when replacing a schema definition with the same id. */
      sessionKey?: string | number;
      transientClasses?: ElementMutationOptions['transientClasses'];
      onMutation?: (mutation: ElementEditorMutation) => void;
      handlers?: ElementEditorFieldHandlers;
    }
)

function SchemaSection ({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);

  return (
    <details
      className="artis-ds-ui-html-collapsible-section"
      open={open}
      onToggle={event => {
        setOpen(event.currentTarget.open);
      }}
    >
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}

/** Edit element styles, properties, and text based on field configuration, and manage history through session. */
export function SchemaElementEditor ({
  schema,
  element,
  session: suppliedSession,
  sessionKey,
  transientClasses,
  onMutation,
  handlers,
  onSession,
  onInteractionEnd,
  showActions = true,
  renderField,
}: SchemaElementEditorProps) {
  const callbacks = useRef({ onMutation, onSession });

  callbacks.current = { onMutation, onSession };
  const schemaId = schema?.id;
  const externalHistory = Boolean(onMutation);
  const controlled = suppliedSession !== undefined;
  const createOwnedState = () => ({
    schemaId,
    element,
    externalHistory,
    sessionKey,
    controlled,
    handlers,
    session:
      !controlled && element && schema && matchesElementEditorSchema(schema, element)
        ? createElementEditorSession(schema, element, {
          transientClasses,
          handlers,
          ...(externalHistory ? { onMutation: mutation => callbacks.current.onMutation?.(mutation) } : {}),
        })
        : null,
  });
  // Session identity is state, rather than a disposable render memo.
  const [owned, setOwned] = useState(createOwnedState);
  let current = owned;

  if (
    owned.schemaId !== schemaId ||
    owned.element !== element ||
    owned.externalHistory !== externalHistory ||
    owned.sessionKey !== sessionKey ||
    owned.controlled !== controlled
    || owned.handlers !== handlers
  ) {
    current = createOwnedState();
    setOwned(current);
  }
  const session = suppliedSession === undefined ? current.session : suppliedSession;
  const [, invalidate] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    if (!session) {
      return;
    }
    callbacks.current.onSession?.(session);
    const refresh=() => {
      invalidate(version => version + 1);
    };
    const unsubscribe=session.subscribe(refresh);
    const view=session.element.ownerDocument.defaultView;

    view?.addEventListener('resize',refresh);
    session.element.ownerDocument.addEventListener('load',refresh,true);
    const observer=typeof ResizeObserver==='undefined'?undefined:new ResizeObserver(refresh);

    observer?.observe(session.element);

    return ()=>{
      unsubscribe();view?.removeEventListener('resize',refresh);session.element.ownerDocument.removeEventListener('load',refresh,true);observer?.disconnect();
    };
  }, [session]);
  if (!session) {
    return null;
  }
  const target = session.element;
  const values: ElementEditorValues = session.read();

  return (
    <ConfigProvider
      prefixCls="ant"
      componentSize="middle"
      theme={{ token: { controlHeight: 36, fontSize: 13, borderRadius: 8 } }}
    >
      {showActions ? (
        <div
          role="toolbar"
          aria-label="元素编辑操作"
          style={{ display: 'flex', justifyContent: 'flex-end', gap: 4, marginBottom: 12 }}
        >
          {!session.externalHistory ? (
            <>
              <Tooltip title="撤销">
                <Button
                  aria-label="撤销元素修改"
                  icon={<UndoOutlined />}
                  disabled={!session.canUndo}
                  onClick={() => {
                    session.undo();
                  }}
                />
              </Tooltip>
              <Tooltip title="重做">
                <Button
                  aria-label="重做元素修改"
                  icon={<RedoOutlined />}
                  disabled={!session.canRedo}
                  onClick={() => {
                    session.redo();
                  }}
                />
              </Tooltip>
            </>
          ) : null}
          <Tooltip title="重置">
            <Button
              aria-label="重置元素修改"
              icon={<ReloadOutlined />}
              onClick={() => {
                session.reset();
              }}
            />
          </Tooltip>
        </div>
      ) : null}
      {error ? <div role="alert">{error}</div> : null}
      {session.schema.sections.map(section => (
        <SchemaSection key={section.title} title={section.title}>
          {section.fields
            .filter(field => !field.visibleWhen || field.visibleWhen(values, target))
            .map(field => {
              const state = session.inspect(field.key);
              const value = state.mixed ? null : values[field.key];
              const change = (next: ElementEditorValue, options?:ElementStyleEditOptions) => {
                try {
                  session.apply([{ key: field.key, value: next, options:field.binding.kind==='style'?(options??{detachToken:true}):options }]);
                  setError('');
                } catch (cause) {
                  setError(cause instanceof Error ? cause.message : '修改失败');
                }
              };
              const finish = () => {
                session.endInteraction();
                onInteractionEnd?.();
              };
              const custom = renderField?.(field, {
                value,
                onChange: change,
                onInteractionEnd: finish,
                element: target,
                state,
              });

              if (field.control === 'custom' && custom === undefined) {
                throw new Error(`缺少字段 ${field.key} 的自定义控件`);
              }
              const property = field.binding.kind === 'style' ? field.binding.property : undefined;

              return (
                <div className="artis-ds-ui-html-field" key={field.key} data-editor-field={field.key}>
                  <span className="artis-html-field-label">{field.label}{state.mixed && <small style={{ display: 'block', fontSize: 11 }}>混合值</small>}</span>
                  <div className="artis-ds-ui-html-field-control">
                    <div className="artis-ds-ui-html-control-main">
                      <fieldset disabled={Boolean(state.disabledReason)} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
                      {custom !== undefined ? (
                        custom
                      ) : field.control === 'custom' ? null : (
                        <ElementEditorFieldControl
                          field={{
                            key: field.key,
                            property,
                            control: field.control,
                            label: field.label,
                            options: field.options,
                            min: field.min,
                            max: field.max,
                            step: field.step,
                            unit: field.unit,
                            presets: field.presets,
                            units: field.units,
                            defaultUnit: field.defaultUnit,
                            customDefault: field.customDefault,
                          }}
                          value={value}
                          placeholder={state.mixed ? '混合值' : '未设置'}
                          inspection={property?inspectElementStyleValue(target,property,String(value??'')):undefined}
                          onTokenChange={property?token=>{
                            try{
                              session.endInteraction();session.apply([{key:field.key,value:token.value,options:{tailwindClassToken:token.classToken}}]);session.endInteraction();setError('');
                            }catch(cause){
                              setError(cause instanceof Error?cause.message:'修改失败');
                            }
                          }:undefined}
                          onChange={change}
                          onInteractionEnd={finish}
                          validate={
                            field.binding.kind === 'style' ? undefined : text => field.validate?.(text, target)
                          }
                        />
                      )}
                      </fieldset>
                    </div>
                  </div>
                </div>
              );
            })}
        </SchemaSection>
      ))}
    </ConfigProvider>
  );
}
