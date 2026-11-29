/**
 * Deterministic Google A2UI 1.0 (HIP-1415) JSONL exporter for design scene nodes.
 *
 * Emits newline-delimited A2UI v1.0 messages (`createSurface`, `updateComponents`, and
 * `updateDataModel` when stateful form controls are present) targeting the Hanzo A2UI v1
 * catalog (`https://hanzo.ai/a2ui/catalog/v1`).
 */

export const A2UI_VERSION = 'v1.0' as const
export const HANZO_A2UI_CATALOG_ID = 'https://hanzo.ai/a2ui/catalog/v1' as const

export interface A2UIRGBAColor {
  readonly r: number
  readonly g: number
  readonly b: number
  readonly a?: number
}

export interface A2UISceneFill {
  readonly type: string
  readonly visible?: boolean
  readonly opacity?: number
  readonly color?: A2UIRGBAColor
  readonly imageUrl?: string
  readonly imageHash?: string
  readonly imageScaleMode?: string
}

export interface A2UISceneStroke {
  readonly visible?: boolean
  readonly weight?: number
}

/** Structural subset of a design scene node needed to emit A2UI 1.0 surfaces. */
export interface A2UISceneNode {
  readonly id: string
  readonly type: string
  readonly name: string
  readonly visible?: boolean
  readonly x?: number
  readonly y?: number
  readonly width?: number
  readonly height?: number
  readonly cornerRadius?: number
  readonly text?: string
  readonly fontSize?: number
  readonly fontWeight?: number
  readonly layoutMode?: string
  readonly primaryAxisAlign?: string
  readonly counterAxisAlign?: string
  readonly itemSpacing?: number
  readonly fills?: readonly A2UISceneFill[]
  readonly strokes?: readonly A2UISceneStroke[]
  readonly childIds?: readonly string[]
  readonly children?: readonly A2UISceneNode[]
}

export interface A2UIDataBinding {
  readonly path: string
}

export interface A2UIAction {
  readonly event: {
    readonly name: string
    readonly context?: Record<string, A2UIDataBinding | string | number | boolean>
  }
}

export interface A2UITabItem {
  readonly title: string
  readonly child: string
}

export interface A2UIComponent {
  readonly id: string
  readonly component:
    | 'Card'
    | 'Column'
    | 'Row'
    | 'Text'
    | 'Button'
    | 'TextField'
    | 'Switch'
    | 'CheckBox'
    | 'Slider'
    | 'Tabs'
    | 'Divider'
    | 'Image'
  readonly child?: string
  readonly children?: readonly string[]
  readonly text?: string | A2UIDataBinding
  readonly label?: string
  readonly placeholder?: string
  readonly value?: A2UIDataBinding
  readonly variant?: string
  readonly action?: A2UIAction
  readonly justify?: string
  readonly align?: string
  readonly gap?: number
  readonly min?: number
  readonly max?: number
  readonly axis?: 'horizontal' | 'vertical'
  readonly url?: string
  readonly fit?: 'cover' | 'contain' | 'fill'
  readonly alt?: string
  readonly tabs?: readonly A2UITabItem[]
}

export interface A2UICreateSurfacePayload {
  surfaceId: string
  catalogId: string
  theme?: { readonly primaryColor?: string }
  sendDataModel?: boolean
}

export interface A2UICreateSurfaceMessage {
  readonly version: typeof A2UI_VERSION
  readonly createSurface: A2UICreateSurfacePayload
}

export interface A2UIUpdateComponentsMessage {
  readonly version: typeof A2UI_VERSION
  readonly updateComponents: {
    readonly surfaceId: string
    readonly components: readonly A2UIComponent[]
  }
}

export interface A2UIUpdateDataModelMessage {
  readonly version: typeof A2UI_VERSION
  readonly updateDataModel: {
    readonly surfaceId: string
    readonly path: string
    readonly value: Record<string, string | number | boolean>
  }
}

export type A2UIMessage =
  | A2UICreateSurfaceMessage
  | A2UIUpdateComponentsMessage
  | A2UIUpdateDataModelMessage

