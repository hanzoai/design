import { describe, expect, test } from 'bun:test'

import {
  A2UI_VERSION,
  HANZO_A2UI_CATALOG_ID,
  emitA2UI,
  sceneToA2UI,
  type A2UIMessage,
  type A2UISceneNode
} from '#emit/index'

function isA2UIMessage(value: unknown): value is A2UIMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    'version' in value &&
    value.version === A2UI_VERSION &&
    ('createSurface' in value || 'updateComponents' in value || 'updateDataModel' in value)
  )
}

function parseJSONL(jsonl: string): A2UIMessage[] {
  return jsonl
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => {
      const parsed: unknown = JSON.parse(line)
      if (!isA2UIMessage(parsed)) throw new Error(`Invalid A2UI message: ${line}`)
      return parsed
    })
}

describe('emitA2UI / sceneToA2UI (HIP-1415)', () => {
  test('emits valid A2UI v1.0 JSONL with createSurface and Hanzo catalogId', () => {
    const card: A2UISceneNode = {
      id: 'frame-1',
      type: 'FRAME',
      name: 'Pricing Card',
      layoutMode: 'VERTICAL',
      itemSpacing: 16,
      cornerRadius: 12,
      fills: [{ type: 'SOLID', visible: true, color: { r: 0.094, g: 0.094, b: 0.106, a: 1 } }],
      children: [
        {
          id: 'text-title',
          type: 'TEXT',
          name: 'Heading',
          text: 'Pro Plan',
          fontSize: 28,
          fontWeight: 700
        },
        {
          id: 'text-body',
          type: 'TEXT',
          name: 'Description',
          text: 'Unlimited AI-native vector designs.',
          fontSize: 14,
          fontWeight: 400
        },
        {
          id: 'divider-1',
          type: 'LINE',
          name: 'Divider',
          width: 280,
          height: 1
        },
        {
          id: 'btn-1',
          type: 'FRAME',
          name: 'Primary Button',
          fills: [{ type: 'SOLID', visible: true, color: { r: 1, g: 1, b: 1, a: 1 } }],
          children: [{ id: 'btn-label', type: 'TEXT', name: 'Label', text: 'Upgrade Now' }]
        }
      ]
    }

    const jsonl = emitA2UI([card])
    const messages = parseJSONL(jsonl)

    expect(messages).toHaveLength(2)
    expect(messages[0]).toEqual({
      version: A2UI_VERSION,
      createSurface: {
        surfaceId: 'hanzo_pricing_card',
        catalogId: HANZO_A2UI_CATALOG_ID,
        theme: { primaryColor: '#18181b' }
      }
    })

    const update = messages[1]
    expect('updateComponents' in update).toBe(true)
    if (!('updateComponents' in update)) return

    expect(update.version).toBe('v1.0')
    const byId = new Map(update.updateComponents.components.map((item) => [item.id, item]))
    expect(byId.get('root')).toMatchObject({ component: 'Card', child: 'root_content' })
    expect(byId.get('root_content')).toMatchObject({ component: 'Column', gap: 16 })
    expect(byId.get('heading')).toMatchObject({
      component: 'Text',
      text: 'Pro Plan',
      variant: 'h1'
    })
    expect(byId.get('description')).toMatchObject({
      component: 'Text',
      text: 'Unlimited AI-native vector designs.',
      variant: 'body'
    })
    expect(byId.get('divider')).toMatchObject({ component: 'Divider', axis: 'horizontal' })
    expect(byId.get('primary_button')).toMatchObject({
      component: 'Button',
      variant: 'primary',
      action: { event: { name: 'upgrade_now' } }
    })
  })

  test('maps interactive controls and emits initial updateDataModel message', () => {
    const form: A2UISceneNode = {
      id: 'form-1',
      type: 'FRAME',
      name: 'Settings Form',
      layoutMode: 'VERTICAL',
      children: [
        {
          id: 'email-input',
          type: 'FRAME',
          name: 'Email Input',
          children: [
            { id: 'email-label', type: 'TEXT', name: 'Label', text: 'Work Email' },
            { id: 'email-ph', type: 'TEXT', name: 'Placeholder', text: 'you@hanzo.ai' }
          ]
        },
        {
          id: 'notify-switch',
          type: 'FRAME',
          name: 'Notifications Toggle',
          children: [{ id: 'sw-label', type: 'TEXT', name: 'Label', text: 'Enable alerts' }]
        },
        {
          id: 'terms-check',
          type: 'FRAME',
          name: 'Terms Checkbox',
          children: [{ id: 'cb-label', type: 'TEXT', name: 'Label', text: 'Accept terms' }]
        },
        {
          id: 'opacity-slider',
          type: 'FRAME',
          name: 'Opacity Slider',
          children: [{ id: 'sl-label', type: 'TEXT', name: 'Label', text: 'Opacity' }]
        },
        {
          id: 'tabs-1',
          type: 'FRAME',
          name: 'View Tabs',
          layoutMode: 'HORIZONTAL',
          children: [
            { id: 'tab-1', type: 'TEXT', name: 'Design', text: 'Design' },
            { id: 'tab-2', type: 'TEXT', name: 'Code', text: 'Code' }
          ]
        },
        {
          id: 'hero-img',
          type: 'RECTANGLE',
          name: 'Hero Image',
          fills: [{ type: 'IMAGE', visible: true, imageUrl: 'https://hanzo.ai/hero.png' }]
        }
      ]
    }

    const result = sceneToA2UI([form], { surfaceId: 'settings_surface' })
    expect(result.messages).toHaveLength(3)

    const update = result.messages[1]
    expect('updateComponents' in update).toBe(true)
    if (!('updateComponents' in update)) return

    const types = update.updateComponents.components.map((item) => item.component)
    expect(types).toContain('TextField')
    expect(types).toContain('Switch')
    expect(types).toContain('CheckBox')
    expect(types).toContain('Slider')
    expect(types).toContain('Tabs')
    expect(types).toContain('Image')

    const dataModel = result.messages[2]
    expect(dataModel).toEqual({
      version: 'v1.0',
      updateDataModel: {
        surfaceId: 'settings_surface',
        path: '/form',
        value: {
          work_email: '',
          enable_alerts: false,
          accept_terms: false,
          opacity: 50
        }
      }
    })
  })

  test('resolves graph-backed childIds, skips hidden nodes, and stays deterministic', () => {
    const graphNodes = new Map<string, A2UISceneNode>([
      [
        'row-1',
        {
          id: 'row-1',
          type: 'FRAME',
          name: 'Toolbar Row',
          layoutMode: 'HORIZONTAL',
          primaryAxisAlign: 'SPACE_BETWEEN',
          counterAxisAlign: 'CENTER',
          childIds: ['visible-1', 'hidden-1', 'visible-2']
        }
      ],
      ['visible-1', { id: 'visible-1', type: 'TEXT', name: 'Title', text: 'Hanzo', fontSize: 16 }],
      [
        'hidden-1',
        { id: 'hidden-1', type: 'TEXT', name: 'Hidden', text: 'Ignored', visible: false }
      ],
      ['visible-2', { id: 'visible-2', type: 'TEXT', name: 'Caption', text: 'v1.0', fontSize: 11 }]
    ])

    const root = graphNodes.get('row-1')
    expect(root).toBeDefined()
    if (!root) return

    const first = emitA2UI([root], { getNode: (id) => graphNodes.get(id) })
    const second = emitA2UI([root], { getNode: (id) => graphNodes.get(id) })
    expect(first).toBe(second)
    expect(first).not.toContain('Ignored')

    const messages = parseJSONL(first)
    const update = messages[1]
    if (!('updateComponents' in update)) throw new Error('Expected updateComponents')
    expect(update.updateComponents.components.find((c) => c.id === 'root')).toMatchObject({
      component: 'Row',
      justify: 'spaceBetween',
      align: 'center',
      children: ['title', 'caption']
    })
  })
})
