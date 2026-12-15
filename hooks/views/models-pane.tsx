/* @jsxRuntime classic */
/* @jsx h */
/* @jsxFrag Fragment */
import type { Elements, RenderElement } from 'claude-code'

import type { ModelNotice } from '../../types'
import { choicesFor } from '../models'
import { type Look, paletteFor } from '../palette'
import { ROLES } from '../roles'
import { isClaudeModel } from '../routing'

/** The elements the picker draws with, from `$.ui.resolve(e)`. */
export type ModelsKit = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button' | 'Input' | 'Select'>

/** What the picker shows: each role's model, the added models, the last notice. */
export type ModelsPaneData = {
  /** Role key → the model it runs on now. */
  readonly models: ReadonlyMap<string, string>
  readonly added: readonly string[]
  readonly notice: ModelNotice | null
  /** Whether a model router is in front of this session (ANTHROPIC_BASE_URL is set). */
  readonly isRouted: boolean
  readonly look: Look
}

/** What the picker's elements do; the caller owns the effects. */
export type ModelsPaneActions = {
  /** Each returns the work it starts, so the press waits for it. */
  readonly onPick: (roleKey: string, model: string) => Promise<unknown>
  readonly onAdd: (text: string) => Promise<unknown>
  readonly onRemove: (model: string) => Promise<unknown>
  readonly onClose: () => Promise<unknown>
}

/** Wide enough for the longest role title, so the pickers line up. */
const ROLE_LABEL_WIDTH = Math.max(...ROLES.map(role => role.title.length)) + 2

const ROUTER_HINT =
  'No model router in front of this session: start Claude Code with claude-models ' +
  '(set up with: model-router setup <provider>) for third-party models to answer.'

const TOOLS_HINT =
  'Engineers, QA and the Code Reviewer have Bash, Write and Edit: a third-party model on them ' +
  'sees your code. Use models you trust.'

function rolePickers(kit: ModelsKit, data: ModelsPaneData, actions: ModelsPaneActions): RenderElement[] {
  const { Select } = kit

  return ROLES.map(role => {
    const current = data.models.get(role.key) ?? role.defaultModel

    return (
      <Select
        key={`role:${role.key}`}
        label={role.title.padEnd(ROLE_LABEL_WIDTH)}
        options={choicesFor(current, data.added)}
        value={current}
        onSelect={model => actions.onPick(role.key, model)}
      />
    )
  })
}

function addedRows(kit: ModelsKit, data: ModelsPaneData, actions: ModelsPaneActions): RenderElement {
  const { Box, Button, Text } = kit
  const palette = paletteFor(data.look)

  if (data.added.length === 0) {
    return <Text color={palette.dim}>None yet: add one below, then pick it for a role.</Text>
  }

  return (
    <Box flexDirection="column">
      {data.added.map(model => (
        <Box columnGap={1}>
          <Text>{model}</Text>
          <Button key={`remove:${model}`} label="Remove" onPress={() => actions.onRemove(model)} />
        </Box>
      ))}
    </Box>
  )
}

/**
 * The model picker: a picker per role over the Claude models and the added
 * third-party ones, the added models with a button to remove each, a field to
 * add one, and the last notice. Pure: the caller owns what each element does.
 */
export function modelsPane(kit: ModelsKit, data: ModelsPaneData, actions: ModelsPaneActions): RenderElement {
  const { Box, Button, Input, Text } = kit
  const palette = paletteFor(data.look)
  // A role set to a third-party model before the picker counts too.
  const hasThirdParty =
    data.added.length > 0 || [...data.models.values()].some(model => !isClaudeModel(model))

  return (
    <Box flexDirection="column" rowGap={1}>
      <Box flexDirection="column">
        <Text bold>Role models</Text>
        {rolePickers(kit, data, actions)}
      </Box>
      <Box flexDirection="column">
        <Text bold>Third-party models</Text>
        {addedRows(kit, data, actions)}
        <Input
          key="add-model"
          label="Add "
          placeholder="model id from the router's config, e.g. glm-5.4"
          submitLabel="add"
          autoFocus
          onSubmit={text => actions.onAdd(text)}
        />
      </Box>
      {data.notice !== null && (
        <Text color={data.notice.isError ? palette.failed : palette.done}>{data.notice.text}</Text>
      )}
      {hasThirdParty && !data.isRouted && <Text color={palette.needs}>{ROUTER_HINT}</Text>}
      {hasThirdParty && <Text color={palette.dim}>{TOOLS_HINT}</Text>}
      <Box>
        <Button key="close-models" label="Close" onPress={actions.onClose} />
      </Box>
    </Box>
  )
}