export interface A2UIExportOptions {
  /** Override surface ID; defaults to a deterministic slug from the first node's name. */
  readonly surfaceId?: string
  /** Override catalog ID; defaults to `https://hanzo.ai/a2ui/catalog/v1`. */
  readonly catalogId?: string
  /** Resolve child nodes by ID when passing graph-backed nodes (`childIds`). */
  readonly getNode?: (id: string) => A2UISceneNode | null | undefined
}

export interface A2UIExportResult {
  readonly version: typeof A2UI_VERSION
  readonly surfaceId: string
  readonly catalogId: string
  readonly messages: readonly A2UIMessage[]
  readonly jsonl: string
  /** Source scene node IDs aligned with emitted components. */
  readonly layerIds: ReadonlyArray<string | null>
}

const BUTTON_NAME = /\b(button|btn|cta|submit|action)\b/i
const TEXT_FIELD_NAME = /\b(input|text\s*field|textfield|search|email|password|textarea|field)\b/i
const PASSWORD_NAME = /\b(password|secret|passcode|token)\b/i
const MULTILINE_NAME = /\b(textarea|multiline|message|comment|bio|notes|description)\b/i
const SWITCH_NAME = /\b(switch|toggle)\b/i
const CHECKBOX_NAME = /\b(checkbox|check\s*box)\b/i
const SLIDER_NAME = /\b(slider|range|scrubber)\b/i
const TABS_NAME = /\b(tabs|tab\s*bar|tabbar|segmented)\b/i
const DIVIDER_NAME = /\b(divider|separator|hairline|rule|hr)\b/i
const IMAGE_NAME = /\b(image|img|avatar|photo|thumbnail|banner|picture|illustration)\b/i
const CARD_NAME = /\b(card|panel|modal|dialog|sheet|popover|tile|callout)\b/i
const SECONDARY_BUTTON_NAME = /\b(secondary|outline|ghost)\b/i

function slugify(input: string, fallback: string): string {
  const normalized = input
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '_')
    .replaceAll(/^_+|_+$/g, '')
  return normalized.length > 0 ? normalized : fallback
}

function toHexChannel(channel: number): string {
  return Math.max(0, Math.min(255, Math.round(channel * 255)))
    .toString(16)
    .padStart(2, '0')
}

function solidFillHex(node: A2UISceneNode): string | undefined {
  const fill = node.fills?.find(
    (candidate) => candidate.visible !== false && candidate.type === 'SOLID' && candidate.color
  )
  if (!fill?.color) return undefined
  const { r, g, b } = fill.color
  return `#${toHexChannel(r)}${toHexChannel(g)}${toHexChannel(b)}`
}

function hasVisibleFillOrStroke(node: A2UISceneNode): boolean {
  const hasFill = Boolean(
    node.fills?.some((fill) => fill.visible !== false && (fill.opacity ?? 1) > 0)
  )
  const hasStroke = Boolean(
    node.strokes?.some((stroke) => stroke.visible !== false && (stroke.weight ?? 1) > 0)
  )
  return hasFill || hasStroke
}

function imageFillOf(node: A2UISceneNode): A2UISceneFill | undefined {
  return node.fills?.find((fill) => fill.visible !== false && fill.type === 'IMAGE')
}

function resolveChildren(
  node: A2UISceneNode,
  getNode?: A2UIExportOptions['getNode']
): A2UISceneNode[] {
  const raw: A2UISceneNode[] = []
  if (node.children && node.children.length > 0) {
    for (const child of node.children) raw.push(child)
  } else if (node.childIds && getNode) {
    for (const id of node.childIds) {
      const child = getNode(id)
      if (child) raw.push(child)
    }
  }
  return raw.filter((child) => child.visible !== false)
}

function collectText(node: A2UISceneNode, getNode?: A2UIExportOptions['getNode']): string[] {
  if (node.type === 'TEXT') {
    const content = (node.text ?? '').trim()
    return content ? [content] : []
  }
  const out: string[] = []
  for (const child of resolveChildren(node, getNode)) {
    for (const line of collectText(child, getNode)) out.push(line)
  }
  return out
}

function textVariant(node: A2UISceneNode): string {
  const size = node.fontSize ?? 14
  const weight = node.fontWeight ?? 400
  if (size >= 28) return 'h1'
  if (size >= 22) return 'h2'
  if (size >= 18) return 'h3'
  if (size >= 15 && weight >= 600) return 'h4'
  if (size <= 12) return 'caption'
  return 'body'
}

function textFieldVariant(node: A2UISceneNode): string {
  if (PASSWORD_NAME.test(node.name)) return 'obscured'
  if (MULTILINE_NAME.test(node.name) || (node.height ?? 0) >= 80) return 'longText'
  return 'shortText'
}

function buttonVariant(node: A2UISceneNode): string {
  if (SECONDARY_BUTTON_NAME.test(node.name)) return 'secondary'
  return hasVisibleFillOrStroke(node) ? 'primary' : 'borderless'
}

function mapAlignment(align?: string, spaceBetween = false): string | undefined {
  if (align === 'MIN') return 'start'
  if (align === 'CENTER') return 'center'
  if (align === 'MAX') return 'end'
  if (spaceBetween && align === 'SPACE_BETWEEN') return 'spaceBetween'
  if (!spaceBetween && align === 'STRETCH') return 'stretch'
  return undefined
}

function isDividerNode(node: A2UISceneNode, children: readonly A2UISceneNode[]): boolean {
  if (children.length > 0) return false
  if (node.type === 'LINE' || DIVIDER_NAME.test(node.name)) return true
  const width = node.width ?? 0
  const height = node.height ?? 0
  if (node.type === 'RECTANGLE' || node.type === 'FRAME') {
    if (height > 0 && height <= 2 && width >= 16) return true
    if (width > 0 && width <= 2 && height >= 16) return true
  }
  return false
}

function coordinateSpan(values: readonly number[]): number {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const value of values) {
    if (value < min) min = value
    if (value > max) max = value
  }
  return max - min
}

function inferDirection(node: A2UISceneNode, children: readonly A2UISceneNode[]): 'Row' | 'Column' {
  if (node.layoutMode === 'HORIZONTAL') return 'Row'
  if (node.layoutMode === 'VERTICAL') return 'Column'
  if (children.length >= 2) {
    const xSpread = coordinateSpan(children.map((child) => child.x ?? 0))
    const ySpread = coordinateSpan(children.map((child) => child.y ?? 0))
    if (xSpread > ySpread && ySpread <= 12) return 'Row'
  }
  return 'Column'
}

function isCardContainer(
  node: A2UISceneNode,
  direction: 'Row' | 'Column',
  childCount: number
): boolean {
  if (CARD_NAME.test(node.name)) return true
  const framed = node.type === 'FRAME' || node.type === 'COMPONENT' || node.type === 'INSTANCE'
  return (
    framed &&
    childCount > 0 &&
    hasVisibleFillOrStroke(node) &&
    (node.cornerRadius ?? 0) > 0 &&
    direction !== 'Row'
  )
}

function buildStackComponent(
  id: string,
  direction: 'Row' | 'Column',
  children: readonly string[],
  node: A2UISceneNode
): A2UIComponent {
  const justify = mapAlignment(node.primaryAxisAlign, true)
  const align = mapAlignment(node.counterAxisAlign, false)
  const gap = node.itemSpacing && node.itemSpacing > 0 ? Math.round(node.itemSpacing) : undefined
  const component: {
    id: string
    component: 'Row' | 'Column'
    children: readonly string[]
    justify?: string
    align?: string
    gap?: number
  } = { id, component: direction, children }
  if (justify) component.justify = justify
  if (align) component.align = align
  if (gap !== undefined) component.gap = gap
  return component
}

class A2UIBuilder {
  readonly components: A2UIComponent[] = []
  readonly layerIds: Array<string | null> = []
  readonly formData: Record<string, string | number | boolean> = {}
  private readonly usedIds = new Set<string>()
  private readonly usedFields = new Set<string>()
  private readonly getNode?: A2UIExportOptions['getNode']

  constructor(getNode?: A2UIExportOptions['getNode']) {
    this.getNode = getNode
  }

  private allocateUnique(
    set: Set<string>,
    preferred: string,
    fallback: string,
    forceExact = false
  ): string {
    if (forceExact && !set.has(preferred)) {
      set.add(preferred)
      return preferred
    }
    const base = slugify(preferred, fallback)
    if (!set.has(base)) {
      set.add(base)
      return base
    }
    let index = 2
    while (set.has(`${base}_${index}`)) index += 1
    const candidate = `${base}_${index}`
    set.add(candidate)
    return candidate
  }

  allocateId(preferred: string, forceExact = false): string {
    return this.allocateUnique(this.usedIds, preferred, 'node', forceExact)
  }

  private allocateField(preferred: string): string {
    return this.allocateUnique(this.usedFields, preferred, 'field')
  }

  push(component: A2UIComponent, layerId: string | null): string {
    this.components.push(component)
    this.layerIds.push(layerId)
    return component.id
  }

  private emitImage(id: string, node: A2UISceneNode, imageFill?: A2UISceneFill): string {
    const fallbackURL = imageFill?.imageHash
      ? `asset://${imageFill.imageHash}`
      : `https://hanzo.ai/assets/${slugify(node.name, 'image')}.png`
    const url = imageFill?.imageUrl || fallbackURL
    const fit = imageFill?.imageScaleMode === 'FIT' ? 'contain' : 'cover'
    return this.push({ id, component: 'Image', url, fit, alt: node.name || 'Image' }, node.id)
  }

  private emitTextField(id: string, node: A2UISceneNode): string {
    const texts = collectText(node, this.getNode)
    const label = texts[0] ?? node.name
    const placeholder = texts[1]
    const field = this.allocateField(label)
    this.formData[field] = ''
    const component: {
      id: string
      component: 'TextField'
      label: string
      text: A2UIDataBinding
      variant: string
      placeholder?: string
    } = {
      id,
      component: 'TextField',
      label,
      text: { path: `/form/${field}` },
      variant: textFieldVariant(node)
    }
    if (placeholder) component.placeholder = placeholder
    return this.push(component, node.id)
  }

  private emitButton(id: string, node: A2UISceneNode): string {
    const labelText = collectText(node, this.getNode)[0] ?? node.name
    const labelId = this.allocateId(`${id}_label`)
    this.push({ id: labelId, component: 'Text', text: labelText, variant: 'body' }, node.id)
    return this.push(
      {
        id,
        component: 'Button',
        child: labelId,
        variant: buttonVariant(node),
        action: { event: { name: slugify(labelText, 'click') } }
      },
      node.id
    )
  }

  private emitBooleanControl(
    id: string,
    node: A2UISceneNode,
    component: 'Switch' | 'CheckBox'
  ): string {
    const label = collectText(node, this.getNode)[0] ?? node.name
    const field = this.allocateField(label)
    this.formData[field] = false
    return this.push({ id, component, label, value: { path: `/form/${field}` } }, node.id)
  }

  private emitInteractiveControl(
    id: string,
    node: A2UISceneNode,
    children: readonly A2UISceneNode[]
  ): string | null {
    if (SWITCH_NAME.test(node.name)) return this.emitBooleanControl(id, node, 'Switch')
    if (CHECKBOX_NAME.test(node.name)) return this.emitBooleanControl(id, node, 'CheckBox')
    if (SLIDER_NAME.test(node.name)) {
      const label = collectText(node, this.getNode)[0] ?? node.name
      const field = this.allocateField(label)
      this.formData[field] = 50
      return this.push(
        { id, component: 'Slider', label, value: { path: `/form/${field}` }, min: 0, max: 100 },
        node.id
      )
    }
    if (TEXT_FIELD_NAME.test(node.name)) return this.emitTextField(id, node)
    if (BUTTON_NAME.test(node.name)) return this.emitButton(id, node)
    if (TABS_NAME.test(node.name) && children.length >= 2) {
      const tabs: A2UITabItem[] = children.map((child, index) => ({
        title: collectText(child, this.getNode)[0] ?? (child.name || `Tab ${index + 1}`),
        child: this.emitNode(child)
      }))
      return this.push({ id, component: 'Tabs', tabs }, node.id)
    }
    return null
  }

  emitNode(node: A2UISceneNode, forcedId?: string): string {
    const children = resolveChildren(node, this.getNode)
    const id = forcedId ? this.allocateId(forcedId, true) : this.allocateId(node.name || node.type)

    if (node.type === 'TEXT') {
      const content = (node.text ?? '').trim() || node.name
      return this.push(
        { id, component: 'Text', text: content, variant: textVariant(node) },
        node.id
      )
    }

    if (isDividerNode(node, children)) {
      const axis = (node.height ?? 0) > (node.width ?? 0) ? 'vertical' : 'horizontal'
      return this.push({ id, component: 'Divider', axis }, node.id)
    }

    const imageFill = imageFillOf(node)
    if (imageFill || (IMAGE_NAME.test(node.name) && collectText(node, this.getNode).length === 0)) {
      return this.emitImage(id, node, imageFill)
    }

    const controlId = this.emitInteractiveControl(id, node, children)
    if (controlId !== null) return controlId

    const direction = inferDirection(node, children)
    const childIds = children.map((child) => this.emitNode(child))

    if (isCardContainer(node, direction, childIds.length)) {
      if (childIds.length === 1) {
        return this.push({ id, component: 'Card', child: childIds[0] }, node.id)
      }
      const contentId = this.allocateId(`${id}_content`)
      this.push(buildStackComponent(contentId, direction, childIds, node), node.id)
      return this.push({ id, component: 'Card', child: contentId }, node.id)
    }

    return this.push(buildStackComponent(id, direction, childIds, node), node.id)
  }
}

/**
 * Converts one or more design scene nodes into a deterministic Google A2UI 1.0 (HIP-1415)
 * surface stream.
 */
export function sceneToA2UI(
  nodes: readonly A2UISceneNode[],
  options: A2UIExportOptions = {}
): A2UIExportResult {
  const visibleNodes = nodes.filter((node) => node.visible !== false)
  const catalogId = options.catalogId ?? HANZO_A2UI_CATALOG_ID
  const primaryName = visibleNodes[0]?.name ?? 'design'
  const surfaceId = options.surfaceId ?? `hanzo_${slugify(primaryName, 'design')}`
  const builder = new A2UIBuilder(options.getNode)

  if (visibleNodes.length === 0) {
    builder.push({ id: 'root', component: 'Column', children: [] }, null)
  } else if (visibleNodes.length === 1) {
    builder.emitNode(visibleNodes[0], 'root')
  } else {
    const childIds = visibleNodes.map((node) => builder.emitNode(node))
    builder.push({ id: 'root', component: 'Column', children: childIds, gap: 12 }, null)
  }

  const primaryColor = visibleNodes[0] ? solidFillHex(visibleNodes[0]) : undefined
  const hasFormData = Object.keys(builder.formData).length > 0
  const createSurface: A2UICreateSurfacePayload = { surfaceId, catalogId }
  if (primaryColor) createSurface.theme = { primaryColor }
  if (hasFormData) createSurface.sendDataModel = true

  const messages: A2UIMessage[] = [
    { version: A2UI_VERSION, createSurface },
    {
      version: A2UI_VERSION,
      updateComponents: {
        surfaceId,
        components: builder.components
      }
    }
  ]

  if (hasFormData) {
    messages.push({
      version: A2UI_VERSION,
      updateDataModel: {
        surfaceId,
        path: '/form',
        value: builder.formData
      }
    })
  }

  const jsonl = messages.map((message) => JSON.stringify(message)).join('\n')
  return {
    version: A2UI_VERSION,
    surfaceId,
    catalogId,
    messages,
    jsonl,
    layerIds: builder.layerIds
  }
}

/** Emits Google A2UI 1.0 JSONL directly for the given design scene nodes. */
export function emitA2UI(nodes: readonly A2UISceneNode[], options: A2UIExportOptions = {}): string {
  return sceneToA2UI(nodes, options).jsonl
}
